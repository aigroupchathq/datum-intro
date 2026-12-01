import * as THREE from 'three';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { frameAt, LENGTH } from './scene/path.js';
import { shared, lifeLine, BG, CAM_TILT, setInkResolution } from './scene/ink.js';
import { buildRoad, buildLand, buildTrees } from './scene/land.js';
import { buildProps } from './scene/props.js';
import { buildCar } from './scene/car.js';
import { isOverviewPath, sectionInView } from './view.js';

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const ease = (u) => u * u * (3 - 2 * u);
// frame-rate independent easing toward a target: the same feel at 30, 60 or 120 fps
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

/* startAt: a stop index to open the road at (coming from the whole-page view). */
export async function start({ startAt = null } = {}) {
  const mobile = matchMedia('(max-width: 759px)').matches;
  const canvas = document.getElementById('world');
  const ignition = document.getElementById('ignition');

  // Signs are hand-lettered on canvases, so wait for the site's fonts first.
  try {
    await Promise.race([
      Promise.all(['700 80px Archivo', '500 54px Caveat', '600 52px "IBM Plex Mono"'].map((f) => document.fonts.load(f))),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  } catch (e) { /* draw with fallbacks */ }

  /* ---------- stops, read from the HTML ---------- */
  const stops = [...document.querySelectorAll('.stop')].map((el, i) => ({
    i, el, id: el.id.replace('stop-', ''), t: parseFloat(el.dataset.t),
    screen: el.dataset.side === 'right' ? 1 : -1, cam: el.dataset.cam || null,
    card: el.querySelector('.card'), on: false, vis: 0,
  }));
  const routeLinks = [...document.querySelectorAll('.route a')];
  // 'drive': scrolling drives the car. 'skip': the car drives itself on to the gate.
  // 'overview': the whole site on one page, the road parked behind it.
  let mode = 'drive';

  /* ---------- renderer, scene, camera ---------- */
  // Quality first: start at full quality (2x desktop, 1.5x phones, as the drive was designed) with
  // multisampled edges everywhere; the ink lines are one pixel wide and look ragged without it.
  // (On phones' tile-based GPUs multisampling is nearly free.) The governor in the loop lowers the
  // resolution only when the GPU genuinely cannot keep up, and raises it again when it can.
  const maxPR = Math.min(devicePixelRatio, 2);
  const minPR = Math.min(maxPR, mobile ? 1 : 1.25);
  let pr = Math.min(maxPR, mobile ? 1.5 : 2);
  // ?pr=1.5 pins the resolution (testing and comparisons); the governor then stays out of it
  const pinPR = parseFloat(new URLSearchParams(location.search).get('pr'));
  if (pinPR > 0) pr = Math.min(3, pinPR);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pr);
  renderer.setClearColor(BG);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(BG, 50, 120);
  scene.add(new THREE.HemisphereLight('#c9c4b8', '#050505', 1.1));
  const sun = new THREE.DirectionalLight('#ffffff', 0.9);
  sun.position.set(-30, 50, -20);
  scene.add(sun);

  const cam = new THREE.PerspectiveCamera(mobile ? 50 : 38, 1, 0.5, 400);
  const CAM = {
    base: mobile ? { h: 36, d: 20, ahead: 8 } : { h: 28, d: 18, ahead: 3 },
    garage: mobile ? { h: 26, d: 16, ahead: 5 } : { h: 21, d: 15, ahead: 1 },
    near: mobile ? { h: 32, d: 18, ahead: 7 } : { h: 25, d: 16, ahead: 2 },
    close: mobile ? { h: 30, d: 17, ahead: 6 } : { h: 25, d: 16, ahead: 1 },
    gate: mobile ? { h: 34, d: 20, ahead: 8 } : { h: 27, d: 19, ahead: 2 },
    // the run to the finish after "Skip the drive": higher, so more of the road shows
    overview: mobile ? { h: 58, d: 30, ahead: 14 } : { h: 46, d: 26, ahead: 9 },
  };
  CAM_TILT.value = Math.atan2(CAM.base.h, CAM.base.d);

  /* ---------- the world ---------- */
  const props = buildProps(scene, stops);          // registers aprons first...
  buildRoad(scene);
  buildLand(scene, { mobile });                     // ...so the land is shaped around them
  const avoid = stops.map((s) => { const f = frameAt(s.t); return { x: f.pos.x, z: f.pos.z, r: 18 }; });
  buildTrees(scene, { mobile, avoid });
  // where the camera looks while parked at a stop: between the car and that stop's scenery
  stops.forEach((s) => {
    const at = frameAt(s.t, {}).pos.clone();
    const a = props.anchors[s.id];
    s.focus = a ? at.clone().lerp(a, 0.5) : at;
  });
  // Optional modelled car: <canvas id="world" data-car="/car.glb" data-car-yaw="0">.
  // ?car=/candidate.glb&yaw=-90 previews another model; only same-site .glb paths are accepted.
  const q = new URLSearchParams(location.search);
  const tryCar = q.get('car');
  const preview = tryCar && /^\/[\w\-/.]+\.glb$/.test(tryCar) && !tryCar.includes('..');
  const model = preview ? tryCar : canvas.dataset.car || null;
  const car = buildCar({ model, modelYaw: parseFloat(preview ? q.get('yaw') : canvas.dataset.carYaw) || 0 });
  scene.add(car.group);

  /* ---------- smooth scroll ---------- */
  const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, touchMultiplier: 1.4 });

  /* ---------- scroll -> distance along the road ----------
     Each stop has a "dwell": a stretch of scroll where the car waits at that stop while
     you read. Between stops the car eases off, drives, and eases in. */
  let knots = [];
  let vh = innerHeight;
  // Phones: a card taller than the space under the car is lifted and its stop lengthened by
  // its overflow, so the page scrolls through it. svh (the small viewport) keeps this steady
  // while iOS Safari's toolbar grows and shrinks.
  const svhProbe = mobile ? document.body.appendChild(Object.assign(document.createElement('div'), { ariaHidden: 'true' })) : null;
  if (svhProbe) svhProbe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100svh;visibility:hidden;pointer-events:none';
  // position from the top of the document (offsetTop is relative to <main>, which is positioned)
  const docTop = (el) => el.getBoundingClientRect().top + scrollY;
  function fitPhoneCards() {
    const svh = svhProbe.offsetHeight || innerHeight;
    stops.forEach((s, i) => {
      const stick = (i === 0 ? 0.38 : 0.42) * svh;           // mirrors road.css (38svh / 42svh)
      const extra = Math.max(0, Math.round(s.card.offsetHeight - (svh - stick - 12)));
      s.stick = stick;
      // the hero card starts at its line on load, then scrolls up natively as you read
      if (i === 0) {
        const pad = `${Math.max(0, Math.round(stick - docTop(s.el)))}px`;
        if (s.el.style.paddingTop !== pad) s.el.style.paddingTop = pad;
      }
      if (s.extra === extra && s.svh === svh) return;
      s.extra = extra; s.svh = svh;
      s.card.style.top = `${Math.round(stick - extra)}px`;
      s.el.style.minHeight = extra ? `calc(${i === stops.length - 1 ? 150 : 200}vh + ${extra}px)` : '';
    });
  }
  // A tall card is never moved by script (that lags a frame behind native scrolling and
  // wobbles): it rises with the page, the car parks as its top passes the usual line, and it
  // carries on rising until its sticky top holds it fully on screen.
  let lastW = 0, lastH = 0, needRender = true, signRect = null;
  const topBar = document.querySelector('.top');
  function measure() {
    document.documentElement.style.setProperty('--top-h', `${topBar?.offsetHeight || 0}px`);
    if (mode === 'overview') { sizeCanvas(); return; }
    // phones: the small viewport, so the address bar showing or hiding moves nothing
    vh = mobile ? (svhProbe.offsetHeight || innerHeight) : innerHeight;
    if (mobile) fitPhoneCards();
    if (skipLink) signRect = skipLink.getBoundingClientRect();
    const maxS = document.documentElement.scrollHeight - vh;
    knots = stops.map((s, i) => {
      const top = s.el.offsetTop, h = s.el.offsetHeight;
      const ex = s.extra || 0;
      const mid = top + (h - ex) * 0.5 - vh * 0.55;
      // the car stays parked (and the card fully shown) for the extra scroll a tall card needs
      let a = mid - vh * 0.28, b = mid + vh * 0.28 + ex;
      if (ex && i > 0) { a = docTop(s.el) - s.stick; b = a + vh * 0.56 + ex; }
      if (i === 0) { a = -1; b = Math.max(vh * 0.12, mid - vh * 0.2) + ex; }
      if (i === stops.length - 1) { a = Math.min(a, maxS - vh * 0.6); b = Infinity; }
      // a tall phone card is best met on arrival, top edge showing, not mid-read
      const land = ex ? a + vh * 0.06 : mid;
      return { a, b, t: s.t, top, h, mid: clamp(i === 0 ? 0 : land, 0, maxS) };
    });
    sizeCanvas();
  }
  // resize the drawing buffer only when the canvas really changed size (it is sized to the
  // large viewport, so on iPhone the address bar coming and going does not reallocate it)
  function sizeCanvas() {
    const w = canvas.clientWidth, hgt = canvas.clientHeight;
    if (w && hgt && (w !== lastW || hgt !== lastH)) {
      lastW = w; lastH = hgt;
      renderer.setSize(w, hgt, false);
      setInkResolution(w, hgt, pr);
      cam.aspect = w / hgt;
      cam.updateProjectionMatrix();
    }
    needRender = true;
  }
  let measuring = false;
  const remeasure = () => { if (!measuring) { measuring = true; requestAnimationFrame(() => { measuring = false; measure(); }); } };
  function tAt(s) {
    for (let i = 0; i < knots.length; i++) {
      const k = knots[i];
      if (s <= k.b) {
        if (s >= k.a || i === 0) return k.t;
        const p = knots[i - 1];
        return THREE.MathUtils.lerp(p.t, k.t, ease(clamp((s - p.b) / (k.a - p.b), 0, 1)));
      }
    }
    return 1;
  }
  function visAt(s, i) {
    const k = knots[i];
    const lo = k.a - vh * 0.1, hi = k.b + vh * 0.1;
    const out = s < lo ? lo - s : s > hi ? s - hi : 0;
    return 1 - smooth(0, vh * 0.42, out);
  }

  /* ---------- keyboard, route map and links drive the car too ---------- */
  const go = (i) => { if (mode === 'drive') lenis.scrollTo(knots[i].mid + (i === 0 ? 0 : vh * 0.02), { duration: 1.6 }); };
  routeLinks.forEach((a, i) => a.addEventListener('click', (e) => { e.preventDefault(); go(i); }));
  const skipLink = document.querySelector('.skip-drive');
  const takeBtn = document.querySelector('.take-drive');
  skipLink?.addEventListener('click', (e) => { e.preventDefault(); skip(); });
  takeBtn?.addEventListener('click', () => toDrive());
  stops.forEach((s, i) => s.el.addEventListener('focusin', () => { if (mode === 'drive' && !s.on) go(i); }));
  if (location.hash === '#instrument') requestAnimationFrame(() => go(stops.findIndex((s) => s.id === 'rev')));

  /* ---------- REV: the painted dial and the car answer the real control ---------- */
  let revHeld = false, rpm = 0;
  const revBtn = document.getElementById('instrument-rev');
  if (revBtn) {
    revBtn.addEventListener('pointerdown', () => { revHeld = true; });
    addEventListener('pointerup', () => { revHeld = false; });
    revBtn.addEventListener('pointercancel', () => { revHeld = false; });
    revBtn.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') revHeld = true; });
    revBtn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') revHeld = false; });
    revBtn.addEventListener('blur', () => { revHeld = false; });
  }

  /* ---------- the record's odometer counts up as you drive to it ---------- */
  const odo = [...document.querySelectorAll('#odo i')];
  const recordT = stops.find((s) => s.id === 'record')?.t || 0.17;
  let lastMiles = -1;
  function setOdo(miles) {
    if (miles === lastMiles || !odo.length) return;
    lastMiles = miles;
    String(miles).padStart(6, '0').split('').forEach((d, i) => { if (odo[i].textContent !== d) odo[i].textContent = d; });
  }

  /* ---------- loop ---------- */
  const hint = document.querySelector('.scroll-hint');
  const f = {};
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmp = new THREE.Vector3();
  let carT = 0, lastYaw = null, lean = 0, beam = 0.25, ignited = false, first = true;
  const clock = new THREE.Clock();

  // ?perf=1: a small readout (frame rate, slow frames, draw calls, resolution) for testing on devices
  const hud = new URLSearchParams(location.search).get('perf') === '1' ? makeHud(renderer) : null;
  if (hud) window.__drive = { renderer, scene };

  measure();
  addEventListener('resize', remeasure);
  new ResizeObserver(remeasure).observe(document.body);

  // Upload every texture and buffer and compile every shader now, behind the ignition screen,
  // so the first drive past each stop does not stutter.
  {
    // sharper painted text at grazing angles: the GPU's best anisotropic filtering on every texture
    const aniso = renderer.capabilities.getMaxAnisotropy();
    scene.traverse((o) => { const m = o.material; if (m && m.map) { m.map.anisotropy = aniso; m.map.needsUpdate = true; } });
    const culled = [];
    scene.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    renderer.compile(scene, cam);
    renderer.render(scene, cam);
    culled.forEach((o) => { o.frustumCulled = true; });
  }

  // Quality governor. It judges frames against the display's own pace, learned as it goes (60 Hz,
  // 120 Hz, or a 30 fps power-saving cap such as iPhone Low Power Mode or Chrome's Energy Saver).
  // Windows are about a second of continuous drawing; brief bursts (a card arriving, a page loading)
  // never decide anything on their own.
  // - Three slow windows in a row (median frame well behind that pace, under ~50 fps): one step down.
  // - Frames arriving steadily at exactly half pace (twice running) look the same whether the GPU is
  //   struggling or the browser has capped the frame rate, so it tests: one step down for two windows. If that
  //   restores full pace, the GPU was the limit and the lower step stays; if not, it was a cap, so
  //   full quality comes back and the cap becomes the pace to judge against.
  // - Four quick windows in a row (and not just after a step down): one step up, to the screen's density.
  const gov = { d: [], pace: 1000 / 60, slow: 0, half: 0, quick: 0, upAfter: 0, probe: null, since: 0 };
  const setPR = (v) => { if (v === pr) return; pr = v; renderer.setPixelRatio(pr); renderer.setSize(lastW, lastH, false); setInkResolution(lastW, lastH, pr); needRender = true; };
  function govern(delta, now) {
    if (!gov.since) gov.since = now + 4000;                    // let the start settle first
    if (pinPR > 0 || now < gov.since || delta > 600) return;    // pinned; settling; real pauses (tab switch)
    gov.d.push(delta);
    if (gov.d.length < 60 && !(gov.d.length >= 20 && gov.d.reduce((a, x) => a + x, 0) > 1500)) return;
    const d = gov.d.sort((x, y) => x - y); gov.d = [];
    const at = (q) => d[Math.min(d.length - 1, Math.floor(d.length * q))];
    const med = at(0.5), steady = at(0.75) - at(0.25) < 3;
    if (steady && med < gov.pace * 0.9) gov.pace = med;         // a faster screen than assumed (120 Hz)
    const quick = med <= gov.pace * 1.12;
    const half = steady && Math.abs(med - 2 * gov.pace) < 2.5;
    if (gov.probe) {                                            // testing: GPU limit or frame-rate cap?
      if (++gov.probe.n < 2) return;
      if (!quick) { setPR(gov.probe.from); gov.pace = med; }     // no faster at lower quality: a cap
      else gov.upAfter = now + 12000;                           // faster: the GPU was the limit
      gov.probe = null; gov.slow = gov.quick = 0;
      return;
    }
    if (med > Math.max(gov.pace * 1.35, 20) && pr > minPR) {
      gov.quick = 0;
      if (half) { if (++gov.half >= 2) { gov.probe = { from: pr, n: 0 }; gov.half = gov.slow = 0; setPR(Math.max(minPR, pr - 0.25)); } return; }
      gov.half = 0;
      if (++gov.slow >= 3) { setPR(Math.max(minPR, pr - 0.25)); gov.slow = 0; gov.upAfter = now + 12000; }
      return;
    }
    gov.slow = gov.half = 0;
    if (quick && pr < maxPR && now > gov.upAfter) { if (++gov.quick >= 4) { setPR(Math.min(maxPR, pr + 0.25)); gov.quick = 0; } }
    else if (!quick) gov.quick = 0;
  }
  const film = document.getElementById('film');
  let lastS = -1, lastFrame = 0, drewLast = false, revAt = -1e9, lastModel = null, currentStop = 0, signRun = -1, signTucked = false, signScroll = 0;

  // Coming from the whole-page view: open the road at the section that was being read.
  if (startAt != null && knots[startAt]) {
    lenis.resize();
    lenis.scrollTo(knots[startAt].mid + (startAt ? vh * 0.02 : 0), { immediate: true, force: true });
    carT = knots[startAt].t;
    ignited = true;
  }

  /* ---------- Skip the drive: the car finishes the journey, then the whole site opens ----------
     The car drives on to the gate in one smooth run while the camera rises to show the road;
     the route fills in and the life line is painted all the way. After a beat at the finish,
     the page fades to the whole site on one page (/overview.html), at the section that was
     being read, with the road parked behind it. "Take the drive" brings the road back. */
  const veil = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'veil' }));
  veil.setAttribute('aria-hidden', 'true');
  const fade = (on) => new Promise((r) => { veil.classList.toggle('on', on); setTimeout(r, on ? 380 : 0); });
  const run = { t: 0, from: 0, span: 1, lift: 0, tween: null, at: 0 };

  function skip() {
    if (mode === 'skip' && run.tween) { run.tween.progress(1); return; }   // pressed again: to the finish
    if (mode !== 'drive') return;
    mode = 'skip';
    run.at = currentStop;
    run.from = run.t = carT;
    run.span = 1 - carT;
    ignited = true;
    lenis.stop();
    if (run.span < 0.005) { setTimeout(() => toOverview(), 250); return; }
    const duration = clamp(1.4 + 3 * run.span, 1.4, 4.4);   // about 4 s for the whole road
    run.tween = gsap.to(run, { t: 1, duration, ease: 'power2.inOut', onComplete: () => setTimeout(() => toOverview(), 650) });
  }
  // Esc during the run: straight to the finish
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && mode === 'skip' && run.tween) run.tween.progress(1); });

  // Once the visitor switches views, this page places the scroll itself on Back and Forward, so the
  // browser must not restore its own remembered position first (the drive would follow it during the fade).
  const ownScroll = () => { try { history.scrollRestoration = 'manual'; } catch (e) { /* older browsers */ } };

  async function toOverview({ push = true, at = run.at } = {}) {
    if (mode === 'overview') return;
    ownScroll();
    await fade(true);
    run.tween?.kill(); run.tween = null;
    mode = 'overview';
    lenis.stop();
    const root = document.documentElement;
    root.classList.remove('drive');
    root.classList.add('still-mode', 'after-drive');
    // hand the cards back to the plain page layout
    stops.forEach((st) => {
      st.el.style.minHeight = ''; st.el.style.paddingTop = '';
      Object.assign(st.card.style, { top: '', opacity: '', transform: '' });
      st.card.classList.remove('on', 'live');
      const kids = st.card.querySelectorAll(':scope > *');
      gsap.killTweensOf(kids);
      gsap.set(kids, { clearProps: 'transform,opacity' });
      st.on = false; st.live = false; st.dirty = true; st.extra = undefined; st.svh = undefined;
    });
    if (push) history.pushState({ datum: 'overview' }, '', `/overview.html${at ? `#${stops[at].el.id}` : ''}`);
    takeBtn.hidden = false;
    lenis.start();
    lenis.resize();
    const y = at ? stops[at].el.getBoundingClientRect().top + scrollY - (topBar?.offsetHeight || 0) - 16 : 0;
    lenis.scrollTo(Math.max(0, y), { immediate: true, force: true });
    document.getElementById('main')?.focus({ preventScroll: true });
    needRender = true;
    await fade(false);
  }

  async function toDrive({ push = true } = {}) {
    if (mode !== 'overview') return;
    ownScroll();
    const at = sectionInView();
    await fade(true);
    takeBtn.hidden = true;
    const root = document.documentElement;
    root.classList.remove('still-mode', 'after-drive');
    root.classList.add('drive');
    mode = 'drive';
    if (push) history.pushState({ datum: 'drive' }, '', '/');
    measure();
    lenis.resize();
    lenis.scrollTo(knots[at].mid + (at ? vh * 0.02 : 0), { immediate: true, force: true });
    carT = knots[at].t; lastYaw = null; first = true; needRender = true;
    await fade(false);
  }

  // Back and Forward move between the road and the whole-page view
  addEventListener('popstate', () => {
    if (isOverviewPath() && mode === 'drive') toOverview({ push: false, at: currentStop });
    else if (!isOverviewPath() && mode === 'overview') toDrive({ push: false });
  });

  function frame(time) {
    lenis.raf(time);
    const dt = Math.min(clock.getDelta(), 0.05);
    const s = lenis.scroll ?? scrollY;

    if (mode === 'overview') {                 // the road waits behind the page, parked at the gate
      if (needRender) { renderer.render(scene, cam); needRender = false; }
      if (hud) hud.tick(time, false);
      requestAnimationFrame(frame);
      return;
    }

    // car: follow the target distance with a little momentum
    const skipping = mode === 'skip';
    const target = skipping ? run.t : tAt(s);
    if (skipping) {
      carT = run.t;                            // the run is already eased: follow it exactly
      const prog = clamp((run.t - run.from) / Math.max(run.span, 1e-6), 0, 1);
      run.lift = Math.sin(Math.PI * prog) * Math.min(1, run.span * 2.5);
    } else {
      carT += (target - carT) * damp(3.2, dt);
      if (Math.abs(target - carT) < 1e-5) carT = target;
    }
    frameAt(carT, f);
    car.group.position.copy(f.pos);
    const yaw = Math.atan2(f.flat.x, f.flat.z);
    car.group.rotation.y = yaw;
    if (lastYaw !== null) {
      let dy = yaw - lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      lean += ((clamp(-dy / Math.max(dt, 1e-3) * 0.08, -0.09, 0.09)) - lean) * damp(5, dt);
    }
    lastYaw = yaw;

    if (!ignited && s > 4) ignited = true;
    rpm += ((revHeld ? 1 : 0) - rpm) * Math.min(1, dt * (revHeld ? 9 : 4.5));
    const beamTo = (ignited ? 1 : 0.25) + rpm * 0.25;
    beam += (beamTo - beam) * damp(3, dt);
    if (rpm > 0.15) revAt = time;                            // exhaust puffs live on for a moment
    car.update(dt, { distance: carT * LENGTH, lean, beam, rpm, time: time / 1000 });

    if (props.dial) props.dial.pivot.rotation.y = props.dial.a0 - rpm * 0.906 * props.dial.sweep - Math.PI / 2;

    shared.uCarPos.value.copy(f.pos);
    shared.uCarDir.value.copy(f.flat);
    shared.uBeam.value = beam;
    lifeLine.uProgress.value = carT;

    // cards: fade and lift in at their stop (opacity and transform only: compositor work)
    let here = 0, best = -1;
    stops.forEach((st, i) => {
      const v = skipping ? Math.max(0, st.vis - dt * 4) : visAt(s, i);   // the run: cards step aside
      if (st.dirty || Math.abs(v - st.vis) > 0.001 || (v === 0 && st.vis !== 0)) {
        st.vis = v; st.dirty = false;
        const live = v > 0;
        if (live !== st.live) { st.live = live; st.card.classList.toggle('live', live); }  // own layer only while shown
        st.card.style.opacity = v.toFixed(3);
        st.card.style.transform = `translate3d(0,${((1 - v) * 28).toFixed(1)}px,0)`;
      }
      // the contents follow in a soft cascade; it starts as the card arrives and, once played,
      // only replays after the card has fully gone, so scrolling to and fro never flickers
      const on = st.on ? v > 0.02 : v > 0.45;
      if (on !== st.on) {
        st.on = on;
        st.card.classList.toggle('on', on);
        if (on) gsap.fromTo(st.card.querySelectorAll(':scope > *'), { y: 12, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.8, stagger: 0.05, ease: 'power3.out', overwrite: true, force3D: true, clearProps: 'transform,opacity' });
      }
      if (v > best) { best = v; here = i; }
    });
    if (skipping) here = stops.reduce((h, st, i) => (st.t <= carT + 0.002 ? i : h), 0);  // the stop just passed
    else currentStop = here;
    if (skipLink) {
      // the sign's little road shows the distance driven, and fills to the gate during the run
      skipLink.classList.toggle('running', skipping);
      skipLink.classList.toggle('at-end', !skipping && here === stops.length - 1);
      if (Math.abs(carT - signRun) > 0.002) { signRun = carT; skipLink.style.setProperty('--run', carT.toFixed(3)); }
      // step aside whenever a card being read is under the sign (any screen), so it never covers
      // the content: checked each frame from where the visible cards actually are, with a margin
      // that grows with scrolling speed so a rising card never reaches it first
      if (signRect) {
        const lead = 10 + Math.min(160, Math.abs(scrollY - signScroll) * 3);
        signScroll = scrollY;
        let tuck = false, under = null;
        if (!skipping) for (const st of stops) {
          if (st.vis < 0.05) continue;
          const r = st.card.getBoundingClientRect();
          if (r.left < signRect.right + 10 && r.right > signRect.left - 10 && r.top < signRect.bottom + lead && r.bottom > signRect.top - lead) { tuck = true; under = st; break; }
        }
        if (tuck !== signTucked) { signTucked = tuck; skipLink.classList.toggle('tucked', tuck); }
        // desktop: once hidden, move to the bottom corner of the half the card leaves free
        // (the camera keeps the scene there), and come back there; it never jumps while visible
        if (tuck && under && !mobile) {
          const right = under.screen === -1;
          if (right !== skipLink.classList.contains('on-right')) { skipLink.classList.toggle('on-right', right); signRect = skipLink.getBoundingClientRect(); }
        }
      }
      // phones: the label shows at the start, where the choice is made, then folds to the drawing
      if (mobile) {
        const compact = carT > 0.02 || skipping;
        if (compact !== skipLink.classList.contains('compact')) {
          skipLink.classList.toggle('compact', compact);
          setTimeout(() => { if (skipLink) signRect = skipLink.getBoundingClientRect(); }, 420);
        }
      }
    }
    routeLinks.forEach((a, i) => {
      a.classList.toggle('here', i === here);
      a.classList.toggle('done', i !== here && stops[i].t <= carT + 0.002);
    });
    if (hint) hint.classList.toggle('gone', s > 40 || skipping);
    setOdo(Math.round(64210 * ease(clamp(carT / recordT, 0, 1))));

    // camera: a world-aligned chase from above; the road ahead runs down the screen
    let p = { ...CAM.base };
    for (const st of stops) {
      if (!st.cam) continue;
      const w = 1 - smooth(0, 0.07, Math.abs(carT - st.t));
      if (w <= 0) continue;
      const c = CAM[st.cam];
      for (const k of ['h', 'd', 'ahead']) p[k] = THREE.MathUtils.lerp(p[k], c[k], w);
    }
    const lift = skipping ? run.lift : 0;
    if (lift > 0) for (const k of ['h', 'd', 'ahead']) p[k] = THREE.MathUtils.lerp(p[k], CAM.overview[k], lift);
    const L0 = Math.hypot(p.h, p.d);
    const groundW = 2 * L0 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect;
    let lx = f.pos.x, lz = f.pos.z + p.ahead;
    for (const st of stops) {
      const w = ease(1 - smooth(0, 0.045, Math.abs(carT - st.t)));
      if (w <= 0) continue;
      lx += (st.focus.x - f.pos.x) * w * (1 - lift);
      lz += (st.focus.z - f.pos.z) * w * 0.6 * (1 - lift);
    }
    // keep the scene in the half of the screen the card leaves free
    const card = stops[here];
    const cv = Math.max(0, card.vis);
    if (mobile) lz += 5 * cv;
    else lx += card.screen * groundW * 0.2 * cv;
    tmp.set(lx, f.pos.y, lz);
    if (first) { camLook.copy(tmp); }
    const camMoving = camLook.distanceToSquared(tmp) > 4e-6;
    const follow = damp(skipping ? 8 : 3.5, dt);              // tighter during the skip run
    camLook.lerp(tmp, follow);
    // the view may trail, but never so far that the car leaves the screen (long jumps, the run)
    const maxLook = 0.22 * L0;
    if (camLook.distanceTo(tmp) > maxLook) camLook.sub(tmp).setLength(maxLook).add(tmp);
    const want = tmp.set(camLook.x, camLook.y + p.h, camLook.z + p.d);
    const camAway = camPos.distanceToSquared(want) > 4e-6;
    if (first) camPos.copy(want); else camPos.lerp(want, follow);
    // ...and the camera never falls so far behind that it swings over the point it looks at
    const maxLag = 0.3 * Math.hypot(p.h, p.d);
    if (camPos.distanceTo(want) > maxLag) camPos.sub(want).setLength(maxLag).add(want);
    cam.position.copy(camPos);
    cam.lookAt(camLook);
    const L = Math.hypot(p.h, p.d);
    scene.fog.near = shared.uFogNear.value = L + 14;
    scene.fog.far = shared.uFogFar.value = L + 62;
    shared.uTime.value = time / 1000;

    // Draw only when something on screen changed. A parked car with nothing moving costs no GPU
    // time, which also keeps phones cool (a hot phone slows itself down).
    if (car.group.userData.model !== lastModel) { lastModel = car.group.userData.model; needRender = true; }
    const scrolled = Math.abs(s - lastS) > 0.05; lastS = s;
    const busy = first || needRender || skipping || scrolled || camMoving || camAway || Math.abs(target - carT) > 1e-6 || revHeld
      || rpm > 0.002 || time - revAt < 1400 || Math.abs(beamTo - beam) > 0.003 || Math.abs(lean) > 0.0005;
    const draw = busy && !(film && !film.hidden);              // the film covers the road while it plays
    if (draw) {
      renderer.render(scene, cam);
      if (drewLast) govern(time - lastFrame, time);
      needRender = false;
    }
    drewLast = draw; lastFrame = time;
    if (hud) hud.tick(time, draw);
    if (first) {
      first = false;
      ignition?.classList.add('done');
      setTimeout(() => ignition?.remove(), 900);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // pause the smooth scroller while the film plays, so Esc and keys stay with the film
  if (film) new MutationObserver(() => (film.hidden ? lenis.start() : lenis.stop())).observe(film, { attributes: true, attributeFilter: ['hidden'] });
}

/* ?perf=1 readout: average frame rate, share of slow frames (> 20 ms), draw calls,
   triangles and the render resolution. For checking on real phones; never shown otherwise. */
function makeHud(renderer) {
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:fixed;left:8px;top:8px;z-index:200;font:11px/1.35 ui-monospace,monospace;color:#E9E3D3;background:rgba(0,0,0,.72);padding:6px 8px;border-radius:4px;pointer-events:none;white-space:pre';
  document.body.appendChild(el);
  let last = 0, frames = 0, slow = 0, since = 0, drawn = 0;
  const api = {
    stats: null,
    tick(now, draw) {
      if (draw) drawn++;
      if (last) { frames++; if (now - last > 20) slow++; }
      last = now;
      if (!since) since = now;
      if (now - since < 500) return;
      const i = renderer.info.render;
      api.stats = { fps: Math.round((frames * 1000) / (now - since)), drawn: Math.round((drawn * 1000) / (now - since)), slowPct: Math.round((slow / Math.max(1, frames)) * 100),
        calls: i.calls, tris: i.triangles, lines: i.lines, px: renderer.getPixelRatio(),
        size: `${renderer.domElement.width}x${renderer.domElement.height}` };
      el.textContent = `${api.stats.fps} fps  drawn ${api.stats.drawn}/s  slow ${api.stats.slowPct}%\n${i.calls} draws  ${(i.triangles / 1000).toFixed(0)}k tris  ${(i.lines / 1000).toFixed(0)}k lines\n${api.stats.size} @${api.stats.px}`;
      frames = slow = drawn = 0; since = now;
    },
  };
  return api;
}
