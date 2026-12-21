import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { curve, frameAt, LENGTH, ROAD_HALF, terrainHeight, nearest, rng } from './path.js';
import { groundMaterial, roadMaterial, centreLineMaterial, INK, inkMaterial, fatSegments, fatLine } from './ink.js';

/* The road ribbon, its inked edges, the life line, the land and the trees. */

export function buildRoad(scene) {
  const n = 900, f = {};
  const pos = [], idx = [], cpos = [], cu = [], left = [], right = [], leftB = [], rightB = [], across = [];
  const r = rng(7);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    frameAt(u, f);
    const y = f.pos.y + 0.02;
    const L = f.pos.clone().addScaledVector(f.right, -ROAD_HALF);
    const R = f.pos.clone().addScaledVector(f.right, ROAD_HALF);
    pos.push(L.x, y, L.z, R.x, y, R.z); across.push(-1, 1);
    // centre line: a thin strip carrying its distance along the road
    // proposed for phones: a bolder record line (0.34 m, was 0.16 m), so the crimson reads at 390px
    const cl = f.pos.clone().addScaledVector(f.right, -0.17), cr = f.pos.clone().addScaledVector(f.right, 0.17);
    cpos.push(cl.x, y + 0.02, cl.z, cr.x, y + 0.02, cr.z); cu.push(u, u);
    if (i < n) {
      const a = i * 2;
      // fix (proposed): these triangles faced down, so the road and its crimson life line were never drawn from above
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    // sketchy edges: the main stroke, plus a lighter second pass that wanders a little
    const e = 0.18;
    left.push(L.clone().addScaledVector(f.right, e).setY(y + 0.03));
    right.push(R.clone().addScaledVector(f.right, -e).setY(y + 0.03));
    const j = () => (r() - 0.5) * 0.12;
    leftB.push(L.clone().addScaledVector(f.right, e + 0.1 + j()).setY(y + 0.03));
    rightB.push(R.clone().addScaledVector(f.right, -e - 0.1 + j()).setY(y + 0.03));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('v', new THREE.Float32BufferAttribute(across, 1));   // across the road, -1 to 1 (edge lines)
  g.setIndex(idx);
  g.computeVertexNormals();
  const road = new THREE.Mesh(g, roadMaterial({ edges: true }));
  road.receiveShadow = true;
  scene.add(road);

  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3));
  cg.setAttribute('u', new THREE.Float32BufferAttribute(cu, 1));
  cg.setIndex(idx);
  const cm = centreLineMaterial();
  cm.uniforms.uLen.value = LENGTH;
  const centre = new THREE.Mesh(cg, cm);
  centre.renderOrder = 2;
  scene.add(centre);

  const strong = inkMaterial({ opacity: .9, width: 1.0 });
  const faint = inkMaterial({ opacity: .22, width: .6 });
  for (const [pts, m] of [[left, strong], [right, strong], [leftB, faint], [rightB, faint]]) scene.add(fatLine(pts, m));
  return { road, centre };
}

export function buildLand(scene, { mobile }) {
  const W = 190, D = 520, sx = mobile ? 70 : 105, sz = mobile ? 190 : 290;
  const g = new THREE.PlaneGeometry(W, D, sx, sz);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, D / 2 - 40);
  const p = g.attributes.position;
  const r = rng(3);
  for (let i = 0; i < p.count; i++) {
    // a little jitter keeps the facets from looking like a grid
    const x = p.getX(i) + (r() - .5) * 0.9, z = p.getZ(i) + (r() - .5) * 0.9;
    p.setXYZ(i, x, terrainHeight(x, z), z);
  }
  g.computeVertexNormals();
  const land = new THREE.Mesh(g, groundMaterial());
  land.receiveShadow = true;
  scene.add(land);
  return land;
}

export function buildTrees(scene, { mobile, avoid = [] }) {
  const r = rng(11);
  const fills = [], edges = [];
  const variants = [
    () => { const a = new THREE.ConeGeometry(1.4, 3.2, 5); a.translate(0, 2.6, 0); const b = new THREE.ConeGeometry(1.0, 2.4, 5); b.translate(0, 4.1, 0); const t = new THREE.CylinderGeometry(.18, .22, 1.2, 4); t.translate(0, .6, 0); return [a, b, t]; },
    () => { const a = new THREE.IcosahedronGeometry(1.5, 0); a.translate(0, 2.8, 0); const t = new THREE.CylinderGeometry(.16, .2, 1.8, 4); t.translate(0, .9, 0); return [a, t]; },
    () => { const a = new THREE.ConeGeometry(1.0, 4.4, 4); a.translate(0, 2.9, 0); const t = new THREE.CylinderGeometry(.12, .16, 1, 4); t.translate(0, .5, 0); return [a, t]; },
  ];
  const count = mobile ? 230 : 420;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
  let placed = 0, tries = 0;
  while (placed < count && tries++ < count * 12) {
    const x = (r() - .5) * 170, z = -30 + r() * 480;
    const n = nearest(x, z, 30);
    if (n.d < 4.5) continue;
    if (n.d < 9 && r() < .75) continue;                // keep verges mostly clear
    if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < a.r)) continue;
    const y = terrainHeight(x, z);
    const parts = variants[Math.floor(r() * variants.length)]();
    const sc = 0.7 + r() * 0.8;
    q.setFromAxisAngle(v.set(0, 1, 0), r() * Math.PI * 2);
    m.compose(new THREE.Vector3(x, y - 0.1, z), q, s.set(sc, sc * (0.85 + r() * .4), sc));
    for (const part of parts) {
      const pg = part.index ? part.toNonIndexed() : part.clone();
      pg.deleteAttribute('uv');
      pg.applyMatrix4(m);
      fills.push(pg);
      const eg = new THREE.EdgesGeometry(part, 20);
      eg.applyMatrix4(m);
      edges.push(eg);
    }
    placed++;
  }
  const fillGeo = mergeGeometries(fills.map((g) => { g.deleteAttribute('normal'); return g; }));
  fillGeo.computeVertexNormals();
  const trees = new THREE.Mesh(fillGeo, new THREE.MeshLambertMaterial({ color: '#15171a', flatShading: true }));
  trees.castShadow = true;
  scene.add(trees);
  const edgeGeo = mergeGeometries(edges);
  // phones: the trees are background, so their ink stays a thin line (much less for the graphics chip)
  if (mobile) scene.add(new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: .5 })));
  else scene.add(fatSegments(edgeGeo.attributes.position.array, inkMaterial({ opacity: .45, width: .7 })));
}


/* Dry-stone walls and hedgerows along the verges (proposed): the British B-road character, drawn in the
   same ink. Walls get coursed stone lines and joints; hedges a soft, uneven top. They stay clear of every
   stop's scenery and of any apron or side road. */
export function buildWalls(scene, { mobile, avoid = [] }) {
  const r = rng(29);
  const step = 1.1, n = Math.floor(LENGTH / step);
  const pos = [], idx = [], ink = [], f = {};
  // close to the land's own tone, so they frame the road without becoming barriers
  const wallMat = new THREE.MeshLambertMaterial({ color: '#2b2b31', flatShading: true, side: THREE.DoubleSide });
  const hedgeMat = new THREE.MeshLambertMaterial({ color: '#222624', flatShading: true, side: THREE.DoubleSide });
  const runs = { wall: [], hedge: [] };
  let i = Math.floor(16 / step), side = 1;
  while (i < n - Math.floor(14 / step)) {
    const len = Math.floor((20 + r() * 26) / step), gap = Math.floor((14 + r() * 26) / step);
    const kind = r() < 0.62 ? 'wall' : 'hedge';
    const sides = r() < 0.3 ? [side, -side] : [side];
    for (const sd of sides) {
      let run = [];
      for (let k = i; k < Math.min(n, i + len); k++) {
        frameAt(k / n, f);
        const off = ROAD_HALF + (kind === 'wall' ? 3.6 : 4.1);
        const p = f.pos.clone().addScaledVector(f.right, sd * off);
        const clear = nearest(p.x, p.z, 20).d > off - ROAD_HALF - 0.6 && !avoid.some((a) => Math.hypot(a.x - p.x, a.z - p.z) < a.r);
        if (clear) { p.y = terrainHeight(p.x, p.z); run.push({ p, right: f.right.clone().multiplyScalar(sd) }); }
        else { if (run.length > 4) runs[kind].push(run); run = []; }
      }
      if (run.length > 4) runs[kind].push(run);
    }
    i += len + gap; side = -side;
  }
  const geos = { wall: [], hedge: [] };
  for (const kind of ['wall', 'hedge']) {
    for (const run of runs[kind]) {
      const P = [], I = [];
      run.forEach(({ p, right }, k) => {
        const h = kind === 'wall' ? 0.72 + (r() - .5) * 0.08 : 1.1 + (r() - .5) * 0.25;
        const wb = kind === 'wall' ? 0.27 : 0.58, wt = kind === 'wall' ? 0.19 : 0.36 + r() * 0.1;
        const y0 = p.y - 0.15;
        for (const [o, y] of [[-wb, y0], [-wt, p.y + h], [wt, p.y + h], [wb, y0]]) {
          const q = p.clone().addScaledVector(right, o); P.push(q.x, y, q.z);
        }
        if (k > 0) {
          const a = (k - 1) * 4, b = k * 4;
          for (let s2 = 0; s2 < 3; s2++) I.push(a + s2, b + s2, a + s2 + 1, a + s2 + 1, b + s2, b + s2 + 1);
        }
        // ink: the top edges, and (walls) stone courses and joints, (hedges) a few leaf ticks
        if (k > 0) {
          const pa = run[k - 1].p, ra = run[k - 1].right;
          const top = (pp, rr, o, hh) => pp.clone().addScaledVector(rr, o).setY(pp.y + hh);
          const ha = kind === 'wall' ? 0.72 : 1.1, hb = ha;
          for (const o of [-wt, wt]) { const A = top(pa, ra, o, ha), B = top(p, right, o, hb); ink.push(A.x, A.y, A.z, B.x, B.y, B.z); }
          if (kind === 'wall' && !mobile || kind === 'wall' && k % 2 === 0) {
            for (const course of [0.26, 0.5]) for (const o of [-1, 1]) {
              const w = THREE.MathUtils.lerp(wb, wt, course / 0.72) * o;
              const j = (r() - .5) * 0.05;
              const A = top(pa, ra, w, course + j), B = top(p, right, w, course - j);
              ink.push(A.x, A.y, A.z, B.x, B.y, B.z);
              if (r() < 0.7) { const t = r(); const C = A.clone().lerp(B, t), D = C.clone(); D.y += 0.24; ink.push(C.x, C.y, C.z, D.x, D.y, D.z); }
            }
          }
          if (kind === 'hedge' && r() < 0.6) { const C = top(p, right, (r() - .5) * 0.5, 0.9 + r() * 0.2), D = C.clone(); D.y += 0.16; D.x += 0.1; ink.push(C.x, C.y, C.z, D.x, D.y, D.z); }
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setIndex(I);
      geos[kind].push(g.toNonIndexed());
    }
  }
  for (const kind of ['wall', 'hedge']) {
    if (!geos[kind].length) continue;
    const g = mergeGeometries(geos[kind]); g.computeVertexNormals();
    const m = new THREE.Mesh(g, kind === 'wall' ? wallMat : hedgeMat);
    m.castShadow = true;
    m.userData.fadesWithInk = true;   // without their ink they read as black slabs, so the start hides them (drive.js)
    scene.add(m);
  }
  if (ink.length) {
    if (mobile) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ink, 3)); scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: .5 }))); }
    else scene.add(fatSegments(ink, inkMaterial({ opacity: .5, width: .7 })));
  }
  return { walls: runs.wall.length, hedges: runs.hedge.length };
}

