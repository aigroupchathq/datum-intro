import * as THREE from 'three';
import { rng } from './path.js';
import { HORIZON, ZENITH } from './ink.js';

/* The night above the land (v8, from the Lights on opening): a dome lightest at the horizon and two
   ranges of distant hills against it, the nearer one darker. They are drawn first, behind everything,
   at the far edge of the view whatever their distance (gl_Position.xyww), so the camera's short far
   plane never clips them; nothing else needs to know they are there. Seen at the start and near the
   gate, where the camera looks along the land rather than down at it.
   setNight(k): 0 before the lights come on (almost black), 1 the moonlit night. */
const vert = /* glsl */`
  varying vec3 vP;
  void main(){ vP = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }`;

export function buildSky(scene) {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { uHor: { value: HORIZON }, uZen: { value: ZENITH }, uK: { value: 1 } },
    vertexShader: vert,
    fragmentShader: /* glsl */`
      uniform vec3 uHor, uZen; uniform float uK; varying vec3 vP;
      void main(){ float h = normalize(vP).y; gl_FragColor = vec4(mix(uHor, uZen, smoothstep(-.01, .42, h)) * uK, 1.); }`,
  }));
  dome.renderOrder = -10; dome.frustumCulled = false;
  scene.add(dome);

  // a ring of hills: radius R round (cx, cz), tops between base and base + amp
  function ridge(R, base, amp, seed, shade, cx, cz, order) {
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
    const color = { value: HORIZON.clone().multiplyScalar(shade) };
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: { uCol: color }, vertexShader: vert,
      fragmentShader: /* glsl */`uniform vec3 uCol; void main(){ gl_FragColor = vec4(uCol, 1.); }`,
    }));
    m.renderOrder = order; m.frustumCulled = false;
    scene.add(m);
    return { color, shade };
  }
  const ridges = [ridge(1100, 40, 110, 9, 0.66, 0, 200, -9), ridge(720, 26, 70, 5, 0.42, 0, 200, -8)];

  let night = -1;
  return {
    setNight(k) {
      if (k === night) return;
      night = k;
      dome.material.uniforms.uK.value = 0.12 + 0.88 * k;
      for (const r of ridges) r.color.value.copy(HORIZON).multiplyScalar(r.shade * (0.2 + 0.8 * k));
    },
    follow(cam) { dome.position.copy(cam.position); },
  };
}
