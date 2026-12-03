// Sky + sun + environment lighting + fog. Starts with a procedural sky, then switches to a CC0 HDRI
// (useHdri): HDRI background, sun-clamped HDRI environment, and a shadow-casting sun aimed at the
// HDRI's real sun so shadows match the sky. Shadows follow the player.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { assetUrl } from '../assets/AssetLoader';
import { HDRIS, type HdriId } from '../assets/manifest';
import { findSun, clampHighlights, bandAverage, saturateSky } from './hdriAnalysis';

/** Sky dome with a brightness gain so the HDR sky doesn't flood the bloom pass. */
function makeSky(gain: number): Sky {
  const sky = new Sky();
  const m = sky.material;
  m.uniforms.uSkyGain = { value: gain };
  m.fragmentShader = 'uniform float uSkyGain;\n' + m.fragmentShader.replace(
    'gl_FragColor = vec4( texColor, 1.0 );',
    'gl_FragColor = vec4( texColor * uSkyGain, 1.0 );',
  );
  return sky;
}

export const SKY_GAIN = 0.42;

export class Environment {
  readonly sun: THREE.DirectionalLight;
  readonly sunDir = new THREE.Vector3();
  private shadowSize = 70;
  private hemi: THREE.HemisphereLight;

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    const sky = makeSky(SKY_GAIN);
    sky.scale.setScalar(1000);
    const u = sky.material.uniforms;
    u.turbidity.value = 3.5;
    u.rayleigh.value = 1.4;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.85;
    u.cloudCoverage.value = 0.45;
    u.cloudDensity.value = 0.5;
    u.cloudScale.value = 0.00025;

    // Late-afternoon tropical sun.
    const elevation = THREE.MathUtils.degToRad(38);
    const azimuth = THREE.MathUtils.degToRad(215);
    this.sunDir.setFromSphericalCoords(1, Math.PI / 2 - elevation, azimuth);
    u.sunPosition.value.copy(this.sunDir);

    // Environment map from the sky itself (no sun disc to avoid hot spots).
    const pmrem = new THREE.PMREMGenerator(renderer);
    u.showSunDisc.value = 0;
    const envScene = new THREE.Scene();
    const envSky = makeSky(SKY_GAIN);
    envSky.scale.setScalar(1000);
    envSky.material.uniforms = THREE.UniformsUtils.clone(u);
    envScene.add(envSky);
    scene.environment = pmrem.fromScene(envScene as any, 0.02).texture;
    scene.environmentIntensity = 1.0;
    u.showSunDisc.value = 1;
    pmrem.dispose();

    // Bake the sky (with sun disc + clouds) into a cubemap once: the cloud shader is far too
    // expensive to run per pixel every frame, and the clouds barely move anyway.
    const skyScene = new THREE.Scene();
    skyScene.add(sky);
    const cubeRT = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: false });
    const cubeCam = new THREE.CubeCamera(1, 5000, cubeRT);
    cubeCam.update(renderer, skyScene);
    scene.background = cubeRT.texture;
    sky.geometry.dispose();
    sky.material.dispose();

    const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const cam = sun.shadow.camera;
    cam.left = -this.shadowSize; cam.right = this.shadowSize;
    cam.top = this.shadowSize; cam.bottom = -this.shadowSize;
    cam.near = 1; cam.far = 500;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 3;
    scene.add(sun, sun.target);
    this.sun = sun;

    this.hemi = new THREE.HemisphereLight(0xbfe6ff, 0xe8d3a0, 0.55);
    scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xbcdcec, 0.0018);
  }

  /** Swap the procedural sky for a CC0 HDRI. Call once at startup (awaitable). */
  async useHdri(id: HdriId, opts: { sun?: number; env?: number; background?: number; saturation?: number; envSaturation?: number } = {}) {
    const tex = await new HDRLoader().setDataType(THREE.FloatType).loadAsync(assetUrl(HDRIS[id]));
    const { data, width, height } = tex.image as { data: Float32Array; width: number; height: number };
    // The photo sky is hazy: saturate it (bluer zenith) for a vivid tropical look. Lighting (env)
    // gets a milder version of the same so shadows and reflections pick up the blue too.
    const envSource = saturateSky(new Float32Array(data), width, height, opts.envSaturation ?? 1.25, 0.5);
    saturateSky(data, width, height, opts.saturation ?? 1.6, 1);
    tex.needsUpdate = true;

    // Sun: aim the shadow-casting light at the HDRI's real sun, tinted by it.
    const s = findSun(data, width, height);
    this.sunDir.set(s.dir.x, Math.max(0.15, s.dir.y), s.dir.z).normalize();
    this.sun.color.setRGB(s.color[0], s.color[1], s.color[2]).lerp(new THREE.Color(1, 1, 1), 0.5);
    this.sun.intensity = opts.sun ?? 3.2;

    // Background shows the full HDRI (sun disc included, which blooms nicely).
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const oldBg = this.scene.background as THREE.Texture | null;
    this.scene.background = tex;
    this.scene.backgroundIntensity = opts.background ?? 1;
    oldBg?.dispose();

    // Environment: same sky with the sun clamped out, so it isn't counted twice with the directional light.
    const sky = bandAverage(data, width, height, 20, 70);
    const skyLum = 0.2126 * sky[0] + 0.7152 * sky[1] + 0.0722 * sky[2];
    const envTex = new THREE.DataTexture(clampHighlights(envSource, skyLum * 6), width, height, THREE.RGBAFormat, THREE.FloatType);
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.flipY = tex.flipY;
    envTex.needsUpdate = true;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const oldEnv = this.scene.environment;
    this.scene.environment = pmrem.fromEquirectangular(envTex).texture;
    this.scene.environmentIntensity = opts.env ?? 1;
    oldEnv?.dispose();
    envTex.dispose();
    pmrem.dispose();

    // The HDRI provides sky light now; drop the fallback fill. Fog matches the HDRI horizon.
    this.hemi.intensity = 0;
    this.hemiOutdoor = 0;
    const h = bandAverage(data, width, height, 0, 8);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.setRGB(h[0], h[1], h[2]).multiplyScalar(this.scene.backgroundIntensity);
    fog.density = 0.0012; // clearer air: distant islands stay colourful instead of greying out
    return { sunElevationDeg: THREE.MathUtils.radToDeg(Math.asin(this.sunDir.y)) };
  }

  private indoor = 0;
  private hemiOutdoor = 0;
  /** Fade in a warm fill light indoors (stands in for bounced light, which we don't simulate). */
  setIndoor(inside: boolean, dt: number) {
    if (this.hemiOutdoor === 0 && !inside && this.indoor === 0) return;
    this.indoor += ((inside ? 1 : 0) - this.indoor) * Math.min(1, dt * 3);
    this.hemi.color.setRGB(1, 0.93, 0.82);
    this.hemi.groundColor.setRGB(0.75, 0.66, 0.55);
    this.hemi.intensity = this.hemiOutdoor + this.indoor * 1.4;
  }

  /** Keep the shadow frustum centered on the player, snapped to texels to avoid shimmer. */
  update(focus: THREE.Vector3) {
    const texel = (this.shadowSize * 2) / this.sun.shadow.mapSize.x;
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx, focus.y, fz).addScaledVector(this.sunDir, 200);
  }
}
