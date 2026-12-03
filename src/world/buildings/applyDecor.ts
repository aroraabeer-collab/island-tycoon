// Paints the mansion with a Decor choice: wall paint and flooring inside the interior instance,
// exterior and roof colour on both the shell and the instance, and the ceiling-light colour.
import * as THREE from 'three';
import { pbr } from '../../assets/Materials';
import type { TextureId } from '../../assets/manifest';
import type { PlacedBuilding } from './Interiors';
import { WALLS, EXTERIORS, ROOFS, LIGHTS, swatch, floorOf, type Decor } from './decor';

export function applyDecorTo(d: Decor, shell: THREE.Object3D, inside: PlacedBuilding) {
  const f = floorOf(d.floor);
  const floor = pbr(f.tex as TextureId, { tile: f.tile });
  const paint = (root: THREE.Object3D, name: string, color: number) => root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.name === name) (m.material as THREE.MeshStandardMaterial).color.setHex(color);
  });
  const room = inside.instanceRoot ?? inside.parts.root;
  paint(room, 'int', swatch(WALLS, d.walls));
  room.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.name === 'floor') m.material = floor; });
  for (const root of [shell, room]) {
    paint(root, 'ext', swatch(EXTERIORS, d.exterior));
    paint(root, 'roof', swatch(ROOFS, d.roof));
  }
  inside.lightColor = swatch(LIGHTS, d.lights);
}
