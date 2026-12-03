// PBR terrain splat material: 5 Poly Haven layers (sand, wet sand, grass, rock, coral) blended by
// per-vertex weights. World-space planar UVs; rock is triplanar so cliffs don't stretch. Normals and
// roughness come from each layer's nor/arm maps. Macro noise breaks up visible tiling.
import * as THREE from 'three';
import { assets } from '../assets/AssetLoader';
import { TEXTURES, type TextureId } from '../assets/manifest';

// Roughness is a per-layer constant (modulated by albedo) instead of arm maps: 5 layers x 3 maps plus
// env + shadow maps would exceed the 16 texture-unit limit of many GPUs.
// `tint`/`colorize` grade each photo texture toward a tropical look while keeping its detail:
// color = mix(tex * tint, luminance(tex) * tint * 2, colorize).
export const LAYERS: { id: TextureId; tile: number; rough: number; tint: [number, number, number]; colorize: number }[] = [
  { id: 'coast_sand_01', tile: 4, rough: 0.95, tint: [1.68, 1.42, 0.92], colorize: 0.68 },    // 0 dry sand (warm gold)
  { id: 'damp_beach_sand', tile: 3.5, rough: 0.45, tint: [1.2, 1.05, 0.8], colorize: 0.45 }, // 1 wet sand (shiny)
  { id: 'leafy_grass', tile: 3, rough: 0.88, tint: [0.42, 0.95, 0.2], colorize: 0.8 },       // 2 grass
  { id: 'cliff_side', tile: 9, rough: 0.82, tint: [1.05, 1.0, 0.95], colorize: 0.2 },         // 3 rock (triplanar)
  { id: 'coral_ground_02', tile: 5, rough: 0.75, tint: [1.2, 1.05, 0.85], colorize: 0.3 },     // 4 seabed
];

export function createTerrainMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const uniforms: Record<string, { value: unknown }> = {};
  LAYERS.forEach((l, i) => {
    const set = TEXTURES[l.id] as { diff: string; nor: string };
    uniforms[`tDiff${i}`] = { value: assets.texture(set.diff, true) };
    uniforms[`tNor${i}`] = { value: assets.texture(set.nor, false) };
  });
  uniforms.uTiles = { value: LAYERS.map((l) => 1 / l.tile) };
  uniforms.uRough = { value: LAYERS.map((l) => l.rough) };
  uniforms.uTint = { value: LAYERS.map((l) => new THREE.Vector3(...l.tint)) };
  uniforms.uColorize = { value: LAYERS.map((l) => l.colorize) };

  // One planar-mapped layer: diffuse, normal and roughness weighted by W.
  const planar = (i: number, w: string) => `if (${w} > 0.004) { vec2 uv${i} = wuv * uTiles[${i}];
          col += grade(texture2D(tDiff${i}, uv${i}).rgb, ${i}) * ${w};
          nrm += planarN(texture2D(tNor${i}, uv${i}).rgb, wn) * ${w};
          rough += uRough[${i}] * ${w}; }`;
  const samplers = LAYERS.map((_, i) => `uniform sampler2D tDiff${i}; uniform sampler2D tNor${i};`).join('\n');

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 splat; attribute float splat2;
        varying vec4 vSplat; varying float vSplat2; varying vec3 vTWorld; varying vec3 vTNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSplat = splat; vSplat2 = splat2;
        vTWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        vTNormal = normalize(mat3(modelMatrix) * objectNormal);`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${samplers}
        uniform float uTiles[${LAYERS.length}]; uniform float uRough[${LAYERS.length}];
        uniform vec3 uTint[${LAYERS.length}]; uniform float uColorize[${LAYERS.length}];
        vec3 grade(vec3 c, int i) { return mix(c * uTint[i], vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))) * uTint[i] * 2.0, uColorize[i]); }
        varying vec4 vSplat; varying float vSplat2; varying vec3 vTWorld; varying vec3 vTNormal;
        float tHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float tNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(tHash(i), tHash(i + vec2(1, 0)), f.x), mix(tHash(i + vec2(0, 1)), tHash(i + vec2(1, 1)), f.x), f.y); }
        // Unpack an OpenGL-style normal map sample to a world-space perturbation for planar XZ mapping.
        vec3 planarN(vec3 s, vec3 n) { vec3 t = s * 2.0 - 1.0; return normalize(vec3(t.x, 0.0, t.y) + n * t.z); }`)
      .replace('#include <map_fragment>', `
        vec2 wuv = vTWorld.xz;
        float macro = tNoise(wuv * 0.035) * 0.6 + tNoise(wuv * 0.11) * 0.4;
        vec3 wn = normalize(vTNormal);
        float wsum = dot(vSplat, vec4(1.0)) + vSplat2 + 1e-4;
        vec4 w = vSplat / wsum; float w4 = vSplat2 / wsum;

        vec3 col = vec3(0.0); vec3 nrm = vec3(0.0); float rough = 0.0;
        ${planar(0, 'w.x')}
        ${planar(1, 'w.y')}
        ${planar(2, 'w.z')}
        ${planar(4, 'w4')}
        if (w.w > 0.004) {
          // Triplanar rock.
          vec3 bw = pow(abs(wn), vec3(4.0)); bw /= dot(bw, vec3(1.0));
          vec3 p = vTWorld * uTiles[3];
          vec3 cx = texture2D(tDiff3, p.zy).rgb, cy = texture2D(tDiff3, p.xz).rgb, cz = texture2D(tDiff3, p.xy).rgb;
          col += grade(cx * bw.x + cy * bw.y + cz * bw.z, 3) * w.w;
          vec3 nx = texture2D(tNor3, p.zy).rgb * 2.0 - 1.0, ny = texture2D(tNor3, p.xz).rgb * 2.0 - 1.0, nz = texture2D(tNor3, p.xy).rgb * 2.0 - 1.0;
          vec3 rn = normalize(vec3(0.0, nx.y, nx.x) * bw.x + vec3(ny.x, 0.0, ny.y) * bw.y + vec3(nz.x, nz.y, 0.0) * bw.z);
          nrm += normalize(wn + rn) * w.w;
          rough += uRough[3] * w.w;
        }
        col *= mix(0.82, 1.12, macro);
        diffuseColor.rgb *= col;
        vec3 terrainNormalW = normalize(nrm + wn * 0.001);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(rough * mix(1.08, 0.9, dot(col, vec3(0.33))) * mix(0.92, 1.05, macro), 0.05, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize((viewMatrix * vec4(terrainNormalW, 0.0)).xyz);`);
  };
  mat.customProgramCacheKey = () => 'terrain-splat-v3';
  return mat;
}
