// Air-traffic-control cab for the control tower's flat roof: octagonal cab with outward-raked tinted
// windows, roof with antennas, a rotating radar dish on a mast and a green/white airport beacon.
import * as THREE from 'three';
import { Parts } from '../../vehicles/models/shapes';
import { vmat } from '../../vehicles/models/vmat';

export function atcCab(top: number): { group: THREE.Group; spin: { obj: THREE.Object3D; speed: number }[] } {
  const p = new Parts();
  const y0 = top + 0.75; // above the parapet
  p.add('paint:dfe3e6', new THREE.CylinderGeometry(3.0, 2.6, 0.9, 8).translate(0, y0 + 0.45, 0));
  // Raked glazing: wider at the top, like a real tower cab.
  p.add('tint', new THREE.CylinderGeometry(3.6, 3.0, 2.6, 8, 1, true).translate(0, y0 + 2.2, 0));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const b = new THREE.BoxGeometry(0.12, 2.7, 0.12).rotateX(-0.22).rotateY(a).translate(Math.sin(a) * 3.3, y0 + 2.2, Math.cos(a) * 3.3);
    p.add('plastic:2a2d33', b);
  }
  p.add('paint:dfe3e6', new THREE.CylinderGeometry(4.0, 3.7, 0.45, 8).translate(0, y0 + 3.7, 0));
  p.add('plastic:2a2d33', new THREE.CylinderGeometry(0.12, 0.12, 2.6, 8).translate(1.6, y0 + 5.2, 0.6));
  p.add('plastic:2a2d33', new THREE.CylinderGeometry(0.05, 0.05, 3.4, 6).translate(-1.8, y0 + 5.6, -0.8));
  p.add('plastic:2a2d33', new THREE.CylinderGeometry(0.14, 0.18, 1.6, 10).translate(0, y0 + 4.7, 0));
  const group = p.build(vmat);
  // Radar: a curved antenna on the mast, spinning.
  const radar = new Parts();
  radar.add('paint:f2f3f5', new THREE.CylinderGeometry(1.4, 1.4, 0.7, 24, 1, true, -0.9, 1.8).rotateZ(Math.PI / 2).translate(0, 0.35, 0.2));
  radar.add('plastic:2a2d33', new THREE.BoxGeometry(0.25, 0.6, 0.25));
  const dish = radar.build(vmat);
  dish.position.set(0, y0 + 5.6, 0);
  group.add(dish);
  // Airport beacon: alternating green / white lamps on a spinning head.
  const beacon = new THREE.Group();
  for (const [k, side] of [['glow:3cff6a', 1], ['glow:ffffff', -1]] as const) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.3, 12).rotateX(Math.PI / 2).translate(0, 0, side * 0.2), vmat(k));
    beacon.add(m);
  }
  beacon.position.set(1.6, y0 + 6.7, 0.6);
  group.add(beacon);
  return { group, spin: [{ obj: dish, speed: 1.3 }, { obj: beacon, speed: 2.4 }] };
}
