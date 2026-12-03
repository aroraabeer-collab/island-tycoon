// PBR light aircraft: an ultralight trike ("glider": striped delta wing on a mast, pod with two seats,
// three wheels, pusher prop) and a high-wing floatplane on twin floats. Props spin about local Z.
// Origin = collider centre (see AIR_STATS), forward = +Z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { VehicleModel } from '../../world/models/vehicles';
import { loft, superRing, rod, tyre, Parts, type Station } from './shapes';
import { vmat } from './vmat';
import { planform, fin } from '../../world/props/aircraft';

const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, r);

function prop(blades: number, len: number, hub: string): THREE.Group {
  const p = new Parts();
  p.add(hub, new THREE.ConeGeometry(0.14, 0.3, 14).rotateX(Math.PI / 2));
  for (let k = 0; k < blades; k++) p.add('plastic:1a1b1e', new THREE.BoxGeometry(0.11, len, 0.03).translate(0, len / 2, 0).rotateY(0.25).rotateZ((k / blades) * Math.PI * 2));
  return p.build(vmat);
}

export function glider(): VehicleModel {
  const p = new Parts();
  // Pod (trike) with fairing, two seats, nose wheel + rear wheels.
  const pod: Station[] = [
    { z: -1.0, ring: superRing(16, 0.3, 0.35, 0.25, 2.4, -0.25) },
    { z: 0.2, ring: superRing(16, 0.42, 0.5, 0.3, 2.6, -0.25) },
    { z: 1.1, ring: superRing(16, 0.32, 0.38, 0.28, 2.4, -0.3) },
    { z: 1.55, ring: superRing(16, 0.06, 0.06, 0.06, 2, -0.35) },
  ];
  p.add('paint:f2c230', loft(pod, { closed: true, capStart: true, capEnd: true }));
  p.add('tint', rbox(0.6, 0.35, 0.05, 0.03), { p: [0, 0.3, 1.0], r: [-0.6, 0, 0] });
  for (const z of [0.25, -0.45]) p.add('vinyl:1d1f23', rbox(0.42, 0.5, 0.12, 0.04), { p: [0, 0.15, z - 0.28], r: [-0.2, 0, 0] });
  p.add('rubber', tyre(0.2, 0.12, 0.12, 2), { p: [0, -0.6, 1.25] });
  for (const s of [-1, 1]) {
    p.add('alu', rod([s * 0.3, -0.4, -0.5], [s * 0.85, -0.62, -0.6], 0.03));
    p.add('rubber', tyre(0.2, 0.12, 0.12, 2), { p: [s * 0.9, -0.6, -0.6] });
  }
  // Mast to the wing keel, A-frame control bar.
  p.add('alu', rod([0, -0.1, -0.7], [0, 1.6, -0.2], 0.045));
  for (const s of [-1, 1]) p.add('alu', rod([0, 1.6, -0.2], [s * 0.6, 0.35, 0.65], 0.025));
  p.add('alu', rod([-0.6, 0.35, 0.65], [0.6, 0.35, 0.65], 0.025));
  // Delta wing with sail stripes.
  p.add('sailA', planform([[0, 2.0], [4.8, -1.3], [4.6, -1.8], [0, -1.1]], 0.04), { p: [0, 1.66, 0] });
  p.add('sailB', planform([[0, 2.0], [0, -1.1], [-4.6, -1.8], [-4.8, -1.3]], 0.04), { p: [0, 1.66, 0] });
  p.add('sailB', planform([[0.4, 1.4], [2.4, -0.05], [2.3, -0.55], [0.4, 0.25]], 0.045), { p: [0, 1.665, 0] });
  p.add('sailA', planform([[-0.4, 1.4], [-0.4, 0.25], [-2.3, -0.55], [-2.4, -0.05]], 0.045), { p: [0, 1.665, 0] });
  p.add('alu', rod([0, 1.72, 2.0], [0, 1.72, -1.1], 0.03));
  // Engine behind the seats.
  p.add('alu', rbox(0.4, 0.35, 0.45, 0.06), { p: [0, 0.1, -1.05] });
  const root = p.build((k) => (k === 'sailA' ? vmat('vinyl:e8452e') : k === 'sailB' ? vmat('vinyl:f4f2ea') : vmat(k)));
  const spin = prop(2, 0.8, 'alu');
  spin.position.set(0, 0.1, -1.35);
  root.add(spin);
  return { root, wheels: [], spinners: [spin] };
}

export function seaplane(): VehicleModel {
  const p = new Parts();
  const W = 'gelcoat:f6f6f3', S = 'paint:1c4fa0';
  const st: Station[] = [
    { z: -4.2, ring: superRing(16, 0.1, 0.25, 0.05, 2, 0.55) },
    { z: -2.4, ring: superRing(16, 0.45, 0.6, 0.35, 2.4, 0.3) },
    { z: 0.0, ring: superRing(16, 0.62, 0.72, 0.55, 2.6, 0.2) },
    { z: 1.6, ring: superRing(16, 0.6, 0.7, 0.55, 2.6, 0.2) },
    { z: 2.5, ring: superRing(16, 0.45, 0.45, 0.45, 2.2, 0.15) },
    { z: 2.85, ring: superRing(16, 0.2, 0.2, 0.2, 2, 0.15) },
  ];
  p.add(W, loft(st, { closed: true, capStart: true, capEnd: true }));
  p.add(S, new THREE.BoxGeometry(1.26, 0.12, 4.4).translate(0, 0.12, -0.4));
  p.add('tint', rbox(1.12, 0.42, 0.9, 0.12), { p: [0, 0.75, 1.15], r: [-0.35, 0, 0] });
  for (const s of [-1, 1]) p.add('tint', rbox(0.04, 0.38, 1.3, 0.1), { p: [s * 0.62, 0.55, 0.3] });
  // High wing + struts, tail.
  p.add(W, planform([[-5.6, 1.5], [5.6, 1.5], [5.6, 0.1], [-5.6, 0.1]], 0.16), { p: [0, 1.0, 0] });
  for (const s of [-1, 1]) p.add(S, planform([[s * 5.0, 1.5], [s * 5.6, 1.5], [s * 5.6, 0.1], [s * 5.0, 0.1]].map(([x, z]) => [x, z] as [number, number]), 0.17), { p: [0, 1.0, 0] });
  for (const s of [-1, 1]) p.add('alu', rod([s * 0.55, -0.05, 0.7], [s * 2.6, 0.92, 0.8], 0.035));
  p.add(W, fin([[-2.8, 0], [-4.0, 1.6], [-4.6, 1.6], [-4.4, 0]], 0.12), { p: [0, 0.55, 0] });
  p.add(S, fin([[-3.5, 1.0], [-4.1, 1.6], [-4.6, 1.6], [-4.45, 1.0]], 0.13), { p: [0, 0.55, 0] });
  p.add(W, planform([[-1.8, -3.5], [1.8, -3.5], [1.8, -4.3], [-1.8, -4.3]], 0.08), { p: [0, 0.5, 0] });
  // Twin floats on struts (bottoms at the collider's base).
  for (const s of [-1, 1]) {
    const fl: Station[] = [
      { z: -2.7, ring: superRing(12, 0.08, 0.1, 0.06, 2, -0.85) },
      { z: -1.2, ring: superRing(12, 0.26, 0.2, 0.24, 2.2, -0.86) },
      { z: 1.5, ring: superRing(12, 0.28, 0.22, 0.24, 2.2, -0.86) },
      { z: 2.6, ring: superRing(12, 0.16, 0.16, 0.08, 2, -0.8) },
      { z: 3.0, ring: superRing(12, 0.04, 0.04, 0.04, 2, -0.75) },
    ];
    const g = loft(fl, { closed: true, capStart: true, capEnd: true }).translate(s * 1.25, 0, 0);
    p.add(W, g);
    for (const z of [-0.6, 1.4]) p.add('alu', rod([s * 1.25, -0.65, z], [s * 0.45, -0.15, z], 0.04));
  }
  const root = p.build(vmat);
  const spin = prop(3, 0.95, 'alu');
  spin.position.set(0, 0.15, 3.0);
  root.add(spin);
  return { root, wheels: [], spinners: [spin] };
}
