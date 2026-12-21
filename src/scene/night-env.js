import * as THREE from 'three';

/* What the car's paint and glass reflect: a night "studio". A dark dome that lifts a little
   towards the horizon, and long, soft strip lights overhead, like a row of street lamps.
   Glossy paint then carries long, clean highlights that slide over the body as the car turns,
   which is what makes lacquer read as lacquer. Built once, as a prefiltered environment map. */
export function nightEnvironment(renderer) {
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: /* glsl */`varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */`varying vec3 vP;
      void main(){
        float h = normalize(vP).y;
        vec3 c = mix(vec3(.003,.004,.006), vec3(.055,.065,.095), smoothstep(-.06, .1, h));   // ground to horizon glow
        c = mix(c, vec3(.01,.014,.028), smoothstep(.1, .85, h));                          // up into the night
        gl_FragColor = vec4(c, 1.);
      }`,
  })));
  const strip = (w, h, pos, k, tint = '#fff1dc') => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); scene.add(m);
  };
  strip(34, 3.2, [0, 18, -5], 2.6);          // the long overhead lamp, soft
  strip(34, 2.0, [0, 15, 9], 1.8);           // a second, further back
  strip(1.4, 16, [-21, 7, 2], 2.4, '#cfe0ff'); // a cool side light, low
  strip(1.0, 12, [20, 5, -6], 1.6);          // and a warm one opposite
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(scene, 0.02).texture;
  pm.dispose();
  return tex;
}

/* A scene's environment lights every material at scene.environmentIntensity and ignores each one's
   own envMapIntensity. Lending the map to a model's materials directly lets lacquer, glass and chrome
   each take their own share of it; k scales the lot for a given scene. */
export function lendEnvironment(root, tex, k = 1) {
  root.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (!m.isMeshStandardMaterial || m.envMap || m.userData.envLent) continue;
      m.envMap = tex; m.envMapIntensity *= k; m.userData.envLent = true; m.needsUpdate = true;
    }
  });
}

/* The car's own light (live 3D proof, 21 Dec 2026): a night rolling-shot rig that travels with the car,
   the way a car is lit for a photograph at night. Long, hard-edged strips whose reflections draw the
   body's lines, a broad soft panel overhead for the roof and deck, a glowing horizon low all round and
   black everywhere else. The strips are very bright against the black, so the lacquer's clear coat
   (only 4% reflective, face on) still carries them as crisp white lines while the paint under it stays
   deep. Built in the car's own frame (+Z ahead, +Y up, +X the car's left); carEnvFollow() turns it with
   the car. size: the cube's edge in pixels (512 for crisper lines on a big screen, 256 on phones). */
export const STUDIO = {
  horizon: 0.07, ahead: 0.9, sky: 0.012, ground: 0.0025,
  top: { w: 6, d: 10, y: 9, z: 0.5, k: 0.9 },
  sides: { x: 6.5, y: 7.5, len: 26, w: 0.38, k: 22 },
  rear: { z: -16, y: 4.5, w: 18, h: 0.7, k: 7 },
  back: { z: -14, y: 2.6, w: 16, h: 6, k: 0.45 },
  front: { z: 22, y: 2.6, w: 34, h: 0.55, k: 9 },
};
export function carStudio(renderer, { size = 256, rig = STUDIO } = {}) {
  const r = rig, scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(60, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uHor: { value: r.horizon }, uAhead: { value: r.ahead }, uSky: { value: r.sky }, uGround: { value: r.ground } },
    vertexShader: /* glsl */`varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */`varying vec3 vP; uniform float uHor, uAhead, uSky, uGround;
      void main(){
        vec3 d = normalize(vP);
        float glow = uHor * (1. + uAhead * max(d.z, 0.)) * exp(-abs(d.y - .015) * 22.);   // a thin bright band at the horizon
        vec3 c = d.y < 0. ? vec3(uGround) * vec3(1., .96, .9) : mix(vec3(.6,.75,1.) * uSky * 2., vec3(.5,.62,1.) * uSky, smoothstep(0., .6, d.y));
        c += glow * vec3(.78, .86, 1.);
        gl_FragColor = vec4(c, 1.);
      }`,
  })));
  // a lit panel: k bright, its edges soft over 'soft' of its width (0: hard, for strips)
  const panel = (w, h, pos, k, soft = 0.04, tint = '#fff4e6') => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
      uniforms: { uC: { value: new THREE.Color(tint).multiplyScalar(k) }, uS: { value: soft } },
      vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */`varying vec2 vUv; uniform vec3 uC; uniform float uS;
        void main(){ vec2 e = min(vUv, 1. - vUv); float a = smoothstep(0., uS, e.x) * smoothstep(0., uS, e.y); gl_FragColor = vec4(uC * a, 1.); }`,
    }));
    m.position.set(...pos); m.lookAt(0, 0.6, 0); scene.add(m);
    return m;
  };
  panel(r.top.w, r.top.d, [0, r.top.y, r.top.z], r.top.k, 0.35);
  for (const s of [-1, 1]) panel(r.sides.len, r.sides.w, [s * r.sides.x, r.sides.y, 0], r.sides.k, 0.08);   // long axis fore and aft
  panel(r.back.w, r.back.h, [0, r.back.y, r.back.z], r.back.k, 0.45);   // a big soft one behind, for the tail's broad sheen
  panel(r.rear.w, r.rear.h, [0, r.rear.y, r.rear.z], r.rear.k, 0.1);
  panel(r.front.w, r.front.h, [0, r.front.y, r.front.z], r.front.k, 0.1, '#e8f0ff');

  const pm = new THREE.PMREMGenerator(renderer);
  let tex;
  if (size > 256) {
    const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
    const cube = new THREE.CubeCamera(0.1, 200, rt);
    cube.position.set(0, 0.6, 0);
    cube.update(renderer, scene);
    tex = pm.fromCubemap(rt.texture).texture;
    rt.dispose();
  } else {
    tex = pm.fromScene(scene, 0, 0.1, 200).texture;
  }
  pm.dispose();
  scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  return tex;
}

/* Turns a car's lent environment with the car (yaw in radians), so its rig stays where it was set. */
export function carEnvFollow(mats, yaw) {
  for (const m of mats) m.envMapRotation.y = yaw;
}
