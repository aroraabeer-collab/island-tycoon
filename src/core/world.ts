// Static world construction: sea, terrain (+ physics trimeshes) and vegetation (kept clear of
// buildings, purchase pads and the spawn point; palms get trunk colliders).
import type * as THREE from 'three';
import type { Physics } from './Physics';
import { Water } from '../render/Water';
import { Terrain } from '../world/Terrain';
import { Foliage } from '../render/Foliage';
import { Island } from '../world/Island';
import { SPOTS } from '../world/layout';
import { BUTTONS } from '../tycoon/progression';

export function buildLandscape(scene: THREE.Scene, physics: Physics) {
  new Water(scene);
  const terrain = new Terrain(scene);
  terrain.trimeshes.forEach((t) => physics.addTrimesh(t.vertices, t.indices));
  const exclusions = [
    ...Island.exclusions(),
    ...BUTTONS.map((b) => ({ x: b.pad[0], z: b.pad[1], r: 3 })),
    { x: SPOTS.spawn.x, z: SPOTS.spawn.z, r: 6 },
  ];
  const foliage = new Foliage(scene, exclusions);
  foliage.palms.forEach((p) => physics.addCylinder(p.x, p.y, p.z, 4, 0.35));
}
