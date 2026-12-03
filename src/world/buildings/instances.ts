// Instanced interiors (Adopt Me style). An enclosed building is built twice:
// - the outside world gets an exterior shell: sealed doors and mirrored glass, so you never see an
//   empty room or walk into it;
// - its furnished interior lives in a private instance far away (one slot per building) on its own
//   lawn, and is shown only while you're inside.
// Doors are portals: E (or walking into the door) plays a short loading transition and swaps you
// between the two (runtime: Portals.ts).
import * as THREE from 'three';
import { sideLine, WALL_T, type BuildingSpec, type Level } from './BuildingSpec';
import type { ColliderBox } from './generate';
import { pbr, solid } from '../../assets/Materials';

/** Where the interior instances live (high above the open sea, far from the island). */
export const INSTANCE_ORIGIN = { x: -1200, y: 300, z: -2600 };
export const INSTANCE_SPACING = 100;

export interface PortalDoor { level: number; x: number; y: number; z: number; nx: number; nz: number; width: number }

const SIDES = ['front', 'back', 'left', 'right'] as const;
const NORMALS: Record<(typeof SIDES)[number], [number, number]> = { front: [0, 1], back: [0, -1], left: [-1, 0], right: [1, 0] };

/** Enclosed buildings (a door, no open arches) get an instanced interior; open pavilions and the hangar stay in the world. */
export function isPortalSpec(spec: BuildingSpec): boolean {
  const all = (lv: Level) => SIDES.flatMap((s) => lv.sides[s] ?? []);
  return all(spec.levels[0]).some((o) => o.kind === 'door') && !spec.levels.some((lv) => all(lv).some((o) => o.kind === 'arch'));
}

/** Exterior doors (building-local): centre on the wall line at floor level, outward normal, width. */
export function exteriorDoors(spec: BuildingSpec): PortalDoor[] {
  const out: PortalDoor[] = [];
  let y = 0;
  spec.levels.forEach((lv, level) => {
    for (const side of SIDES) for (const o of lv.sides[side] ?? []) {
      if (o.kind !== 'door') continue;
      const { a, b, len } = sideLine(spec, side);
      const t = o.at / len, [nx, nz] = NORMALS[side];
      out.push({ level, x: a[0] + (b[0] - a[0]) * t - nx * WALL_T / 2, y, z: a[1] + (b[1] - a[1]) * t - nz * WALL_T / 2, nx, nz, width: o.width });
    }
    y += lv.height;
  });
  return out;
}

/** Colliders that close every exterior doorway (the door leaf has none). */
export function doorSeals(doors: PortalDoor[]): ColliderBox[] {
  return doors.map((d) => ({
    center: [d.x, d.y + 1.15, d.z],
    half: d.nz !== 0 ? [d.width / 2 + 0.05, 1.15, 0.12] : [0.12, 1.15, d.width / 2 + 0.05],
  }));
}

let mirror: THREE.Material | null = null;
/** Exterior shells: mirrored, opaque glass (no peeking into a room that isn't there). */
export function shellify(root: THREE.Object3D) {
  mirror ??= solid(0x5d7a90, 0.05, 0.9, { envMapIntensity: 1.6 });
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.name === 'glass') m.material = mirror!; });
}

/** Give a building its own copies of the materials named in `keys` (so it can be recoloured alone). */
export function ownMaterials(root: THREE.Object3D, keys: string[]) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && keys.includes(m.name) && !Array.isArray(m.material)) m.material = m.material.clone();
  });
}

/** The lawn an instance stands on (seen through its windows), in the building's local frame. */
export function instanceGround(spec: BuildingSpec): THREE.Group {
  const g = new THREE.Group();
  const r = Math.hypot(spec.w, spec.d) / 2 + 30;
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), pbr('leafy_grass', { tile: 3 }));
  const uv = lawn.geometry.attributes.uv as THREE.BufferAttribute, pos = lawn.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 3, pos.getZ(i) / 3);
  lawn.position.y = -spec.plinth - 0.03;
  lawn.receiveShadow = true;
  const path = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 8).rotateX(-Math.PI / 2), solid(0xd9cdb5, 0.8));
  path.position.set(0, -spec.plinth - 0.01, spec.d / 2 + 4.5);
  path.receiveShadow = true;
  g.add(lawn, path);
  return g;
}
