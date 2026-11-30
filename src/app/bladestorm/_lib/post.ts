// Post-processing for Bladestorm: HDR scene -> stable bloom -> one composite pass.
//
// Replaces EffectComposer + soft-clamp ShaderPass + UnrealBloomPass + OutputPass. That
// chain touched every device pixel five times per frame (render, clamp copy, bloom
// prefilter read, additive bloom blend, output); this one does it twice (render,
// composite), which matters at 4M pixels and 120 fps.
//
// The bloom is the dual-filter design from Jimenez, "Next Generation Post Processing in
// Call of Duty: Advanced Warfare" (SIGGRAPH 2014): a 13-tap downsample chain (with a
// Karis-weighted first step so single bright pixels can't flicker the glow) followed by
// a 9-tap tent upsample. Every tap is bilinear, so the result is smooth and stable while
// thousands of thin, fast swords move under it.
import * as THREE from "three";

const MIPS = 5; // CSS/2 .. CSS/32, the same radius as the old 5-mip UnrealBloomPass

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// Smoothly limit very bright overlaps (thousands of additive swords) before bloom and
// display, so dense formations stay detailed instead of smearing into a white haze.
const SOFT_CLAMP = /* glsl */ `
  vec3 softClamp(vec3 c, float cap) {
    float m = max(max(c.r, c.g), c.b);
    return m > 0.0 ? c * (cap * (1.0 - exp(-m / cap)) / m) : vec3(0.0);
  }
`;

const DOWN13 = /* glsl */ `
  uniform sampler2D tSrc;
  uniform vec2 uStep; // half a destination texel, in source UV
  varying vec2 vUv;
  ${SOFT_CLAMP}
  vec3 S(vec2 o) { return texture2D(tSrc, vUv + o * uStep).rgb; }
  float karis(vec3 c) { return 1.0 / (1.0 + max(max(c.r, c.g), c.b)); }
`;

const prefilterFrag = /* glsl */ `
  ${DOWN13}
  uniform float uCap;
  uniform float uThreshold;
  uniform float uKnee;
  vec3 C(vec2 o) { return softClamp(S(o), uCap); }
  void main() {
    vec3 a = C(vec2(-2.0, 2.0)), b = C(vec2(0.0, 2.0)), c = C(vec2(2.0, 2.0));
    vec3 d = C(vec2(-2.0, 0.0)), e = C(vec2(0.0, 0.0)), f = C(vec2(2.0, 0.0));
    vec3 g = C(vec2(-2.0, -2.0)), h = C(vec2(0.0, -2.0)), i = C(vec2(2.0, -2.0));
    vec3 j = C(vec2(-1.0, 1.0)), k = C(vec2(1.0, 1.0)), l = C(vec2(-1.0, -1.0)), m = C(vec2(1.0, -1.0));
    vec3 g0 = (j + k + l + m) * 0.25;
    vec3 g1 = (a + b + d + e) * 0.25;
    vec3 g2 = (b + c + e + f) * 0.25;
    vec3 g3 = (d + e + g + h) * 0.25;
    vec3 g4 = (e + f + h + i) * 0.25;
    float w0 = karis(g0) * 0.5, w1 = karis(g1) * 0.125, w2 = karis(g2) * 0.125, w3 = karis(g3) * 0.125, w4 = karis(g4) * 0.125;
    vec3 col = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    gl_FragColor = vec4(col * smoothstep(uThreshold, uThreshold + uKnee, lum), 1.0);
  }
`;

const downFrag = /* glsl */ `
  ${DOWN13}
  void main() {
    vec3 a = S(vec2(-2.0, 2.0)), b = S(vec2(0.0, 2.0)), c = S(vec2(2.0, 2.0));
    vec3 d = S(vec2(-2.0, 0.0)), e = S(vec2(0.0, 0.0)), f = S(vec2(2.0, 0.0));
    vec3 g = S(vec2(-2.0, -2.0)), h = S(vec2(0.0, -2.0)), i = S(vec2(2.0, -2.0));
    vec3 j = S(vec2(-1.0, 1.0)), k = S(vec2(1.0, 1.0)), l = S(vec2(-1.0, -1.0)), m = S(vec2(1.0, -1.0));
    vec3 col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const upFrag = /* glsl */ `
  uniform sampler2D tSrc;
  uniform vec2 uTexel; // one source texel
  uniform float uWeight;
  varying vec2 vUv;
  vec3 S(float x, float y) { return texture2D(tSrc, vUv + vec2(x, y) * uTexel).rgb; }
  void main() {
    vec3 col = S(0.0, 0.0) * 4.0
      + (S(-1.0, 0.0) + S(1.0, 0.0) + S(0.0, -1.0) + S(0.0, 1.0)) * 2.0
      + (S(-1.0, -1.0) + S(1.0, -1.0) + S(-1.0, 1.0) + S(1.0, 1.0));
    gl_FragColor = vec4(col * (uWeight / 16.0), 1.0);
  }
`;

const compositeFrag = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform float uStrength;
  uniform float uCap;
  varying vec2 vUv;
  ${SOFT_CLAMP}
  // Static dither: breaks up 8-bit banding in the dark animated backdrops without
  // adding moving noise.
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec3 c = softClamp(texture2D(tScene, vUv).rgb, uCap) + texture2D(tBloom, vUv).rgb * uStrength;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  }
`;

function target(w = 1, h = 1) {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
}

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader,
    uniforms,
    blending,
    depthTest: false,
    depthWrite: false,
    transparent: blending !== THREE.NoBlending,
  });
}

export class GlowPipeline {
  /** The HDR scene renders here; the composite reads it. */
  readonly sceneTarget = target();
  strength = 0.5;
  /** Highlight ceiling for the soft clamp (scene units, before tone mapping). */
  cap = 1.25;

  private mips = Array.from({ length: MIPS }, () => target());
  private quad: THREE.Mesh;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private prefilter = pass(prefilterFrag, {
    tSrc: { value: null },
    uStep: { value: new THREE.Vector2() },
    uCap: { value: 1.25 },
    uThreshold: { value: 0.08 },
    uKnee: { value: 0.12 },
  });
  private down = pass(downFrag, { tSrc: { value: null }, uStep: { value: new THREE.Vector2() } });
  // Each wider level is added into the finer one, weighted, like a falloff curve.
  private up = pass(upFrag, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uWeight: { value: 0.8 } }, THREE.AdditiveBlending);
  private composite = pass(compositeFrag, {
    tScene: { value: this.sceneTarget.texture },
    tBloom: { value: this.mips[0].texture },
    uStrength: { value: 0.5 },
    uCap: { value: 1.25 },
  });

  constructor() {
    // One triangle that covers the screen; cheaper than a quad (no diagonal seam).
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(geo, this.composite);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.composite.toneMapped = true; // ACES + sRGB come from the renderer settings
  }

  /**
   * @param w,h  device-pixel size of the scene
   * @param bw,bh  size the bloom works from (CSS pixels at most, so its radius doesn't
   *               change with browser zoom); the first mip is half of that
   */
  setSize(w: number, h: number, bw: number, bh: number) {
    this.sceneTarget.setSize(w, h);
    let mw = bw;
    let mh = bh;
    for (const m of this.mips) {
      mw = Math.max(1, Math.round(mw / 2));
      mh = Math.max(1, Math.round(mh / 2));
      m.setSize(mw, mh);
    }
  }

  private draw(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, out: THREE.WebGLRenderTarget | null) {
    this.quad.material = material;
    renderer.setRenderTarget(out);
    renderer.render(this.quadScene, this.quadCam);
  }

  /** Bloom the scene target and composite it to the canvas. */
  render(renderer: THREE.WebGLRenderer) {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;

    // Downsample chain.
    let src = this.sceneTarget;
    for (let i = 0; i < MIPS; i++) {
      const dst = this.mips[i];
      const mat = i === 0 ? this.prefilter : this.down;
      mat.uniforms.tSrc.value = src.texture;
      (mat.uniforms.uStep.value as THREE.Vector2).set(0.5 / dst.width, 0.5 / dst.height);
      if (i === 0) mat.uniforms.uCap.value = this.cap;
      this.draw(renderer, mat, dst);
      src = dst;
    }

    // Upsample: add each coarser level, blurred by the tent, into the next finer one.
    for (let i = MIPS - 1; i > 0; i--) {
      const from = this.mips[i];
      this.up.uniforms.tSrc.value = from.texture;
      (this.up.uniforms.uTexel.value as THREE.Vector2).set(1 / from.width, 1 / from.height);
      this.draw(renderer, this.up, this.mips[i - 1]);
    }

    this.composite.uniforms.uStrength.value = this.strength;
    this.composite.uniforms.uCap.value = this.cap;
    this.draw(renderer, this.composite, null);

    renderer.autoClear = autoClear;
  }

  dispose() {
    this.sceneTarget.dispose();
    for (const m of this.mips) m.dispose();
    this.quad.geometry.dispose();
    this.prefilter.dispose();
    this.down.dispose();
    this.up.dispose();
    this.composite.dispose();
  }
}
