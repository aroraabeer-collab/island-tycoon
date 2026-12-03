// The Sundown street circuit's road furniture (layout item 'circuit', origin at the isle centre,
// y = 0 so heights are absolute).
// - Asphalt ribbon following the terrain-shaped route (world/circuit.ts), white edge lines,
//   red-and-white kerbs wherever the road turns tightly.
// - Chequered start/finish line, staggered grid boxes, start gantry with five red lights (the race
//   switches them: userData.startLights).
// - Steel crash barriers both sides, with tyre walls on the tight corners, and gaps at the
//   bridge-road junction and a few pedestrian crossings.
// Tunnel, hotel, grandstands, pool and yachts: circuitScenery.ts.
import * as THREE from 'three';
import { MeshBucket } from '../buildings/MeshBucket';
import { Parts, type V3 } from '../../vehicles/models/shapes';
import { vmat } from '../../vehicles/models/vmat';
import { pbr, solid } from '../../assets/Materials';
import { CIRCUIT, CIRCUIT_HALF as HALF, START_INDEX, TUNNEL } from '../circuit';
import { SPORTS, SPUR_B } from '../heights';
import { circuitScenery } from './circuitScenery';

type Box = { center: V3; half: V3; yaw?: number };
const N = CIRCUIT.length;
const at = (i: number) => CIRCUIT[((i % N) + N) % N];

/** Turn radius (m) around sample i (large = straight). */
function radius(i: number): number {
  const a = at(i - 3), b = at(i + 3);
  const ang = Math.abs(Math.atan2(a.dirX * b.dirZ - a.dirZ * b.dirX, a.dirX * b.dirX + a.dirZ * b.dirZ));
  return ang < 1e-3 ? 1e4 : (b.s - a.s + (b.s < a.s ? CIRCUIT[N - 1].s : 0)) / ang;
}

let mats: Record<string, THREE.Material> | null = null;
function circuitMats() {
  if (mats) return mats;
  const off = (m: THREE.Material, f: number) => { const c = m.clone(); c.polygonOffset = true; c.polygonOffsetFactor = f; c.polygonOffsetUnits = f; return c; };
  mats = {
    asphalt: off(pbr('asphalt_02', { tile: 6 }), -5),
    line: off(solid(0xf4f4f0, 0.6), -7), kerbR: off(solid(0xd7262c, 0.55), -7), kerbW: off(solid(0xf4f4f0, 0.55), -7),
    check: off(solid(0x111214, 0.6), -8),
  };
  return mats;
}

export function circuitProp(origin: { x: number; z: number }): THREE.Group {
  const root = new THREE.Group();
  const boxes: Box[] = [];
  const Y0 = SPORTS.height;
  const L = (i: number, k: number, lift = 0.04): V3 => {
    const p = at(i);
    return [p.x - origin.x - p.dirZ * k, Y0 + p.h + lift, p.z - origin.z + p.dirX * k];
  };
  const road = new MeshBucket();
  for (let i = 0; i < N; i++) {
    const j = i + 1;
    road.quad('asphalt', L(i, -HALF), L(i, HALF), L(j, HALF), L(j, -HALF), 0, at(i).s);
    // Edge lines, and kerbs where the road turns tightly.
    for (const s of [-1, 1]) {
      const e0 = s * (HALF - 0.35), e1 = s * (HALF - 0.2);
      road.quad('line', L(i, Math.min(e0, e1), 0.05), L(i, Math.max(e0, e1), 0.05), L(j, Math.max(e0, e1), 0.05), L(j, Math.min(e0, e1), 0.05));
      if (radius(i) < 40) {
        const k0 = s * (HALF - 0.1), k1 = s * (HALF + 0.9);
        road.quad(i % 2 ? 'kerbR' : 'kerbW', L(i, Math.min(k0, k1), 0.07), L(i, Math.max(k0, k1), 0.07), L(j, Math.max(k0, k1), 0.07), L(j, Math.min(k0, k1), 0.07));
      }
    }
  }
  // Chequered start/finish line and grid boxes behind it.
  const sl = START_INDEX;
  for (let r = 0; r < 2; r++) for (let c = 0; c < 20; c++) {
    if ((r + c) % 2) continue;
    const k0 = -HALF + c * 0.5, k1 = k0 + 0.5;
    const a = at(sl), dz = 0.5 * r;
    const P = (k: number, d: number): V3 => [a.x - origin.x - a.dirZ * k + a.dirX * d, Y0 + a.h + 0.06, a.z - origin.z + a.dirX * k + a.dirZ * d];
    road.quad('check', P(k0, dz), P(k1, dz), P(k1, dz + 0.5), P(k0, dz + 0.5));
  }
  for (let g = 0; g < 6; g++) {
    const i = sl - 3 - g * 4, side = g % 2 ? 1 : -1;
    for (const [k0, k1, d0, d1] of [[side * 1.0, side * 3.6, 0, 0.15], [side * 1.0, side * 1.15, 0, 1.6], [side * 3.45, side * 3.6, 0, 1.6]]) {
      const a = at(i);
      const P = (k: number, d: number): V3 => [a.x - origin.x - a.dirZ * k - a.dirX * d, Y0 + a.h + 0.06, a.z - origin.z + a.dirX * k - a.dirZ * d];
      road.quad('line', P(Math.min(k0, k1), d0), P(Math.max(k0, k1), d0), P(Math.max(k0, k1), d1), P(Math.min(k0, k1), d1));
    }
  }
  const surface = road.build((k) => circuitMats()[k]);
  surface.traverse((o) => { o.castShadow = false; (o as THREE.Mesh).receiveShadow = true; });
  root.add(surface);

  // Crash barriers (steel rails on posts) both sides; tyre walls on the outside of tight corners.
  const p = new Parts();
  const spurEnd = { x: SPUR_B[0], z: SPUR_B[1] };
  const gap = (i: number) => {
    const q = at(i);
    if (i >= TUNNEL.from - 1 && i <= TUNNEL.to + 1) return true; // tunnel walls instead
    if (Math.hypot(q.x - spurEnd.x, q.z - spurEnd.z) < 12) return true; // bridge road joins here
    return [0.12, 0.36, 0.62, 0.86].some((f) => Math.abs(q.s / CIRCUIT[N - 1].s - f) * CIRCUIT[N - 1].s < 4); // walkways
  };
  const STEP = 3;
  for (let i = 0; i < N; i += STEP) {
    const j = Math.min(i + STEP, N);
    for (const s of [-1, 1]) {
      if (gap(i) || gap(j)) continue;
      const a = L(i, s * (HALF + 1.1), 0), b = L(j, s * (HALF + 1.1), 0);
      const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz), yaw = Math.atan2(-dz, dx);
      const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      const pitch = Math.atan2(b[1] - a[1], len);
      for (const y of [0.45, 0.75]) p.add('alu', new THREE.BoxGeometry(len + 0.05, 0.2, 0.06).rotateZ(pitch).translate(0, y, 0), { p: mid, r: [0, yaw, 0] });
      p.add('paint:3a3d42', new THREE.BoxGeometry(0.1, 0.9, 0.1).translate(0, 0.45, 0), { p: a });
      boxes.push({ center: [mid[0], mid[1] + 0.5, mid[2]], half: [len / 2, 0.55, 0.12], yaw });
      // Tyre wall on the outside of hairpins and tight corners.
      const r = radius(i);
      const outside = Math.sign(at(i).dirX * at(i + 4).dirZ - at(i).dirZ * at(i + 4).dirX) === s;
      if (r < 18 && outside) for (let t = 0; t < 2; t++) for (let h = 0; h < 3; h++) {
        p.add(h === 1 ? 'paint:d7262c' : 'rubber', new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14).translate(-len / 4 + t * len / 2, 0.13 + h * 0.27, 0.45 * s), { p: mid, r: [0, yaw, 0] });
      }
    }
  }
  // Start gantry: two posts, a beam, five light pods.
  const a = at(sl);
  const gx = a.x - origin.x, gz = a.z - origin.z, gyaw = Math.atan2(a.dirX, a.dirZ);
  const gantry = new THREE.Group();
  gantry.position.set(gx, Y0 + a.h, gz);
  gantry.rotation.y = gyaw;
  const g = new Parts();
  for (const s of [-1, 1]) g.add('paint:2b2e33', new THREE.BoxGeometry(0.35, 6.6, 0.35).translate(s * (HALF + 1.6), 3.3, 0));
  g.add('paint:2b2e33', new THREE.BoxGeometry(2 * HALF + 3.6, 0.7, 0.5).translate(0, 6.4, 0));
  g.add('paint:f2a516', new THREE.BoxGeometry(2 * HALF + 3.6, 0.2, 0.52).translate(0, 6.9, 0));
  gantry.add(g.build(vmat));
  const dark = solid(0x1a0a0a, 0.5);
  const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a1a).multiplyScalar(16) });
  const green = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2aff5a).multiplyScalar(16) });
  const lights: THREE.Mesh[] = [];
  for (let k = 0; k < 5; k++) {
    for (const face of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16).rotateY(face < 0 ? Math.PI : 0), dark);
      l.position.set(-2.4 + k * 1.2, 6.3, face * 0.27);
      gantry.add(l);
      lights.push(l);
    }
  }
  root.add(gantry);
  for (const s of [-1, 1]) boxes.push({ center: [gx + Math.cos(gyaw) * s * (HALF + 1.6), Y0 + a.h + 3.3, gz - Math.sin(gyaw) * s * (HALF + 1.6)], half: [0.2, 3.3, 0.2] });

  root.add(p.build(vmat));
  const scenery = circuitScenery(origin);
  root.add(scenery.group);
  boxes.push(...scenery.boxes);
  root.userData.colliders = boxes;
  root.userData.startLights = { meshes: lights, dark, red, green };
  return root;
}
