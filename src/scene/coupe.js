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
    idx.push(a, b, a + 1, a + 1, b, b + 1);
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
function cabinGeometry({ nz = 60, nt = 28, from = 0, to = 1 } = {}) {
  const pos = [], idx = [];
  const z0 = -1.68, z1 = 0.64;
  for (let i = 0; i <= nz; i++) {
    const z = lerp(z0, z1, i / nz);
    const yt = cabTop(z), base = topLine(z) - 0.04, w = cabW(z);
    for (let j = 0; j <= nt; j++) {
      const a = lerp(from, to, j / nt) * Math.PI / 2;      // 0 = side at the belt, PI/2 = roof centre
      const x = w * Math.pow(Math.cos(a), 2 / 3.2) * lerp(1, 0.86, Math.sin(a));
      const y = base + (Math.max(yt, base) - base) * Math.pow(Math.sin(a), 2 / 3.2);
      pos.push(x, y, z);
    }
  }
  const row = nt + 1;
  for (let i = 0; i < nz; i++) for (let j = 0; j < nt; j++) {
    const a = i * row + j, b = a + row;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = g.clone(); m.scale(-1, 1, 1);
  const mi = m.index.array; for (let k = 0; k < mi.length; k += 3) { const t = mi[k]; mi[k] = mi[k + 1]; mi[k + 1] = t; }
  const out = mergeGeometries([g, m]);
  out.computeVertexNormals();
  return out;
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
    color: new THREE.Color('#8a0618'), metalness: 0.25, roughness: 0.42,
    clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.3,
  });
  // the pressed-in arch liners darken to black through a vertex attribute
  paint.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float dark; varying float vDark;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDark = dark;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDark;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb *= 1. - .93 * smoothstep(.15, .6, vDark);');
  };
  const glass = new THREE.MeshPhysicalMaterial({ color: '#050608', metalness: 0.2, roughness: 0.03, clearcoat: 1, envMapIntensity: 2.2 });
  const trim = new THREE.MeshStandardMaterial({ color: '#0d0d10', roughness: 0.55, metalness: 0.2 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#c9ccd3', metalness: 1, roughness: 0.18 });
  const lampMat = new THREE.MeshBasicMaterial({ color: '#fff4dc', toneMapped: false });
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff1f3a').multiplyScalar(1.4), toneMapped: false });

  const bodyMesh = new THREE.Mesh(bodyGeometry(), paint);
  group.add(bodyMesh);
  group.add(new THREE.Mesh(cabinGeometry({ from: 0, to: 1 }), glass));
  // the roof panel: the top of the glasshouse, in paint, sat a hair proud of the glass
  const roof = new THREE.Mesh(cabinGeometry({ from: 0.6, to: 1, nz: 40 }), paint);
  roof.scale.set(1.012, 1.0, 0.8); roof.position.set(0, 0.008, -0.17);
  group.add(roof);

  // a fine chrome waistline and a black sill
  const belt = (y, z0, z1, mat, r = 0.008) => {
    for (const sx of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 40; i++) { const z = lerp(z0, z1, i / 40); pts.push(new THREE.Vector3(sx * (halfW(z) * 0.985 + 0.004), typeof y === 'function' ? y(z) : y, z)); }
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, r, 6), mat));
    }
  };
  belt(0.31, -0.85, 0.88, trim, 0.03);

  // front: flush lamp units under smoked covers, indicators below
  const popups = [];
  for (const sx of [-1, 1]) {
    const unit = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.075, 0.02), trim);
    unit.position.set(sx * 0.47, 0.54, 2.115); unit.rotation.x = -0.35; group.add(unit);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.05), lampMat);
    lens.position.set(sx * 0.47, 0.54, 2.127); lens.rotation.x = -0.35; group.add(lens);
    const ind = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.035, 0.02), new THREE.MeshBasicMaterial({ color: '#ffb347', toneMapped: false }));
    ind.position.set(sx * 0.5, 0.42, 2.12); group.add(ind);
  }
  const slot = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 0.04), trim);
  slot.position.set(0, 0.37, 2.15); group.add(slot);

  // rear: one full-width lamp bar, a plate, twin pipes, a ducktail lip
  const tz = -2.13;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.09, 0.03), tailMat);
  tail.position.set(0, 0.74, tz - 0.012); group.add(tail);
  const tailFrame = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.13, 0.02), trim);
  tailFrame.position.set(0, 0.74, tz); group.add(tailFrame);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.11, 0.015), new THREE.MeshStandardMaterial({ color: '#e8e2cf', roughness: 0.6 }));
  plate.position.set(0, 0.52, tz - 0.035); group.add(plate);
  for (const sx of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.16, 16, 1, true), chrome);
    pipe.rotation.x = Math.PI / 2; pipe.position.set(sx * 0.38, 0.3, tz - 0.04); group.add(pipe);
  }
  const lip = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.025, 0.16), paint);
  lip.position.set(0, topLine(-2.05) + 0.02, -2.02); lip.rotation.x = -0.12; group.add(lip);

  // door mirrors on slim stalks
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 10), paint);
    m.scale.set(0.8, 0.6, 1.2); m.position.set(sx * 0.84, 0.9, 0.48); group.add(m);
  }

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
