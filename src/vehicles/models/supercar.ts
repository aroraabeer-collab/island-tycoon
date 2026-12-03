// Mid-engined V12-style hypercar in the spirit of the wedge supercars, with no badges or logos.
// - Body: a crisp, faceted body that is one line from the knife-edge nose to the low roof; lower
//   flanks sculpted inward under the hexagonal wheel arches; big triangular side intakes.
// - Front: Y-shaped headlamps.
// - Rear: louvred engine cover, raised rear wing, Y tail lamps, a mesh grille, a diffuser and a
//   central hexagonal triple exhaust.
// - Cabin: tinted canopy with a painted roof, seats and wheel visible inside.
// - Wheels: dark 10-spoke rims with gold callipers.
// Origin = chassis centre (wheel hard points at y = 0), forward = +Z. Wheel layout: CAR_STATS[3].
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { VehicleModel } from '../../world/models/vehicles';
import { CAR_STATS } from '../stats';
import { loft, tube, tyre, Parts, type Ring } from './shapes';
import { vmat } from './vmat';

const TIER = 3;
const PAINT = 'paint:f2a516';
const DARK = 'plastic:141518';
const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, r);

/** Body section at one station: lower side (wb at yb), shoulder (ws at ys), roof edge (wr at yr). */
interface Sec { z: number; wb: number; yb: number; ws: number; ys: number; wr: number; yr: number }
const SECS: Sec[] = [
  { z: 2.42, wb: 0.62, yb: -0.36, ws: 0.6, ys: -0.27, wr: 0.42, yr: -0.24 },
  { z: 2.2, wb: 0.78, yb: -0.38, ws: 0.92, ys: -0.16, wr: 0.66, yr: -0.08 },
  { z: 1.75, wb: 0.74, yb: -0.38, ws: 1.0, ys: 0.06, wr: 0.76, yr: 0.04 },
  { z: 1.3, wb: 0.72, yb: -0.38, ws: 1.01, ys: 0.2, wr: 0.7, yr: 0.13 },
  { z: 0.78, wb: 0.8, yb: -0.38, ws: 1.0, ys: 0.17, wr: 0.62, yr: 0.25 },
  { z: 0.2, wb: 0.86, yb: -0.38, ws: 0.99, ys: 0.17, wr: 0.5, yr: 0.55 },
  { z: -0.35, wb: 0.86, yb: -0.38, ws: 0.98, ys: 0.2, wr: 0.46, yr: 0.62 },
  { z: -0.95, wb: 0.8, yb: -0.38, ws: 1.03, ys: 0.23, wr: 0.52, yr: 0.52 },
  { z: -1.4, wb: 0.72, yb: -0.36, ws: 1.06, ys: 0.3, wr: 0.62, yr: 0.4 },
  { z: -2.05, wb: 0.8, yb: -0.32, ws: 1.02, ys: 0.24, wr: 0.68, yr: 0.31 },
  { z: -2.38, wb: 0.82, yb: -0.28, ws: 0.96, ys: 0.14, wr: 0.68, yr: 0.25 },
];

/** Counter-clockwise (from +z) points of a section, from `from` to `to` around the ring. */
function ring(s: Sec): Ring {
  return [
    [s.wb * 0.92, s.yb - 0.04], [s.wb, s.yb], [s.ws, s.ys], [s.wr, s.yr],
    [-s.wr, s.yr], [-s.ws, s.ys], [-s.wb, s.yb], [-s.wb * 0.92, s.yb - 0.04],
  ];
}

/** Loft a range of ring points [i0..i1] (open strip) between stations, with flat (faceted) shading. */
function strip(secs: Sec[], i0: number, i1: number, grow = 0): THREE.BufferGeometry {
  // loft() wants stations in increasing z (tail → nose); SECS are listed nose → tail.
  const st = [...secs].sort((a, b) => a.z - b.z).map((s) => ({ z: s.z, ring: ring(s).slice(i0, i1 + 1).map(([x, y]): [number, number] => [x * (1 + grow), y + grow * 0.3]) }));
  const g = loft(st, { closed: false }).toNonIndexed();
  g.computeVertexNormals();
  return g;
}

const range = (z0: number, z1: number) => SECS.filter((s) => s.z <= z0 + 1e-6 && s.z >= z1 - 1e-6);

function wheel(r: number, w: number): THREE.Group {
  const p = new Parts();
  p.add('rubber', tyre(r, w, r * 0.72, 2));
  for (const s of [-1, 1]) p.add('plastic:2b2d31', new THREE.CylinderGeometry(r * 0.7, r * 0.7, 0.02, 30, 1, true).rotateZ(Math.PI / 2).translate(s * w * 0.36, 0, 0));
  p.add('plastic:2b2d31', new THREE.CylinderGeometry(r * 0.18, r * 0.18, w * 0.8, 12).rotateZ(Math.PI / 2));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    p.add('plastic:2b2d31', new THREE.BoxGeometry(0.035, r * 0.55, r * 0.07).translate(w * 0.34, r * 0.4, 0).rotateX(a + (i % 2) * 0.12));
  }
  p.add('paint:f2c230', rbox(0.07, r * 0.42, r * 0.32, 0.02).translate(0, r * 0.3, -r * 0.3));
  return p.build(vmat);
}

export function supercar(): VehicleModel {
  const p = new Parts();
  // Lower body (sill → belly → sill), full length.
  p.add(PAINT, strip(SECS, 1, 2)); // left flank
  p.add(PAINT, strip(SECS, 5, 6)); // right flank
  p.add(DARK, strip(SECS, 6, 7));
  p.add(DARK, strip(SECS, 0, 1));
  p.add(DARK, loft([...SECS].reverse().map((s) => ({ z: s.z, ring: [[-s.wb * 0.92, s.yb - 0.04], [s.wb * 0.92, s.yb - 0.04]] as Ring })), { closed: false }));
  // Upper body: bonnet and engine deck painted; canopy glass between; painted roof panel.
  const hood = range(2.42, 0.78), cabin = range(0.78, -0.95), deck = range(-0.95, -2.38);
  for (const secs of [hood, deck]) { p.add(PAINT, strip(secs, 2, 3)); p.add(PAINT, strip(secs, 3, 4)); p.add(PAINT, strip(secs, 4, 5)); }
  p.add('tint', strip(cabin, 2, 3));
  p.add('tint', strip(cabin, 4, 5));
  p.add('tint', strip(range(0.78, 0.2), 3, 4));
  p.add(PAINT, strip(range(0.2, -0.95), 3, 4, 0.004));
  // End caps (nose and tail faces).
  const cap = (s: Sec, flip: boolean, key: string) => {
    const r = ring(s), c = new THREE.Vector3(0, (s.yb + s.yr) / 2, s.z);
    const pos: number[] = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      const tri = flip ? [c.x, c.y, c.z, b[0], b[1], s.z, a[0], a[1], s.z] : [c.x, c.y, c.z, a[0], a[1], s.z, b[0], b[1], s.z];
      pos.push(...tri);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    p.add(key, g);
  };
  cap(SECS[0], false, DARK);
  cap(SECS[SECS.length - 1], true, DARK);
  // Hexagonal wheel-arch trims, side intakes, front intakes, sills.
  const st = CAR_STATS[TIER];
  for (const [x, , z] of st.wheels) {
    const s = Math.sign(x), hex: [number, number, number][] = [];
    for (let i = 0; i <= 4; i++) { const a = Math.PI * (0.05 + (i / 4) * 0.9); hex.push([s * 1.0, -0.2 + Math.sin(a) * 0.5, z + Math.cos(a) * 0.56]); }
    p.add(DARK, tube(hex, 0.022, 16, 6));
  }
  for (const s of [-1, 1]) {
    // Triangular intake behind the door.
    const tri = new THREE.Shape();
    tri.moveTo(0, 0); tri.lineTo(-0.75, 0.3); tri.lineTo(-0.75, -0.08); tri.closePath();
    p.add(DARK, new THREE.ShapeGeometry(tri).rotateY(s * Math.PI / 2).translate(s * 0.985, -0.08, -0.45));
    p.add(PAINT, rbox(0.05, 0.08, 1.15, 0.02), { p: [s * 0.86, -0.36, 0.0] }); // sill blade
    // Y headlamp: a bar plus a diagonal.
    p.add('lamp:f2f6ff', rbox(0.34, 0.035, 0.05, 0.012), { p: [s * 0.6, -0.12, 2.2], r: [0, -s * 0.4, -s * 0.1] });
    p.add('lamp:f2f6ff', rbox(0.2, 0.03, 0.05, 0.012), { p: [s * 0.52, -0.06, 2.24], r: [0, -s * 0.4, s * 0.6] });
    p.add(DARK, rbox(0.42, 0.18, 0.06, 0.03), { p: [s * 0.5, -0.28, 2.3], r: [0, -s * 0.35, 0] }); // front intake
    // Y tail lamp.
    p.add('lamp:ff1a1a', rbox(0.36, 0.035, 0.04, 0.01), { p: [s * 0.62, 0.08, -2.37], r: [0, 0, s * 0.15] });
    p.add('lamp:ff1a1a', rbox(0.18, 0.03, 0.04, 0.01), { p: [s * 0.52, 0.0, -2.38], r: [0, 0, -s * 0.7] });
    // Mirrors on stalks.
    p.add(PAINT, rbox(0.14, 0.09, 0.2, 0.03), { p: [s * 1.06, 0.28, 0.55] });
    p.add(DARK, rbox(0.12, 0.03, 0.04, 0.01), { p: [s * 0.96, 0.24, 0.6] });
  }
  // Rear: mesh grille, diffuser fins, hexagonal triple exhaust, louvred engine cover, rear wing.
  p.add(DARK, rbox(1.5, 0.3, 0.04, 0.02), { p: [0, -0.08, -2.39] });
  for (let i = -3; i <= 3; i++) p.add(DARK, new THREE.BoxGeometry(0.02, 0.16, 0.42).translate(i * 0.2, -0.36, -2.2));
  p.add('plastic:2a2c30', new THREE.CylinderGeometry(0.17, 0.17, 0.12, 6).rotateX(Math.PI / 2).rotateZ(Math.PI / 6).translate(0, -0.2, -2.42));
  for (const x of [-0.07, 0, 0.07]) p.add('chrome', new THREE.CylinderGeometry(0.045, 0.045, 0.12, 14).rotateX(Math.PI / 2).translate(x, -0.2, -2.44));
  for (let i = 0; i < 6; i++) p.add(DARK, new THREE.BoxGeometry(0.9, 0.015, 0.05).translate(0, 0.5 - i * 0.02, -1.25 - i * 0.12));
  p.add(DARK, rbox(1.7, 0.04, 0.3, 0.015), { p: [0, 0.52, -2.08], r: [0.08, 0, 0] });
  for (const s of [-1, 1]) p.add(DARK, rbox(0.04, 0.24, 0.12, 0.01), { p: [s * 0.45, 0.38, -2.08] });
  // Interior through the glass: two bucket seats and the wheel.
  for (const s of [-1, 1]) {
    p.add('vinyl:1b1c1f', rbox(0.46, 0.1, 0.5, 0.04), { p: [s * 0.36, -0.12, -0.2] });
    p.add('vinyl:1b1c1f', rbox(0.46, 0.55, 0.1, 0.04), { p: [s * 0.36, 0.14, -0.52], r: [-0.35, 0, 0] });
  }
  p.add(DARK, new THREE.TorusGeometry(0.15, 0.025, 8, 20).rotateX(1.1).translate(0.36, 0.2, 0.35));
  const body = p.build(vmat);
  const root = new THREE.Group();
  root.add(body);
  const wheels = st.wheels.map(([x, , z]) => {
    const w = wheel(st.radius, 0.3);
    w.position.set(x, -0.19, z);
    root.add(w);
    return w;
  });
  return { root, wheels, spinners: [], parts: { body } };
}
