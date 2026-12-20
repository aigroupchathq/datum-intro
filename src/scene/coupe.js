import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* The Datum coupé: a sculpted, fictional early-90s wedge coupé, modelled in code.
   Not any real make or model. Forward is +Z, about 4.4 m long and 1.78 m wide, wheels on y = 0.

   The body is lofted: a run of cross-sections from tail to nose, each a rounded "superellipse"
   whose width, shoulder and height follow smooth curves. That gives continuous, curved panels
   (a real car's surfaces) rather than an extruded slab. Wheel arches are pressed into the flanks,
   and the glasshouse is a second, narrower loft sitting on the shoulders. */

const L = 2.2;                 // half length
const SS = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const lerp = THREE.MathUtils.lerp;

// Piecewise-smooth curve through [z, value] keys (monotone z), eased between keys.
function curve(keys) {
  return (z) => {
    if (z <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [z1, v1] = keys[i];
      if (z <= z1) {
        const [z0, v0] = keys[i - 1];
        const t = (z - z0) / (z1 - z0);
        return lerp(v0, v1, t * t * (3 - 2 * t));
      }
    }
    return keys[keys.length - 1][1];
  };
}

// ---- body lines (z from tail -2.2 to nose +2.2) ----
const topLine = curve([[-2.2, 0.80], [-2.08, 0.90], [-1.6, 0.93], [-0.4, 0.90], [0.62, 0.86], [1.7, 0.74], [2.12, 0.64], [2.2, 0.52]]);
const botLine = curve([[-2.2, 0.40], [-2.0, 0.30], [-1.7, 0.27], [1.7, 0.27], [2.05, 0.30], [2.2, 0.36]]);
const shoulder = curve([[-2.2, 0.64], [-1.8, 0.72], [0, 0.71], [1.5, 0.69], [2.2, 0.5]]);   // height of the widest point
const halfW = (z) => 0.89 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(z) / L, 7)), 1 / 7) * (z > 1.4 ? lerp(1, 0.93, SS(1.4, 2.2, z)) : 1);
const WHEELS = [[1.36, 0.34], [-1.32, 0.34]];       // [z, radius]
const ARCH_R = 0.42;

function bodyGeometry({ nz = 120, nt = 56 } = {}) {
  const pos = [], idx = [], col = [];
  for (let i = 0; i <= nz; i++) {
    const z = lerp(-L, L, i / nz);
    const w = halfW(z), yt = topLine(z), yb = botLine(z), ys = shoulder(z);
    for (let j = 0; j <= nt; j++) {
      // angle round the section: 0 = bottom centre, PI = top centre (right side; mirrored later)
      const a = (j / nt) * Math.PI;
      const s = Math.sin(a), c = -Math.cos(a);       // c: -1 bottom .. +1 top
      const n = c > 0 ? 3.2 : 5;                      // rounder over the top, squarer under
      const xs = Math.pow(Math.abs(s), 2 / n);
      let y = c > 0 ? ys + (yt - ys) * Math.pow(c, 2 / n) : ys - (ys - yb) * Math.pow(-c, 2 / n);
      // tumblehome: the flank leans in above the shoulder
      let x = w * xs * (c > 0 ? lerp(1, 0.9, Math.pow(c, 1.4)) : 1);
      let dark = 0;
      // press the wheel arches into the flank
      for (const [wz, wr] of WHEELS) {
        const d = Math.hypot(z - wz, y - wr);
        if (c > -0.95 && c < 0.3) {
          const k = (1 - SS(ARCH_R - 0.015, ARCH_R + 0.03, d)) * (1 - SS(ys - 0.07, ys - 0.015, y));
          if (k > 0) { x = lerp(x, w * 0.62, k); dark = Math.max(dark, k * (1 - SS(ys - 0.24, ys - 0.16, y))); }
        }
      }
      pos.push(x, y, z);
      col.push(dark);
    }
  }
  const row = nt + 1;
  for (let i = 0; i < nz; i++) for (let j = 0; j < nt; j++) {
    const a = i * row + j, b = a + row;
    idx.push(a, a + 1, b, a + 1, b + 1, b);          // wound so the faces point outwards
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('dark', new THREE.Float32BufferAttribute(col, 1));
  g.setIndex(idx);
  // mirror to the left side
  const m = g.clone(); m.scale(-1, 1, 1);
  const mi = m.index.array; for (let k = 0; k < mi.length; k += 3) { const t = mi[k]; mi[k] = mi[k + 1]; mi[k + 1] = t; }
  const out = mergeGeometries([g, m]);
  out.computeVertexNormals();
  return out;
}

// The glasshouse: from the screen base (z 0.62) to the tail of the roof (z -1.62)
const cabTop = curve([[-1.7, 0.90], [-1.45, 1.06], [-1.0, 1.27], [-0.55, 1.31], [-0.1, 1.29], [0.62, 0.86]]);
const cabW = curve([[-1.7, 0.6], [-1.0, 0.65], [0, 0.66], [0.62, 0.72]]);
// Which parts of the glasshouse are painted: the roof, the A-pillars and the sail panels
// behind the side windows. t runs from the belt (0) to the roof centre (1).
function cabinIsPaint(z, t) {
  if (t > 0.62 && z > -1.42 && z < -0.12) return true;   // roof skin
  if (t > 0.5 && t < 0.64 && z >= -0.12) return true;    // A-pillar
  if (t < 0.64 && z < -0.98) return true;                 // sail panel (C-pillar)
  return t < 0.04;                                        // a painted lip along the belt
}
function cabinGeometry({ nz = 96, nt = 44 } = {}) {
  const z0 = -1.68, z1 = 0.64, row = nt + 1;
  const R = [];
  for (let i = 0; i <= nz; i++) {
    const z = lerp(z0, z1, i / nz);
    const yt = cabTop(z), base = topLine(z) - 0.04, w = cabW(z);
    for (let j = 0; j <= nt; j++) {
      const a = (j / nt) * Math.PI / 2;      // 0 = side at the belt, PI/2 = roof centre
      const x = w * Math.pow(Math.cos(a), 2 / 4.2) * lerp(1, 0.84, Math.sin(a));
      const y = base + (Math.max(yt, base) - base) * Math.pow(Math.sin(a), 2 / 4.2);
      R.push(x, y, z);
    }
  }
  const n = R.length / 3;
  const pos = R.concat(R.map((v, k) => (k % 3 === 0 ? -v : v)));   // the left side, mirrored
  const glassIdx = [], paintIdx = [];
  for (let i = 0; i < nz; i++) for (let j = 0; j < nt; j++) {
    const a = i * row + j, b = a + row;
    const zm = lerp(z0, z1, (i + 0.5) / nz), tm = (j + 0.5) / nt;
    const out = cabinIsPaint(zm, tm) ? paintIdx : glassIdx;
    out.push(a, a + 1, b, a + 1, b + 1, b);                         // right, facing out
    out.push(n + a, n + b, n + a + 1, n + a + 1, n + b, n + b + 1); // left, facing out
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(glassIdx.concat(paintIdx));
  g.addGroup(0, glassIdx.length, 0);
  g.addGroup(glassIdx.length, paintIdx.length, 1);
  g.computeVertexNormals();
  return g;
}

/* Details that hug the body: each is a thin ribbon laid on the surface, found by casting rays
   at the body, so lamps, lines and the plate sit exactly on the panels whatever their curve. */
const ray = new THREE.Raycaster();
function hitOn(mesh, o, d) {
  ray.set(o, d.clone().normalize());
  const h = ray.intersectObject(mesh, false)[0];
  if (!h) return null;
  const nrm = h.face.normal.clone();
  if (nrm.dot(d) > 0) nrm.negate();
  return { p: h.point.clone(), n: nrm };
}
const UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);
const across = (dir) => (n) => dir.clone().addScaledVector(n, -dir.dot(n)).normalize();
function ribbon(samples, width, cross, off = 0.003) {
  samples = samples.filter(Boolean);
  const pos = [], idx = [];
  for (const { p, n } of samples) {
    const c = cross(n), q = p.clone().addScaledVector(n, off);
    pos.push(...q.clone().addScaledVector(c, -width / 2).toArray(), ...q.clone().addScaledVector(c, width / 2).toArray());
  }
  for (let i = 0; i < samples.length - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  // u runs along the strip (0 at its first sample), v across it, so a strip can carry a texture
  const uv = samples.flatMap((_, i) => { const u = i / Math.max(1, samples.length - 1); return [u, 0, u, 1]; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // face outwards, along the panel
  const nv = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, 0);
  if (samples.length && nv.dot(samples[0].n) < 0) {
    const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k]; ix[k] = ix[k + 1]; ix[k + 1] = t; }
    g.computeVertexNormals();
  }
  return g;
}
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

/* Lamp glass, drawn once on a small canvas. Headlamps: two lit cells, dipped and main, under a
   fluted cover. u runs from the inner end of the lamp to the outer. */
function lensTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#3a3733'; g.fillRect(0, 0, 256, 64);
  for (const [x0, x1] of [[10, 118], [132, 246]]) {
    const cx = (x0 + x1) / 2, r = g.createRadialGradient(cx, 32, 2, cx, 32, (x1 - x0) * 0.62);
    r.addColorStop(0, '#ffffff'); r.addColorStop(0.45, '#f3ead8'); r.addColorStop(1, '#8d867a');
    g.fillStyle = r; g.beginPath(); if (g.roundRect) g.roundRect(x0, 9, x1 - x0, 46, 10); else g.rect(x0, 9, x1 - x0, 46); g.fill();
  }
  g.fillStyle = 'rgba(0,0,0,.13)';
  for (let y = 4; y < 64; y += 6) g.fillRect(0, y, 256, 2);         // the fluting of the cover
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/* The tail band: fine vertical ribs, brightest at the outer ends where the stop lamps sit,
   and a darker run across the middle. */
function tailTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 32;
  const g = c.getContext('2d');
  const run = g.createLinearGradient(0, 0, 512, 0);
  run.addColorStop(0, '#ffffff'); run.addColorStop(0.2, '#e6e6e6'); run.addColorStop(0.32, '#7a7a7a');
  run.addColorStop(0.68, '#7a7a7a'); run.addColorStop(0.8, '#e6e6e6'); run.addColorStop(1, '#ffffff');
  g.fillStyle = run; g.fillRect(0, 0, 512, 32);
  g.fillStyle = 'rgba(0,0,0,.35)';
  for (let x = 0; x < 512; x += 8) g.fillRect(x, 0, 2, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function wheel(paintless) {
  const g = new THREE.Group();
  // tyre: a lathed section with rounded shoulders
  const prof = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI;
    prof.push(new THREE.Vector2(0.27 + Math.sin(a) * 0.075, -Math.cos(a) * 0.115));
  }
  const tyre = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), paintless.tyre);
  tyre.rotation.z = Math.PI / 2; g.add(tyre);
  // rim: a dished face with a lip
  const rimProf = [[0.0, 0.07], [0.06, 0.075], [0.2, 0.09], [0.245, 0.1], [0.255, 0.06], [0.262, -0.1]].map(([r, y]) => new THREE.Vector2(r, y));
  const rim = new THREE.Mesh(new THREE.LatheGeometry(rimProf, 40), paintless.rim);
  rim.rotation.z = -Math.PI / 2; g.add(rim);
  // eight flat spokes (a period "telephone dial" feel without copying anyone's)
  const sp = [];
  for (let k = 0; k < 8; k++) {
    const b = new THREE.BoxGeometry(0.02, 0.17, 0.05).translate(0.105, 0.125, 0);
    b.applyMatrix4(new THREE.Matrix4().makeRotationX((k / 8) * Math.PI * 2));
    sp.push(b);
  }
  g.add(new THREE.Mesh(mergeGeometries(sp), paintless.spoke));
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.03, 20), paintless.rim);
  hub.rotation.z = Math.PI / 2; hub.position.x = 0.11; g.add(hub);
  return g;
}

export function buildCoupe() {
  const group = new THREE.Group();

  const paint = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#7a0416'), metalness: 0.3, roughness: 0.4,
    clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.3,
  });
  // the pressed-in arch liners darken to black through a vertex attribute
  paint.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float dark; varying float vDark;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDark = dark;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDark;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb *= 1. - .93 * smoothstep(.15, .6, vDark);');
  };
  const glass = new THREE.MeshPhysicalMaterial({ color: '#050608', metalness: 0.2, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.14 });
  const trim = new THREE.MeshStandardMaterial({ color: '#0d0d10', roughness: 0.55, metalness: 0.2 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#c9ccd3', metalness: 1, roughness: 0.18 });
  const lampMat = new THREE.MeshBasicMaterial({ color: '#fff4dc', map: lensTexture(), toneMapped: false });
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff1f3a').multiplyScalar(1.4), map: tailTexture(), toneMapped: false });

  const bodyMesh = new THREE.Mesh(bodyGeometry(), paint);
  group.add(bodyMesh);
  group.add(new THREE.Mesh(cabinGeometry(), [glass, paint]));

  const lay = (geo, mat) => { const m = new THREE.Mesh(geo, mat); group.add(m); return m; };
  const front = (x, y) => hitOn(bodyMesh, new THREE.Vector3(x, y, 4), new THREE.Vector3(0, 0, -1));
  const back = (x, y) => hitOn(bodyMesh, new THREE.Vector3(x, y, -4), new THREE.Vector3(0, 0, 1));
  const side = (sx, y, z) => hitOn(bodyMesh, new THREE.Vector3(sx * 3, y, z), new THREE.Vector3(-sx, 0, 0));
  const horiz = across(UP), vert = across(FWD);
  const amber = new THREE.MeshBasicMaterial({ color: '#8a5313' });
  const shut = new THREE.MeshBasicMaterial({ color: '#160205' });

  // front: slim lamps under smoked covers at the corners of the nose, indicators and an intake below
  for (const sx of [-1, 1]) {
    lay(ribbon(span(sx * 0.24, sx * 0.62, 14).map((x) => front(x, 0.5)), 0.11, horiz, 0.002), trim);
    lay(ribbon(span(sx * 0.27, sx * 0.59, 14).map((x) => front(x, 0.5)), 0.06, horiz, 0.004), lampMat);
    lay(ribbon(span(sx * 0.42, sx * 0.6, 8).map((x) => front(x, 0.41)), 0.03, horiz, 0.003), amber);
  }
  lay(ribbon(span(-0.32, 0.32, 16).map((x) => front(x, 0.4)), 0.05, horiz, 0.002), trim);

  // rear: a full-width lamp band in a dark surround, a plate, twin pipes and a ducktail lip
  lay(ribbon(span(-0.63, 0.63, 30).map((x) => back(x, 0.74)), 0.13, horiz, 0.002), trim);
  lay(ribbon(span(-0.6, 0.6, 30).map((x) => back(x, 0.74)), 0.07, horiz, 0.004), tailMat);
  lay(ribbon(span(-0.25, 0.25, 10).map((x) => back(x, 0.53)), 0.11, horiz, 0.003), new THREE.MeshStandardMaterial({ color: '#e8e2cf', roughness: 0.6 }));
  for (const sx of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.2, 16, 1, true), chrome);
    pipe.rotation.x = Math.PI / 2; pipe.position.set(sx * 0.38, 0.32, -2.1); group.add(pipe);
  }
  const lip = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.022, 0.15), paint);
  lip.position.set(0, topLine(-2.06) + 0.015, -2.04); lip.rotation.x = -0.14; group.add(lip);

  // flanks: door shut lines, a handle, a sill and the door mirrors
  for (const sx of [-1, 1]) {
    for (const z of [0.6, -0.93]) lay(ribbon(span(0.34, shoulder(z) - 0.025, 14).map((y) => side(sx, y, z)), 0.007, vert, 0.0015), shut);
    lay(ribbon(span(-0.84, -0.68, 6).map((z) => side(sx, shoulder(z) - 0.075, z)), 0.022, horiz, 0.003), trim);
    lay(ribbon(span(-0.86, 0.9, 30).map((z) => side(sx, 0.33, z)), 0.06, horiz, 0.002), trim);
    // a teardrop pod on a short stalk at the foot of the A-pillar
    const at = side(sx, 0.8, 0.46);
    if (at) {
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 12), paint);
      pod.scale.set(0.75, 0.62, 1.3); pod.position.copy(at.p).add(new THREE.Vector3(sx * 0.11, 0.1, 0)); group.add(pod);
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.025, 0.05), trim);
      stalk.position.copy(at.p).add(new THREE.Vector3(sx * 0.05, 0.06, 0)); group.add(stalk);
    }
  }
  const popups = [];

  // wheels
  const mats = {
    tyre: new THREE.MeshStandardMaterial({ color: '#0c0c0d', roughness: 0.88 }),
    rim: new THREE.MeshStandardMaterial({ color: '#b5b8bf', metalness: 1, roughness: 0.26 }),
    spoke: new THREE.MeshStandardMaterial({ color: '#8d9098', metalness: 1, roughness: 0.32 }),
  };
  const wheels = [];
  for (const [wz, r] of WHEELS) for (const sx of [-1, 1]) {
    const w = wheel(mats);
    if (sx < 0) w.scale.x = -1;
    w.position.set(sx * 0.74, r, wz);
    wheels.push({ node: w, r });
  }

  return { group, popups, lampMat, tailMat, wheels };
}
