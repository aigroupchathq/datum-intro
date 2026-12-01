/* Phone prototype of the home road (Claude 1, 1 Dec 2026). Review only: an isolated copy of
   drive-source 65bb315, not the live site.

   The idea: the road is the record. The opening looks the car in the face; then the camera
   follows from behind, so the crimson line the car paints always runs down the screen into
   the words. At 01 · Add that line runs on into the app's own timeline line.

   Everything on screen is a pure function of one number, P: the stop you are at (0-7), with
   the fraction being the drive to the next. Scrolling sets P; ?capture=1 lets a script set it,
   so a recording is exact frame by frame. */
import * as THREE from 'three';
import Lenis from 'lenis';
import { frameAt, LENGTH } from '../scene/path.js';
import { shared, lifeLine, BG, setInkResolution, VIEW } from '../scene/ink.js';
import { buildRoad, buildLand, buildTrees, buildWalls } from '../scene/land.js';
import { buildProps } from '../scene/props.js';
import { buildCar } from '../scene/car.js';

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const sstep = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const ease = (u) => u * u * (3 - 2 * u);
const easeOut = (u) => 1 - Math.pow(1 - u, 3);
const D = Math.PI / 180;
const query = new URLSearchParams(location.search);
const CAPTURE = query.get('capture') === '1';
const REDUCE = !CAPTURE && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Shots. yaw: degrees around the subject from straight behind the car (0) to in front of it (180).
   face: stand beyond the car and look over it at the stop's scenery (yaw then turns from there).
   pitch: degrees above the ground. dist: metres. at: what it looks at, from the car (0) to the
   scenery (1). ahead/lift: metres along the road and up. k: where that point sits in the space
   above the words (0 top, 1 the words' top edge). free: that space's share of a 390 x 844 screen,
   the reference framing; shorter screens widen the lens to keep the same view in less space. */
const TRAVEL = { yaw: 0, pitch: 46, dist: 30, fov: 48, at: 0, ahead: 9, lift: 0.5, k: 0.346, free: 0.917, face: 0 };
const SHOT = {
  garage: { yaw: 180, pitch: 21, dist: 17, fov: 40, at: 0, ahead: 0, lift: 2.1, k: 0.383, free: 0.592, face: 0 },
  record: { yaw: 4, pitch: 52, dist: 34, fov: 44, at: 0.44, ahead: 0, lift: 0, k: 0.347, free: 0.539, face: 0 },
  junction: { yaw: 0, pitch: 72, dist: 38, fov: 46, at: 0.6, ahead: 0, lift: 0, k: 0.341, free: 0.608, face: 0 },
  roadworks: { yaw: 0, pitch: 62, dist: 41, fov: 46, at: 0, ahead: 10, lift: 0, k: 0.311, free: 0.602, face: 0 },
  layby: { yaw: 0, pitch: 52, dist: 44, fov: 46, at: 0.85, ahead: 0, lift: 0.8, k: 0.382, free: 0.567, face: 0 },
  rev: { yaw: 0, pitch: 64, dist: 40, fov: 46, at: 0.5, ahead: 0, lift: 0, k: 0.3, free: 0.699, face: 0 },
  atelier: { yaw: 25, pitch: 27, dist: 32, fov: 42, at: 0.5, ahead: 0, lift: 2.6, k: 0.413, free: 0.55, face: 1 },
  gate: { yaw: 0, pitch: 21, dist: 26, fov: 44, at: 0, ahead: 5, lift: 2.0, k: 0.44, free: 0.553, face: 0 },
};
/* Desktop (1024px and wider): the same shots, recomposed for a wide screen. The words take a column on
   the stop's side; kx/ky place the subject within the rest of the screen (0-1 across and down). */
const DTRAVEL = { yaw: 0, pitch: 38, dist: 30, fov: 36, at: 0, ahead: 10, lift: 0.5, kx: 0.5, ky: 0.5, face: 0 };
const DSHOT = {
  garage: { yaw: 180, pitch: 13, dist: 15.5, fov: 32, at: 0, ahead: 0, lift: 1.9, kx: 0.5, ky: 0.44, face: 0 },
  record: { yaw: -30, pitch: 46, dist: 30, fov: 34, at: 0.5, ahead: 0, lift: 0, kx: 0.45, ky: 0.36, face: 0 },
  junction: { yaw: 0, pitch: 66, dist: 40, fov: 36, at: 0.6, ahead: 0, lift: 0, kx: 0.45, ky: 0.48, face: 0 },
  roadworks: { yaw: 0, pitch: 52, dist: 40, fov: 36, at: 0, ahead: 8, lift: 0, kx: 0.5, ky: 0.4, face: 0 },
  layby: { yaw: 0, pitch: 46, dist: 42, fov: 36, at: 0.75, ahead: 0, lift: 0.8, kx: 0.5, ky: 0.5, face: 0 },
  rev: { yaw: 0, pitch: 60, dist: 36, fov: 36, at: 0.55, ahead: 0, lift: 0, kx: 0.44, ky: 0.5, face: 0 },
  atelier: { yaw: 25, pitch: 22, dist: 31, fov: 32, at: 0.5, ahead: 0, lift: 2.2, kx: 0.5, ky: 0.44, face: 1 },
  gate: { yaw: 0, pitch: 15, dist: 25, fov: 34, at: 0, ahead: 5.5, lift: 2.0, kx: 0.5, ky: 0.40, face: 0 },
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const KEYS = ['pitch', 'dist', 'fov', 'at', 'ahead', 'lift', 'k', 'free', 'kx', 'ky'];
const DWELL = 0.42;            // the share of each stop's scroll spent parked, reading

export async function start() {
  const canvas = document.getElementById('world');
  try { await Promise.race([Promise.all(['800 80px Archivo', '400 60px Archivo', '500 54px Caveat', '600 52px "IBM Plex Mono"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* fallbacks */ }

  const panels = [...document.querySelectorAll('.ps')];
  const stops = panels.map((el, i) => ({ i, el, id: el.dataset.id, t: parseFloat(el.dataset.t), park: parseFloat(el.dataset.park ?? el.dataset.t), screen: el.dataset.side === 'right' ? 1 : -1, kids: [...el.children], h: 0 }));
  const N = stops.length;
  document.documentElement.style.setProperty('--stops', N);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: CAPTURE });
  // ?pr= sets the drawing resolution (recordings render at twice the screen's and let the browser scale down)
  const PR = parseFloat(query.get('pr')) || Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(PR);
  // proposed: real cast shadows (drawn as ink hatching by the land and road shaders)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(BG);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(BG, 50, 120);
  scene.add(new THREE.HemisphereLight('#c9c4b8', '#050505', 1.1));
  const sun = new THREE.DirectionalLight('#ffffff', 0.9); sun.position.set(-30, 50, -20); scene.add(sun, sun.target);
  const sunDir = sun.position.clone().normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 220 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04; sun.shadow.radius = 2.5;
  const cam = new THREE.PerspectiveCamera(48, 1, 0.3, 400);

  VIEW.fromBehind = true;   // this driver follows the car from behind
  const props = buildProps(scene, stops);
  buildRoad(scene);
  buildLand(scene, { mobile: true });
  buildTrees(scene, { mobile: true, avoid: stops.map((s) => { const f = frameAt(s.t); return { x: f.pos.x, z: f.pos.z, r: 18 }; }) });
  const verge = stops.map((s) => { const f = frameAt(s.t); const a = props.anchors[s.id] || f.pos; return { x: (f.pos.x + a.x) / 2, z: (f.pos.z + a.z) / 2, r: 15 }; });
  buildWalls(scene, { mobile: innerWidth < 1024, avoid: verge });
  stops.forEach((s) => { s.focus = props.anchors[s.id] ? props.anchors[s.id].clone() : frameAt(s.t).pos.clone(); });
  const car = buildCar({});
  scene.add(car.group);
  // shadows: solid things cast them; the land, road and aprons receive them
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if ((m.isMeshLambertMaterial) && !m.transparent) o.castShadow = true;
    if (m.isShaderMaterial && m.lights) o.receiveShadow = true;
  });
  const upright = [];
  scene.traverse((o) => { if (o.userData.upright) upright.push(o); });
  if (props.keeperMark) props.keeperMark.scale.setScalar(0.001);
  const works = stops.find((s) => s.id === 'roadworks');
  scene.traverse((o) => { if (o.material?.uniforms?.uQuiet && works) o.material.uniforms.uQuiet.value.set(works.t + 0.004, works.t + 0.048); });

  // the gap each stop's shot has to blend in, without touching its neighbours
  stops.forEach((s, i) => {
    const gaps = [stops[i - 1], stops[i + 1]].filter(Boolean).map((n) => Math.abs(n.park - s.park));
    s.reach = Math.min(0.08, 0.5 * Math.min(...gaps));
  });

  /* ---------- layout ---------- */
  let W = 0, H = 0, segH = 1, DESK = false, col = null;
  const shade = document.querySelector('.shade');
  const thread = document.querySelector('.thread path');
  const prog = [...document.querySelectorAll('.prog a')];
  prog.forEach((a) => a.querySelector('i').appendChild(document.createElement('b')));
  const sideL = document.querySelector('.side.l'), sideR = document.querySelector('.side.r');
  const caption = document.querySelector('.caption');
  const appImg = document.querySelector('.appx img');
  function layout() {
    W = innerWidth; H = innerHeight; DESK = W >= 1024;
    renderer.setSize(W, H, false);
    setInkResolution(W, H, renderer.getPixelRatio());
    cam.aspect = W / H;
    segH = 1.15 * H;
    stops.forEach((s) => { s.h = s.el.offsetHeight; s.left = s.el.dataset.side !== 'right'; s.rect = s.el.getBoundingClientRect(); });
    document.querySelector('.thread').setAttribute('viewBox', `0 0 ${W} ${H}`);
  }

  /* ---------- the story as a function of P ---------- */
  function carAt(P) {
    const i = clamp(Math.floor(P), 0, N - 1), frac = P - i;
    if (i >= N - 1 || frac < DWELL) return stops[i].park;
    return lerp(stops[i].park, stops[i + 1].park, ease((frac - DWELL) / (1 - DWELL)));
  }
  // how far stop i's words are in (0-1), and on their way out (1 = still showing)
  const wordsIn = (P, i) => (i === 0 ? 1 : clamp((P - (i - 0.16)) / 0.16, 0, 1));
  const wordsOut = (P, i) => (i === N - 1 ? 1 : 1 - sstep(i + 0.24, i + 0.38, P));

  const f = {}, ahead = {}, tmp = new THREE.Vector3(), look = new THREE.Vector3(), pq = new THREE.Quaternion(), carBox = new THREE.Box3();
  // where the car's body is on screen, as a rectangle
  function carRect() {
    car.group.updateMatrixWorld(true);   // this frame's position, not the last one
    carBox.setFromObject(car.group.children[0]);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const x of [carBox.min.x, carBox.max.x]) for (const y of [carBox.min.y, carBox.max.y]) for (const z of [carBox.min.z, carBox.max.z]) {
      tmp.set(x, y, z).project(cam);
      const sx = (tmp.x * 0.5 + 0.5) * W, sy = (-tmp.y * 0.5 + 0.5) * H;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    return { x0, x1, y0, y1 };
  }
  let rpm = 0;

  function update(P, dt = 1 / 30) {
    const carT = carAt(P);
    frameAt(carT, f);
    frameAt(Math.min(1, carT + 12 / LENGTH), ahead);
    car.group.position.copy(f.pos);
    car.group.rotation.y = Math.atan2(f.flat.x, f.flat.z);
    const beam = lerp(0.5, 0.78, sstep(0, 0.25, P)) + rpm * 0.2;
    car.update(dt, { distance: carT * LENGTH, lean: 0, beam, rpm, time: P * 4 });
    if (props.dial) props.dial.pivot.rotation.y = props.dial.a0 - rpm * 0.906 * props.dial.sweep - Math.PI / 2;
    shared.uCarPos.value.copy(f.pos); shared.uCarDir.value.copy(f.flat); shared.uBeam.value = beam; shared.uTime.value = P * 4;
    lifeLine.uProgress.value = carT;
    if (props.keeperMark) props.keeperMark.scale.setScalar(Math.max(0.001, easeOut(sstep(0.975, 1, carT))));

    // the shot: travelling, blended into the nearest stop's own camera as the car arrives
    let near = stops[0], best = Infinity;
    for (const s of stops) { const d = Math.abs(carT - s.park); if (d < best) { best = d; near = s; } }
    const w = ease(1 - sstep(0, near.reach, best));
    const T0 = DESK ? DTRAVEL : TRAVEL, S = (DESK ? DSHOT : SHOT)[near.id] || T0;
    const shot = {};
    for (const k of KEYS) shot[k] = lerp(T0[k] ?? 0, S[k] ?? 0, w);
    const near1 = carT + 12 / LENGTH > 1;   // at the end of the road, follow the road's last heading
    const roadYaw = near1 ? Math.atan2(f.flat.x, f.flat.z) : Math.atan2(ahead.pos.x - f.pos.x, ahead.pos.z - f.pos.z);
    look.copy(f.pos).addScaledVector(f.flat, shot.ahead).lerp(near.focus, shot.at * w);
    look.y = lerp(f.pos.y, near.focus.y, shot.at * w) + shot.lift;
    // where the camera stands: behind the car while driving; at a stop, that stop's own angle
    const behind = roadYaw + Math.PI;
    let stopYaw = behind + S.yaw * D;
    if (S.face) { const vx = f.pos.x - near.focus.x, vz = f.pos.z - near.focus.z; const facing = Math.atan2(vx, vz); stopYaw = behind + wrap(facing - behind) * 0.75 + S.yaw * D; }
    let dy = wrap(stopYaw - behind); if (Math.abs(Math.abs(dy) - Math.PI) < 0.02) dy = Math.PI;   // the opening swing always goes the same way
    const yaw = behind + dy * w, pitch = shot.pitch * D;
    // narrower desktops: the scene has less room beside the words, so the camera stands further back
    if (DESK) { const r = near.rect, gut = r.left > W / 2 ? W - r.right : r.left; const freeW = near.left ? W - gut - r.right - 40 : r.left - 40 - gut; shot.dist *= lerp(1, clamp(660 / Math.max(200, freeW), 1, 1.45), w); }
    cam.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * shot.dist, look.y + Math.sin(pitch) * shot.dist, look.z + Math.cos(yaw) * Math.cos(pitch) * shot.dist);
    cam.lookAt(look);
    let ox = 0, oy = 0;
    sun.target.position.copy(look); sun.position.copy(look).addScaledVector(sunDir, 110);
    if (DESK) {
      // the subject sits in the part of the screen the words leave free
      const r = near.rect, gut = r.left > W / 2 ? W - r.right : r.left;
      const fl = near.left ? r.right + 40 : gut, fr = near.left ? W - gut : r.left - 40;
      const top = 130, tx = lerp(W / 2, fl + (fr - fl) * S.kx, w), ty = lerp(top + (H - top) * T0.ky, top + (H - top) * S.ky, w);
      cam.fov = shot.fov;
      ox = W / 2 - tx; oy = H / 2 - ty;
    } else {
      const top = 70, floorTop = lerp(H, H - near.h - 10, w);
      const ratio = clamp(shot.free / Math.max(0.2, (floorTop - top) / H), 0.85, 1.5);
      cam.fov = 2 * Math.atan(Math.tan(shot.fov * D / 2) * ratio) / D;
      ox = 0; oy = H / 2 - (top + (floorTop - top) * shot.k);
    }
    cam.setViewOffset(W, H, ox, oy, W, H);
    // The framing guard: at a stop, the car is never under the words or past a screen edge, on any
    // screen size. The shot table sets the composition; this keeps the promise when a screen is odd.
    if (w > 0.001) {
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      const cr = carRect(), top = DESK ? 140 : 80;
      let dx = 0, dy = 0;
      if (DESK) {
        const r = near.rect;
        if (near.left) { if (cr.x0 < r.right + 32) dx = r.right + 32 - cr.x0; }
        else if (cr.x1 > r.left - 32) dx = r.left - 32 - cr.x1;
        if (cr.y1 > H - 16) dy = H - 16 - cr.y1;
      } else {
        const wordsTop = H - near.h - 14;
        if (cr.y1 > wordsTop) dy = wordsTop - cr.y1;
        if (cr.x0 < 12) dx = 12 - cr.x0; else if (cr.x1 > W - 12) dx = W - 12 - cr.x1;
      }
      if (cr.y0 + dy < top) dy = top - cr.y0;
      if (dx || dy) { ox -= dx * w; oy -= dy * w; cam.setViewOffset(W, H, ox, oy, W, H); }
    }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    scene.fog.near = shared.uFogNear.value = shot.dist + 16;
    scene.fog.far = shared.uFogFar.value = shot.dist + 70;
    scene.updateMatrixWorld();
    for (const o of upright) { o.parent.getWorldQuaternion(pq); o.quaternion.copy(pq.invert().multiply(cam.quaternion)); }

    // the words: each stop's lines arrive one after another as the car settles, and leave as it pulls away
    // (reduced motion: the words stay a plain page, so nothing here touches them)
    let shadeH = 0, cur = 0;
    if (!REDUCE) stops.forEach((s, i) => {
      const a = wordsIn(P, i), o = wordsOut(P, i), vis = a * o;
      s.el.classList.toggle('live', vis > 0.001);
      s.el.style.opacity = vis > 0.001 ? '1' : '0';
      s.kids.forEach((k, j) => {
        const c = easeOut(clamp(a * 1.7 - j * 0.14, 0, 1));
        k.style.opacity = (c * o).toFixed(3);
        k.style.transform = `translate3d(0,${((1 - c) * 16 - (1 - o) * 10).toFixed(1)}px,0)`;
      });
      shadeH = Math.max(shadeH, (s.h + 120) * ease(Math.min(1, a * 1.4)) * o);
      if (P >= i - 0.5) cur = i;
    });
    shade.style.height = `${shadeH.toFixed(1)}px`;
    if (DESK) {
      let l = 0, r = 0;
      stops.forEach((s, i) => { const v = ease(Math.min(1, wordsIn(P, i) * 1.4)) * wordsOut(P, i); if (s.left) l = Math.max(l, v); else r = Math.max(r, v); });
      sideL.style.opacity = l.toFixed(3); sideR.style.opacity = r.toFixed(3);
    }
    // where you are: a step fills as the car drives to its stop; this stop is crimson
    prog.forEach((el, k) => {
      const fill = k === 0 ? 1 : ease(clamp((P - (k - 1) - DWELL) / (1 - DWELL), 0, 1));
      const b = el.querySelector('i b');
      b.style.transform = `scaleX(${fill.toFixed(3)})`;
      el.classList.toggle('on', k === cur);
    });
    caption.style.opacity = (1 - sstep(0.18, 0.36, P)).toFixed(3);

    // 01 · Add: the crimson line leaves the road and runs into the app's timeline line
    const rec = stops.findIndex((s) => s.id === 'record');
    const ra = wordsIn(P, rec), ro = wordsOut(P, rec);
    if (ra * ro > 0.001 && appImg) {
      const r = appImg.getBoundingClientRect();
      const bx = r.left + (48 / 390) * r.width, by = r.top + 1;
      // the crimson line on the road runs on, out of the scene and into the app's own line
      const floorTop = H - shadeH + 40;
      let ax = 0, ay = 0;
      for (let u = Math.max(0, carT - 2 / LENGTH); u > 0; u -= 0.001) {
        tmp.copy(frameAt(u, {}).pos).project(cam);
        ax = (tmp.x * 0.5 + 0.5) * W; ay = (-tmp.y * 0.5 + 0.5) * H;
        if (ay >= floorTop || ax < 0 || ax > W) break;
      }
      ax = clamp(ax, 0, W); ay = Math.min(ay, by - 24);
      const my = (ay + by) / 2;
      if (DESK) {
        // from the road just behind the car, across, and down into the top of the app's line
        tmp.copy(frameAt(Math.max(0, carT - 5 / LENGTH), {}).pos).project(cam);
        const dx = (tmp.x * 0.5 + 0.5) * W, dy = (-tmp.y * 0.5 + 0.5) * H;
        const drop = Math.max(60, (by - dy) * 0.6);
        thread.setAttribute('d', `M${dx.toFixed(1)} ${dy.toFixed(1)} C${dx.toFixed(1)} ${(dy + drop).toFixed(1)} ${bx.toFixed(1)} ${(by - drop).toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`);
      } else thread.setAttribute('d', `M${ax.toFixed(1)} ${ay.toFixed(1)} C${ax.toFixed(1)} ${my.toFixed(1)} ${bx.toFixed(1)} ${my.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`);
      thread.style.strokeDashoffset = (1 - easeOut(clamp((ra - 0.35) / 0.65, 0, 1))).toFixed(3);
      thread.style.opacity = ro.toFixed(3);
    } else thread.style.opacity = '0';

    renderer.render(scene, cam);
  }

  layout();
  addEventListener('resize', () => { layout(); update(P); });

  let P = 0;
  if (CAPTURE) {
    document.documentElement.classList.add('capture');
    window.__proto = {
      set(p, opts = {}) { if (opts.rpm != null) { rpm = opts.rpm; document.querySelector('.btn.rev')?.classList.toggle('held', rpm > 0.5); } P = p; update(P); return carAt(P); },
      stops: stops.map((s) => s.id), N, scene, cam,
      carRect,
    };
    update(0);
    return;
  }
  // reduced motion: one still of the garage, and every stop's words as a calm page (phone.css)
  if (REDUCE) { update(0); stops.forEach((s) => { s.el.removeAttribute('style'); s.el.classList.add('live'); s.kids.forEach((k) => k.removeAttribute('style')); }); return; }

  const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, touchMultiplier: 1.4 });
  prog.forEach((a, i) => a.addEventListener('click', (e) => { e.preventDefault(); lenis.scrollTo(i * segH + (i ? 0.05 * segH : 0), { duration: 1.6 }); }));
  let held = false, last = performance.now();
  const rev = document.querySelector('.btn.rev');
  rev?.addEventListener('pointerdown', () => { held = true; rev.classList.add('held'); });
  addEventListener('pointerup', () => { held = false; rev?.classList.remove('held'); });
  function frame(time) {
    lenis.raf(time);
    const dt = Math.min(0.05, (time - last) / 1000); last = time;
    rpm += ((held ? 1 : 0) - rpm) * Math.min(1, dt * (held ? 9 : 4.5));
    P = clamp((lenis.scroll ?? scrollY) / segH, 0, N - 1 + 0.3);
    update(P, dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
start();
