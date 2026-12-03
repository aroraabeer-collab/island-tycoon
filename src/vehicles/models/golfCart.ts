// "Rusty Golf Cart": a two-seat electric cart at real scale (2.4 m long, 18" tyres). Weathered cream
// paint with a few rust spots, vinyl bench, canopy roof on four struts, fold-down windscreen, golf bag.
// Origin = chassis center (wheel hard points at y = 0), forward = +Z, driver on the left (+X).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { VehicleModel } from '../../world/models/vehicles';
import { CAR_STATS } from '../stats';
import { loft, superRing, tube, rod, tyre, Parts, type Station } from './shapes';
import { vmat } from './vmat';

const PAINT = 'oldpaint:e8e1cc';
const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, r);

function wheel(r: number): THREE.Group {
  const p = new Parts();
  p.add('rubber', tyre(r, 0.19, r * 0.6, 3));
  for (const s of [-1, 1]) {
    p.add('chrome', new THREE.CylinderGeometry(r * 0.58, r * 0.6, 0.02, 24).rotateZ(Math.PI / 2), { p: [s * 0.085, 0, 0] });
    p.add('chrome', new THREE.SphereGeometry(r * 0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-s * Math.PI / 2), { p: [s * 0.095, 0, 0] });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      p.add('alu', new THREE.CylinderGeometry(0.012, 0.012, 0.02, 6).rotateZ(Math.PI / 2), { p: [s * 0.1, Math.cos(a) * r * 0.32, Math.sin(a) * r * 0.32] });
    }
  }
  return p.build(vmat);
}

export function golfCart(): VehicleModel {
  const p = new Parts();
  const st = CAR_STATS[0];
  // Front cowl: rounded nose, flat underside above the front wheels.
  const cowl: Station[] = [
    { z: 0.58, ring: superRing(28, 0.575, 0.46, 0.34, 5, 0.12) },
    { z: 0.86, ring: superRing(28, 0.575, 0.4, 0.34, 5, 0.12) },
    { z: 1.04, ring: superRing(28, 0.56, 0.3, 0.3, 4.2, 0.13) },
    { z: 1.15, ring: superRing(28, 0.52, 0.2, 0.25, 3.5, 0.13) },
    { z: 1.2, ring: superRing(28, 0.44, 0.12, 0.17, 3, 0.13) },
  ];
  p.add(PAINT, loft(cowl, { closed: true, capStart: true, capEnd: true }));
  p.add('plastic', rbox(1.0, 0.14, 0.1, 0.04), { p: [0, -0.02, 1.19] }); // front bumper
  // Floor, rockers, toe board.
  p.add('mat', new THREE.BoxGeometry(1.0, 0.04, 0.86), { p: [0, -0.11, 0.17] });
  for (const s of [-1, 1]) p.add(PAINT, rbox(0.09, 0.13, 0.9, 0.03), { p: [s * 0.54, -0.1, 0.17] });
  p.add('mat', new THREE.BoxGeometry(0.98, 0.04, 0.42), { p: [0, 0.07, 0.62], r: [-1.05, 0, 0] });
  // Rear tub over the rear wheels + seat pedestal between them.
  const tub: Station[] = [
    { z: -1.2, ring: superRing(24, 0.54, 0.08, 0.06, 4, 0.16) },
    { z: -1.12, ring: superRing(24, 0.58, 0.11, 0.07, 5, 0.16) },
    { z: -0.32, ring: superRing(24, 0.58, 0.11, 0.07, 5, 0.16) },
    { z: -0.26, ring: superRing(24, 0.55, 0.09, 0.05, 4, 0.16) },
  ];
  p.add(PAINT, loft(tub, { closed: true, capStart: true, capEnd: true }));
  p.add(PAINT, rbox(0.84, 0.36, 0.42, 0.04), { p: [0, 0.06, -0.47] });
  p.add('plastic', rbox(1.04, 0.13, 0.08, 0.03), { p: [0, 0.05, -1.22] });
  // Bench seat + hip restraints.
  p.add('vinyl:d9c7a3', rbox(1.02, 0.13, 0.5, 0.05), { p: [0, 0.32, -0.45] });
  p.add('vinyl:d9c7a3', rbox(1.02, 0.42, 0.1, 0.05), { p: [0, 0.62, -0.72], r: [-0.18, 0, 0] });
  p.add('vinyl:6b4a32', new THREE.BoxGeometry(1.0, 0.012, 0.012), { p: [0, 0.39, -0.21] }); // piping
  for (const s of [-1, 1]) p.add('chrome', tube([[s * 0.53, 0.26, -0.2], [s * 0.54, 0.5, -0.26], [s * 0.54, 0.5, -0.55], [s * 0.53, 0.26, -0.62]], 0.016));
  // Dash with cubby, cup holders, key.
  p.add('plastic', rbox(1.14, 0.13, 0.24, 0.04), { p: [0, 0.47, 0.58] });
  p.add('plastic:0e0f11', new THREE.BoxGeometry(0.36, 0.08, 0.06), { p: [-0.25, 0.46, 0.46] });
  for (const x of [0.02, 0.13]) p.add('plastic:0e0f11', new THREE.CylinderGeometry(0.04, 0.04, 0.02, 14), { p: [x, 0.535, 0.56] });
  p.add('chrome', new THREE.BoxGeometry(0.012, 0.04, 0.02), { p: [0.12, 0.5, 0.465] });
  // Steering column (wheel is a separate animated part).
  p.add('plastic', rod([0.27, -0.06, 0.68], [0.27, 0.62, 0.44], 0.025));
  // Canopy roof on four struts, rear-view mirror.
  p.add('plastic:d8d2c0', rbox(1.26, 0.05, 1.72, 0.02), { p: [0, 1.42, -0.2] });
  for (const s of [-1, 1]) {
    p.add('plastic:2a2b2e', tube([[s * 0.55, 0.42, 0.6], [s * 0.555, 0.95, 0.6], [s * 0.56, 1.4, 0.55]], 0.022, 8));
    p.add('plastic:2a2b2e', tube([[s * 0.55, 0.22, -0.9], [s * 0.555, 0.85, -0.93], [s * 0.56, 1.4, -0.98]], 0.022, 8));
  }
  p.add('plastic', new THREE.BoxGeometry(0.2, 0.06, 0.02), { p: [0, 1.31, 0.53] });
  p.add('plastic', rod([0, 1.4, 0.54], [0, 1.34, 0.535], 0.008));
  // Windscreen with a dark frame.
  p.add('glass', new THREE.PlaneGeometry(1.08, 0.86), { p: [0, 0.96, 0.585], r: [-0.06, 0, 0] });
  p.add('glass', new THREE.PlaneGeometry(1.08, 0.86), { p: [0, 0.96, 0.585], r: [-0.06, Math.PI, 0] });
  for (const y of [0.53, 1.39]) p.add('plastic:2a2b2e', rod([-0.55, y, 0.585 - (y - 0.96) * 0.06], [0.55, y, 0.585 - (y - 0.96) * 0.06], 0.012));
  // Headlights, taillights, badge.
  for (const s of [-1, 1]) {
    p.add('chrome', new THREE.TorusGeometry(0.065, 0.012, 8, 24), { p: [s * 0.32, 0.2, 1.135], r: [-0.25, 0, 0] });
    p.add('lamp:fff1c9', new THREE.CircleGeometry(0.06, 24), { p: [s * 0.32, 0.2, 1.137], r: [-0.25, 0, 0] });
    p.add('lamp:c1121a', rbox(0.14, 0.06, 0.02, 0.01), { p: [s * 0.4, 0.17, -1.205] });
  }
  p.add('chrome', new THREE.CircleGeometry(0.045, 20), { p: [0, 0.28, 1.17], r: [-0.4, 0, 0] });
  // Golf bag in the rear rack.
  p.add('chrome', tube([[-0.22, 0.27, -1.05], [-0.22, 0.6, -1.12], [0.22, 0.6, -1.12], [0.22, 0.27, -1.05]], 0.012, 12));
  const bag = { p: [0, 0.68, -0.98] as [number, number, number], r: [-0.3, 0, 0] as [number, number, number] };
  p.add('fabric:233a6e', new THREE.CylinderGeometry(0.13, 0.12, 0.9, 18), bag);
  p.add('vinyl:9c2a24', new THREE.CylinderGeometry(0.135, 0.135, 0.06, 18), { ...bag, p: [0, 1.08, -0.85] });
  for (const [x, z, h] of [[-0.05, 0.03, 0.22], [0.05, -0.02, 0.26], [0.0, -0.06, 0.18]]) {
    p.add('alu', rod([x, 1.08, -0.86 + z], [x, 1.1 + h, -0.81 + z], 0.008));
    p.add('chrome', new THREE.BoxGeometry(0.03, 0.035, 0.09), { p: [x, 1.12 + h, -0.81 + z + 0.04] });
  }
  // A little rust: it's the starter vehicle after all.
  for (const [x, y, z, r] of [[0.578, 0.2, 0.95, 0.05], [0.578, 0.05, 0.75, 0.03], [-0.578, 0.16, 1.0, 0.04], [0.583, 0.2, -0.75, 0.045], [-0.583, 0.18, -1.0, 0.035]]) {
    p.add('oldpaint:7a4122', new THREE.CircleGeometry(r, 10), { p: [x, y, z], r: [0, Math.sign(x) * Math.PI / 2, 0] });
  }
  // The sprung body (leans and pitches in Car.animate) and the unsprung wheels under one root.
  const body = p.build(vmat);
  const root = new THREE.Group();
  root.add(body);

  // Animated parts: steering wheel and four wheels.
  const steering = new THREE.Group();
  const sp = new Parts();
  sp.add('plastic', new THREE.TorusGeometry(0.17, 0.018, 10, 32));
  for (let i = 0; i < 3; i++) sp.add('plastic', new THREE.BoxGeometry(0.15, 0.02, 0.012), { p: [Math.cos(i * 2.1) * 0.08, Math.sin(i * 2.1) * 0.08, 0], r: [0, 0, i * 2.1] });
  sp.add('plastic:0e0f11', new THREE.CylinderGeometry(0.04, 0.04, 0.04, 16).rotateX(Math.PI / 2));
  const spin = sp.build(vmat);
  steering.add(spin);
  steering.position.set(0.27, 0.64, 0.43);
  steering.rotation.x = 0.62;
  body.add(steering);
  const wheels = st.wheels.map(([x, , z]) => {
    const w = wheel(st.radius);
    w.position.set(x, -0.14, z);
    root.add(w);
    return w;
  });
  return { root, wheels, spinners: [], parts: { steering: spin, body } };
}
