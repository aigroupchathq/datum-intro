import * as THREE from 'three';
import { fill, inkLines, CRIMSON } from './ink.js';

/* Loads a modelled car (GLB) for the drive.

   style 'pbr' (the drive's car since v8): the model's own materials, lit and lacquered, with tinted
   glass and lamps the drive can switch. Built for scripts/car/build-car.mjs's output ("Car Concept",
   CC BY 4.0, credited on the page), but any model that follows the rules below works.
   style 'ink': the old look, flat fills from the model's colours with inked edges.

   What the GLB should be:
     - plain glTF binary, or meshopt-compressed (gltfpack -cc, gltf-transform meshopt). Not Draco.
     - any size and position: it is scaled to LENGTH metres long, centred, wheels on y = 0
     - nose towards +Z (glTF's usual "front"); otherwise pass yaw in degrees
     - wheel nodes named with "wheel" (Wheel_FL, wheel.rear.left...) so they can turn;
       a steering wheel is ignored. Wheels set straight ahead: each spins about an axle square across
       the car, so a wheel saved turned would wobble (build-car.mjs straightens Car Concept's)
     - glass named with "glass" or "window"; lamps: materials named Headlight, Brakelight and
       Signallight (pbr), or nodes/materials with "light" or "lamp" (ink)
     - ink only: a node or material named with "noink" skips the ink outline */

const LENGTH = 4.4;

export async function loadCarModel(url, { yaw = 0, inkAngle = 30, style = 'ink', fill = 1 } = {}) {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    import('three/examples/jsm/libs/meshopt_decoder.module.js'),
  ]);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url);
  const model = gltf.scene;

  // orient, then normalise: LENGTH long, centred on x/z, sitting on y = 0. Measured from the vertices
  // themselves: a box from each part's own bounds swells for any part saved turned (a wheel caught
  // mid-spin), and Car Concept's wheels made it 16 cm deeper than the car, so the car floated above the road
  const root = new THREE.Group();
  model.rotation.y = THREE.MathUtils.degToRad(yaw);
  root.add(model);
  root.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(model, true);
  const size = box.getSize(new THREE.Vector3());
  model.scale.multiplyScalar(LENGTH / Math.max(size.z, 1e-6));
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(model, true);
  const c = box.getCenter(new THREE.Vector3());
  model.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
  root.updateMatrixWorld(true);

  const wheelNodes = [];
  model.traverse((o) => {
    const own = o.name.toLowerCase();
    if (/wheel/.test(own) && !/steer/.test(own) && !wheelNodes.some((w) => isAncestor(w, o))) wheelNodes.push(o);
  });

  if (style === 'pbr') return { root, wheelNodes, lamps: dressPbr(model, { fill }) };

  // the ink look: flat-shaded fills from the model's own colours, inked edges
  model.traverse((o) => {
    if (!o.isMesh) return;
    const name = `${o.name} ${o.material?.name || ''}`.toLowerCase();
    const src = Array.isArray(o.material) ? o.material[0] : o.material;
    const base = src?.color ? src.color.clone() : CRIMSON.clone();
    if (/glass|window/.test(name)) o.material = fill('#0b0c10');
    else if (/light|lamp/.test(name)) o.material = new THREE.MeshBasicMaterial({ color: base.getHSL({}).l < 0.4 ? '#ff2a3d' : '#fff4dc' });
    else o.material = fill(base.multiplyScalar(0.82));
    o.castShadow = o.receiveShadow = false;
    if (!/noink/.test(name) && !hasNoInkAncestor(o)) o.add(inkLines(o.geometry, { angle: inkAngle }));
  });
  return { root, wheelNodes, lamps: null };
}

/* The lit model: tinted glass that reflects the night, lamps the drive can switch, nothing that
   casts into the (still) shadow map. Returns the lamp materials with their full strengths.
   fill: how much of the scene's sky-and-ground light (the hemisphere) reaches the car. Below 1 the
   bodywork is shaped by its reflections, as a lacquered car is at night, rather than lit flat all over. */
function dressPbr(model, { fill = 1 } = {}) {
  const lamps = { head: [], tail: [], signal: [] };
  const seen = new Set();
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = true;   // tree shadows pass over the car as it drives under them
    const mats = [].concat(o.material);
    for (const m of mats) {
      if (seen.has(m)) continue;
      seen.add(m);
      const n = (m.name || '').toLowerCase();
      if (fill !== 1 && m.isMeshStandardMaterial) dimHemisphere(m, fill);
      if (/^tire|^tyre/.test(n)) { m.roughness = Math.max(m.roughness, 0.88); m.color.multiplyScalar(0.8); }   // rubber: matt, near black
      if (/glass|window/.test(n)) {
        m.transparent = true; m.depthWrite = false;
        m.envMapIntensity = 1.6;         // glass is mostly reflection at night
      }
      if (n === 'headlight') lamps.head.push([m, m.emissiveIntensity || 1]);
      else if (n === 'brakelight') lamps.tail.push([m, (m.emissiveIntensity || 1) * 1.6]);   // bright enough to bloom (post.js)
      else if (n === 'signallight') lamps.signal.push([m, m.emissiveIntensity || 1]);
    }
    if (mats.some((m) => m.transparent)) o.renderOrder = 2;   // after the opaque body, before the ground glow
  });
  return lamps;
}

// the hemisphere light's share of a material's diffuse light, scaled by k (one shader per k)
function dimHemisphere(m, k) {
  const chunk = THREE.ShaderChunk.lights_fragment_begin.replace(
    'irradiance += getHemisphereLightIrradiance', `irradiance += ${k.toFixed(3)} * getHemisphereLightIrradiance`);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', chunk);
  };
  m.customProgramCacheKey = () => `hemi${k.toFixed(3)}`;
  m.needsUpdate = true;
}

function isAncestor(a, o) { for (let p = o.parent; p; p = p.parent) if (p === a) return true; return false; }
function hasNoInkAncestor(o) { for (let p = o.parent; p; p = p.parent) if (/noink/i.test(p.name)) return true; return false; }
