import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/* The film look: lamps and the life line bloom, bright glints are held down so they never blow out,
   the grade leans cool in shadow and warm in light, and the frame darkens a little to the corners.

   Speed (v8). Each frame is:
   1. the scene, drawn once into a multisampled HDR buffer (clean edges at 1.5x, where v7 needed 2x);
   2. the bloom, worked out small: bright parts picked out at quarter size, shrunk over five more steps
      (each a quarter of the pixels of the one before) and gathered back up, which spreads the glow
      wide for very little work;
   3. one full-size pass that puts it together: glints held, bloom added, grade, corners, filmic tone
      curve and a faint dither against banding in the night sky. The page-wide shade that used to sit
      over the canvas as its own layer is drawn here too, and the film grain layer is gone.
   v7 ran four full-size passes after the scene (copy, bloom, grade, output) plus the bloom's own blurs;
   this runs one, so most of the drawing time now goes to the road itself. */

const VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`;

// glints on lacquer or glass can be hundreds of times brighter than white; held to a little over
// twice white they still sparkle. The colour scales as one, so hue is kept.
const HELD = /* glsl */`
  uniform float uMax;
  vec3 held(vec3 c){ float m = max(c.r, max(c.g, c.b)); return c * min(1., uMax / max(m, 1e-4)); }`;

const pass = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
  uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
});

export function makePost(renderer, scene, cam, { mobile, bloom = null, threshold = 0.82 } = {}) {
  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const samples = Math.min(4, renderer.capabilities.maxSamples || 0);
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, { type, samples });
  const small = () => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const LEVELS = 6;                                              // 1/4 of the frame down to 1/128
  const down = Array.from({ length: LEVELS }, small);
  const up = Array.from({ length: LEVELS - 1 }, small);
  const quad = new FullScreenQuad();

  // bright parts, at quarter size: four taps, each the average of a 2x2 block, so a thin bright
  // line (a tail lamp, the life line) still counts as bright
  const pick = pass(/* glsl */`
    uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uTh; varying vec2 vUv;${HELD}
    vec3 bright(vec2 o){ vec3 c = held(texture2D(tSrc, vUv + o * uTexel).rgb);
      // brightness for the bloom: luminance, or half the strongest channel for deep colours, so a lit red
      // tail lamp (almost no luminance) still glows as it does through a lens
      float b = max(dot(c, vec3(.2126,.7152,.0722)), .5 * max(c.r, max(c.g, c.b)));
      return c * smoothstep(uTh, uTh + .06, b); }
    void main(){ gl_FragColor = vec4((bright(vec2(-1.,-1.)) + bright(vec2(1.,-1.)) + bright(vec2(-1.,1.)) + bright(vec2(1.,1.))) * .25, 1.); }`,
  { tSrc: { value: sceneRT.texture }, uTexel: { value: new THREE.Vector2() }, uTh: { value: threshold }, uMax: { value: 2.4 } });

  // halve: the centre and four diagonal taps (each tap already averages four texels)
  const halve = pass(/* glsl */`
    uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
    void main(){
      vec3 s = texture2D(tSrc, vUv).rgb * 4.;
      s += texture2D(tSrc, vUv + uTexel * vec2(-1.,-1.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.,-1.)).rgb;
      s += texture2D(tSrc, vUv + uTexel * vec2(-1., 1.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1., 1.)).rgb;
      gl_FragColor = vec4(s / 8., 1.);
    }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });

  // double: a 3x3 tent over the smaller level, plus this level's own bright parts
  const double = pass(/* glsl */`
    uniform sampler2D tSrc, tAdd; uniform vec2 uTexel; varying vec2 vUv;
    void main(){
      vec2 d = uTexel;
      vec3 s = texture2D(tSrc, vUv).rgb * 4.;
      s += (texture2D(tSrc, vUv + vec2(-d.x, 0.)).rgb + texture2D(tSrc, vUv + vec2(d.x, 0.)).rgb
          + texture2D(tSrc, vUv + vec2(0., -d.y)).rgb + texture2D(tSrc, vUv + vec2(0., d.y)).rgb) * 2.;
      s += texture2D(tSrc, vUv - d).rgb + texture2D(tSrc, vUv + d).rgb
         + texture2D(tSrc, vUv + vec2(d.x, -d.y)).rgb + texture2D(tSrc, vUv + vec2(-d.x, d.y)).rgb;
      gl_FragColor = vec4(s / 16. + texture2D(tAdd, vUv).rgb, 1.);
    }`, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() } });

  // the one full-size pass. Tone mapped (ACES, as set on the renderer) and dithered on the way out.
  const final = pass(/* glsl */`
    #include <common>
    #include <dithering_pars_fragment>
    uniform sampler2D tScene, tBloom; uniform vec2 uBloomTexel; uniform float uBloom, uVig, uShade; varying vec2 vUv;${HELD}
    void main(){
      vec3 c = held(texture2D(tScene, vUv).rgb);
      vec2 h = uBloomTexel * .5;
      c += (texture2D(tBloom, vUv + vec2(-h.x,-h.y)).rgb + texture2D(tBloom, vUv + vec2(h.x,-h.y)).rgb
          + texture2D(tBloom, vUv + vec2(-h.x, h.y)).rgb + texture2D(tBloom, vUv + vec2(h.x, h.y)).rgb) * (.25 * uBloom);
      // split tone: moonlit blue in the shadows, sodium warmth in the light
      float l = dot(c, vec3(.2126,.7152,.0722));
      c = mix(c * vec3(.86,.94,1.12), c * vec3(1.06,1.0,.9), smoothstep(.05,.5,l));
      vec2 q = vUv - .5;
      c *= mix(1., smoothstep(.95, .2, length(q * vec2(1.1, 1.25))), uVig);
      gl_FragColor = vec4(max(c, 0.), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      // the old page-wide shade (a CSS layer over the canvas until v8, now drawn here for free):
      // an oval centred a little above the middle, clear to 55% of the way out, 55% black at the rim
      vec2 e = vec2((vUv.x - .5) / 1.2, (.65 - vUv.y) / .8);
      gl_FragColor.rgb *= 1. - uShade * clamp((length(e) - .55) / .45, 0., 1.);
      #include <dithering_fragment>
    }`,
  {
    tScene: { value: sceneRT.texture }, tBloom: { value: up[0].texture }, uBloomTexel: { value: new THREE.Vector2() },
    uBloom: { value: (bloom ?? (mobile ? 0.65 : 0.7)) * 0.55 }, uVig: { value: 0.75 }, uShade: { value: 0.55 }, uMax: { value: 2.4 },
  }, { toneMapped: true, dithering: true });

  const draw = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); quad.render(renderer); };

  return {
    render() {
      renderer.setRenderTarget(sceneRT);
      renderer.clear();
      renderer.render(scene, cam);

      draw(pick, down[0]);
      for (let i = 1; i < LEVELS; i++) {
        halve.uniforms.tSrc.value = down[i - 1].texture;
        halve.uniforms.uTexel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height);
        draw(halve, down[i]);
      }
      for (let i = LEVELS - 2; i >= 0; i--) {
        const src = i === LEVELS - 2 ? down[LEVELS - 1] : up[i + 1];
        double.uniforms.tSrc.value = src.texture;
        double.uniforms.tAdd.value = down[i].texture;
        double.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
        draw(double, up[i]);
      }
      draw(final, null);
    },
    setSize(w, h, pr) {
      const W = Math.max(1, Math.round(w * pr)), H = Math.max(1, Math.round(h * pr));
      sceneRT.setSize(W, H);
      pick.uniforms.uTexel.value.set(1 / W, 1 / H);
      down.forEach((rt, i) => rt.setSize(Math.max(1, W >> (i + 2)), Math.max(1, H >> (i + 2))));
      up.forEach((rt, i) => rt.setSize(down[i].width, down[i].height));
      final.uniforms.uBloomTexel.value.set(1 / up[0].width, 1 / up[0].height);
    },
    dispose() { [sceneRT, ...down, ...up].forEach((rt) => rt.dispose()); [pick, halve, double, final].forEach((m) => m.dispose()); quad.dispose(); },
  };
}
