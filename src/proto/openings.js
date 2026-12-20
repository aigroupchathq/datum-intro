/* Three proposed openings for the home page (prototype, not published).
   ?o=lights    Lights on: behind the car, words first on black, then its lights come on
   ?o=ignition  Ignition: the driver's seat, the dials wake, then the road ahead lights up
   ?o=aerial    Aerial: high above the valley, the whole route below, the car's lights at the start
   window.__seek(seconds) draws one exact moment (for filming); otherwise it plays in real time. */
import * as THREE from 'three';
import { makePost } from '../post.js';
import { frameAt, LENGTH, rng } from '../scene/path.js';
import { shared, lifeLine, setInkResolution } from '../scene/ink.js';
import { buildRoad, buildLand, buildTrees, buildWalls } from '../scene/land.js';
import { buildCar } from '../scene/car.js';
import { nightEnvironment, lendEnvironment } from '../scene/night-env.js';

const P = new URLSearchParams(location.search);
// which opening: the address's #name (#lights, #ignition, #aerial), else ?o=, else Lights on
const OPENINGS = ['lights', 'ignition', 'aerial'];
const O = OPENINGS.includes(location.hash.slice(1)) ? location.hash.slice(1) : OPENINGS.includes(P.get('o')) ? P.get('o') : 'lights';
document.querySelector(`.pv-pick a[data-o="${O}"]`)?.setAttribute('aria-current', 'true');
document.querySelector('.pv-replay')?.addEventListener('click', () => window.__replay?.());
addEventListener('hashchange', () => { if (OPENINGS.includes(location.hash.slice(1)) && location.hash.slice(1) !== O) location.reload(); });
const html = document.documentElement;
html.dataset.o = O;
if (P.get('bare') === '1') html.classList.add('bare');   // the scene alone, for comparing cars
const mobile = matchMedia('(max-width: 1023px)').matches;
const num = (k, d) => (P.has(k) ? parseFloat(P.get(k)) : d);
const clamp = THREE.MathUtils.clamp;
const ramp = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const easeOut = (u) => 1 - Math.pow(1 - u, 3);
const easeIO = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const lin = (hex) => new THREE.Color(hex);                      // sRGB hex in, linear working colour out
const srgbVec = (c) => { const k = c.clone().convertLinearToSRGB(); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; };

/* ---------- the night: one horizon colour shared by sky, fog and the land's own fog ---------- */
const HORIZON = lin(P.get('hor') ? '#' + P.get('hor') : '#161d2b'), ZENITH = lin('#03050a'), HAZE = lin(P.get('haze') ? '#' + P.get('haze') : '#0b0f17');

/* ---------- renderer ---------- */
const canvas = document.getElementById('world');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance' });
let pr = num('pr', Math.min(devicePixelRatio, mobile ? 1.5 : 2));
renderer.setPixelRatio(pr);
renderer.setClearColor(ZENITH);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(HAZE, 60, O === 'aerial' ? 900 : 260);
const hemi = new THREE.HemisphereLight('#9fb0c8', '#040506', 0.9);
const moon = new THREE.DirectionalLight('#b8c8ff', 0.8);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 400 });
moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.04; moon.shadow.radius = 2.5;
scene.add(hemi, moon, moon.target);
scene.environment = nightEnvironment(renderer);

const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 4000);

/* ---------- the world, from the site's own scene ---------- */
shared.uWorld = { value: 1 };   // the night's own light on land and road (moon); the headlights add to it
const U0 = num('u', 0.016);                     // where the car waits: just into the road
const f0 = frameAt(U0, {});
buildRoad(scene);
const land = buildLand(scene, { mobile });
buildTrees(scene, { mobile, avoid: [{ x: f0.pos.x, z: f0.pos.z, r: 7 }] });
buildWalls(scene, { mobile, avoid: [] });
// the drive's own car (the modelled one, ?car=coded for the old coupé), dressed exactly as on the road
const CAR = P.get('car') === 'coded' ? null : (mobile ? 'assets/drive/models/car-lite.glb' : 'assets/drive/models/car.glb');
const car = buildCar({ model: CAR, style: 'pbr', env: scene.environment, envK: num('env', 1) });
lendEnvironment(car.group, scene.environment, num('env', 1));
scene.add(car.group);
car.group.position.copy(f0.pos);
car.group.rotation.y = Math.atan2(f0.flat.x, f0.flat.z);
scene.traverse((o) => {
  if (!o.isMesh) return;
  if (o.material.isMeshLambertMaterial && !o.material.transparent) o.castShadow = true;
  if (o.material.isShaderMaterial && o.material.lights) o.receiveShadow = true;
});

// The proposals draw the night as night: no pen lines on the trees, walls and road edges (the road keeps its
// painted white lines). The aerial keeps the survey contours, because from up there they read as a map.
const fogVec = srgbVec(HAZE);
scene.traverse((o) => {
  const m = o.material;
  if (!m) return;
  if (m.isShaderMaterial && m.fragmentShader.includes('vec3(.018,.022,.032)')) {
    m.fragmentShader = m.fragmentShader.replace('vec3(.018,.022,.032)', fogVec)
      .replace('uniform float uFogNear; uniform float uFogFar;', 'uniform float uFogNear; uniform float uFogFar; uniform float uWorld;')
      // ground: its moonlit tone and ink scale with the night
      .replace('vec3 base = mix(vec3(.035,.036,.042), vec3(.115,.112,.118), lit) * (1. - .42 * sh);', 'vec3 base = mix(vec3(.035,.036,.042), vec3(.115,.112,.118), lit) * (1. - .42 * sh) * uWorld;')
      .replace('vec3 col = base + ink * (c + (h1 + h2) * .10);', 'vec3 col = base + ink * (c + (h1 + h2) * .10) * uWorld;')
      // road: asphalt and its white lines are seen by moonlight or in the beams
      .replace('vec3 col = vec3(.10,.10,.11);', 'vec3 col = vec3(.10,.10,.11) * max(uWorld, beam(vW) * .9);')
      .replace('col = mix(col, vec3(.78,.76,.7) * (1. - .45 * sh), e * .42);', 'col = mix(col, vec3(.78,.76,.7) * (1. - .45 * sh) * max(uWorld, beam(vW) * 1.4), e * .42);')
      .replace('vec3 ink = vec3(.913,.89,.827) * .75 + beam(vW) * .3;', 'vec3 ink = vec3(.913,.89,.827) * .75 * max(uWorld * .8, beam(vW)) + beam(vW) * .3;');
    if (!m.uniforms.uWorld) m.uniforms.uWorld = shared.uWorld;
    m.needsUpdate = true;
  }
  if ((o.isLineSegments || o.isLine || o.isLine2 || o.isLineSegments2) && O !== 'aerial') o.visible = false;
});
if (O !== 'aerial') {
  land.material.fragmentShader = land.material.fragmentShader
    .replace('float c = lineAA(vW.y / 1.2, 1.0) * .22 + lineAA(vW.y / 6.0, 1.2) * .22;', 'float c = 0.;')
    .replace('(h1 + h2) * .10', '(h1 + h2) * .0');
} else {
  land.material.fragmentShader = land.material.fragmentShader
    .replace('float c = lineAA(vW.y / 1.2, 1.0) * .22 + lineAA(vW.y / 6.0, 1.2) * .22;', 'float c = lineAA(vW.y / 1.2, 1.0) * .13 + lineAA(vW.y / 6.0, 1.2) * .26;');
}
// fog in the custom shaders follows the scene's distances
shared.uFogNear.value = scene.fog.near; shared.uFogFar.value = scene.fog.far;

/* the sky: a dome that follows the camera, lightest at the horizon */
const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  uniforms: { uHor: { value: HORIZON }, uZen: { value: ZENITH }, uK: { value: 1 } },
  vertexShader: /* glsl */`varying vec3 vP; void main(){ vP = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }`,
  fragmentShader: /* glsl */`uniform vec3 uHor, uZen; uniform float uK; varying vec3 vP;
    void main(){ float h = normalize(vP).y; vec3 c = mix(uHor, uZen, smoothstep(-.01, .42, h)); gl_FragColor = vec4(c * uK, 1.); }`,
}));
sky.renderOrder = -10; sky.frustumCulled = false;
scene.add(sky);

/* distant ridges: two layers of hills against the sky, the nearer one darker */
function ridge(R, base, amp, seed, color, cx, cz) {
  const r = rng(seed), n = 240, pos = [], idx = [];
  const ph = [r() * 6, r() * 6, r() * 6];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const h = base + amp * (0.55 * Math.sin(a * 3 + ph[0]) * 0.5 + 0.5 * Math.sin(a * 7 + ph[1]) * 0.35 + 0.3 * Math.sin(a * 17 + ph[2]) * 0.25 + 0.45);
    const x = cx + Math.sin(a) * R, z = cz + Math.cos(a) * R;
    pos.push(x, -60, z, x, h, z);
    if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false }));
  m.renderOrder = -5;
  scene.add(m);
  return m;
}
const ridgeNear = ridge(720, 26, 70, 5, HORIZON.clone().multiplyScalar(0.42), 0, 200);
const ridgeFar = ridge(1100, 40, 110, 9, HORIZON.clone().multiplyScalar(0.66), 0, 200);

/* the tail lights' glow on the road behind the car, and the lamp materials, found on the coded coupé */
const tailGlow = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 0, 4, 128, 0, 128);
  grd.addColorStop(0, 'rgba(255,40,60,.55)'); grd.addColorStop(0.5, 'rgba(255,30,50,.16)'); grd.addColorStop(1, 'rgba(255,30,50,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6), new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0.05, -2.2 - 1.3); m.renderOrder = 3;
  car.group.add(m);
  return m;
})();
let tailMat = null, lampMat = null;
car.group.traverse((o) => {
  for (const m of [].concat(o.material || [])) {
    if (!m.isMeshBasicMaterial || m.toneMapped !== false) continue;
    if (m.color.r > m.color.g * 3) tailMat = m; else lampMat = m;
  }
});
const TAIL_ON = tailMat ? tailMat.color.clone() : null;

/* ---------- the overlays ---------- */
const $ = (s) => document.querySelector(s);
const lines = [...document.querySelectorAll('.o-title h1 > span')];
const foot = $('.o-foot'), top = $('.top');
const dash = $('.o-dash');
const marksBox = $('.o-marks');
const STOPS = [['Start', 0.0], ['Add', 0.17], ['Choose', 0.34], ['Yours', 0.635], ['Who’s behind it', 0.885], ['Hand it on', 1.0]];
const marks = O === 'aerial' ? STOPS.map(([name, t], i) => {
  const el = document.createElement('div');
  el.className = 'o-mark' + (i === 0 ? ' first' : '');
  el.innerHTML = `<i></i><span>${name}</span>`;
  marksBox.appendChild(el);
  return { el, p: frameAt(Math.max(t, U0), {}).pos.clone(), i };
}) : [];

/* the instrument cluster (ignition): needles, warning lamps, backlight, odometer */
const needles = dash ? [...dash.querySelectorAll('.needle')] : [];
const lamps = dash ? [...dash.querySelectorAll('.lamp')] : [];
const odoLast = dash?.querySelector('.odo-roll');

/* ---------- sizing ---------- */
let W = 0, H = 0;
const post = makePost(renderer, scene, cam, { mobile });   // the drive's own film look, so the opening flows into it

function size() {
  const w = innerWidth, h = innerHeight;
  if (w === W && h === H) return;
  W = w; H = h;
  renderer.setSize(w, h, false);
  post.setSize(w, h, pr);
  setInkResolution(w, h, pr);
  cam.aspect = w / h;
}
addEventListener('resize', () => { size(); if (window.__ready) draw(T); });

/* ---------- the three openings ---------- */
const D2R = Math.PI / 180;
const right = f0.right.clone(), fwd = f0.flat.clone(), up = new THREE.Vector3(0, 1, 0);
const aheadPt = (m) => frameAt(Math.min(1, U0 + m / LENGTH), {}).pos;

// camera rigs. Numbers can be tried from the address bar (?h=, ?d=, ?fov=, ?look=, ?ly=, ?oy=).
const RIG = {
  lights: mobile
    ? { h: num('h', 3.1), d: num('d', 15), fov: num('fov', 40), look: num('look', 60), ly: num('ly', -2.6), oy: num('oy', 0.0), side: num('side', 0) }
    : { h: num('h', 2.9), d: num('d', 17), fov: num('fov', 22), look: num('look', 60), ly: num('ly', -2.4), oy: num('oy', 0.0), side: num('side', 0) },
  ignition: mobile
    ? { h: num('h', 1.1), d: num('d', -0.35), fov: num('fov', 66), look: num('look', 40), ly: num('ly', -0.1), oy: num('oy', 0), side: num('side', 0.36) }
    : { h: num('h', 1.1), d: num('d', -0.35), fov: num('fov', 44), look: num('look', 40), ly: num('ly', -3.6), oy: num('oy', 0), side: num('side', 0.36) },
  aerial: mobile
    ? { h: num('h', 150), d: num('d', 64), fov: num('fov', 46), look: num('look', 150), ly: num('ly', 0), oy: num('oy', -0.04), side: num('side', -22) }
    : { h: num('h', 118), d: num('d', 92), fov: num('fov', 34), look: num('look', 175), ly: num('ly', 0), oy: num('oy', 0), side: num('side', -52) },
}[O];

// the moon: behind the car's far side for a rim on the body (lights, ignition); low and across for the land's relief (aerial)
if (O === 'aerial') moon.position.copy(f0.pos).add(new THREE.Vector3(-90, 70, 140));
else moon.position.copy(f0.pos).addScaledVector(fwd, 60).addScaledVector(right, -28).add(new THREE.Vector3(0, 32, 0));
moon.target.position.copy(f0.pos);
moon.shadow.camera.updateProjectionMatrix();

const look = new THREE.Vector3(), camPos = new THREE.Vector3(), tmp = new THREE.Vector3();
let T = 0, seeking = false;

function placeCamera(t) {
  const r = RIG;
  if (O === 'aerial') {
    const push = 1 + 0.07 * (1 - easeOut(ramp(t, 0, 5)));
    look.copy(aheadPt(r.look)).setY(aheadPt(r.look).y + r.ly);
    camPos.copy(f0.pos).addScaledVector(fwd, -r.d * push).addScaledVector(right, r.side * push);
    camPos.y = f0.pos.y + r.h * push;
  } else {
    look.copy(f0.pos).addScaledVector(fwd, r.look).addScaledVector(right, r.side); look.y += r.ly;
    camPos.copy(f0.pos).addScaledVector(fwd, -r.d).addScaledVector(right, r.side);
    camPos.y = f0.pos.y + r.h;
  }
  if (P.has('orbit')) {   // a look at the car itself, from any side (for comparing cars)
    const a = num('orbit', 0) * D2R, dd = num('od', 7.5);
    camPos.copy(f0.pos).addScaledVector(fwd, -Math.cos(a) * dd).addScaledVector(right, Math.sin(a) * dd); camPos.y = f0.pos.y + num('oh', 1.6);
    look.copy(f0.pos); look.y += num('ol', 0.55);
  }
  cam.position.copy(camPos);
  cam.lookAt(look);
  cam.fov = P.has('orbit') ? num('ofov', 32) : r.fov;
  cam.setViewOffset(W, H, 0, -r.oy * H, W, H);
  cam.updateProjectionMatrix();
  sky.position.copy(cam.position);
}

/* the timeline of each opening, as levels from 0 to 1 */
function levels(t) {
  if (O === 'lights') {
    // words first, on black; then the tail lights; then the headlights, two clicks; then the night comes up
    const tail = t < 0.62 ? 0 : t < 0.66 ? 0.5 : t < 0.7 ? 0.15 : ramp(t, 0.7, 0.86);
    const beam = t < 1.12 ? 0 : t < 1.17 ? 0.75 : t < 1.24 ? 0.12 : 0.12 + 0.88 * easeOut(ramp(t, 1.24, 1.5));
    return { title: [ramp(t, 0.05, 0.75), ramp(t, 0.28, 0.98)], tail, beam, world: easeOut(ramp(t, 1.3, 3.0)), foot: ramp(t, 2.0, 2.7), head: ramp(t, 2.1, 2.8) };
  }
  if (O === 'ignition') {
    return { title: [ramp(t, 0.05, 0.6), ramp(t, 0.2, 0.75)], tail: 1, beam: 0.8 * easeOut(ramp(t, 1.72, 1.95)), world: easeOut(ramp(t, 1.8, 3.2)), foot: ramp(t, 2.2, 2.9), head: ramp(t, 2.3, 3.0) };
  }
  return { title: [ramp(t, 0.35, 1.0), ramp(t, 0.5, 1.15)], tail: ramp(t, 0.9, 1.0), beam: easeOut(ramp(t, 1.0, 1.3)), world: easeOut(ramp(t, 0, 1.6)), foot: ramp(t, 2.2, 2.9), head: ramp(t, 2.2, 2.9) };
}

function applyText(L) {
  lines.forEach((el, i) => { const v = L.title[i] ?? 1; el.style.opacity = easeOut(v).toFixed(3); el.style.transform = `translate3d(0,${((1 - easeOut(v)) * 16).toFixed(1)}px,0)`; });
  if (foot) { foot.style.opacity = easeOut(L.foot).toFixed(3); foot.style.transform = `translate3d(0,${((1 - easeOut(L.foot)) * 10).toFixed(1)}px,0)`; }
  if (top) top.style.opacity = L.head.toFixed(3);
}

function applyDash(t) {
  if (!dash) return;
  const lit = ramp(t, 0.25, 0.45);
  dash.style.setProperty('--lit', (0.1 + 0.9 * lit).toFixed(3));
  // the self-test sweep: up to the stop and back, as the needles do when the key turns
  const up = easeIO(ramp(t, 0.5, 1.0)), down = easeIO(ramp(t, 1.05, 1.55));
  const sweep = up * (1 - down);
  const idle = t > 1.55 ? (0.85 / 8) * easeOut(ramp(t, 1.6, 2.0)) + Math.sin(t * 9) * 0.0016 : 0;
  needles.forEach((n, i) => {
    const v = i === 1 ? Math.max(sweep, idle) : sweep;     // the rev counter settles at idle
    n.setAttribute('transform', `rotate(${(-135 + 270 * v).toFixed(2)})`);
  });
  lamps.forEach((l) => {
    const off = parseFloat(l.dataset.off || '1.6'), on = parseFloat(l.dataset.on || '0.25');
    l.style.opacity = (t >= on && t < off ? 1 : 0.07).toFixed(2);
  });
  // one more mile: the last drum rolls from 9 to 0 as the lights come on
  if (odoLast) odoLast.setAttribute('transform', `translate(0 ${(-easeIO(ramp(t, 1.7, 2.2)) * 36).toFixed(2)})`);
}

// a stop's label never sits under the words, the action or the header (it is simply not shown there)
const keepClear = () => [document.querySelector('.o-title h1'), foot, top].filter(Boolean).map((el) => el.getBoundingClientRect());
function applyMarks(t) {
  const clear = marks.length ? keepClear() : [];
  for (const m of marks) {
    tmp.copy(m.p).project(cam);
    const x = (tmp.x * 0.5 + 0.5) * W, y = (-tmp.y * 0.5 + 0.5) * H;
    const v = easeOut(ramp(t, 1.35 + m.i * 0.16, 1.75 + m.i * 0.16));
    const wLabel = 14 + m.el.textContent.length * 8;
    const hidden = clear.some((r) => x + wLabel > r.left - 8 && x - 8 < r.right + 8 && y + 12 > r.top - 6 && y - 12 < r.bottom + 6);
    m.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    m.el.style.opacity = (tmp.z < 1 && !hidden ? v : 0).toFixed(3);
  }
}

function draw(t) { drawWith(t, levels(t)); }
function drawWith(t, L) {
  size();
  placeCamera(t);
  // the night comes up: sky, moon and the land's light
  const w = L.world;
  sky.material.uniforms.uK.value = 0.12 + 0.88 * w;
  ridgeNear.material.color.copy(HORIZON).multiplyScalar(0.42 * (0.2 + 0.8 * w));
  ridgeFar.material.color.copy(HORIZON).multiplyScalar(0.66 * (0.2 + 0.8 * w));
  hemi.intensity = (O === 'aerial' ? 1.0 : 0.55) * w;
  moon.intensity = (O === 'aerial' ? 1.1 : 1.6) * w;
  shared.uWorld.value = w;
  // the car's lights
  car.update(1 / 30, { distance: U0 * LENGTH, lean: 0, beam: L.beam, rpm: 0, time: t, head: 0.02 + 0.98 * L.beam, tail: 0.04 + 1.1 * L.tail });
  if (tailMat) tailMat.color.copy(TAIL_ON).multiplyScalar(0.05 + 0.95 * L.tail);
  if (lampMat) lampMat.color.setScalar(0.08 + 0.92 * L.beam);
  tailGlow.material.opacity = L.tail * 0.9;
  const seen = Math.max(w, 0.12 * L.tail, 0.3 * L.beam);
  for (const m of carMats) m.envMapIntensity = m.userData.env0 * (0.03 + 0.97 * seen);
  shared.uCarPos.value.copy(f0.pos); shared.uCarDir.value.copy(f0.flat); shared.uBeam.value = L.beam;
  lifeLine.uProgress.value = 0;   // the crimson record line starts when the drive does
  applyText(L); applyDash(t); applyMarks(t);
  post.render();
}

/* ---------- play, or hold still for filming ---------- */
// No loading screen. The words are there from the first frame; the night needs the 3D, so each opening
// holds at the moment its scene first matters until the car has loaded, then carries on from there.
const SCENE_FROM = { lights: 0.6, ignition: 1.7, aerial: 0 }[O];
const END = 4.2;                                  // after this nothing moves: stop drawing (battery, heat)
const fontsReady = Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]);
const startAt = num('t', -1);
window.__seek = (t) => { seeking = true; T = t; draw(t); return true; };
const carReady = car.ready;
// Ignition: the camera sits in the driver's seat, so the body and wheels are put away; the headlamps,
// their glow on the road and the beams stay switched on
if (O === 'ignition' && P.get('showcar') !== '1') carReady.then(() => car.group.children.forEach((ch, i) => {
  if (ch.isLight || ch.isObject3D && ch.parent === car.group && !ch.isMesh && !ch.isGroup) return;
  let solid = i === 0;
  ch.traverse((o) => { if (o.isMesh && (o.material?.isMeshStandardMaterial || o.material?.map?.image?.width === 128)) solid = true; });
  if (solid) ch.visible = false;
}));
// the car's reflections come up with the night: in the dark before the lights, the car is only its lamps
const carMats = [];
carReady.then(() => car.group.traverse((o) => {
  for (const m of [].concat(o.material || [])) if (m.envMap && !carMats.includes(m)) { m.userData.env0 = m.envMapIntensity; carMats.push(m); }
}));

let t0 = 0, readyAt = -1, sceneOn = false, still = false;
const wall = (now) => (now - t0) / 1000;
// the scene's clock: the wall clock, held at SCENE_FROM while the car loads, then running on from there
const sceneTime = (tw) => (readyAt < 0 ? Math.min(tw, SCENE_FROM) : readyAt <= SCENE_FROM ? tw : SCENE_FROM + (tw - readyAt));
function frame(now) {
  if (!seeking) {
    const tw = wall(now);
    if (!sceneOn) {                             // before the 3D: the words and the cluster only
      const L = levels(Math.min(tw, SCENE_FROM));
      L.title = levels(tw).title;
      applyText(L); applyDash(Math.min(tw, SCENE_FROM));
    } else if (!still) {
      T = sceneTime(tw);
      const L = levels(T); L.title = levels(tw).title;
      drawWith(T, L);
      if (T > END && tw > END) still = true;
    }
  }
  requestAnimationFrame(frame);
}
window.__replay = () => { t0 = performance.now(); readyAt = sceneOn ? 0 : -1; still = false; seeking = false; };
fontsReady.then(() => {
  window.__wordsOn = true;
  size();
  applyText(levels(0)); applyDash(0);
  t0 = performance.now();
  if (P.get('film') !== '1' && startAt < 0) requestAnimationFrame(frame);
});
Promise.all([fontsReady, carReady]).then(async () => {
  size();
  // compile everything before the first frame that needs it; in parallel where the browser can
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, cam); else renderer.compile(scene, cam); } catch { renderer.compile(scene, cam); }
  window.__ready = true;
  if (P.get('film') === '1') { draw(0); return; }
  if (startAt >= 0) { seeking = true; T = startAt; draw(T); return; }
  readyAt = wall(performance.now());
  sceneOn = true;
});
