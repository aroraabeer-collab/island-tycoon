// Material palettes for building styles. Keys used by the generator:
// ext (outer walls), int (inner walls), floor, ceil, trim (sills, fascia, plinth), roof, frame (window
// frames), door, glass, deck (porches/steps), counter.
import * as THREE from 'three';
import { pbr, solid, glass } from '../../assets/Materials';
import type { StyleId } from './BuildingSpec';
import type { TextureId } from '../../assets/manifest';

type MatDef =
  | { tex: TextureId; tile: number; tint?: number; rough?: number }
  | { color: number; rough?: number; metal?: number }
  /** Painted surface: flat color with a texture's normal map for subtle relief. */
  | { paint: number; nor: TextureId; tile: number; rough?: number };

const STYLES: Record<StyleId, Record<string, MatDef>> = {
  beach: {
    ext: { tex: 'white_plaster_02', tile: 2.5 }, int: { paint: 0xf4ede2, nor: 'white_plaster_02', tile: 2.5 },
    floor: { tex: 'wood_floor', tile: 2 }, ceil: { paint: 0xf7f3ec, nor: 'white_plaster_02', tile: 3 },
    trim: { tex: 'wood_floor_deck', tile: 2 }, roof: { tex: 'clay_roof_tiles', tile: 2.5 },
    frame: { color: 0xf4f1ea, rough: 0.5 }, door: { tex: 'brown_planks_07', tile: 1.5 },
    deck: { tex: 'wood_floor_deck', tile: 2 }, counter: { tex: 'oak_veneer_01', tile: 1.5 },
  },
  bamboo: {
    ext: { tex: 'bamboo_wall', tile: 2 }, int: { tex: 'bamboo_wall', tile: 2 },
    floor: { tex: 'brown_planks_07', tile: 2 }, ceil: { tex: 'bamboo_wall', tile: 2 },
    trim: { tex: 'brown_planks_07', tile: 2 }, roof: { tex: 'thatch_roof_angled', tile: 3 },
    frame: { tex: 'brown_planks_07', tile: 1 }, door: { tex: 'bamboo_wall', tile: 1.5 },
    deck: { tex: 'wood_floor_deck', tile: 2 }, counter: { tex: 'brown_planks_07', tile: 1.5 },
  },
  tiki: {
    ext: { tex: 'bamboo_wall', tile: 2 }, int: { tex: 'bamboo_wall', tile: 2 },
    floor: { tex: 'wood_floor_deck', tile: 2 }, ceil: { tex: 'thatch_roof_angled', tile: 3 },
    trim: { tex: 'brown_planks_07', tile: 2 }, roof: { tex: 'thatch_roof_angled', tile: 3 },
    frame: { tex: 'brown_planks_07', tile: 1 }, door: { tex: 'bamboo_wall', tile: 1.5 },
    deck: { tex: 'wood_floor_deck', tile: 2 }, counter: { tex: 'bamboo_wall', tile: 1.2 },
  },
  modern: {
    ext: { tex: 'white_stucco', tile: 3 }, int: { paint: 0xf2eee8, nor: 'white_plaster_02', tile: 3 },
    floor: { tex: 'marble_01', tile: 2.5 }, ceil: { paint: 0xf8f6f2, nor: 'white_plaster_02', tile: 3 },
    trim: { tex: 'granite_tile', tile: 2 }, roof: { tex: 'brushed_concrete', tile: 4 },
    frame: { color: 0x2b2d31, rough: 0.35, metal: 0.6 }, door: { tex: 'oak_veneer_01', tile: 1.5 },
    deck: { tex: 'terrazzo_tiles', tile: 2 }, counter: { tex: 'marble_01', tile: 1.5 },
  },
  colonial: {
    ext: { tex: 'beige_wall_001', tile: 3 }, int: { paint: 0xefe4cf, nor: 'white_plaster_02', tile: 3 },
    floor: { tex: 'long_white_tiles', tile: 2 }, ceil: { paint: 0xf6f1e8, nor: 'white_plaster_02', tile: 3 },
    trim: { tex: 'white_stucco', tile: 2 }, roof: { tex: 'clay_roof_tiles', tile: 2.5 },
    frame: { color: 0x2f5d50, rough: 0.5 }, door: { tex: 'oak_veneer_01', tile: 1.5 },
    deck: { tex: 'red_sandstone_pavement', tile: 2 }, counter: { tex: 'oak_veneer_01', tile: 1.5 },
  },
  industrial: {
    ext: { tex: 'metal_plate', tile: 3 }, int: { tex: 'brushed_concrete', tile: 3 },
    floor: { tex: 'brushed_concrete', tile: 3 }, ceil: { tex: 'metal_plate', tile: 3 },
    trim: { tex: 'brushed_concrete', tile: 2 }, roof: { tex: 'metal_plate', tile: 3 },
    frame: { color: 0x3a4048, rough: 0.4, metal: 0.7 }, door: { tex: 'metal_plate', tile: 1.5 },
    deck: { tex: 'brushed_concrete', tile: 2 }, counter: { tex: 'metal_plate', tile: 1.5 },
  },
};

const cache = new Map<string, THREE.Material>();

/** Material for a style key; `tint` overrides the exterior color (pastel huts). */
export function styleMaterial(style: StyleId, key: string, tint?: number): THREE.Material {
  const ck = `${style}|${key}|${tint ?? ''}`;
  const hit = cache.get(ck);
  if (hit) return hit;
  let m: THREE.Material;
  if (key === 'glass') m = glass();
  else {
    const def = STYLES[style][key] ?? STYLES[style].trim;
    if ('paint' in def) {
      const base = pbr(def.nor, { tile: def.tile });
      const pm = new THREE.MeshStandardMaterial({ color: def.paint, roughness: def.rough ?? 0.92, normalMap: base.normalMap, normalScale: new THREE.Vector2(0.6, 0.6) });
      m = pm;
    } else if ('tex' in def) {
      m = pbr(def.tex, { tile: def.tile, tint: key === 'ext' && tint !== undefined ? tint : def.tint, roughness: def.rough });
    } else {
      m = solid(def.color, def.rough ?? 0.6, def.metal ?? 0);
    }
  }
  cache.set(ck, m);
  return m;
}
