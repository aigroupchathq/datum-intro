import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/* The film look: lamps and the life line bloom, the frame darkens to the corners,
   a fine moving grain holds the blacks, and the grade leans cool in shadow, warm in light. */
const Grade = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.9 }, uGrain: { value: 0.045 } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uVig, uGrain; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(.2126,.7152,.0722));
      // split tone: moonlit blue in the shadows, sodium warmth in the light
      c = mix(c * vec3(.86,.94,1.12), c * vec3(1.06,1.0,.9), smoothstep(.05,.5,l));
      vec2 q = vUv - .5;
      c *= mix(1., smoothstep(.95, .2, length(q * vec2(1.1, 1.25))), uVig);
      c += (h(vUv * 1024. + fract(uTime) * 61.) - .5) * uGrain;
      gl_FragColor = vec4(max(c, 0.), 1.);
    }`,
};

/* Glints of a lamp on lacquer or glass can be hundreds of times brighter than white. Held to a few
   times white they still sparkle, but they no longer bloom into blocks. Hue is kept: the colour scales as one. */
const Clamp = {
  uniforms: { tDiffuse: { value: null }, uMax: { value: 4 } },
  vertexShader: Grade.vertexShader,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uMax; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float m = max(c.r, max(c.g, c.b));
      gl_FragColor = vec4(c.rgb * min(1., uMax / max(m, 1e-4)), c.a);
    }`,
};

export function makePost(renderer, scene, cam, { mobile, bloom = null, threshold = 0.74 } = {}) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, cam));
  composer.addPass(new ShaderPass(Clamp));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), bloom ?? (mobile ? 0.7 : 0.8), 0.55, threshold);
  composer.addPass(bloomPass);
  const grade = new ShaderPass(Grade);
  grade.uniforms.uGrain.value = mobile ? 0.018 : 0.026;
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  return {
    render(time = 0) { grade.uniforms.uTime.value = time / 1000; composer.render(); },
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); },
  };
}
