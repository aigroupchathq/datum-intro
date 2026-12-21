import * as THREE from 'three';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { frameAt, LENGTH } from './scene/path.js';
import { shared, lifeLine, BG, HAZE, ZENITH, setInkResolution, VIEW } from './scene/ink.js';
import { buildSky } from './scene/sky.js';
import { buildRoad, buildLand, buildTrees, buildWalls } from './scene/land.js';
import { buildProps } from './scene/props.js';
import { buildCar } from './scene/car.js';
import { makePost } from './post.js';
import { nightEnvironment, lendEnvironment, carStudio } from './scene/night-env.js';
import { isOverviewPath, sectionInView, showView } from './view.js';

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const ease = (u) => u * u * (3 - 2 * u);
// frame-rate independent easing toward a target: the same feel at 30, 60 or 120 fps
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

/* The camera, stop by stop (approved 1 Dec 2026; the start since v8: Lights on, chosen 20 Dec 2026). It opens
   low behind the car, looking down the night road; then it follows from behind,
   so the crimson line the car paints runs down the screen towards the words; each stop has its own shot.
   yaw: degrees round from straight behind the car (180 is in front). face: stand beyond the car and
   look over it at the stop's scenery. pitch: degrees above the ground. dist: metres. at: what it looks
   at, from the car (0) to the scenery (1). ahead/lift: metres along the road and up.
   Phones: k places that point in the room above the words (0 top, 1 the words' top edge); free is the
   share of a 390 x 844 screen that room takes, and shorter screens widen the lens to keep the view.
   Desktop: kx/ky place it in the part of the screen beside the words' column. */
const SHOTS = {
  phone: {
    travel: { yaw: 0, pitch: 46, dist: 30, fov: 48, at: 0, ahead: 9, lift: 0.5, k: 0.346, free: 0.917, face: 0 },
    // the start: 2.2 m up and 12 m behind the car, looking 60 m down the road (the Lights on opening).
    // Proof, 21 Dec: closer than the 15 m it was, so the car is about 1.3 times as big on a phone
    garage: { yaw: 0, pitch: 3.81, dist: 72.16, fov: 40, at: 0, ahead: 60, lift: -2.6, cy: 0.5, face: 0 },
    record: { yaw: 4, pitch: 52, dist: 34, fov: 44, at: 0.44, ahead: 0, lift: 0, k: 0.347, free: 0.539, face: 0 },
    junction: { yaw: 0, pitch: 72, dist: 38, fov: 46, at: 0.6, ahead: 0, lift: 0, k: 0.341, free: 0.608, face: 0 },
    roadworks: { yaw: 0, pitch: 62, dist: 41, fov: 46, at: 0, ahead: 10, lift: 0, k: 0.311, free: 0.602, face: 0 },
    layby: { yaw: 0, pitch: 52, dist: 44, fov: 46, at: 0.85, ahead: 0, lift: 0.8, k: 0.382, free: 0.567, face: 0 },
    rev: { yaw: 0, pitch: 64, dist: 40, fov: 46, at: 0.5, ahead: 0, lift: 0, k: 0.3, free: 0.699, face: 0 },
    atelier: { yaw: 25, pitch: 27, dist: 32, fov: 42, at: 0.5, ahead: 0, lift: 2.6, k: 0.413, free: 0.55, face: 1 },
    gate: { yaw: 0, pitch: 21, dist: 26, fov: 44, at: 0, ahead: 5, lift: 2.0, k: 0.44, free: 0.553, face: 0 },
  },
  desk: {
    travel: { yaw: 0, pitch: 38, dist: 30, fov: 36, at: 0, ahead: 10, lift: 0.5, kx: 0.5, ky: 0.5, face: 0 },
    // the start: 2.9 m up and 17 m behind the car, looking 60 m down the road (the Lights on opening)
    garage: { yaw: 0, pitch: 3.94, dist: 77.2, fov: 22, at: 0, ahead: 60, lift: -2.4, cy: 0.5, face: 0 },
    record: { yaw: -30, pitch: 46, dist: 30, fov: 34, at: 0.5, ahead: 0, lift: 0, kx: 0.45, ky: 0.36, face: 0 },
    junction: { yaw: 0, pitch: 66, dist: 40, fov: 36, at: 0.6, ahead: 0, lift: 0, kx: 0.45, ky: 0.48, face: 0 },
    roadworks: { yaw: 0, pitch: 52, dist: 40, fov: 36, at: 0, ahead: 8, lift: 0, kx: 0.5, ky: 0.4, face: 0 },
    layby: { yaw: 0, pitch: 46, dist: 42, fov: 36, at: 0.75, ahead: 0, lift: 0.8, kx: 0.5, ky: 0.5, face: 0 },
    rev: { yaw: 0, pitch: 60, dist: 36, fov: 36, at: 0.55, ahead: 0, lift: 0, kx: 0.44, ky: 0.5, face: 0 },
    atelier: { yaw: 25, pitch: 22, dist: 31, fov: 32, at: 0.5, ahead: 0, lift: 2.2, kx: 0.5, ky: 0.44, face: 1 },
    gate: { yaw: 0, pitch: 15, dist: 25, fov: 34, at: 0, ahead: 5.5, lift: 2.0, kx: 0.5, ky: 0.40, face: 0 },
  },
};
// the run to the finish after "Skip the drive": higher, so more of the road shows
const OVERVIEW = { pitch: 62, dist: 62, fov: 44 };
const SHOT_KEYS = ['pitch', 'dist', 'fov', 'at', 'ahead', 'lift', 'k', 'free', 'kx', 'ky'];
// the start's own night: a long view down the road (fog from 60 to 260 m), as in the opening
const START_FOG = [60, 260];
const D2R = Math.PI / 180;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ramp = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const easeOut = (u) => 1 - Math.pow(1 - u, 3);
/* The opening, Lights on (chosen 20 Dec 2026), as levels from 0 to 1 on its own clock (seconds from the words):
   the tail lights flicker on, then the headlights with two clicks, then the night comes up round the car.
   Its clock waits at OPEN_FROM (just before the tail lights) until the car is in and drawn. */
const OPEN_FROM = 0.6, OPEN_END = 3.0;
function openLevels(t) {
  const tail = t < 0.62 ? 0 : t < 0.66 ? 0.5 : t < 0.7 ? 0.15 : ramp(t, 0.7, 0.86);
  const beam = t < 1.12 ? 0 : t < 1.17 ? 0.75 : t < 1.24 ? 0.12 : 0.12 + 0.88 * easeOut(ramp(t, 1.24, 1.5));
  return { tail, beam, world: easeOut(ramp(t, 1.3, 3.0)) };
}
// the far haze: the drive's own near-black, and the start's night blue (in the shaders' sRGB terms)
const HAZE_DRIVE = new THREE.Vector3(0.018, 0.022, 0.032), HAZE_START = shared.uHaze.value.clone();

/* startAt: a stop index to open the road at (coming from the whole-page view). */
export async function start({ startAt = null } = {}) {
  const mobile = matchMedia('(max-width: 1023px)').matches;   // phones and small tablets: words at the foot of the screen
  const canvas = document.getElementById('world');
  const root = document.documentElement;
  let dead = false;   // set by standDown(): the road gave way to the calm page, and touches nothing more

  // Signs are hand-lettered on canvases, so wait for the site's fonts first.
  try {
    await Promise.race([
      Promise.all(['700 80px Archivo', '600 50px Archivo', '600 52px "IBM Plex Mono"'].map((f) => document.fonts.load(f))),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  } catch (e) { /* draw with fallbacks */ }

  /* ---------- stops, read from the HTML ---------- */
  const stops = [...document.querySelectorAll('.stop')].map((el, i) => ({
    i, el, id: el.id.replace('stop-', ''), t: parseFloat(el.dataset.t),
    screen: el.dataset.side === 'right' ? 1 : -1, cam: el.dataset.cam || null, centre: el.dataset.side === 'centre',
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
  // v8: edges are multisampled (post.js), so 1.5x looks as clean as 2x did, for 44% fewer pixels;
  // a desktop that keeps up comfortably is raised to 2x by the governor, never above
  const maxPR = Math.min(devicePixelRatio, mobile ? 1.5 : 2);
  const minPR = Math.min(maxPR, 1);
  let pr = Math.min(maxPR, 1.5);
  // ?pr=1.5 pins the resolution (testing and comparisons); the governor then stays out of it
  const pinPR = parseFloat(new URLSearchParams(location.search).get('pr'));
  if (pinPR > 0) pr = Math.min(3, pinPR);
  // no multisampling or depth on the page's own canvas: every frame is drawn into post.js's buffers
  // (multisampled there) and reaches the canvas as one flat picture, so both would be wasted work
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pr);
  renderer.setClearColor(ZENITH);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  // cast shadows from the sun, drawn as ink hatching by the land and road shaders
  // Phones and small tablets get a lighter tier: a smaller, simpler shadow map, redrawn only when the view
  // has moved on (the car keeps its soft contact shadow), and thin background ink. Desktop: the full set.
  const LITE = matchMedia('(max-width: 1023px)').matches;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = LITE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;   // v8: drawn once per 12 m of road, not every frame (the moon doesn't move)
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 50, 120);
  const hemi = new THREE.HemisphereLight('#9fb0c8', '#040506', 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#b8c8ff', 0.8);   // moonlight
  sun.position.set(-30, 50, -20);
  const sunDir = sun.position.clone().normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(LITE ? 1024 : 2048, LITE ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 220 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04; sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);
  // the start's moon (Lights on): low and ahead, past the car's far side, so the bodywork has a rim of light
  // against the dark road; it gives way to the drive's own moon, high behind, as the car leaves
  const rim = new THREE.DirectionalLight('#b8c8ff', 0);
  scene.add(rim, rim.target);

  const cam = new THREE.PerspectiveCamera(48, 1, 0.3, 400);
  const post = makePost(renderer, scene, cam, { mobile });
  // reflections for the car's paint and glass: a dim studio, so the bodywork reads as lacquer, not plastic
  scene.environment = nightEnvironment(renderer);
  scene.environmentIntensity = 1;
  const SH = SHOTS[mobile ? 'phone' : 'desk'];

  /* ---------- the world ---------- */
  VIEW.fromBehind = true;                           // painted words read from behind the car
  const props = buildProps(scene, stops);          // registers aprons first...
  buildRoad(scene);
  buildLand(scene, { mobile });                     // ...so the land is shaped around them
  const avoid = stops.map((s) => { const f = frameAt(s.t); return { x: f.pos.x, z: f.pos.z, r: 18 }; });
  buildTrees(scene, { mobile, avoid });
  buildWalls(scene, { mobile, avoid: stops.map((s) => { const f = frameAt(s.t); const a = props.anchors[s.id] || f.pos; return { x: (f.pos.x + a.x) / 2, z: (f.pos.z + a.z) / 2, r: 15 }; }) });
  const sky = buildSky(scene);                      // the night above the hills (seen at the start and the gate)
  {
    const f0 = frameAt(stops[0].t, {});
    rim.target.position.copy(f0.pos);
    rim.position.copy(f0.pos).addScaledVector(f0.flat, 60).addScaledVector(f0.right, -28).add(new THREE.Vector3(0, 32, 0));
  }
  // The pen work (outlines, verges, sketch lines): none at the start, where the night is drawn as night, and
  // drawn in as the car leaves it. Its materials are made see-through once, here, so fading them never
  // needs a new shader mid-drive. (The car's own exhaust puffs are added later and keep their own.)
  // The stops' painted and hanging signs light themselves, so they go with it: at the start they would
  // float in the dark sky far down the road.
  const inkMats = [];
  scene.traverse((o) => {
    const signs = o.isMesh && o.material.isMeshBasicMaterial && o.material.map;
    if (!(o.isLine || o.isLineSegments || o.isLine2 || o.isLineSegments2 || signs)) return;
    for (const m of [].concat(o.material)) if (!inkMats.includes(m)) { inkMats.push(m); m.userData.op0 = m.opacity; m.transparent = true; }
  });
  // The walls and hedges along the verges belong to the drawing as well: with their ink gone they would stand
  // as flat black slabs beside the lit road at the start. They fade with it (made see-through once, the same way).
  const solidMats = [];
  scene.traverse((o) => {
    if (!o.userData.fadesWithInk || solidMats.includes(o.material)) return;
    solidMats.push(o.material); o.material.transparent = true; o.material.forceSinglePass = true;
  });
  let inkK = 1;
  function setInk(k) {
    k = Math.round(k * 200) / 200;
    if (k === inkK) return;
    inkK = k;
    shared.uInk.value = k;
    for (const m of inkMats) { m.opacity = m.userData.op0 * k; m.visible = k > 0; }
    for (const m of solidMats) {
      if (m.visible !== k > 0) renderer.shadowMap.needsUpdate = true;   // their shadows come and go with them
      m.opacity = k; m.visible = k > 0;
    }
  }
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
  // data-car-style="pbr": the model's own lit materials (the drive's car since v8); "ink": drawn like the world
  // phones and small tablets take the lighter build of the same car (index.html preloads the same one)
  const model = preview ? tryCar : (mobile && canvas.dataset.carLite) || canvas.dataset.car || null;
  const style = preview ? (q.get('style') === 'ink' ? 'ink' : 'pbr') : canvas.dataset.carStyle || 'ink';
  // the modelled car carries its own light rig (night-env.js, carStudio): long strips that draw its lines in
  // the lacquer, turning with it; the scene's sky-and-ground light reaches it only in part (fill), so the
  // bodywork is shaped by its reflections. It also draws its own contact shadow, once it is in (renderer)
  const pbr = style === 'pbr';
  const car = buildCar({
    model, style, modelYaw: parseFloat(preview ? q.get('yaw') : canvas.dataset.carYaw) || 0,
    env: pbr ? carStudio(renderer) : scene.environment, envK: parseFloat(canvas.dataset.carEnv) || 1,
    renderer, fill: pbr ? 0.15 : 1, envFollows: pbr,
  });
  lendEnvironment(car.group, scene.environment);
  scene.add(car.group);
  // the tail lights' glow on the road behind the car (strongest in the dark of the opening)
  const tailGlow = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(128, 0, 4, 128, 0, 128);
    grd.addColorStop(0, 'rgba(255,40,60,.55)'); grd.addColorStop(0.5, 'rgba(255,30,50,.16)'); grd.addColorStop(1, 'rgba(255,30,50,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6), new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    m.rotation.x = -Math.PI / 2; m.position.set(0, 0.05, -3.5); m.renderOrder = 3;
    car.group.add(m);
    return m;
  })();
  // the car's reflections come up with the night: before the lights, the car is only its lamps
  const carMats = [];
  let carEnvK = 1;
  car.ready.then(() => car.group.traverse((o) => {
    for (const m of [].concat(o.material || [])) if (m.envMap && !carMats.includes(m)) { m.userData.env0 = m.envMapIntensity; carMats.push(m); }
    carEnvK = -1;
  }));
  function setCarEnv(k) {
    k = Math.round(k * 200) / 200;
    if (k === carEnvK) return;
    carEnvK = k;
    for (const m of carMats) m.envMapIntensity = m.userData.env0 * (0.03 + 0.97 * k);
  }
  // shadows: solid things cast them; the land, road and aprons receive them
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.isMeshLambertMaterial && !o.material.transparent) o.castShadow = true;
    if (o.material.isShaderMaterial && o.material.lights) o.receiveShadow = true;
  });
  // upright signs turn to face the camera; the keeper-change mark fills in at the gate
  car.group.traverse((o) => { o.castShadow = false; });   // the shadow map holds still scenery only; the car has its own soft contact shadow
  // upright signs turn to face the camera; their parents never move, so their rotation is worked out once
  const upright = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (o.userData.upright) { upright.push(o); o.userData.pInv = o.parent.getWorldQuaternion(new THREE.Quaternion()).invert(); } });
  if (props.keeperMark) props.keeperMark.scale.setScalar(0.001);
  // no centre dashes through the painted roadworks words
  const works = stops.find((s) => s.id === 'roadworks');
  scene.traverse((o) => { if (o.material?.uniforms?.uQuiet && works) o.material.uniforms.uQuiet.value.set(works.t + 0.004, works.t + 0.048); });
  // the shot each stop blends in over, without touching its neighbours
  stops.forEach((s, i) => {
    const gaps = [stops[i - 1], stops[i + 1]].filter(Boolean).map((n) => Math.abs(n.t - s.t));
    s.reach = Math.min(0.08, 0.5 * Math.min(...gaps));
  });
  const sideL = document.querySelector('.rd-side.l'), sideR = document.querySelector('.rd-side.r');
  const thread = document.querySelector('.rd-thread path'), threadSvg = document.querySelector('.rd-thread');
  const appImg = document.querySelector('#stop-record .rd-app img');

  /* ---------- smooth scroll ---------- */
  // v8: native scrolling. The page moves exactly with the wheel, trackpad or finger (smoothing it added a
  // delay people read as lag); the car eases after it on its own. Lenis stays for the timed runs (route, skip).
  const lenis = new Lenis({ smoothWheel: false, syncTouch: false });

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
    const minTop = Math.round(svh * 0.3);                    // at least this much of the scene stays in view
    stops.forEach((s, i) => {
      if (s.centre) { fitOpening(s); return; }
      const h = s.card.offsetHeight;
      const stick = Math.max(minTop, svh - h);               // the words rest on the bottom edge
      const extra = Math.max(0, Math.round(h - (svh - stick)));
      s.stick = stick; s.wordsTop = stick - extra + 96 - 14;  // where the words (not the fade) begin
      if (s.wt == null || s.svh !== svh) s.wt = s.wordsTop;     // the camera eases to it (below); a new screen size snaps
      // the opening's words start at their line on load, then scroll up natively as you read
      if (i === 0) {
        const pad = `${Math.max(0, Math.round(stick - docTop(s.el)))}px`;
        if (s.el.style.paddingTop !== pad) s.el.style.paddingTop = pad;
      }
      if (s.extra === extra && s.svh === svh && s.h === h) return;
      s.extra = extra; s.svh = svh; s.h = h;
      s.card.style.top = `${Math.round(stick - extra)}px`;
      s.el.style.minHeight = extra ? `calc(${i === stops.length - 1 ? 110 : 150}vh + ${extra}px)` : '';   // road.css: a stop's height on phones
    });
  }
  // the opening (Lights on): the title at the top and the way on at the foot, laid out by road.css; the car
  // keeps to the room between them, measured here as it sits on the first screen
  function fitOpening(s) {
    // the start is the top of the page, so where they sit in the page is where they sit on the first screen
    // (since 21 Dec 2026 the start has no words of its own: the exhibit above it holds them, so the car may use
    // the whole screen below the header)
    const title = s.card.querySelector('.rd-hero'), foot = s.card.querySelector('.rd-line');
    s.roomTop = title ? title.getBoundingClientRect().bottom + scrollY : null;
    s.roomBottom = foot ? foot.getBoundingClientRect().top + scrollY : null;
    s.colL = null; s.wt = null; s.extra = 0;
  }
  // desktop: each stop's words sit in their column, centred in the height below the route
  function fitDeskCards() {
    const topMin = (topBar?.offsetHeight || 64) + 70;
    stops.forEach((s) => {
      if (s.centre) { fitOpening(s); return; }
      const h = s.card.offsetHeight;
      s.card.style.top = `${Math.round(Math.max(topMin, (innerHeight - h) / 2 + 20))}px`;
      const r = s.card.getBoundingClientRect();
      s.colL = r.left; s.colR = r.right; s.left = s.screen === -1;
    });
  }
  // A tall card is never moved by script (that lags a frame behind native scrolling and
  // wobbles): it rises with the page, the car parks as its top passes the usual line, and it
  // carries on rising until its sticky top holds it fully on screen.
  let lastW = 0, lastH = 0, needRender = true, signRect = null;
  const topBar = document.querySelector('.top');
  // The header's lower edge on screen. The route and the skip sign hang from it (--top-h),
  // and the camera frames the scene below it. Phones held upright and desktops: the header stays at the
  // top, so this is its height. A phone on its side: the header scrolls away (held, it would take a third
  // of the height) and they rise with it to the top edge; the loop follows it.
  const headBottom = () => (topBar ? Math.max(0, Math.round(topBar.getBoundingClientRect().bottom)) : 0);
  let headB = 0;
  const setHead = (b) => { headB = b; document.documentElement.style.setProperty('--top-h', `${b}px`); };
  // the exhibit (the first screen, pictures): where it ends in the page. While it still fills the screen the
  // road behind it is not drawn, and the skip sign waits ('ex-on') until most of it has gone.
  const exEl = document.querySelector('.ex');
  let exBottom = 0, exOn = null;
  function measure() {
    if (dead) return;
    setHead(headBottom());
    exBottom = exEl ? exEl.getBoundingClientRect().bottom + scrollY : 0;
    if (mode === 'overview') { sizeCanvas(); return; }
    // phones: the small viewport, so the address bar showing or hiding moves nothing
    vh = mobile ? (svhProbe.offsetHeight || innerHeight) : innerHeight;
    if (mobile) fitPhoneCards(); else fitDeskCards();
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
      post.setSize(w, hgt, renderer.getPixelRatio());
      setInkResolution(w, hgt, pr);
      threadSvg?.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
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
    // fully there for the whole stop and a margin either side, then a short, decisive exit:
    // words are never left half-faded while someone is reading them
    const lo = k.a - vh * 0.22, hi = k.b + vh * 0.22;
    const out = s < lo ? lo - s : s > hi ? s - hi : 0;
    return 1 - smooth(0, vh * 0.16, out);
  }

  /* ---------- keyboard, route map and links drive the car too ---------- */
  const go = (i) => { if (mode === 'drive') lenis.scrollTo(knots[i].mid + (i === 0 ? 0 : vh * 0.02), { duration: 1.6 }); };
  routeLinks.forEach((a, i) => a.addEventListener('click', (e) => { e.preventDefault(); go(i); }));
  const skipLink = document.querySelector('.skip-drive');
  const takeBtn = document.querySelector('.take-drive');
  skipLink?.addEventListener('click', (e) => { e.preventDefault(); skip(); });
  takeBtn?.addEventListener('click', () => toDrive());
  // the exhibit's way on: the car sets off and drives to the first stop
  document.querySelector('.ex-cue')?.addEventListener('click', (e) => { if (mode !== 'drive' || !knots[1]) return; e.preventDefault(); go(1); });
  // focus inside a stop's words drives the car there, even if the browser's own focus scroll already
  // brought the words into view before the car arrived
  stops.forEach((s, i) => s.el.addEventListener('focusin', () => { if (mode === 'drive' && Math.abs(carT - s.t) > 0.002) go(i); }));
  // an old link to the rev counter (#instrument) opens at its stop while the page has one
  const revStop = stops.findIndex((s) => s.id === 'rev');
  if (location.hash === '#instrument' && revStop >= 0) requestAnimationFrame(() => go(revStop));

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
  const fAhead = {}, fLine = {}, pq = new THREE.Quaternion(), carBox = new THREE.Box3();
  let lastCamT = -1;
  // where the car's body is on screen, as a rectangle (for the framing guard and the checks)
  let carBoxFor = null, shadowKey = null;
  function carRect() {
    // the body's box in the car's own space, measured once (and again if a modelled car replaces it)
    if (carBoxFor !== (car.group.userData.model || 'coded')) {
      const p0 = car.group.position.clone(), r0 = car.group.rotation.y;
      car.group.position.set(0, 0, 0); car.group.rotation.y = 0; car.group.updateMatrixWorld(true);
      carBox.setFromObject(car.group.children[0]);
      car.group.position.copy(p0); car.group.rotation.y = r0;
      carBoxFor = car.group.userData.model || 'coded';
    }
    car.group.updateMatrixWorld(false);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const x of [carBox.min.x, carBox.max.x]) for (const y of [carBox.min.y, carBox.max.y]) for (const z of [carBox.min.z, carBox.max.z]) {
      tmp.set(x, y, z).applyMatrix4(car.group.matrixWorld).project(cam);
      const sx = (tmp.x * 0.5 + 0.5) * lastW, sy = (-tmp.y * 0.5 + 0.5) * lastH;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    return { x0, x1, y0, y1 };
  }
  let carT = 0, lastYaw = null, lean = 0, beam = 0.25, ignited = false, first = true;
  const clock = new THREE.Clock();

  /* ---------- the opening (Lights on) ----------
     index.html shows the words at once, on black, and marks a fresh visit to the top of the road 'opening'.
     Here the car's lights come on behind them and the night comes up; the way on and the header follow
     (op-foot, op-head: road.css fades them in). Anything the visitor does, a scroll, a tap or a key,
     hurries it along six times faster, so nobody waits for it. */
  const opening = { on: root.classList.contains('opening') && startAt == null, t: 0, ff: 1, started: false, foot: false, head: false };
  if (!opening.on) root.classList.remove('opening');
  function endOpening() {
    opening.on = false;
    ignited = true;
    root.classList.remove('opening', 'op-foot', 'op-head');   // 'words' stays: the title's rise plays to its end
  }
  let lastWS = 1, atStart = null, routeOp = -1;
  const routeEl = document.querySelector('.route');

  // ?perf=1: a small readout (frame rate, slow frames, draw calls, resolution) for testing on devices
  const hud = new URLSearchParams(location.search).get('perf') === '1' ? makeHud(renderer) : null;
  if (hud) window.__drive = { renderer, scene, carRect: () => carRect(), carT: () => carT, opening: () => ({ on: opening.on, t: +opening.t.toFixed(3) }), knots: () => knots.map((k) => ({ a: Math.round(k.a), b: Math.round(k.b), mid: Math.round(k.mid), t: k.t })), scroll: () => lenis.scroll };
  // ?perf=1: time n whole frames (scene, shadows, post) at the current view, waiting for the GPU each time
  if (hud) window.__drive.bench = (n = 8) => {
    const gl = renderer.getContext(), px = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = performance.now();
    for (let k = 0; k < n; k++) { post.render(performance.now()); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    const ms = (performance.now() - t0) / n;
    renderer.info.autoReset = false; renderer.info.reset(); post.render(performance.now()); renderer.info.autoReset = true;
    const i = renderer.info.render;
    return { ms: +ms.toFixed(1), calls: i.calls, tris: i.triangles, lines: i.lines, px: renderer.getPixelRatio(), size: `${renderer.domElement.width}x${renderer.domElement.height}` };
  };

  measure();
  addEventListener('resize', remeasure);
  // the page, and each card: a card that grows (Details opened, a late font) is fitted again
  const sizes = new ResizeObserver(remeasure);
  sizes.observe(document.body);
  stops.forEach((s) => sizes.observe(s.card));

  // Details opened or closed at a stop: fit the card again at once (on phones it rises by what it grew,
  // so the opened text shows above the bottom edge instead of below it), and keep the reader parked.
  // A card that no longer fits lengthens its stop, and the place being read must stay inside that
  // stretch, or the car would drive off as the text opened.
  stops.forEach((s, i) => s.card.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => {
    if (mode !== 'drive' || !knots[i]) return;
    const y = scrollY, was = knots[i], parked = y >= was.a && y <= was.b;
    measure();
    lenis.resize();
    if (!parked) return;
    const k = knots[i], end = Math.min(k.b, document.documentElement.scrollHeight - innerHeight);
    const to = clamp(y, k.a + 1, end - 1);
    if (Math.abs(to - y) > 1) lenis.scrollTo(to, { immediate: true, force: true });
  })));

  // v8: the modelled car is the hero, so the first frame waits for it, up to about 6 s after the page
  // opened (the 10 s watchdog stays the backstop). Later than that, the coded coupé drives until it comes.
  if (model) {
    await Promise.race([car.ready, new Promise((r) => setTimeout(r, Math.max(0, 6000 - performance.now())))]);
    if (dead) return;
    if (window.datumDriveGaveUp) { standDown(); return; }
    // a late model: its shaders are compiled off the main thread before it first shows
    if (!car.group.userData.model) car.ready.then((ok) => ok && !dead && renderer.compileAsync?.(car.group, cam, scene)).catch(() => {});
  }

  // Upload every texture and buffer and compile every shader now, while the canvas is still hidden (the words
  // are already up), so the first drive past each stop does not stutter. Compiled in parallel where the
  // browser can (KHR_parallel_shader_compile), so the page stays responsive meanwhile.
  {
    // sharper painted text at grazing angles: the GPU's best anisotropic filtering on every texture
    const aniso = renderer.capabilities.getMaxAnisotropy();
    scene.traverse((o) => { const m = o.material; if (m && m.map) { m.map.anisotropy = aniso; m.map.needsUpdate = true; } });
    const culled = [];
    scene.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    try { if (renderer.compileAsync) await renderer.compileAsync(scene, cam); else renderer.compile(scene, cam); } catch (e) { renderer.compile(scene, cam); }
    if (!dead && !window.datumDriveGaveUp) post.render(performance.now());
    culled.forEach((o) => { o.frustumCulled = true; });
    if (dead) return;
    if (window.datumDriveGaveUp) { standDown(); return; }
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
  const gov = { d: [], pace: 1000 / 60, slow: 0, half: 0, quick: 0, upAfter: 0, probe: null, since: 0, floor: 0 };
  const setPR = (v) => { if (v === pr) return; pr = v; renderer.setPixelRatio(pr); renderer.setSize(lastW, lastH, false); post.setSize(lastW, lastH, pr); setInkResolution(lastW, lastH, pr); needRender = true; };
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
    // already at the lowest resolution and still slow: switch the shadows off (a one-off, last step)
    if (med > Math.max(gov.pace * 1.35, 20) && pr <= minPR && renderer.shadowMap.enabled) {
      if (++gov.floor >= 3) {
        renderer.shadowMap.enabled = false;
        scene.traverse((o) => { if (o.material?.lights) o.material.needsUpdate = true; });
        gov.floor = 0; needRender = true;
      }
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

  // Turned on its side, or upright again: stay at the stop being read. The page's height changes with
  // the width, so the same scroll offset would land elsewhere on the road (the car drove off and the
  // card faded). Read where the visitor is now, before any frame sees the new layout.
  let lastIW = innerWidth, turning = null;
  addEventListener('resize', () => {
    if (innerWidth === lastIW) return;
    lastIW = innerWidth;
    if (mode !== 'drive' || scrollY < 4) return;
    const at = currentStop;
    if (Math.abs(carT - stops[at].t) > 0.004) return;       // only when parked at a stop
    turning = at;
    requestAnimationFrame(() => requestAnimationFrame(() => { // after measure() has fitted the new layout
      turning = null;
      if (mode !== 'drive' || !knots[at]) return;
      lenis.resize();
      lenis.scrollTo(knots[at].mid + (at ? vh * 0.02 : 0), { immediate: true, force: true });
      carT = knots[at].t; needRender = true;
    }));
  });

  // The opening's words have been on screen since the first paint (road.css), so they are not faded in again.
  if (startAt == null && scrollY < innerHeight * 0.3) { stops[0].on = true; stops[0].card.classList.add('on'); }

  // Coming from the whole-page view: open the road at the section that was being read.
  if (startAt != null && knots[startAt]) {
    lenis.resize();
    lenis.scrollTo(knots[startAt].mid + (startAt ? vh * 0.02 : 0), { immediate: true, force: true });
    carT = knots[startAt].t;
    ignited = true;
  }
  // Back from another page, or a reload: the browser puts the page back where it was. Until the
  // visitor scrolls, touches or types, the car is placed wherever that is, instead of driving the
  // whole road from the garage to catch up (the browser can restore the place a moment after this runs).
  let handsOn = false;
  for (const ev of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(ev, () => { handsOn = true; }, { passive: true, once: true, capture: true });
  if (startAt == null && scrollY > 4) { carT = tAt(scrollY); ignited = true; }
  // a page kept in memory and shown again, or a graphics context the phone took back and returned:
  // draw again now rather than waiting for the next scroll (and redo the phones' still shadows)
  addEventListener('pageshow', (e) => { if (e.persisted) { needRender = true; shadowKey = null; } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) needRender = true; });
  canvas.addEventListener('webglcontextrestored', () => { shadowKey = null; renderer.shadowMap.needsUpdate = true; needRender = true; });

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
    const duration = clamp(1 + 1.6 * run.span, 1, 2.6);   // a skip stays quick: under 3 s for the whole road
    run.tween = gsap.to(run, { t: 1, duration, ease: 'power2.inOut', onComplete: () => setTimeout(() => toOverview(), 400) });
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
      if (kids.length) { gsap.killTweensOf(kids); gsap.set(kids, { clearProps: 'transform,opacity' }); }
      st.on = false; st.live = false; st.dirty = true; st.extra = undefined; st.svh = undefined;
    });
    if (push) showView('overview', at ? `#${stops[at].el.id}` : '');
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
    if (push) showView('drive');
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

  // The road never strands anyone. If a frame throws, or the page gave up waiting for the first
  // frame (index.html, main.js), the road stands down and the calm page takes over: every word is in the HTML.
  function standDown(err) {
    if (dead) return;
    dead = true;
    mode = 'off';
    if (err) console.error(err);
    sizes.disconnect();
    removeEventListener('resize', remeasure);
    run.tween?.kill();
    try { lenis.destroy(); } catch (e) { /* already gone */ }
    const root = document.documentElement;
    root.classList.remove('drive', 'after-drive');
    root.classList.add('still-mode');
    stops.forEach((st) => {
      st.el.style.minHeight = ''; st.el.style.paddingTop = '';
      Object.assign(st.card.style, { top: '', opacity: '', transform: '' });
      st.card.classList.remove('on', 'live');
      const kids = st.card.querySelectorAll(':scope > *');
      if (kids.length) { gsap.killTweensOf(kids); gsap.set(kids, { clearProps: 'transform,opacity' }); }
    });
    root.classList.remove('opening', 'op-foot', 'op-head', 'at-start', 'drive-on');
    if (routeEl) routeEl.style.opacity = routeEl.style.visibility = '';
    try { renderer.dispose(); } catch (e) { /* nothing to free */ }
  }
  function frame(time) {
    if (dead) return;
    if (window.datumDriveGaveUp) { standDown(); return; }
    try { step(time); } catch (err) { standDown(err); }
  }

  function step(time) {
    lenis.raf(time);
    const dt = Math.min(clock.getDelta(), 0.05);
    const s = lenis.scroll ?? scrollY;

    if (mode === 'overview') {                 // the road waits behind the page, parked at the gate
      if (needRender) { post.render(performance.now()); needRender = false; }
      if (hud) hud.tick(time, false);
      requestAnimationFrame(frame);
      return;
    }

    // the opening's clock: from where the words are (index.html), held at OPEN_FROM until this first frame
    let L = null;
    if (opening.on) {
      if (!opening.started) {
        opening.started = true;
        opening.t = Math.min(OPEN_FROM, window.__openT0 ? Math.max(0, (performance.now() - window.__openT0) / 1000) : 0);
      } else opening.t += dt * opening.ff;
      if (handsOn || s > 4 || mode !== 'drive') opening.ff = 6;
      L = openLevels(opening.t);
      if (!opening.foot && opening.t >= 2.0) { opening.foot = true; root.classList.add('op-foot'); }
      if (!opening.head && opening.t >= 2.1) { opening.head = true; root.classList.add('op-head'); }
    }

    const exLeft = exBottom - s;                           // how far down the screen the exhibit still reaches
    const exOnNow = mode === 'drive' && exLeft > innerHeight * 0.3;
    if (exOnNow !== exOn) { exOn = exOnNow; root.classList.toggle('ex-on', exOnNow); }
    const exHides = mode === 'drive' && exLeft >= innerHeight - 1;   // nothing of the road shows yet

    const hb = headBottom();
    // v8: every layout read of the frame happens here, before any style is written below, so the browser
    // never has to stop and lay the page out again in the middle of a frame (these rects are a frame old
    // at most, which nothing here can see)
    const cardRects = signRect ? stops.map((st) => (st.vis >= 0.05 ? st.card.getBoundingClientRect() : null)) : null;
    const recStop = stops.find((st) => st.id === 'record');
    const appRect = thread && recStop && appImg && recStop.vis > 0.02 ? appImg.getBoundingClientRect() : null;
    if (hb !== headB) { setHead(hb); needRender = true; }
    // car: follow the target distance with a little momentum
    const skipping = mode === 'skip';
    const target = skipping ? run.t : tAt(s);
    if (skipping) {
      carT = run.t;                            // the run is already eased: follow it exactly
      const prog = clamp((run.t - run.from) / Math.max(run.span, 1e-6), 0, 1);
      run.lift = Math.sin(Math.PI * prog) * Math.min(1, run.span * 2.5);
    } else if (turning != null) {
      carT = stops[turning].t;                 // the phone is turning: hold at the stop until the page is put back
    } else if (!handsOn && Math.abs(target - carT) > 0.02) {
      carT = target;                           // the browser moved the page (restoring the place), not the visitor
    } else {
      carT += (target - carT) * damp(5.5, dt);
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
    const beamTo = L ? L.beam : (ignited ? 1 : 0.25) + rpm * 0.25;
    if (L) beam = L.beam; else beam += (beamTo - beam) * damp(3, dt);
    if (rpm > 0.15) revAt = time;                            // exhaust puffs live on for a moment
    // the lamps: the opening sets them itself; at the start the tail lights stay as bright as it left them
    car.update(dt, L
      ? { distance: carT * LENGTH, lean, beam, rpm, time: time / 1000, head: 0.02 + 0.98 * L.beam, tail: 0.04 + 1.1 * L.tail }
      : { distance: carT * LENGTH, lean, beam, rpm, time: time / 1000, tailMin: 1.14 * lastWS });

    if (props.dial) props.dial.pivot.rotation.y = props.dial.a0 - rpm * 0.906 * props.dial.sweep - Math.PI / 2;

    shared.uCarPos.value.copy(f.pos);
    shared.uCarDir.value.copy(f.flat);
    shared.uBeam.value = beam;
    lifeLine.uProgress.value = carT; lifeLine.uFrom.value = stops[0].t;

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
        const kids = on ? st.card.querySelectorAll(':scope > *') : null;   // the start's card is empty
        if (kids?.length) gsap.fromTo(kids, { y: 12, opacity: 0 },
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
        if (!skipping) for (const [k, st] of stops.entries()) {
          const r = cardRects[k];
          if (!r || st.vis < 0.05) continue;
          // the opening: its title runs under the sign's place on phones; on desktop the corner stays clear
          if (st.centre) { if (mobile) { tuck = true; break; } continue; }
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
        const compact = carT > stops[Math.min(1, stops.length - 1)].t - 0.02 || skipping;   // folds as the first stop comes up
        if (compact !== skipLink.classList.contains('compact')) {
          skipLink.classList.toggle('compact', compact);
          setTimeout(() => { if (skipLink) signRect = skipLink.getBoundingClientRect(); }, 420);
        }
      }
    }
    // the route: a step fills as the car drives to its stop; the current stop is crimson
    routeLinks.forEach((a, i) => {
      a.classList.toggle('here', i === here);
      a.classList.toggle('done', i !== here && stops[i].t <= carT + 0.002);
      const fill = i === 0 ? 1 : ease(clamp((carT - stops[i - 1].t) / (stops[i].t - stops[i - 1].t), 0, 1));
      if (Math.abs((a._fill ?? -1) - fill) > 0.002) { a._fill = fill; a.style.setProperty('--fill', fill.toFixed(3)); }
    });
    if (hint) hint.classList.toggle('gone', s > 40 || skipping);
    setOdo(Math.round(64210 * ease(clamp((carT - stops[0].t) / (recordT - stops[0].t), 0, 1))));

    // phones: when a card is fitted again (Details opened or closed) the room above its words eases
    // to the new size, so the scene settles into it instead of jumping
    let easing = false;
    if (mobile) for (const st of stops) {
      if (st.wt == null) continue;
      if (Math.abs(st.wordsTop - st.wt) > 0.3) { st.wt += (st.wordsTop - st.wt) * damp(7, dt); easing = true; } else st.wt = st.wordsTop;
    }
    // ---- the camera: travelling from behind, blended into the nearest stop's own shot ----
    let near = stops[0], nearD = Infinity;
    for (const st of stops) { const d = Math.abs(carT - st.t); if (d < nearD) { nearD = d; near = st; } }
    const lift = skipping ? run.lift : 0;
    const w = ease(1 - smooth(0, near.reach, nearD)) * (1 - lift);
    const T0 = SH.travel, S = SH[near.id] || T0;
    const shot = {};
    for (const k of SHOT_KEYS) shot[k] = THREE.MathUtils.lerp(T0[k] ?? 0, S[k] ?? 0, w);
    if (lift > 0) for (const k of ['pitch', 'dist', 'fov']) shot[k] = THREE.MathUtils.lerp(shot[k], OVERVIEW[k], lift);
    frameAt(Math.min(1, carT + 12 / LENGTH), fAhead);
    let roadYaw = carT + 12 / LENGTH > 1 ? Math.atan2(f.flat.x, f.flat.z) : Math.atan2(fAhead.pos.x - f.pos.x, fAhead.pos.z - f.pos.z);
    if (near.centre) roadYaw += wrapA(Math.atan2(f.flat.x, f.flat.z) - roadYaw) * w;   // the start looks straight down the road
    camLook.copy(f.pos).addScaledVector(f.flat, shot.ahead).lerp(near.focus, shot.at * w);
    camLook.y = THREE.MathUtils.lerp(f.pos.y, near.focus.y, shot.at * w) + shot.lift;
    const behind = roadYaw + Math.PI;
    let stopYaw = behind + S.yaw * D2R;
    if (S.face) { const facing = Math.atan2(f.pos.x - near.focus.x, f.pos.z - near.focus.z); stopYaw = behind + wrapA(facing - behind) * 0.75 + S.yaw * D2R; }
    let dyaw = wrapA(stopYaw - behind); if (Math.abs(Math.abs(dyaw) - Math.PI) < 0.02) dyaw = Math.PI;   // the opening swing always goes the same way
    const camYaw = behind + dyaw * w, camPitch = shot.pitch * D2R;
    // narrower desktops: less room beside the words, so the camera stands further back
    if (!mobile && near.colL != null) {
      const gut = near.left ? near.colL : lastW - near.colR;
      const freeW = near.left ? lastW - gut - near.colR - 40 : near.colL - 40 - gut;
      shot.dist *= THREE.MathUtils.lerp(1, clamp(660 / Math.max(200, freeW), 1, 1.45), w);
    }
    cam.position.set(camLook.x + Math.sin(camYaw) * Math.cos(camPitch) * shot.dist, camLook.y + Math.sin(camPitch) * shot.dist, camLook.z + Math.cos(camYaw) * Math.cos(camPitch) * shot.dist);
    cam.lookAt(camLook);
    // where the subject sits on screen: in the room the words leave free
    const W = lastW, H = lastH, topH = headB;
    let ox = 0, oy = 0;
    if (near.centre) {
      // the opening: the road's far point in the middle of the screen, between the title and the way on;
      // as the car leaves, the travelling shot's own framing takes over
      let fovT, oyT;
      if (!mobile) { const top = topH + 70; fovT = T0.fov; oyT = H / 2 - (top + (H - top) * T0.ky); }
      else {
        const top = topH + 14, ratio = clamp(T0.free / Math.max(0.2, (H - top) / H), 0.85, 1.5);
        fovT = 2 * Math.atan(Math.tan(T0.fov * D2R / 2) * ratio) / D2R; oyT = H / 2 - (top + (H - top) * T0.k);
      }
      cam.fov = THREE.MathUtils.lerp(fovT, S.fov, w);
      oy = THREE.MathUtils.lerp(oyT, H / 2 - H * S.cy, w);
    } else if (!mobile && near.colL != null) {
      const gut = near.left ? near.colL : W - near.colR;
      const fl = near.left ? near.colR + 40 : gut, fr = near.left ? W - gut : near.colL - 40;
      const top = topH + 70, tx = THREE.MathUtils.lerp(W / 2, fl + (fr - fl) * S.kx, w), ty = THREE.MathUtils.lerp(top + (H - top) * T0.ky, top + (H - top) * S.ky, w);
      cam.fov = shot.fov; ox = W / 2 - tx; oy = H / 2 - ty;
    } else {
      const top = topH + 14, floorTop = THREE.MathUtils.lerp(H, near.wt ?? H, w);
      const ratio = clamp(shot.free / Math.max(0.2, (floorTop - top) / H), 0.85, 1.5);
      cam.fov = 2 * Math.atan(Math.tan(shot.fov * D2R / 2) * ratio) / D2R;
      oy = H / 2 - (top + (floorTop - top) * shot.k);
    }
    cam.setViewOffset(W, H, ox, oy, W, H);
    // the framing guard: at a stop the car is never under the words or past a screen edge
    if (w > 0.001) {
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      const cr = carRect(), top = mobile ? topH + 20 : topH + 76;
      let gx = 0, gy = 0;
      if (near.centre) {
        // the car keeps to the room between the title and the way on, as they sit on the first screen
        const lo = (near.roomTop ?? top) + 12, hi = (near.roomBottom ?? H) - 12;
        if (cr.y1 > hi) gy = hi - cr.y1;
        if (cr.y0 + gy < lo) gy = lo - cr.y0;
        if (cr.x0 < 12) gx = 12 - cr.x0; else if (cr.x1 > W - 12) gx = W - 12 - cr.x1;
      } else if (!mobile && near.colL != null) {
        if (near.left) { if (cr.x0 < near.colR + 32) gx = near.colR + 32 - cr.x0; }
        else if (cr.x1 > near.colL - 32) gx = near.colL - 32 - cr.x1;
        if (cr.y1 > H - 16) gy = H - 16 - cr.y1;
      } else {
        const wordsTop = (near.wt ?? H) - 14;
        if (cr.y1 > wordsTop) gy = wordsTop - cr.y1;
        if (cr.x0 < 12) gx = 12 - cr.x0; else if (cr.x1 > W - 12) gx = W - 12 - cr.x1;
      }
      if (!near.centre && cr.y0 + gy < top) gy = top - cr.y0;
      if (gx || gy) { ox -= gx * w; oy -= gy * w; cam.setViewOffset(W, H, ox, oy, W, H); }
    }
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const camMoving = Math.abs(carT - lastCamT) > 1e-7 || lift > 0; lastCamT = carT;
    const camAway = false;
    const wS = near.centre ? w : 0;     // how much of the start's own long view is on screen
    scene.fog.near = shared.uFogNear.value = THREE.MathUtils.lerp(shot.dist + 16, START_FOG[0], wS);
    scene.fog.far = shared.uFogFar.value = THREE.MathUtils.lerp(shot.dist + 70, START_FOG[1], wS);
    setInk(1 - wS);
    sky.follow(cam);
    // the night: the opening's levels, and the start's own light (a low moon ahead, a blue haze), which give
    // way to the drive's as the car leaves
    {
      const world = L ? L.world : 1;
      shared.uWorld.value = world;
      sky.setNight(world);
      hemi.intensity = THREE.MathUtils.lerp(0.9, 0.55, wS) * world;
      sun.intensity = 0.8 * (1 - wS) * world;
      rim.intensity = 1.6 * wS * world;
      rim.visible = rim.intensity > 0;
      scene.fog.color.lerpColors(BG, HAZE, wS);
      shared.uHaze.value.lerpVectors(HAZE_DRIVE, HAZE_START, wS);
      tailGlow.material.opacity = 0.9 * (L ? L.tail : Math.max(wS, 0.4));
      setCarEnv(L ? Math.max(world, 0.12 * L.tail, 0.3 * L.beam) : 1);
      lastWS = wS;
      // at the start the header is see-through over the night sky, and the route waits until the car sets off
      const st0 = mode === 'drive' && near === stops[0] && w > 0.5 && s < 4;   // solid again as soon as the page moves
      if (st0 !== atStart) { atStart = st0; root.classList.toggle('at-start', st0); }
      const rop = near === stops[0] && mode === 'drive' ? Math.round((1 - w) * 100) / 100 : 1;
      if (routeEl && rop !== routeOp) { routeOp = rop; routeEl.style.opacity = rop === 1 ? '' : String(rop); routeEl.style.visibility = rop < 0.02 ? 'hidden' : ''; }
      if (L && opening.t >= OPEN_END) endOpening();
    }
    {
      // the shadow box moves in 12 m steps, and the map is redrawn only when it does
      const sx = Math.round(camLook.x / 12) * 12, sz = Math.round(camLook.z / 12) * 12;
      if (`${sx},${sz}` !== shadowKey) {
        shadowKey = `${sx},${sz}`;
        sun.target.position.set(sx, camLook.y, sz); sun.position.copy(sun.target.position).addScaledVector(sunDir, 110);
        renderer.shadowMap.needsUpdate = true; needRender = true;
      }
    }
    for (const o of upright) o.quaternion.copy(o.userData.pInv).multiply(cam.quaternion);
    if (props.keeperMark) props.keeperMark.scale.setScalar(Math.max(0.001, 1 - Math.pow(1 - smooth(0.975, 1, carT), 3)));
    shared.uTime.value = time / 1000;

    // over the road: the side fades behind the words (desktop), and at 01 · Add the crimson line running out of the road into the app's own line
    if (!mobile) {
      let l = 0, r = 0;
      for (const st of stops) { if (st.centre) continue; if (st.left) l = Math.max(l, st.vis); else r = Math.max(r, st.vis); }
      if (sideL) sideL.style.opacity = (skipping ? 0 : l).toFixed(3);
      if (sideR) sideR.style.opacity = (skipping ? 0 : r).toFixed(3);
    }
    const rec = recStop;
    if (thread && rec && appImg && rec.vis > 0.02 && !skipping && appRect) {
      const r = appRect;
      const bx = r.left + (48 / 390) * r.width, by = r.top + 1;
      let ax = 0, ay = 0;
      if (mobile) {
        for (let u = Math.max(0, carT - 2 / LENGTH); u > 0; u -= 0.001) {
          tmp.copy(frameAt(u, fLine).pos).project(cam);
          ax = (tmp.x * 0.5 + 0.5) * W; ay = (-tmp.y * 0.5 + 0.5) * H;
          if (ay >= (rec.wt ?? H) - 40 || ax < 0 || ax > W) break;
        }
        ax = clamp(ax, 0, W); ay = Math.min(ay, by - 24);
        const my = (ay + by) / 2;
        thread.setAttribute('d', `M${ax.toFixed(1)} ${ay.toFixed(1)} C${ax.toFixed(1)} ${my.toFixed(1)} ${bx.toFixed(1)} ${my.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`);
      } else {
        tmp.copy(frameAt(Math.max(0, carT - 5 / LENGTH), fLine).pos).project(cam);
        ax = (tmp.x * 0.5 + 0.5) * W; ay = (-tmp.y * 0.5 + 0.5) * H;
        const drop = Math.max(60, (by - ay) * 0.6);
        thread.setAttribute('d', `M${ax.toFixed(1)} ${ay.toFixed(1)} C${ax.toFixed(1)} ${(ay + drop).toFixed(1)} ${bx.toFixed(1)} ${(by - drop).toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`);
      }
      thread.style.strokeDashoffset = (1 - clamp((rec.vis - 0.35) / 0.65, 0, 1)).toFixed(3);
      thread.style.opacity = rec.vis.toFixed(3);
    } else if (thread) thread.style.opacity = '0';

    // Draw only when something on screen changed. A parked car with nothing moving costs no GPU
    // time, which also keeps phones cool (a hot phone slows itself down).
    if (car.group.userData.model !== lastModel) { lastModel = car.group.userData.model; needRender = true; }
    const scrolled = Math.abs(s - lastS) > 0.05; lastS = s;
    const busy = first || needRender || opening.on || skipping || scrolled || camMoving || camAway || easing || Math.abs(target - carT) > 1e-6 || revHeld
      || rpm > 0.002 || time - revAt < 1400 || Math.abs(beamTo - beam) > 0.003 || Math.abs(lean) > 0.0005;
    const draw = busy && !(film && !film.hidden) && (first || !exHides);   // the film or the exhibit covers the road
    if (draw) {
      post.render(performance.now());
      if (drewLast) govern(time - lastFrame, time);
      needRender = false;
    }
    drewLast = draw; lastFrame = time;
    if (hud) hud.tick(time, draw);
    if (first) {
      first = false;
      root.classList.add('drive-on');                         // road.css: the scene shows (faded in, if no opening)
      if (!window.datumDriveReady) { window.datumDriveReady = true; dispatchEvent(new Event('datum:drive-ready')); }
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
