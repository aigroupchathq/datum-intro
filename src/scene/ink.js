import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

/* The look: low-poly forms, drawn over in ink.
   - Fills are flat-shaded and dark, like soft graphite on black card.
   - Every edge is re-drawn twice in warm ink, slightly offset, like a pen sketch.
   - The ground carries survey contour lines and hatching in its shadows.
     (A "datum" is the reference level surveyors measure height from.) */

export const INK = new THREE.Color('#E9E3D3');
export const CRIMSON = new THREE.Color('#C8102E');
export const BG = new THREE.Color('#05070b');
/* The night of the Lights on opening, kept for the whole drive: a near-black zenith, a deep blue
   horizon behind the hills, and a haze a shade lighter than the ground for the distance. */
export const ZENITH = new THREE.Color('#03050a');
export const HORIZON = new THREE.Color('#161d2b');
export const HAZE = new THREE.Color('#0b0f17');

export const shared = {
  uCarPos: { value: new THREE.Vector3() },
  uCarDir: { value: new THREE.Vector3(0, 0, 1) },
  uBeam: { value: 0 },
  uFogNear: { value: 50 },
  uFogFar: { value: 120 },
  uTime: { value: 0 },
  // the opening: how much of the night is lit (0 black, 1 moonlit), and how much of the pen work shows
  uWorld: { value: 1 },
  uInk: { value: 1 },
  uHaze: { value: new THREE.Vector3(11 / 255, 15 / 255, 23 / 255) },   // HAZE, in the shaders' own (sRGB) terms
};

/* Fake headlights + fog, shared by the custom ground and road shaders. */
const common = /* glsl */`
  uniform vec3 uCarPos; uniform vec3 uCarDir; uniform float uBeam;
  uniform float uFogNear; uniform float uFogFar;
  uniform float uWorld; uniform float uInk; uniform vec3 uHaze;
  varying vec3 vW; varying float vDepth;
  float beam(vec3 w){
    vec2 d = w.xz - uCarPos.xz; float dist = length(d);
    float ang = dot(d / max(dist, 1e-3), normalize(uCarDir.xz));
    return uBeam * smoothstep(.80, .97, ang) * smoothstep(26., 3., dist) * smoothstep(.8, 2.4, dist)
         + uBeam * .35 * smoothstep(5., 0., dist);
  }
  float lineAA(float v, float w){ float fw = fwidth(v); if (fw < 1e-4) return 0.; float f = abs(fract(v - .5) - .5) / fw; return 1. - clamp(f / w, 0., 1.); }
  vec3 fogMix(vec3 c){ return mix(c, uHaze, smoothstep(uFogNear, uFogFar, vDepth)); }
  vec4 outLin(vec3 c){ return vec4(pow(max(c, 0.), vec3(2.2)), 1.); }
`;
const vert = /* glsl */`
  varying vec3 vW; varying float vDepth;
  #ifdef USE_U
  attribute float u; varying float vU;
  #endif
  void main(){
    vec4 w = modelMatrix * vec4(position, 1.);
    vW = w.xyz;
    #ifdef USE_U
    vU = u;
    #endif
    vec4 mv = viewMatrix * w; vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

/* Shadow receivers (proposed): the same vertex shader, plus three.js's shadow-map coordinates, so cast
   shadows from the car, walls and buildings can be drawn as ink hatching on the land and road. */
const vertS = /* glsl */`
  #include <common>
  #include <shadowmap_pars_vertex>
  varying vec3 vW; varying float vDepth;
  #ifdef USE_V
  attribute float v; varying float vV;
  #endif
  void main(){
    vec4 worldPosition = modelMatrix * vec4(position, 1.);
    vW = worldPosition.xyz;
    vec3 transformedNormal = normalMatrix * normal;
    #include <shadowmap_vertex>
    #ifdef USE_V
    vV = v;
    #endif
    vec4 mv = viewMatrix * worldPosition; vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const shadowPars = /* glsl */`
  #include <common>
  #include <packing>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  #include <shadowmask_pars_fragment>
  float hash2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
    return mix(mix(hash2(i), hash2(i + vec2(1., 0.)), u.x), mix(hash2(i + vec2(0., 1.)), hash2(i + vec2(1., 1.)), u.x), u.y); }
`;
const receiverUniforms = () => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...shared });

export function groundMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: receiverUniforms(), lights: true,
    vertexShader: vertS,
    fragmentShader: /* glsl */`
      ${shadowPars}
      ${common}
      void main(){
        float sh = 1. - getShadowMask();          // 1 inside a cast shadow
        vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
        if (n.y < 0.) n = -n;
        float lit = clamp(dot(n, normalize(vec3(-.45, .8, -.35))), 0., 1.);
        vec3 base = mix(vec3(.035,.036,.042), vec3(.115,.112,.118), lit) * (1. - .42 * sh) * uWorld;
        // survey contours every 1.2 m, a heavier "index" line every 6 m
        float c = lineAA(vW.y / 1.2, 1.0) * .22 + lineAA(vW.y / 6.0, 1.2) * .22;
        // hatching only in shadow
        float dark = max(1. - lit, sh * .92);      // cast shadows are cross-hatched, like the hills' own shade
        float h1 = lineAA((vW.x + vW.z) * .9, .9) * smoothstep(.42, .62, dark);
        float h2 = lineAA((vW.x - vW.z) * .9, .9) * smoothstep(.62, .8, dark);
        vec3 ink = vec3(.913,.89,.827);
        vec3 col = base + ink * (c + (h1 + h2) * .10) * uWorld * uInk;
        col += vec3(1., .86, .62) * beam(vW) * .22;
        gl_FragColor = outLin(fogMix(col));
      }`,
  });
}

export function roadMaterial({ edges = false } = {}) {
  return new THREE.ShaderMaterial({
    defines: edges ? { USE_V: 1 } : {},
    uniforms: receiverUniforms(), lights: true,
    vertexShader: vertS,
    fragmentShader: /* glsl */`
      ${shadowPars}
      ${common}
      #ifdef USE_V
      varying float vV;
      #endif
      void main(){
        float sh = 1. - getShadowMask();
        vec3 col = vec3(.10,.10,.11);
        // proposed: a smooth aggregate grain and the odd repair patch (was a blocky 16 cm speckle)
        col += (vnoise(vW.xz * 1.3) - .5) * .03 + (vnoise(vW.xz * 7.) - .5) * .02;
        col *= 1. - .07 * smoothstep(.7, .74, vnoise(vW.xz * .17 + 3.1));
        col *= 1. - .5 * sh;
        col += vec3(.913,.89,.827) * lineAA((vW.x + vW.z) * .9, .9) * sh * .06 * uInk;
        float seen = max(uWorld, beam(vW) * .9);
        col *= seen;
        #ifdef USE_V
        // white edge lines, as on a British B-road
        float av = abs(vV), fw = max(fwidth(av), 1e-4);
        float e = smoothstep(.835 - fw, .835 + fw, av) - smoothstep(.885 - fw, .885 + fw, av);
        col = mix(col, vec3(.78,.76,.7) * (1. - .45 * sh) * max(uWorld, beam(vW) * 1.4), e * .42);
        #endif
        col += vec3(1., .88, .66) * beam(vW) * .45;
        gl_FragColor = outLin(fogMix(col));
      }`,
  });
}

/* The centre line. Ahead of the car: pale ink dashes. Behind it: a solid crimson life line,
   drawn as you travel, like the record keeping every mile. */
export const lifeLine = { uProgress: { value: 0 }, uFrom: { value: 0 } };
export function centreLineMaterial() {
  return new THREE.ShaderMaterial({
    defines: { USE_U: 1 },
    uniforms: { ...shared, ...lifeLine, uLen: { value: 1 }, uQuiet: { value: new THREE.Vector2(-1, -1) } },
    vertexShader: vert,
    fragmentShader: /* glsl */`
      ${common}
      uniform float uProgress; uniform float uFrom; uniform float uLen; uniform vec2 uQuiet; varying float vU;
      void main(){
        float behind = step(uFrom, vU) * step(vU, uProgress);
        float dash = step(.5, fract(vU * uLen / 3.2));
        // proposed: no dashes ahead through painted words (uQuiet); the crimson line behind the car always shows
        float quiet = step(uQuiet.x, vU) * step(vU, uQuiet.y);
        if (behind < .5 && (dash < .5 || quiet > .5)) discard;
        vec3 ink = vec3(.913,.89,.827) * .75 * max(uWorld, beam(vW)) + beam(vW) * .3;
        vec3 col = mix(ink, vec3(.85,.07,.18), behind);
        gl_FragColor = outLin(fogMix(col));
      }`,
  });
}

/* Low-poly fill. */
export function fill(color = '#141417', opts = {}) {
  return new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts });
}

/* Ink line work: edges drawn twice with a tiny offset, like a quick pen sketch.
   Proposed: the strokes have a set weight in screen pixels (fat lines), instead of one device pixel,
   which on a 2x or 3x phone screen was a faint hairline. setInkResolution() keeps them in step. */
const fatMats = [];
export function inkMaterial({ color = INK, opacity = 1, width = 1 } = {}) {
  const m = new LineMaterial({ color, linewidth: width, transparent: opacity < 1, opacity, worldUnits: false });
  m.fog = true; m.userData.width = width;
  fatMats.push(m);
  return m;
}
export function setInkResolution(w, h, pr) {
  for (const m of fatMats) { m.resolution.set(w * pr, h * pr); m.linewidth = m.userData.width * pr; }
}
export function fatSegments(positions, material) {
  return new LineSegments2(new LineSegmentsGeometry().setPositions(positions), material);
}
export function fatLine(points, material) {
  const flat = []; for (const p of points) flat.push(p.x, p.y, p.z);
  const l = new Line2(new LineGeometry().setPositions(flat), material);
  l.computeLineDistances();
  return l;
}
const inkMatA = inkMaterial({ opacity: .88, width: .95 });
const inkMatB = inkMaterial({ opacity: .28, width: .65 });
const redMat = inkMaterial({ color: CRIMSON, width: 1.2 });
// the car's own outline: finer and quieter, so it reads as a solid red car, not a wireframe
const inkFine = inkMaterial({ opacity: .5, width: .75 });
export function inkLines(geometry, { angle = 28, red = false, jitter = 0.05, sketch = true, fine = false } = {}) {
  const g = new THREE.EdgesGeometry(geometry, angle);
  const pos = g.attributes.position.array;
  const group = new THREE.Group();
  const a = fatSegments(pos, red ? redMat : fine ? inkFine : inkMatA);
  group.add(a);
  if (!red && sketch && !fine) {
    const b = fatSegments(pos, inkMatB);
    b.position.set(jitter, jitter * 0.6, -jitter * 0.8);
    b.scale.setScalar(1.012);
    group.add(b);
  }
  return group;
}

/* A low-poly solid, filled and inked. */
export function solid(geometry, color, opts = {}) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(geometry, opts.material || fill(color));
  g.add(m);
  if (opts.ink !== false) g.add(inkLines(geometry, opts));
  g.userData.mesh = m;
  return g;
}

/* Hand-lettered labels (canvas textures). The camera looks down at a fixed tilt,
   so "upright" signs are tilted to face it, and "painted" text lies flat on the road. */
export const CAM_TILT = { value: 1.08 };
/* Where the camera reads the road from. Today's drive looks from in front (painted words read that way);
   the approved phone and desktop driver follows from behind and sets fromBehind before building the props. */
export const VIEW = { fromBehind: false };
export const readFrom = (yaw) => (VIEW.fromBehind ? Math.PI + yaw : 0);
export function label(text, {
  font = '600 64px Archivo, sans-serif', color = '#E9E3D3', bg = null, border = null,
  width = 4, padX = 28, height = null, painted = false, flip = true,
} = {}) {
  // proposed: lettered at twice the resolution, so signs and painted words stay sharp up close
  const SS = 2;
  font = font.replace(/(\d+)px/, (_, n) => `${n * SS}px`); padX *= SS;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = font;
  const lines = String(text).split('\n');
  const m = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const lh = parseInt(font.match(/(\d+)px/)[1], 10) * 1.15;
  c.width = Math.ceil(m + padX * 2);
  c.height = Math.ceil(lh * lines.length + padX * 1.1);
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); }
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = 6 * SS; ctx.strokeRect(5 * SS, 5 * SS, c.width - 10 * SS, c.height - 10 * SS); }
  ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  lines.forEach((l, i) => ctx.fillText(l, c.width / 2, padX * .55 + lh * (i + .5)));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const h = height ?? width * c.height / c.width;
  const w = height ? height * c.width / c.height : width;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: !painted, fog: true })
  );
  // flip: painted words read from behind the car, where the phone camera follows it (proposed)
  if (painted) { mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = flip && VIEW.fromBehind ? Math.PI : 0; mesh.renderOrder = 2; }
  else { mesh.rotation.x = -CAM_TILT.value; mesh.userData.upright = true; }  // upright signs can turn to face the camera
  mesh.userData.size = { w, h };
  return mesh;
}

/* The approved wordmark, lettered as a sign: DATUM 800 +0.02em, ATELIER 400 at 0.75 size, +0.16em, grey. */
export function wordmarkSign({ width = 5.2, px = 240 } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const big = `800 ${px}px Archivo, sans-serif`, small = `400 ${Math.round(px * 0.75)}px Archivo, sans-serif`;
  const track = (t, font, em) => { ctx.font = font; let w = 0; for (const ch of t) w += ctx.measureText(ch).width + em; return w - em; };
  const g = px * 0.44, a = track('DATUM', big, px * 0.02), b = track('ATELIER', small, px * 0.75 * 0.16);
  const pad = px * 0.3;
  c.width = Math.ceil(a + g + b + pad * 2); c.height = Math.ceil(px * 1.5);
  const draw = (t, font, em, x, col) => { ctx.font = font; ctx.fillStyle = col; ctx.textBaseline = 'alphabetic'; for (const ch of t) { ctx.fillText(ch, x, c.height * 0.7); x += ctx.measureText(ch).width + em; } };
  draw('DATUM', big, px * 0.02, pad, '#FFFFFF');
  draw('ATELIER', small, px * 0.75 * 0.16, pad + a + g, '#A1A1AA');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const h = width * c.height / c.width;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: true }));
  mesh.rotation.x = -CAM_TILT.value; mesh.userData.upright = true; mesh.userData.size = { w: width, h };
  return mesh;
}

/* A keeper-change marker: a filled crimson diamond, as in the app's timeline, painted on the road. */
export function diamond(size = 1.4) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color: CRIMSON, fog: true }));
  m.rotation.x = -Math.PI / 2; m.rotation.z = Math.PI / 4; m.renderOrder = 3;
  return m;
}
