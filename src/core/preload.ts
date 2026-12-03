// Loading-screen warm-up: furnish interiors, load models, precompile every shader (including
// not-yet-bought buildings, the stadium, furniture and characters) and upload textures.
import * as THREE from 'three';
import { assets } from '../assets/AssetLoader';
import { VEHICLE_MODELS } from '../world/models/vehicles';
import type { Island } from '../world/Island';
import type { Renderer } from '../render/Renderer';
import type { Environment } from '../render/Environment';

export interface PreloadCtx { island: Island; scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: Renderer; env: Environment }

/**
 * Do all first-time GPU work before play: furnish + load models, precompile every shader (including
 * not-yet-bought buildings, furniture and NPC characters), and upload textures. Without this the
 * first minutes stutter badly as each new thing compiles on the spot.
 */
export async function preloadScene(g: PreloadCtx, progress: (text: string, p: number) => void) {
  progress('Furnishing interiors…', 0.05);
  await g.island.furnishAll();
  progress('Loading characters…', 0.35);
  const extra = new THREE.Group();
  extra.scale.setScalar(0.001);
  for (const id of ['char_casual', 'char_business', 'char_woman', 'football']) {
    try { extra.add(await assets.model(id)); } catch { /* optional */ }
  }
  // Every vehicle tier (their PBR materials compile now, not on the first upgrade).
  for (const tiers of Object.values(VEHICLE_MODELS)) for (const make of tiers) extra.add(make().root);
  g.scene.add(extra);
  const restore = g.island.showAllForCompile();
  progress('Preparing graphics…', 0.55);
  await new Promise((r) => requestAnimationFrame(r));
  try { await g.renderer.renderer.compileAsync(g.scene, g.camera); } catch { /* fall back to lazy compile */ }
  // compileAsync skips shadow-depth, ambient-occlusion and post-processing programs: render two full
  // frames (from the spawn view, every object unculled) so those compile here too, not mid-game.
  progress('Warming up lighting…', 0.75);
  const culled: THREE.Object3D[] = [];
  g.scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
  g.camera.position.set(0, 8, 130);
  g.camera.lookAt(0, 3, 100);
  g.env.update(new THREE.Vector3(0, 2, 110));
  for (let i = 0; i < 2; i++) { g.renderer.render(); await new Promise((r) => requestAnimationFrame(r)); }
  culled.forEach((o) => { o.frustumCulled = true; });
  progress('Uploading textures…', 0.85);
  const seen = new Set<THREE.Texture>();
  g.scene.traverse((o) => {
    const mats = (o as THREE.Mesh).material;
    for (const m of (Array.isArray(mats) ? mats : mats ? [mats] : []) as THREE.Material[]) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture && !seen.has(v) && v.image) { seen.add(v); g.renderer.renderer.initTexture(v); }
    }
  });
  restore();
  g.scene.remove(extra);
  g.renderer.settle(6);
  progress('Ready', 1);
}
