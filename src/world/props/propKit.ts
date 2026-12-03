// Shared materials + helpers for PBR props (batched with MeshBucket like buildings).
import * as THREE from 'three';
import { MeshBucket } from '../buildings/MeshBucket';
import { pbr, solid, glass } from '../../assets/Materials';

const MATS: Record<string, () => THREE.Material> = {
  deck: () => pbr('wood_floor_deck', { tile: 2 }),
  planks: () => pbr('brown_planks_07', { tile: 1.5 }),
  concrete: () => pbr('brushed_concrete', { tile: 3 }),
  asphalt: () => pbr('asphalt_02', { tile: 5 }),
  stucco: () => pbr('white_stucco', { tile: 2 }),
  stone: () => pbr('granite_tile', { tile: 1.5 }),
  sandstone: () => pbr('red_sandstone_pavement', { tile: 1.5 }),
  tiles: () => pbr('blue_floor_tiles_01', { tile: 1 }),
  marble: () => pbr('marble_01', { tile: 1.5 }),
  metal: () => pbr('metal_plate', { tile: 1.5, metalness: 0.6, roughness: 0.6 }),
  steel: () => solid(0xc3c8cd, 0.28, 0.95),
  alu: () => solid(0xd9dde1, 0.35, 0.9),
  chrome: () => solid(0xf2f4f6, 0.08, 1),
  gold: () => solid(0xf2c24a, 0.22, 1),
  black: () => solid(0x1b1c1f, 0.55),
  rubber: () => solid(0x141416, 0.85),
  white: () => solid(0xf2f0ea, 0.5),
  red: () => solid(0xc8382f, 0.45),
  teal: () => solid(0x23a29a, 0.4, 0.2),
  yellow: () => solid(0xf2c230, 0.5),
  paintWhite: () => solid(0xf4f4f0, 0.6),
  glass: () => glass(),
  water: () => solid(0x3fd0e0, 0.05, 0, { transparent: true, opacity: 0.75, envMapIntensity: 1.4 }),
  cash: () => solid(0x6bbf5b, 0.75),
  solar: () => solid(0x14254a, 0.12, 0.3, { clearcoat: 1 }),
  glowCash: () => { const m = new THREE.MeshBasicMaterial({ color: 0x6bdf7b }); m.color.multiplyScalar(14); return m; },
  glowWarm: () => { const m = new THREE.MeshBasicMaterial({ color: 0xffc56b }); m.color.multiplyScalar(14); return m; },
  glowRed: () => { const m = new THREE.MeshBasicMaterial({ color: 0xff4040 }); m.color.multiplyScalar(14); return m; },
  glowGreen: () => { const m = new THREE.MeshBasicMaterial({ color: 0x6bff9a }); m.color.multiplyScalar(14); return m; },
};
const cache = new Map<string, THREE.Material>();
export const propMat = (k: string): THREE.Material => {
  let m = cache.get(k);
  if (!m) { m = (MATS[k] ?? MATS.white)(); cache.set(k, m); }
  return m;
};

/** Build a MeshBucket into a group with prop materials; glow parts don't cast shadows. */
export function finish(b: MeshBucket, extra: THREE.Object3D[] = []): THREE.Group {
  const g = b.build(propMat);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh && (o.name.startsWith('glow') || o.name === 'glass' || o.name === 'water')) o.castShadow = false; });
  if (extra.length) g.add(...extra);
  return g;
}

/** Lathe/cylinder mesh helper for round parts (bucket handles boxes only). */
export function cyl(rTop: number, rBot: number, h: number, mat: string, y = 0, seg = 24, open = false): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const circ = Math.PI * 2 * Math.max(rTop, rBot);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  geo.translate(0, y + h / 2, 0);
  const m = new THREE.Mesh(geo, propMat(mat));
  m.castShadow = !mat.startsWith('glow') && mat !== 'glass';
  m.receiveShadow = true;
  return m;
}

export function torus(r: number, tube: number, mat: string, y: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 40).rotateX(Math.PI / 2), propMat(mat));
  m.position.y = y;
  m.castShadow = true;
  return m;
}

export { MeshBucket };
