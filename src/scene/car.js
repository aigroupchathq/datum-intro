import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { solid, fill, inkLines, CRIMSON } from './ink.js';

/* A stylised early-90s coupé, made from a single side profile.
   Forward is +Z. Roughly 4.4 m long, 1.8 m wide. Fully code-built.

   buildCar({ model, modelYaw }) can swap in a modelled GLB (see car-model.js): the coded
   coupé shows at once, the model loads in the background and replaces its body and wheels.
   Lights, glow, exhaust puffs and shadow stay, and the API is unchanged. If the model is
   missing or fails to load, the coded coupé simply stays. */

function extrudeProfile(points, depth, bevel = 0.06) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1,
  });
  g.translate(0, 0, -depth / 2);
  g.rotateY(-Math.PI / 2); // profile x (forward) -> world +Z
  return g;
}


/* An extruded side profile, shaped in plan (proposed, coupé v2): taper towards the nose and tail,
   flanks tucked in towards the top ("tumblehome"), and a slight crown across the top surfaces. */
function shapedExtrude(points, depth, { steps = 4, bevel = 0.05, taperNose = 0, taperTail = 0, tuck = 0, crown = 0 } = {}) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps, curveSegments: 6 });
  g.translate(0, 0, -depth / 2);
  g.rotateY(-Math.PI / 2); // profile x (forward) -> world +Z
  const p = g.attributes.position, half = depth / 2 + bevel;
  const ys = []; for (let i = 0; i < p.count; i++) ys.push(p.getY(i));
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i); const z = p.getZ(i);
    const h = (y - y0) / Math.max(1e-3, y1 - y0);
    let k = 1 - taperNose * THREE.MathUtils.smoothstep(z, 1.4, 2.3) - taperTail * THREE.MathUtils.smoothstep(-z, 1.6, 2.3);
    k *= 1 - tuck * THREE.MathUtils.smoothstep(h, 0.55, 1.0);
    x *= k;
    const across = Math.min(1, Math.abs(x) / half);
    if (h > 0.6) y += crown * (1 - across * across);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

export function buildCar({ model = null, modelYaw = 0 } = {}) {
  const car = new THREE.Group();
  const body = new THREE.Group();
  car.add(body);
  const coded = new THREE.Group();   // the coded coupé's bodywork, replaced if a model loads
  body.add(coded);

  // ---- The coded coupé, version 2 (proposed): more of a car at close range, same ink style ----
  // Body: a wedge side profile with real wheel arches cut into it, then shaped in plan: the nose and
  // tail taper, the flanks tuck in towards the top, and the bonnet and deck have a slight crown.
  // paint: a deep crimson under clearcoat, so the night's lights slide across it
  const paint = new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#8f0a1c'), metalness: 0.35, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.2 });
  const arch = (cx, r, n = 9) => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI - (i / n) * Math.PI; return [cx + Math.cos(a) * r, 0.3 + Math.sin(a) * r]; });
  const side = [
    [-2.2, 0.3], ...arch(-1.32, 0.45), ...arch(1.36, 0.45), [2.2, 0.3], [2.27, 0.42], [2.26, 0.54], [2.18, 0.64],
    [1.6, 0.73], [0.66, 0.84], [-1.58, 0.92], [-2.14, 0.9], [-2.26, 0.78], [-2.27, 0.52],
  ];
  const bodyGeo = shapedExtrude(side, 1.72, { steps: 6, bevel: 0.05, taperNose: 0.1, taperTail: 0.05, tuck: 0.07, crown: 0.035 });
  const bodyMesh = solid(bodyGeo, null, { material: paint, ink: false });
  coded.add(bodyMesh);

  // Glasshouse: dark glass, narrower than the body, under a body-coloured roof
  const glass = new THREE.MeshPhysicalMaterial({ color: '#07080b', metalness: 0.6, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.6 });
  const cabinGeo = shapedExtrude([[0.66, 0.84], [-0.06, 1.3], [-1.0, 1.34], [-1.66, 0.92]], 1.4, { steps: 4, bevel: 0.03, tuck: 0.12, crown: 0.02 });
  coded.add(solid(cabinGeo, null, { material: glass, ink: false }));
  const roofGeo = shapedExtrude([[-0.02, 1.3], [-1.0, 1.34], [-1.12, 1.322], [-0.08, 1.282]], 1.18, { steps: 4, bevel: 0.015, crown: 0.02 });
  roofGeo.translate(0, 0.022, 0);
  coded.add(solid(roofGeo, null, { material: paint, ink: false }));
  // a sunroof panel, inked
  const sun = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.52), new THREE.MeshBasicMaterial({ color: '#2a0a10' }));
  sun.rotation.x = -Math.PI / 2; sun.position.set(0, 1.372, -0.52); coded.add(sun);
  const sunInk = inkLines(new THREE.PlaneGeometry(0.72, 0.52), { angle: 1, fine: true });
  sunInk.rotation.copy(sun.rotation); sunInk.position.copy(sun.position).setY(1.376); coded.add(sunInk);
  // rear-window louvres, the period detail you see from behind
  // (merged into one mesh: one draw call, not six)
  const slats = [];
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.5) / 6, z = THREE.MathUtils.lerp(-1.08, -1.6, t), y = THREE.MathUtils.lerp(1.31, 0.95, t);
    slats.push(new THREE.BoxGeometry(1.16, 0.025, 0.05).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(0, y + 0.02, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.55, 0, 0)), new THREE.Vector3(1, 1, 1))));
  }
  coded.add(new THREE.Mesh(mergeGeometries(slats), new THREE.MeshLambertMaterial({ color: '#16161a' })));
  // door shut lines and sills
  const shuts = [];
  for (const sx of [-1, 1]) for (const [z, h] of [[0.62, 0.46], [-0.86, 0.5]]) shuts.push(new THREE.BoxGeometry(0.012, h, 0.02).translate(sx * 0.875, 0.34 + h / 2 + 0.04, z));
  coded.add(new THREE.Mesh(mergeGeometries(shuts), new THREE.MeshBasicMaterial({ color: '#2a0508' })));
  for (const sx of [-1, 1]) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 2.1), new THREE.MeshLambertMaterial({ color: '#141417' }));
    sill.position.set(sx * 0.86, 0.36, 0.02); coded.add(sill);
    // door mirrors on short stalks
    const mirror = solid(new THREE.BoxGeometry(0.16, 0.1, 0.12), null, { material: paint, ink: false });
    mirror.position.set(sx * 0.98, 0.95, 0.5); coded.add(mirror);
  }
  // Waist stripe, inked
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.022, 3.7), new THREE.MeshBasicMaterial({ color: '#E9E3D3' }));
  stripe.position.set(0, 0.6, 0.0);
  coded.add(stripe);

  // Front: pop-up headlamps that rise when the lights come on, a bumper intake, small lamps
  const lampMat = new THREE.MeshBasicMaterial({ color: '#fff4dc' });
  const tailMat = new THREE.MeshBasicMaterial({ color: '#c8142c' });
  const popups = [];
  for (const sx of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(sx * 0.56, 0.705, 1.62);             // hinged at the back of the pod
    const pod = solid(new THREE.BoxGeometry(0.46, 0.16, 0.36), null, { material: paint, ink: false });
    pod.position.set(0, 0.0, 0.18); hinge.add(pod);
    // the lens faces down while closed (hidden) and forward once the pod has risen, as real pop-ups do
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), lampMat);
    face.rotation.x = Math.PI / 2; face.position.set(0, -0.082, 0.18); hinge.add(face);
    coded.add(hinge); popups.push(hinge);
    const ind = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.03), lampMat);
    ind.position.set(sx * 0.6, 0.47, 2.275); coded.add(ind);
  }
  const intake = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.07, 0.03), new THREE.MeshBasicMaterial({ color: '#050506' }));
  intake.position.set(0, 0.4, 2.27); coded.add(intake);
  // Rear: a full-width lamp bar, a plain plate, twin pipes and the wing
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.12, 0.04), tailMat);
  tail.position.set(0, 0.69, -2.275); coded.add(tail);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.11, 0.02), new THREE.MeshBasicMaterial({ color: '#d9d3c2' }));
  plate.position.set(0, 0.5, -2.285); coded.add(plate);
  for (const sx of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 10), new THREE.MeshLambertMaterial({ color: '#3a3a40' }));
    pipe.rotation.x = Math.PI / 2; pipe.position.set(sx * 0.42, 0.34, -2.28); coded.add(pipe);
  }
  const wing = solid(new THREE.BoxGeometry(1.62, 0.045, 0.32), null, { material: paint, ink: false });
  wing.position.set(0, 1.0, -2.0); coded.add(wing);
  for (const sx of [-1, 1]) { const st = solid(new THREE.BoxGeometry(0.05, 0.12, 0.14), null, { material: paint, ink: false }); st.position.set(sx * 0.62, 0.94, -2.0); coded.add(st); }

  // Wheels: a tyre, a five-spoke rim set in from the sidewall, and an inked rim edge
  let wheels = [];
  const tyreGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.25, 18); tyreGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.03, 18); rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.02, 0.2, 0.045);
  const tyreMat = new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.92 }), rimMat = new THREE.MeshStandardMaterial({ color: '#a7a9b0', metalness: 1, roughness: 0.28 }), spokeMat = new THREE.MeshBasicMaterial({ color: '#1c1c20' });
  for (const [x, z] of [[-0.86, 1.36], [0.86, 1.36], [-0.86, -1.32], [0.86, -1.32]]) {
    const w = new THREE.Group();
    w.add(solid(tyreGeo, null, { material: tyreMat, ink: false }));
    const out = Math.sign(x);
    const rim = solid(rimGeo, null, { material: rimMat, ink: false }); rim.position.x = out * 0.115; w.add(rim);
    const spokes = [];
    for (let k = 0; k < 5; k++) spokes.push(spokeGeo.clone().translate(out * 0.132, 0.1, 0).applyMatrix4(new THREE.Matrix4().makeRotationX((k / 5) * Math.PI * 2)));
    w.add(new THREE.Mesh(mergeGeometries(spokes), spokeMat));   // five spokes, one draw call
    w.position.set(x, 0.34, z);
    car.add(w);
    wheels.push({ node: w, r: 0.34 });
  }

  // Headlight beams: real lights for props and the car's own surroundings
  // (ground and road get a matching fake beam in their shaders)
  const beams = [];
  for (const s of [-1, 1]) {
    const sl = new THREE.SpotLight('#ffe6bf', 0, 30, 0.42, 0.6, 1.2);
    sl.position.set(s * 0.6, 0.6, 2.2);
    sl.target.position.set(s * 0.9, 0, 14);
    car.add(sl, sl.target);
    beams.push(sl);
  }
  // A soft glow cone on the ground in front, drawn as a flat additive plane
  const glowTex = (() => {
    // proposed: drawn at 256 x 512 with a soft edge and a long, even falloff (was 64 x 128, banded)
    const c = document.createElement('canvas'); c.width = 256; c.height = 512;
    const g = c.getContext('2d');
    g.filter = 'blur(10px)';
    const grd = g.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, 'rgba(255,236,200,.5)'); grd.addColorStop(0.35, 'rgba(255,236,200,.28)'); grd.addColorStop(0.75, 'rgba(255,236,200,.08)'); grd.addColorStop(1, 'rgba(255,236,200,0)');
    g.fillStyle = grd; g.beginPath(); g.moveTo(108, 6); g.lineTo(148, 6); g.lineTo(246, 506); g.lineTo(10, 506); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(7, 16),
    new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  glow.rotation.x = -Math.PI / 2;
  glow.position.set(0, 0.06, 2.2 + 8);
  glow.renderOrder = 3;
  car.add(glow);

  // Exhaust puffs for the REV interlude
  const puffs = [];
  const puffGeo = new THREE.IcosahedronGeometry(0.22, 0);
  for (let i = 0; i < 10; i++) {
    const p = new THREE.Group();
    p.add(new THREE.LineSegments(new THREE.EdgesGeometry(puffGeo), new THREE.LineBasicMaterial({ color: '#E9E3D3', transparent: true, opacity: 0 })));
    p.visible = false;
    p.userData = { life: 0, v: new THREE.Vector3() };
    car.add(p);
    puffs.push(p);
  }

  // A contact shadow, so the car sits on the road
  // proposed: a soft-edged contact shadow (was a hard dark rectangle)
  const aoTex = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256;
    const g = c.getContext('2d'); g.filter = 'blur(14px)'; g.fillStyle = '#000';
    g.beginPath(); g.roundRect(22, 22, 84, 212, 30); g.fill();
    const t = new THREE.CanvasTexture(c); return t;
  })();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.3),
    new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, opacity: 0.7, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  shadow.renderOrder = 1;
  car.add(shadow);

  if (model) {
    import('./car-model.js')
      .then((m) => m.loadCarModel(model, { yaw: modelYaw }))
      .then(({ root, wheelNodes }) => {
        body.remove(coded);
        wheels.forEach((w) => car.remove(w.node));
        body.add(root);
        car.updateMatrixWorld(true);
        // each wheel turns about its own centre, and (like the coupé's) does not lean with the body
        wheels = wheelNodes.map((w) => {
          const box = new THREE.Box3().setFromObject(w);
          const pivot = new THREE.Group();
          car.worldToLocal(box.getCenter(pivot.position));
          car.add(pivot);
          pivot.updateMatrixWorld(true);
          pivot.attach(w);
          return { node: pivot, r: Math.max(0.2, (box.max.y - box.min.y) / 2) };
        });
        car.userData.model = model;
      })
      .catch((err) => console.warn(`Car model ${model} not used, keeping the coded coupé:`, err));
  }

  let puffClock = 0, puffIdx = 0;
  const api = {
    group: car,
    /** speed: m/s along the road; lean: radians; beam 0..1; rpm 0..1 */
    update(dt, { distance, lean, beam, rpm, time }) {
      for (const w of wheels) w.node.rotation.x = distance / w.r;
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, lean, Math.min(1, dt * 6));
      // idle shiver, stronger when revving
      body.position.y = Math.sin(time * 38) * (0.006 + rpm * 0.02);
      body.rotation.x = -rpm * 0.025;
      for (const b of beams) b.intensity = beam * 60;
      glow.material.opacity = beam * 0.9;
      lampMat.color.setScalar(0.6 + beam * 0.4);
      const up = THREE.MathUtils.smoothstep(beam, 0.52, 0.7);
      for (const h of popups) h.rotation.x = -up * 1.35;   // the pop-ups rise as the lights come on

      puffClock += dt * (rpm > 0.15 ? 10 + rpm * 20 : 0);
      while (puffClock > 1) {
        puffClock -= 1;
        const p = puffs[puffIdx++ % puffs.length];
        p.visible = true; p.userData.life = 1;
        p.position.set((Math.random() - .5) * .3 + .45, 0.4, -2.35);
        p.scale.setScalar(0.6);
        p.userData.v.set((Math.random() - .5) * .8, 0.5 + Math.random() * .4, -1.6 - rpm * 2);
      }
      for (const p of puffs) {
        if (!p.visible) continue;
        p.userData.life -= dt * 1.3;
        if (p.userData.life <= 0) { p.visible = false; continue; }
        p.position.addScaledVector(p.userData.v, dt);
        p.scale.multiplyScalar(1 + dt * 1.8);
        p.rotation.y += dt * 2;
        p.children[0].material.opacity = p.userData.life * 0.7;
      }
    },
  };
  return api;
}
