import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { solid, fill, inkLines, CRIMSON } from './ink.js';
import { buildCoupe } from './coupe.js';
import { lendEnvironment } from './night-env.js';

/* A stylised early-90s coupé, made from a single side profile.
   Forward is +Z. Roughly 4.4 m long, 1.8 m wide. Fully code-built.

   buildCar({ model, modelYaw, style, env }) swaps in a modelled GLB (see car-model.js): it loads
   in the background and replaces the coded coupé's body and wheels; api.ready settles once it is
   in (true) or has failed (false), so the drive can hold its first frame for it. Lights, glow,
   exhaust puffs and shadow stay, and the API is unchanged. If the model is missing or fails to
   load, the coded coupé simply stays. */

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

export function buildCar({ model = null, modelYaw = 0, style = 'ink', env = null, envK = 1 } = {}) {
  const car = new THREE.Group();
  const body = new THREE.Group();
  car.add(body);
  const coded = new THREE.Group();   // the coded coupé's bodywork, replaced if a model loads
  body.add(coded);

  // ---- The coded coupé, version 3: a sculpted, lofted body (see coupe.js) ----
  const coupe = buildCoupe();
  coded.add(coupe.group);
  const { popups, lampMat, tailMat } = coupe;
  let wheels = coupe.wheels;
  // wheels hang from the car, not the body, so they don't lean with it
  for (const w of wheels) { coupe.group.remove(w.node); car.add(w.node); }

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

  let lamps = null;   // the model's own lamps, when it has them: [material, full strength] pairs
  let ready = Promise.resolve(false);
  if (model) {
    ready = import('./car-model.js')
      .then((m) => m.loadCarModel(model, { yaw: modelYaw, style }))
      .then(({ root, wheelNodes, lamps: own }) => {
        if (env) lendEnvironment(root, env, envK);
        lamps = own;
        body.remove(coded);
        wheels.forEach((w) => car.remove(w.node));
        body.add(root);
        // each wheel turns about its own centre, and (like the coupé's) does not lean with the body.
        // They are measured with the body at rest: the model can arrive mid-bend, with the body leaning,
        // and a wheel measured then would keep that tilt for good
        const pose = [body.position.clone(), body.rotation.clone()];
        body.position.set(0, 0, 0); body.rotation.set(0, 0, 0);
        car.updateMatrixWorld(true);
        wheels = wheelNodes.map((w) => {
          const box = new THREE.Box3().setFromObject(w, true);   // from the tyre itself, whatever way the wheel was left turned
          const pivot = new THREE.Group();
          car.worldToLocal(box.getCenter(pivot.position));
          car.add(pivot);
          pivot.updateMatrixWorld(true);
          pivot.attach(w);
          return { node: pivot, r: Math.max(0.2, (box.max.y - box.min.y) / 2) };
        });
        body.position.copy(pose[0]); body.rotation.copy(pose[1]);
        car.userData.model = model;
        return true;
      })
      .catch((err) => { console.warn(`Car model ${model} not used, keeping the coded coupé:`, err); return false; });
  }

  let puffClock = 0, puffIdx = 0, lastDist = null, speed = 0, brake = 0;
  const api = {
    group: car,
    ready,
    /** distance: metres along the road; lean: radians; beam 0..1; rpm 0..1.
        head, tail: the modelled car's lamp levels (0..1), when a scene sets them itself (the opening);
        tailMin: the least the tail lights show otherwise (bright at the start, as the opening leaves them) */
    update(dt, { distance, lean, beam, rpm, time, head = null, tail = null, tailMin = 0 }) {
      for (const w of wheels) w.node.rotation.x = distance / w.r;
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, lean, Math.min(1, dt * 6));
      // idle shiver, stronger when revving
      body.position.y = Math.sin(time * 38) * (0.006 + rpm * 0.02);
      body.rotation.x = -rpm * 0.025;
      for (const b of beams) b.intensity = beam * 60;
      glow.material.opacity = beam * 0.9;
      lampMat.color.setScalar(0.6 + beam * 0.4);
      if (lamps) {
        // brake lights: up as the car slows (the visitor stops scrolling), easing off once it has stopped
        const v = lastDist === null || dt <= 0 ? 0 : Math.abs(distance - lastDist) / dt;
        lastDist = distance;
        const slowing = v < speed - 0.05 && speed > 0.4;
        speed += (v - speed) * Math.min(1, dt * 10);
        brake += ((slowing ? 1 : 0) - brake) * Math.min(1, dt * (slowing ? 14 : 1.6));
        for (const [m, k] of lamps.head) m.emissiveIntensity = k * (head ?? (0.12 + 0.88 * beam));
        for (const [m, k] of lamps.tail) m.emissiveIntensity = k * (tail ?? Math.max(tailMin, 0.5 + 0.9 * brake));
        for (const [m, k] of lamps.signal) m.emissiveIntensity = k * 0.2;
      }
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
