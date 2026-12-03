// "Aloha Scooter": a classic Italian-style step-through scooter in Hawaiian holiday trim. No logos.
// - Body: pressed-steel monocoque (bulbous side cowls, flat floorboard, curved leg shield), front
//   fender riding on the wheel, round headlamp in the headset, chrome horn cast and mirrors.
// - Trim: seafoam paint with hibiscus flowers, two-tone cream/tan bench seat, a flower lei on the
//   handlebars, bamboo rear rack with a striped mini surfboard, whitewall tyres.
// The body group leans into corners (Car.animate, twoWheel); parts.fork turns the handlebars.
// Origin = chassis centre (wheel rays at y = 0), forward = +Z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { VehicleModel } from '../../world/models/vehicles';
import { CAR_STATS } from '../stats';
import { loft, superRing, tube, rod, tyre, mirrorX, Parts, type Station } from './shapes';
import { vmat } from './vmat';

const PAINT = 'paint:57c7b8', CREAM = 'paint:f6ecd2';
const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, r);
const R = 0.2;

function wheel(): THREE.Group {
  const p = new Parts();
  p.add('rubber', tyre(R, 0.1, R * 0.62, 2));
  for (const s of [-1, 1]) p.add('vinyl:f4f1e8', new THREE.RingGeometry(R * 0.66, R * 0.8, 24).rotateY(s * Math.PI / 2).translate(s * 0.052, 0, 0)); // whitewall
  p.add(CREAM, new THREE.CylinderGeometry(R * 0.6, R * 0.6, 0.08, 20).rotateZ(Math.PI / 2));
  p.add('chrome', new THREE.CylinderGeometry(R * 0.22, R * 0.22, 0.1, 14).rotateZ(Math.PI / 2));
  return p.build(vmat);
}

/** Five-petal hibiscus decal lying on a side panel (normal ±x). */
function flower(p: Parts, x: number, y: number, z: number, s: number, side: number, petal = 'paint:ff4f8b') {
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    p.add(petal, new THREE.CircleGeometry(0.035 * s, 10).scale(1, 1.6, 1).translate(0, 0.04 * s, 0).rotateZ(a).rotateY(side * Math.PI / 2).translate(x, y, z));
  }
  p.add('paint:ffd23f', new THREE.CircleGeometry(0.018 * s, 10).rotateY(side * Math.PI / 2).translate(x + side * 0.002, y, z));
}

export function scooter(): VehicleModel {
  const st = CAR_STATS[1];
  const gy = -R - st.rest * 0.75; // ground, roughly, below the chassis origin
  const p = new Parts();
  const y0 = gy + R; // axle height
  // Rear monocoque: bulbous cowls over the engine and the rear wheel.
  const cowl: Station[] = [
    { z: -0.78, ring: superRing(22, 0.12, 0.12, 0.1, 2.2, y0 + 0.12) },
    { z: -0.62, ring: superRing(22, 0.27, 0.22, 0.17, 2.4, y0 + 0.15) },
    { z: -0.3, ring: superRing(22, 0.34, 0.26, 0.2, 2.6, y0 + 0.16) },
    { z: -0.02, ring: superRing(22, 0.3, 0.24, 0.18, 2.5, y0 + 0.14) },
    { z: 0.1, ring: superRing(22, 0.16, 0.2, 0.1, 2.2, y0 + 0.13) },
  ];
  p.add(PAINT, loft(cowl, { closed: true, capStart: true, capEnd: true }));
  // Floorboard (with rubber strips), central tunnel, leg shield curving up into the headset.
  p.add(PAINT, rbox(0.34, 0.06, 0.46, 0.02), { p: [0, y0 + 0.02, 0.28] });
  for (let i = 0; i < 4; i++) p.add('rubber', new THREE.BoxGeometry(0.02, 0.01, 0.38).translate(-0.12 + i * 0.08, y0 + 0.055, 0.28));
  // Leg shield: a curved sheet bowing forward (outer face + inward-facing inner face).
  const shield = new THREE.CylinderGeometry(0.42, 0.42, 0.66, 20, 1, true, -0.55, 1.1).scale(0.55, 1, 0.35).translate(0, y0 + 0.36, 0.4);
  p.add(PAINT, shield.clone());
  p.add(CREAM, mirrorX(shield));
  // Front fender over the wheel, steering column, headset with the round headlamp.
  p.add(PAINT, new THREE.SphereGeometry(0.26, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42).scale(0.55, 0.7, 1.1).translate(0, y0 + 0.05, 0.76));
  p.add('chrome', rod([0, y0 + 0.08, 0.76], [0, y0 + 0.78, 0.6], 0.03));
  for (const s of [-1, 1]) flower(p, s * 0.335, y0 + 0.2, -0.32, 1.4, s);
  for (const s of [-1, 1]) flower(p, s * 0.25, y0 + 0.22, 0.0, 0.9, s, 'paint:ff8fb8');
  flower(p, 0, y0 + 0.4, 0.555, 1.6, 0); // on the leg shield's front (side 0 → faces +z)
  // Seat: cream top, tan base, chrome grab rail; bamboo rack with a mini surfboard.
  p.add('vinyl:d9b98a', rbox(0.3, 0.06, 0.62, 0.03), { p: [0, y0 + 0.4, -0.3] });
  p.add('vinyl:f3ead6', rbox(0.3, 0.07, 0.6, 0.04), { p: [0, y0 + 0.46, -0.3] });
  p.add('chrome', tube([[-0.14, y0 + 0.42, -0.62], [0, y0 + 0.44, -0.7], [0.14, y0 + 0.42, -0.62]], 0.012, 10, 6));
  p.add('teak', rbox(0.32, 0.03, 0.3, 0.01), { p: [0, y0 + 0.32, -0.8] });
  for (const x of [-0.14, 0.14]) p.add('teak', rod([x, y0 + 0.32, -0.66], [x, y0 + 0.14, -0.6], 0.012));
  p.add('paint:f2e6c4', rbox(0.18, 0.03, 0.62, 0.015), { p: [0.02, y0 + 0.36, -0.82], r: [0, 0.15, 0] });
  for (const [k, c] of [[0, 'paint:ff6b4a'], [1, 'paint:1f8fd6']] as const) p.add(c, rbox(0.185, 0.032, 0.06, 0.01), { p: [0.02 + Math.sin(0.15) * (k * 0.1 - 0.05), y0 + 0.36, -0.82 + (k * 0.1 - 0.05)], r: [0, 0.15, 0] });
  // Rear light, chrome side trim strip, kick stand, exhaust under the right cowl.
  p.add('lamp:ff2a1a', rbox(0.08, 0.05, 0.03, 0.01), { p: [0, y0 + 0.24, -0.79] });
  for (const s of [-1, 1]) p.add('chrome', tube([[s * 0.3, y0 + 0.05, -0.05], [s * 0.34, y0 + 0.1, -0.35], [s * 0.26, y0 + 0.12, -0.65]], 0.008, 12, 5));
  p.add('chrome', rod([-0.12, y0 - 0.02, -0.45], [-0.15, y0 - 0.1, -0.75], 0.03));
  const body = p.build(vmat);

  // Handlebars/headset turn with the steering (pivot on the steering column).
  const fork = new THREE.Group();
  fork.position.set(0, y0 + 0.8, 0.6);
  const h = new Parts();
  h.add(PAINT, rbox(0.42, 0.1, 0.16, 0.05));
  h.add(CREAM, new THREE.CylinderGeometry(0.07, 0.075, 0.06, 20).rotateX(Math.PI / 2).translate(0, 0.0, 0.09));
  h.add('lamp:fff4d8', new THREE.CircleGeometry(0.058, 20).translate(0, 0, 0.122));
  h.add('chrome', new THREE.TorusGeometry(0.065, 0.008, 6, 24).translate(0, 0, 0.122));
  for (const s of [-1, 1]) {
    h.add('rubber', new THREE.CylinderGeometry(0.018, 0.018, 0.12, 10).rotateZ(Math.PI / 2).translate(s * 0.27, 0, 0));
    h.add('chrome', rod([s * 0.16, 0.04, 0], [s * 0.2, 0.2, -0.02], 0.007));
    h.add('chrome', new THREE.CylinderGeometry(0.035, 0.035, 0.012, 16).rotateX(Math.PI / 2).translate(s * 0.2, 0.22, -0.02));
  }
  // Flower lei draped over the bars.
  const lei = ['paint:ff4f8b', 'paint:ffd23f', 'paint:fff4f0', 'paint:ff8a3d'];
  for (let i = 0; i < 16; i++) {
    const a = -Math.PI * 0.85 + (i / 15) * Math.PI * 1.7;
    h.add(lei[i % 4], new THREE.SphereGeometry(0.022, 8, 6).translate(Math.sin(a) * 0.19, -0.04 - Math.cos(a) * 0.1 + 0.08, 0.05));
  }
  fork.add(h.build(vmat));

  // Lean group pivots on the contact patch line.
  const lean = new THREE.Group();
  lean.position.y = gy;
  body.position.y = -gy;
  fork.position.y -= gy;
  lean.add(body, fork);
  const root = new THREE.Group();
  root.add(lean);
  // Wheels ride inside the lean group; rays 2 and 4 are invisible outriggers (dummies).
  const front = wheel(), rear = wheel();
  // Resting positions (Car.animate takes over while driving; parked/remote copies keep these).
  front.position.set(0, -st.rest * 0.75, st.wheels[0][2]);
  rear.position.set(0, -st.rest * 0.75, st.wheels[2][2]);
  const holder = new THREE.Group(); // keeps wheel coordinates in the chassis frame while leaning
  holder.position.y = -gy;
  holder.add(front, rear);
  lean.add(holder);
  // Shock absorber + fork leg to the front wheel, swing arm at the rear (static).
  const sus = new Parts();
  sus.add('chrome', rod([0.06, y0 + 0.02, st.wheels[0][2]], [0.06, y0 + 0.4, st.wheels[0][2] - 0.05], 0.016));
  sus.add('alu', rod([-0.06, y0 + 0.02, st.wheels[2][2]], [-0.08, y0 + 0.12, st.wheels[2][2] + 0.3], 0.03));
  const susp = sus.build(vmat);
  susp.position.y = -gy;
  lean.add(susp);
  return { root, wheels: [front, new THREE.Object3D(), rear, new THREE.Object3D()], spinners: [], parts: { body: lean, fork } };
}
