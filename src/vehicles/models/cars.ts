// PBR off-road dune buggy (tube cage, knobbly tyres, light bar). The supercar is in supercar.ts. Wheel placement and
// size come from CAR_STATS so the visuals match the raycast vehicle. Origin = chassis centre, +Z forward.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { VehicleModel } from '../../world/models/vehicles';
import { CAR_STATS } from '../stats';
import { tube, rod, tyre, Parts, type V3 } from './shapes';
import { vmat } from './vmat';

const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, r);

/** Wheel with a tyre and an N-spoke rim (+ brake caliper peeking through). */
function wheel(r: number, w: number, spokes: number, rim: string, knobbly = false, caliper = ''): THREE.Group {
  const p = new Parts();
  p.add('rubber', tyre(r, w, r * 0.68, knobbly ? 6 : 2));
  if (knobbly) for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    p.add('rubber', new THREE.BoxGeometry(w * 0.9, 0.06, 0.1).translate(0, r - 0.01, 0).rotateX(a));
  }
  for (const s of [-1, 1]) {
    p.add(rim, new THREE.CylinderGeometry(r * 0.66, r * 0.66, 0.02, 28, 1, true).rotateZ(Math.PI / 2).translate(s * w * 0.35, 0, 0));
    p.add(rim, new THREE.CylinderGeometry(r * 0.16, r * 0.16, w * 0.75, 12).rotateZ(Math.PI / 2));
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      p.add(rim, new THREE.BoxGeometry(0.04, r * 0.52, r * 0.12).translate(s * w * 0.32, r * 0.38, 0).rotateX(a));
    }
  }
  if (caliper) p.add(caliper, rbox(0.06, r * 0.4, r * 0.3, 0.02).translate(0, r * 0.32, -r * 0.25));
  return p.build(vmat);
}

function placeWheels(root: THREE.Group, tier: number, make: () => THREE.Group): THREE.Object3D[] {
  const st = CAR_STATS[tier];
  return st.wheels.map(([x, , z]) => {
    const w = make();
    w.position.set(x, -0.19, z);
    root.add(w);
    return w;
  });
}

export function buggy(): VehicleModel {
  const p = new Parts();
  const PAINT = 'paint:f28c28';
  // Fibreglass tub and nose.
  p.add(PAINT, rbox(1.3, 0.35, 2.7, 0.12), { p: [0, -0.05, -0.05] });
  p.add(PAINT, rbox(1.2, 0.3, 0.9, 0.1), { p: [0, 0.18, 1.15], r: [0.28, 0, 0] });
  p.add('plastic', rbox(1.36, 0.12, 2.0, 0.04), { p: [0, -0.26, -0.1] }); // skid plate
  // Seats, steering, engine at the back.
  for (const x of [-0.32, 0.32]) {
    p.add('vinyl:1d1f23', rbox(0.48, 0.12, 0.5, 0.05), { p: [x, 0.2, -0.25] });
    p.add('vinyl:1d1f23', rbox(0.48, 0.62, 0.12, 0.05), { p: [x, 0.5, -0.52], r: [-0.18, 0, 0] });
  }
  p.add('plastic', rod([0.32, 0.2, 0.55], [0.32, 0.62, 0.25], 0.025));
  p.add('plastic', new THREE.TorusGeometry(0.17, 0.02, 8, 24).rotateX(0.9).translate(0.32, 0.66, 0.22));
  p.add('alu', rbox(0.7, 0.42, 0.55, 0.06), { p: [0, 0.25, -1.15] });
  for (const x of [-0.18, 0.18]) p.add('chrome', rod([x, 0.12, -1.35], [x, 0.18, -1.55], 0.05));
  // Tubular roll cage + light bar.
  const C = 'paint:1b1c20', t = 0.045;
  for (const s of [-1, 1]) {
    p.add(C, tube([[s * 0.62, 0.1, 0.7], [s * 0.6, 0.95, 0.25], [s * 0.58, 1.3, -0.15], [s * 0.58, 1.3, -0.65], [s * 0.6, 0.2, -1.0]], t, 32, 8));
    p.add(C, rod([s * 0.58, 1.3, -0.65], [s * 0.3, 0.25, -1.4], t));
  }
  p.add(C, rod([-0.58, 1.3, -0.15], [0.58, 1.3, -0.15], t));
  p.add(C, rod([-0.58, 1.3, -0.65], [0.58, 1.3, -0.65], t));
  p.add(C, rod([-0.6, 0.95, 0.25], [0.6, 0.95, 0.25], t));
  p.add('plastic', rbox(1.0, 0.12, 0.12, 0.03), { p: [0, 1.38, -0.12] });
  for (let i = 0; i < 5; i++) p.add('lamp:fff4d8', new THREE.CircleGeometry(0.045, 12), { p: [-0.36 + i * 0.18, 1.38, -0.055] });
  // Suspension arms to each wheel + spare tyre.
  for (const [x, , z] of CAR_STATS[2].wheels) for (const dy of [-0.1, 0.1]) p.add('alu', rod([Math.sign(x) * 0.45, dy - 0.1, z], [x * 0.9, dy - 0.19, z], 0.03));
  p.add('rubber', tyre(0.42, 0.3, 0.26, 3).rotateY(Math.PI / 2).rotateX(0.2), { p: [0, 0.55, -1.42] });
  for (const s of [-1, 1]) p.add('lamp:fff1c9', new THREE.CircleGeometry(0.07, 16), { p: [s * 0.4, 0.28, 1.6], r: [-0.3, 0, 0] });
  const body = p.build(vmat);
  const root = new THREE.Group();
  root.add(body);
  const wheels = placeWheels(root, 2, () => wheel(CAR_STATS[2].radius, 0.36, 6, 'paint:1b1c20', true));
  return { root, wheels, spinners: [], parts: { body } };
}

export type { V3 };
