// WebGL renderer + post chain: N8AO ambient occlusion (or plain render) -> bloom -> output pass
// (ACES + sRGB + grade) -> SMAA. Dynamic resolution sheds pixel ratio, AO, bloom, then shadows.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';
import { AdaptiveQuality, type QualityLevel } from './AdaptiveQuality';

export type Quality = 'high' | 'low';

const MAX_PIXEL_RATIO = 1.5;

/** Tone mapping, sRGB conversion, saturation and vignette in one full-screen pass. */
const OutputGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    toneMappingExposure: { value: 0.62 },
    uVignette: { value: 0.32 },
    uSaturation: { value: 1.08 },
    uVibrance: { value: 0.45 },
    uContrast: { value: 0.16 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uVignette; uniform float uSaturation; uniform float uVibrance; uniform float uContrast; varying vec2 vUv;
    #include <common>
    #include <tonemapping_pars_fragment>
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      c.rgb = ACESFilmicToneMapping(c.rgb);
      c = sRGBTransferOETF(c);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      // Vibrance: boost dull colours more than already-saturated ones (no neon skin/sand).
      float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
      c.rgb = max(mix(vec3(l), c.rgb, uSaturation + uVibrance * (1.0 - sat)), 0.0);
      // Gentle S-curve + tropical split tone (warm highlights, teal shadows).
      c.rgb = mix(c.rgb, c.rgb * c.rgb * (3.0 - 2.0 * c.rgb), uContrast);
      c.rgb += vec3(0.025, 0.008, -0.02) * smoothstep(0.45, 1.0, l) * (uVibrance * 2.0);
      c.rgb += vec3(-0.015, 0.004, 0.02) * (1.0 - smoothstep(0.0, 0.35, l)) * (uVibrance * 2.0);
      c.rgb *= vec3(1.02, 1.0, 0.97);
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - uVignette * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
      gl_FragColor = c;
    }`,
};

export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private ao: N8AOPass;
  private plain: RenderPass;
  quality: Quality = 'high';
  /** Dynamic resolution state. */
  autoScale = true;
  private pixelRatio: number;
  private maxRatio: number;
  private adaptive: AdaptiveQuality;

  constructor(container: HTMLElement, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {
    const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    this.maxRatio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
    this.pixelRatio = this.maxRatio;
    r.setPixelRatio(this.pixelRatio);
    r.setSize(window.innerWidth, window.innerHeight);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping; // done in the output pass
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    // Shader error checking forces every compile to finish synchronously (blocking parallel compile).
    // Keep it in development for readable errors; turn it off in production builds (or with ?fastshaders).
    const fast = (import.meta as any).env?.PROD || new URLSearchParams(location.search).has('fastshaders');
    r.debug.checkShaderErrors = !fast;
    container.appendChild(r.domElement);
    this.renderer = r;

    const size = r.getDrawingBufferSize(new THREE.Vector2());
    // No MSAA: it doesn't combine with screen-space AO; SMAA handles edges instead.
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 0 });
    this.composer = new EffectComposer(r, target);
    this.composer.setPixelRatio(this.pixelRatio);
    // N8AOPass renders the scene itself (replacing RenderPass); `plain` is the fallback when AO is off.
    this.ao = new N8AOPass(scene, camera, size.x, size.y);
    const c = this.ao.configuration;
    c.gammaCorrection = false;
    c.halfRes = true;
    c.aoRadius = 1.6;
    c.distanceFalloff = 1;
    c.intensity = 2.2;
    this.ao.setQualityMode('Medium');
    this.plain = new RenderPass(scene, camera);
    this.plain.enabled = false;
    this.composer.addPass(this.ao);
    this.composer.addPass(this.plain);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.45, 0.3, 8.0);
    this.composer.addPass(this.bloom);
    this.output = new ShaderPass(OutputGradeShader);
    this.composer.addPass(this.output);
    this.composer.addPass(new SMAAPass());
    this.composer.setSize(window.innerWidth, window.innerHeight);

    this.adaptive = new AdaptiveQuality(this.currentLevel(), this.maxRatio, Math.min(0.75, this.maxRatio), { ao: true, bloom: true, shadows: true });
    window.addEventListener('resize', () => this.resize());
  }

  private currentLevel(): QualityLevel {
    return { ao: this.ao?.enabled ?? true, bloom: this.bloom?.enabled ?? true, pixelRatio: this.pixelRatio, shadows: this.renderer?.shadowMap.enabled ?? true };
  }

  /** Apply a full quality level (only touching what changed — resolution changes are costly). */
  private applyLevel(l: QualityLevel) {
    if (l.ao !== this.ao.enabled) this.setAO(l.ao);
    this.bloom.enabled = l.bloom;
    if (Math.abs(l.pixelRatio - this.pixelRatio) > 0.001) this.setPixelRatio(l.pixelRatio);
    this.setShadows(l.shadows);
  }

  /** Give the adaptive controller a grace period (after loading or big reveals that compile shaders). */
  settle(seconds = 5) { this.adaptive.warmup(seconds); }

  get canvas() { return this.renderer.domElement; }
  get currentPixelRatio() { return this.pixelRatio; }
  get bloomOn() { return this.bloom.enabled; }
  get shadowsOn() { return this.renderer.shadowMap.enabled; }
  get aoOn() { return this.ao.enabled; }

  private output!: ShaderPass;
  /** Colour grade strength: 0 = natural, 1 = vivid tropical. */
  setVivid(v: number) {
    this.output.uniforms.uVibrance.value = 0.6 * v;
    this.output.uniforms.uContrast.value = 0.22 * v;
    this.output.uniforms.uSaturation.value = 1.0 + 0.1 * v;
  }

  /** Tone-mapping exposure (applied in the output pass). */
  setExposure(v: number) { this.output.uniforms.toneMappingExposure.value = v; }

  private setAO(on: boolean) {
    this.ao.enabled = on;
    this.plain.enabled = !on;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(w, h);
  }

  /** Diagnostics: how often dynamic resolution changed (glitch probe). */
  resChanges = 0;

  private setPixelRatio(pr: number) {
    if (Math.round(pr * 100) / 100 !== this.pixelRatio) this.resChanges++;
    this.pixelRatio = Math.round(pr * 100) / 100;
    this.resize();
  }

  private setShadows(on: boolean) {
    if (this.renderer.shadowMap.enabled === on) return;
    this.renderer.shadowMap.enabled = on;
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true)); else if (m) m.needsUpdate = true;
    });
  }

  /** Manual quality toggle (Q). Low = 1x resolution, no bloom, no shadows. */
  setQuality(q: Quality) {
    this.quality = q;
    const high = q === 'high';
    const level = { ao: high, bloom: high, shadows: high, pixelRatio: high ? this.maxRatio : Math.min(1, this.maxRatio) };
    this.applyLevel(level);
    this.adaptive = new AdaptiveQuality(level, level.pixelRatio, Math.min(0.75, level.pixelRatio), { ao: high, bloom: high, shadows: high }, 5);
  }

  /** Graphics mode from settings: auto = dynamic resolution, high/low = fixed. */
  setMode(mode: 'auto' | 'high' | 'low') {
    this.autoScale = mode === 'auto';
    this.setQuality(mode === 'low' ? 'low' : 'high');
  }

  /** Dynamic quality: call every frame with the real (unclamped) frame time in seconds. */
  adapt(dt: number) {
    if (!this.autoScale) return;
    const d = this.adaptive.tick(dt);
    if (d.kind !== 'set') return;
    this.applyLevel(d.level);
    if ((import.meta as any).env?.DEV) console.log(`[quality] ${d.reason}`);
  }

  render() {
    this.composer.render();
  }
}
