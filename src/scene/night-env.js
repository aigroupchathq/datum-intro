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
