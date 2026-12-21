/* Builds the drive's car from the Khronos glTF sample "Car Concept" (CC BY 4.0).
   node build-car.mjs <CarConcept.glb> <plate.png> <out.glb> [lite]
   lite: the phones' car, simplified about twice as hard, textures at most 256 (it is ~150 px wide there)
   Needs @gltf-transform/core, /extensions, /functions (v4), meshoptimizer and sharp.

   - drops the paint variants, iridescence and transmission (the glass is tinted and see-through instead)
   - takes off the Khronos logos (emissive trim decals, number plate, tyre-wall lettering) and puts
     a DATUM plate on
   - removes parts nobody sees from outside a closed car (engine, pedals, floor mats, hood lining)
   - simplifies, hardest where detail is lost at a distance (wipers had 24k triangles)
   - merges everything into one mesh for the body and one per wheel, a draw per material
     (about 40 in all, from 110); tyre, rim and disc turn, the brake caliper stays with the body
   - sets the front wheels straight: the sample is posed for a showroom with them turned 30°, and the
     drive spins every wheel about an axle square across the car, so a turned wheel wobbled as it rolled
   - meshopt-compressed geometry (normals at 12 bits, for clean reflections), WebP textures no larger than 512 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, simplifyPrimitive, joinPrimitives, transformPrimitive, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { readFileSync } from 'node:fs';

const [inp, platePng, out, variant] = process.argv.slice(2);
const LITE = variant === 'lite';
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(inp);
const root = doc.getRoot();
const tris = () => root.listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + (p.getIndices()?.getCount() ?? 0) / 3, 0), 0);
console.log('in:', Math.round(tris()), 'triangles,', root.listMeshes().length, 'meshes');

// 1. extensions not used here
for (const e of root.listExtensionsUsed()) {
  if (['KHR_materials_variants', 'KHR_materials_iridescence', 'KHR_materials_transmission'].includes(e.extensionName)) e.dispose();
}

// 2. parts nobody sees from outside a closed car
const DROP = /^(Engine|InteriorPedal\w*|InteriorFloormats|BodyHoodInterior0[12]|InteriorSteeringEmblem)$/;
for (const n of [...root.listNodes()]) if (DROP.test(n.getName())) n.dispose();

// 3. materials
const mat = (name) => root.listMaterials().find((m) => m.getName() === name);
const logo = mat('License').getBaseColorTexture();             // the Khronos logo, also lit on trim, rims, calipers
for (const m of root.listMaterials()) {
  if (m.getEmissiveTexture() === logo) m.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]);
}
const plate = doc.createTexture('plate').setImage(readFileSync(platePng)).setMimeType('image/png');
mat('License').setBaseColorTexture(plate).setRoughnessFactor(0.55);
mat('Tireside').setBaseColorTexture(null).setNormalTexture(null).setBaseColorFactor([0.012, 0.012, 0.013, 1]).setRoughnessFactor(0.85);
mat('Dashboard').setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const hex = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
// lacquer, smooth: the metallic-flake normal map aliased into ripples at the drive's distances
for (const m of root.listMaterials()) if (/^Paint/.test(m.getName())) m.setNormalTexture(null);
const paint = mat('Paint 1 Carmine');
paint.setBaseColorFactor([...hex('#8a0c18'), 1]).setMetallicFactor(0.3).setRoughnessFactor(0.36);
paint.getExtension('KHR_materials_clearcoat')?.setClearcoatFactor(1).setClearcoatRoughnessFactor(0.07);
mat('Glass').setBaseColorFactor([...hex('#06080b'), 0.62]).setAlphaMode('BLEND').setRoughnessFactor(0.05).setMetallicFactor(0);

// 4. simplify, by part
await doc.transform(weld());
const plan = (node, prim) => {
  const how = planFull(node, prim);
  if (!LITE) return how;
  if (!how) return { ratio: 0.7, error: 0.0004, lockBorder: true };          // glass, gently
  return { ...how, ratio: how.ratio * 0.55, error: how.error * 2.5 };
};
const planFull = (node, prim) => {
  const n = node.getName(), m = prim.getMaterial()?.getName() || '';
  if (/Wipers/.test(n)) return { ratio: 0.08, error: 0.02, lockBorder: false };
  if (/Rim$/.test(n) && m === 'Rim1') return { ratio: 0.25, error: 0.002, lockBorder: true };
  if (/BrakePad/.test(n)) return { ratio: 0.3, error: 0.004, lockBorder: false };
  if (/^Interior/.test(n)) return { ratio: 0.25, error: 0.006, lockBorder: false };   // seen dimly, through tinted glass
  if (m === 'Glass') return null;                                     // mirror-smooth: any loss shows as ripples
  if (/^Paint/.test(m)) return { ratio: 0.85, error: 0.0003, lockBorder: true };
  return { ratio: 0.6, error: 0.001, lockBorder: true };
};
const seen = new Set();
for (const node of root.listNodes()) {
  for (const prim of node.getMesh()?.listPrimitives() ?? []) {
    if (seen.has(prim)) continue;
    seen.add(prim);
    const how = plan(node, prim);
    if (how) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ...how });
  }
}
console.log('simplified:', Math.round(tris()), 'triangles');

// 5. merge: the body as one mesh, each wheel as one, a primitive per material
const WHEELS = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'];
const wheelNodes = WHEELS.map((w) => root.listNodes().find((n) => n.getName() === w));
const wheelMats = wheelNodes.map((n) => n.getWorldMatrix());
// each wheel, with its caliper, turned back about its upright until its axle runs square across the car
const straight = wheelMats.map(unsteer);
const wheelOf = (n) => { for (let p = n; p; p = p.getParentNode()) { const i = wheelNodes.indexOf(p); if (i >= 0) return i; } return -1; };
const parts = { body: [], 0: [], 1: [], 2: [], 3: [] };
for (const node of root.listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const w = wheelOf(node);
  for (const prim of mesh.listPrimitives()) {
    const g = w >= 0 && prim.getMaterial()?.getName() !== 'Brake' ? w : 'body';
    const world = w >= 0 ? mul(straight[w], node.getWorldMatrix()) : node.getWorldMatrix();
    const m = g === 'body' ? world : mul(invert(wheelMats[g]), node.getWorldMatrix());   // a wheel's own parts keep their place on it
    const c = copyPrim(prim);
    transformPrimitive(c, m);
    if (det3(m) < 0) flipWinding(c);
    parts[g].push(c);
  }
}
const keyOf = (p) => [p.getMaterial()?.getName(), p.getMode(), ...p.listSemantics().sort().map((s) => `${s}:${p.getAttribute(s).getType()}`)].join('|');
function merged(name, prims) {
  const mesh = doc.createMesh(name);
  const byKey = new Map();
  for (const p of prims) { const k = keyOf(p); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(p); }
  for (const group of byKey.values()) mesh.addPrimitive(group.length > 1 ? joinPrimitives(group) : group[0]);
  return mesh;
}
const car = doc.createNode('Car');
car.addChild(doc.createNode('Body').setMesh(merged('Body', parts.body)));
WHEELS.forEach((w, i) => car.addChild(doc.createNode(w).setMatrix(mul(straight[i], wheelMats[i])).setMesh(merged(w, parts[i]))));
const scene = root.listScenes()[0];
for (const n of [...root.listNodes()]) if (![car, ...car.listChildren()].includes(n)) n.dispose();
scene.addChild(car);

// the credit travels with the file
root.getAsset().copyright = '“Car Concept”, model and textures by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, CC BY 4.0 '
  + '(github.com/KhronosGroup/glTF-Sample-Assets, Models/CarConcept; based on a public-domain model by Unity Fan). '
  + 'Modified for datumatelier.uk: Khronos and 3D Commerce logos removed, DATUM plate, repainted, parts removed, simplified and merged.';

// 6. tidy, compress
await doc.transform(prune(), dedup());
console.log('merged:', Math.round(tris()), 'triangles,', root.listMeshes().map((m) => `${m.getName()} ${m.listPrimitives().length}`).join(', '));
await doc.transform(
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: LITE ? [256, 256] : [512, 512], quality: 88 }),   // the AO bake was 2048: soft enough for 512
  // normals at 12 bits ('high' caps them at 8, and reflections on the glass and lacquer broke into ripples)
  meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizeNormal: 12 }),
);
await io.write(out, doc);
console.log('wrote', out, `${(readFileSync(out).byteLength / 1048576).toFixed(2)} MB`);

/* ---- helpers ---- */
function copyPrim(prim) {
  const p = doc.createPrimitive().setMode(prim.getMode()).setMaterial(prim.getMaterial());
  for (const sem of prim.listSemantics()) {
    const a = prim.getAttribute(sem);
    p.setAttribute(sem, doc.createAccessor().setType(a.getType()).setArray(a.getArray().slice()).setNormalized(a.getNormalized()).setBuffer(a.getBuffer()));
  }
  const idx = prim.getIndices();
  if (idx) p.setIndices(doc.createAccessor().setType('SCALAR').setArray(idx.getArray().slice()).setBuffer(idx.getBuffer()));
  return p;
}
function flipWinding(p) {
  const a = p.getIndices().getArray();
  for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
}
function mul(a, b) {   // column-major 4x4, as glTF stores them
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
/* A wheel's steer, undone: the turn about the upright through the wheel's centre that brings its axle
   (the wheel's own x, seen from above) square across the car. None for a wheel already straight. */
function unsteer(m) {
  let ax = m[0], az = m[2];
  if (ax < 0) { ax = -ax; az = -az; }                // either end of the axle
  const a = Math.atan2(az, ax), c = Math.cos(a), s = Math.sin(a);
  const x = m[12], z = m[14];
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x - (c * x + s * z), 0, z - (c * z - s * x), 1];
}
function det3(m) { return m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]); }
function invert(a) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  return [
    (a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
    (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
    (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
    (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d,
  ];
}
