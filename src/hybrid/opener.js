import * as THREE from 'three';
import { buildCar } from '../scene/car.js';
import { nightEnvironment, lendEnvironment } from '../scene/night-env.js';
import { makePost } from '../post.js';

/* The Hybrid's opening shot: one screen of cinema before the Logbook.
   The Datum coupé waits on wet tarmac outside the atelier at night, lights on, the workshop
   door open and lit behind it. The camera breathes slowly; scrolling lifts it away as the
   paper of the Logbook slides up over the scene. Decorative: all words live in the HTML. */
export function startOpener(canvas, { still = false, onFirstFrame = null } = {}) {
  const phone = matchMedia('(max-width: 759px)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 2 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#05070b');
  scene.fog = new THREE.FogExp2('#05070b', 0.045);
  scene.environment = nightEnvironment(renderer);
  // the studio strips are for the road; here the door and the lamps light the car, so the strips stay faint
  scene.environmentIntensity = +(new URLSearchParams(location.search).get('env') ?? 0.5);
  scene.add(new THREE.HemisphereLight('#7f8fb0', '#020203', 0.35));

  // wet tarmac: dark, fairly glossy, so the lamps and the open door pool and streak on it
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: '#0a0b0e', roughness: 0.32, metalness: 0.0, envMapIntensity: 0.9 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // the atelier: a long, low workshop with one door open and lit. Built facing +z, then turned to
  // face the camera from behind the car, so the car is seen against its lit door.
  const atelier = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: '#0e0f12', roughness: 0.9 });
  const bldg = new THREE.Mesh(new THREE.BoxGeometry(18, 4.4, 7), shell);
  bldg.position.set(0, 2.2, -3.5); atelier.add(bldg);
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 192;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(128, 176, 10, 128, 140, 200);
    r.addColorStop(0, 'rgba(255,214,160,1)'); r.addColorStop(0.55, 'rgba(255,186,118,.78)'); r.addColorStop(1, 'rgba(140,84,46,.4)');
    g.fillStyle = r; g.fillRect(0, 0, 256, 192);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const door = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.7), new THREE.MeshBasicMaterial({ map: glowTex, toneMapped: false, color: new THREE.Color(1, 1, 1).multiplyScalar(+(new URLSearchParams(location.search).get('door') ?? (phone ? 0.7 : 0.95))) }));
  door.position.set(0, 1.35, 0.01); atelier.add(door);
  // the door frame and a second, closed bay, so it reads as a workshop
  const frameMat = new THREE.MeshStandardMaterial({ color: '#16171a', roughness: 0.92, metalness: 0 });
  for (const x of [-1.98, 1.98]) { const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.9, 0.2), frameMat); jamb.position.set(x, 1.45, 0.05); atelier.add(jamb); }
  const head = new THREE.Mesh(new THREE.BoxGeometry(4.12, 0.18, 0.2), frameMat); head.position.set(0, 2.8, 0.05); atelier.add(head);
  const bay = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.7), new THREE.MeshStandardMaterial({ color: '#15161a', roughness: 0.5, metalness: 0.4 }));
  bay.position.set(-5.2, 1.35, 0.01); atelier.add(bay);
  const spill = new THREE.SpotLight('#ffcf98', 150, 28, 0.8, 0.8, 1.5);
  spill.position.set(0, 2.1, -2.6); spill.target.position.set(0, 0, 6);
  spill.castShadow = true; spill.shadow.mapSize.set(1024, 1024); spill.shadow.bias = -0.0004;
  atelier.add(spill, spill.target);
  const sign = (() => {
    // the name over the door: measured, so the two words never collide whatever font has loaded
    const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
    const g = c.getContext('2d');
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const bold = '600 80px Inter, system-ui, sans-serif', light = '400 80px Inter, system-ui, sans-serif';
    const draw = () => {
      g.clearRect(0, 0, c.width, c.height);
      g.textBaseline = 'middle'; g.letterSpacing = '16px';
      g.font = bold; const a = g.measureText('DATUM').width;
      g.font = light; const b = g.measureText('ATELIER').width;
      const gap = 34, k = Math.min(1, 980 / (a + gap + b)), x = (c.width - (a + gap + b) * k) / 2;
      g.save(); g.translate(x, 84); g.scale(k, k);
      g.font = bold; g.fillStyle = '#e9e3d3'; g.fillText('DATUM', 0, 0);
      g.font = light; g.fillStyle = 'rgba(233,227,211,.72)'; g.fillText('ATELIER', a + gap, 0);
      g.restore(); t.needsUpdate = true;
    };
    draw();
    document.fonts?.load(bold).then(() => { draw(); if (still) frame(0); }, () => {});
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 0.61), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, color: new THREE.Color(1.3, 1.3, 1.3) }));
    m.position.set(0, 3.35, 0.02); return m;
  })();
  atelier.add(sign);
  const qa = new URLSearchParams(location.search).get('at');   // ?at=x,z to try other placements
  const AT = qa ? { x: +qa.split(',')[0], z: +qa.split(',')[1] } : phone ? { x: -4.6, z: -3.4 } : { x: -5.4, z: -2.6 };
  atelier.position.set(AT.x, 0, AT.z);
  scene.add(atelier);

  // a street lamp off to one side, for depth and a second, cooler pool of light
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6, 10), shell); pole.position.set(-3.5, 3, 7.5); scene.add(pole);
  const lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.3), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe2b8').multiplyScalar(2), toneMapped: false }));
  lampHead.position.set(-3.1, 5.95, 7.5); scene.add(lampHead);
  const street = new THREE.SpotLight('#ffd7a3', 90, 22, 0.7, 0.9, 1.8);
  street.position.set(-3.1, 5.9, 7.5); street.target.position.set(-1, 0, 5); scene.add(street, street.target);

  // a cool key from the front, so the paint and the panels read
  const key = new THREE.DirectionalLight('#a9bcff', 1.6);
  key.position.set(7, 6, 9); scene.add(key);

  // the car, parked out front at an angle, lamps lit
  const car = buildCar({});
  lendEnvironment(car.group, scene.environment, +(new URLSearchParams(location.search).get('carenv') ?? 0.7));
  car.group.position.set(0.5, 0, 0.2);
  car.group.rotation.y = +(new URLSearchParams(location.search).get('yaw') ?? (phone ? 0.6 : 0.7));
  scene.add(car.group);
  car.group.traverse((o) => { if (o.isMesh && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });
  car.update(0.016, { distance: 0, lean: 0, beam: 0.65, rpm: 0, time: 0 });
  // up close, the drive's painted ground glow would read as fog: the real lamps light the tarmac here
  car.group.traverse((o) => { if (o.material && o.material.blending === THREE.AdditiveBlending) o.visible = false; });

  const cam = new THREE.PerspectiveCamera(phone ? 34 : 26, 1, 0.1, 200);
  const post = makePost(renderer, scene, cam, { mobile: phone, bloom: 0.55, threshold: 0.82 });

  function size() {
    if (!cam) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); post.setSize(w, h, renderer.getPixelRatio());
    cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  size(); addEventListener('resize', size);

  // the shot: low and three-quarters front. Desktop keeps the car in the right half (the words sit
  // left); phones keep it in the upper half (the words sit below). ?cam=x,y,z,lx,ly,lz,fov to try others.
  const q = new URLSearchParams(location.search).get('cam');
  const S = q ? q.split(',').map(Number) : phone ? [7.0, 1.4, 5.0, -0.77, -1.2, 0.27, 46] : [8.5, 1.4, 5.5, -1.8, 1.1, 1.6, 25];
  cam.fov = S[6]; cam.updateProjectionMatrix();
  const base = new THREE.Vector3(S[0], S[1], S[2]), look = new THREE.Vector3(S[3], S[4], S[5]);
  atelier.rotation.y = Math.atan2(base.x - atelier.position.x, base.z - atelier.position.z);
  let lift = 0;
  let t0 = null, drawn = false;
  function frame(t) {
    if (t0 === null) t0 = t;
    const s = still ? 0 : (t - t0) / 1000;      // the breath starts from rest, so the first frame matches the poster
    const a = Math.sin(s * 0.12) * 0.03;          // a slow breath of a dolly
    cam.position.copy(base).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    cam.position.y += lift * 6;
    cam.lookAt(look.x, look.y - lift * 0.8, look.z);
    post.render(t);
    if (!drawn) { drawn = true; onFirstFrame?.(); }
  }
  // draw only while the opener is on screen: once the record is open the GPU rests
  let raf = 0, onScreen = true;
  const loop = (t) => { raf = 0; frame(t); if (!still && onScreen) raf = requestAnimationFrame(loop); };
  const watch = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (onScreen && !raf) raf = requestAnimationFrame(loop);
  });
  watch.observe(canvas);
  raf = requestAnimationFrame(loop);
  return { setLift(v) { lift = v; if (still) frame(0); } };
}
