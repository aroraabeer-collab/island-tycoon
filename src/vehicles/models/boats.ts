// PBR boats: a lashed-log raft with a woven sail, and a 13 m luxury motor yacht (deep-V hull, two-level
// superstructure with wraparound dark glass, flybridge, radar arch, chrome rails, swim platform).
// Dimensions match BOAT_STATS colliders. Origin = hull centre (keel at y = -half.y), forward = +Z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { VehicleModel } from '../../world/models/vehicles';
import { loft, tube, rod, Parts, type Station, type V3 } from './shapes';
import { vmat } from './vmat';
import { pbr } from '../../assets/Materials';

const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, r);

export function raft(): VehicleModel {
  const p = new Parts();
  for (let i = 0; i < 5; i++) {
    const x = -0.96 + i * 0.48, len = 3.3 + (i % 2) * 0.15;
    p.add('log', new THREE.CylinderGeometry(0.25, 0.27, len, 12).rotateX(Math.PI / 2), { p: [x, -0.05, (i % 2) * 0.05] });
  }
  for (const z of [-1.15, 0, 1.15]) {
    p.add('log', new THREE.CylinderGeometry(0.1, 0.1, 2.5, 8).rotateZ(Math.PI / 2), { p: [0, 0.22, z] });
    for (let i = 0; i < 5; i++) p.add('vinyl:5b4325', new THREE.TorusGeometry(0.27, 0.025, 6, 14).rotateY(Math.PI / 2), { p: [-0.96 + i * 0.48, -0.03, z] });
  }
  // Mast, boom and a woven palm-fibre sail.
  p.add('log', new THREE.CylinderGeometry(0.06, 0.07, 3.0, 8), { p: [0, 1.7, 0.35] });
  p.add('log', new THREE.CylinderGeometry(0.04, 0.04, 1.6, 8).rotateX(Math.PI / 2), { p: [0, 0.75, -0.25] });
  const sail = new THREE.Shape();
  sail.moveTo(0, 0); sail.lineTo(0, 2.6); sail.lineTo(-1.5, 0.05); sail.closePath();
  p.add('sail', new THREE.ShapeGeometry(sail).rotateY(Math.PI / 2), { p: [0, 0.75, 0.33] });
  // Steering oar, crate, coconuts.
  p.add('log', rod([0.6, 0.3, -1.5], [0.8, -0.35, -2.4], 0.05));
  p.add('log', rbox(0.3, 0.05, 0.5, 0.02), { p: [0.82, -0.35, -2.45], r: [0.5, 0, 0] });
  p.add('crate', rbox(0.5, 0.45, 0.5, 0.03), { p: [-0.55, 0.45, -0.9] });
  for (const [x, z] of [[0.55, 0.9], [0.68, 1.05]]) p.add('plastic:5b4a23', new THREE.SphereGeometry(0.12, 12, 8), { p: [x, 0.35, z] });
  const root = p.build((k) => (k === 'log' ? pbr('palm_tree_bark', { tile: 0.8, tint: 0xb08d63 }) : k === 'crate' ? pbr('brown_planks_07', { tile: 0.6 }) : k === 'sail' ? sailMat() : vmat(k)));
  return { root, wheels: [], spinners: [] };
}

let sailM: THREE.Material | null = null;
const sailMat = () => (sailM ??= pbr('rough_linen', { tile: 0.5, tint: 0xd8c39a, side: THREE.DoubleSide }));

/** Deep-V hull for a boat of half length L, half beam B, keel depth K, sheer height S (pointed bow). */
function vHull(L: number, B: number, K: number, S: number, bottom: string, sides: string, stripe: string) {
  const T = [0, 0.06, 0.2, 0.4, 0.55, 0.66, 0.76, 0.84, 0.9, 0.95, 0.985, 1];
  const parts: Record<string, Station[]> = { bottom: [], sideL: [], sideR: [], stripeL: [], stripeR: [] };
  for (const t of T) {
    const z = -L + t * 2 * L;
    const sx = t < 0.5 ? B : B * Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2));
    const sy = S + 0.35 * Math.max(0, (t - 0.45) / 0.55) ** 2;
    const ky = t < 0.6 ? -K : -K + (K + S * 0.3) * ((t - 0.6) / 0.4) ** 2.2;
    const cx = Math.min(sx * 0.9, t < 0.6 ? B * 0.88 : B * 0.88 * Math.max(0, 1 - ((t - 0.6) / 0.34) ** 1.6));
    const cy = Math.min(sy - 0.1, ky + cx * (0.38 + 0.7 * Math.max(0, (t - 0.45) / 0.55)));
    const wy = sy - (sy - cy) * 0.55; // boot stripe height
    parts.bottom.push({ z, ring: [[-cx, cy], [-cx * 0.5, ky + (cy - ky) * 0.45], [0, ky], [cx * 0.5, ky + (cy - ky) * 0.45], [cx, cy]] });
    parts.sideL.push({ z, ring: [[-sx, sy], [-(sx + cx) / 2 - 0.04 * sx, (sy + wy) / 2], [-sx * 0.97, wy + 0.12]] });
    parts.stripeL.push({ z, ring: [[-sx * 0.97, wy + 0.12], [-cx, cy]] });
    parts.sideR.push({ z, ring: [[sx * 0.97, wy + 0.12], [(sx + cx) / 2 + 0.04 * sx, (sy + wy) / 2], [sx, sy]] });
    parts.stripeR.push({ z, ring: [[cx, cy], [sx * 0.97, wy + 0.12]] });
  }
  const p = new Parts();
  p.add(bottom, loft(parts.bottom));
  p.add(sides, loft(parts.sideL)); p.add(sides, loft(parts.sideR));
  p.add(stripe, loft(parts.stripeL)); p.add(stripe, loft(parts.stripeR));
  return p;
}

export function yacht(): VehicleModel {
  const L = 6.6, B = 2.2, K = 0.8, S = 0.8;
  const p = vHull(L, B, K, S, 'gelcoat:1c2f57', 'gelcoat:1c2f57', 'gelcoat:f6f6f3');
  // Transom, teak deck, swim platform.
  const tr = new THREE.Shape();
  tr.moveTo(-B, S); tr.lineTo(-B * 0.88, -0.2); tr.lineTo(0, -K); tr.lineTo(B * 0.88, -0.2); tr.lineTo(B, S); tr.closePath();
  p.add('gelcoat:1c2f57', new THREE.ShapeGeometry(tr).rotateY(Math.PI), { p: [0, 0, -L] });
  const deck: Station[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, z = -L + t * 2 * L;
    const sx = (t < 0.5 ? B : B * Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2))) * 0.985;
    const sy = S + 0.35 * Math.max(0, (t - 0.45) / 0.55) ** 2;
    deck.push({ z, ring: [[sx, sy], [0, sy + 0.06], [-sx, sy]] });
  }
  p.add('teak', loft(deck));
  p.add('teak', rbox(3.6, 0.1, 1.0, 0.04), { p: [0, 0.05, -L - 0.5] });
  // Hull ports.
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) p.add('tint', new THREE.CircleGeometry(0.13, 14).rotateY(s * Math.PI / 2), { p: [s * (B + 0.01), 0.25, -1.5 + i * 0.75] });
  // Main deck saloon: white with wraparound dark glass, then the upper deck and flybridge.
  p.add('gelcoat:f6f6f3', rbox(3.7, 1.3, 6.2, 0.25), { p: [0, S + 0.65, -1.4] });
  p.add('tint', rbox(3.74, 0.6, 6.0, 0.22), { p: [0, S + 0.85, -1.4] });
  p.add('gelcoat:f6f6f3', rbox(2.6, 0.12, 1.6, 0.05), { p: [0, S + 1.1, 2.3], r: [0.35, 0, 0] }); // sloped windscreen cowl
  p.add('tint', rbox(3.2, 0.5, 0.08, 0.04), { p: [0, S + 1.05, 1.66], r: [-0.55, 0, 0] });
  p.add('gelcoat:f6f6f3', rbox(3.2, 1.0, 3.6, 0.22), { p: [0, S + 1.8, -2.2] });
  p.add('tint', rbox(3.24, 0.45, 3.4, 0.2), { p: [0, S + 1.95, -2.2] });
  p.add('gelcoat:f6f6f3', rbox(3.4, 0.14, 4.2, 0.06), { p: [0, S + 2.35, -2.3] }); // flybridge floor/roof
  // Flybridge: helm, seating, radar arch with radome + mast.
  p.add('gelcoat:f6f6f3', rbox(0.9, 0.7, 0.6, 0.12), { p: [-0.8, S + 2.75, -0.8] });
  p.add('chrome', new THREE.TorusGeometry(0.2, 0.02, 8, 24).rotateX(0.9), { p: [-0.8, S + 3.2, -1.05] });
  p.add('vinyl:f2f0ea', rbox(2.6, 0.45, 0.8, 0.15), { p: [0, S + 2.65, -3.6] });
  p.add('vinyl:f2f0ea', rbox(2.6, 0.6, 0.18, 0.08), { p: [0, S + 2.9, -4.0] });
  for (const s of [-1, 1]) p.add('gelcoat:f6f6f3', rod([s * 1.3, S + 2.4, -1.6], [s * 0.9, S + 4.0, -2.3], 0.12));
  p.add('gelcoat:f6f6f3', rbox(2.0, 0.18, 0.5, 0.08), { p: [0, S + 4.05, -2.35] });
  p.add('gelcoat:f6f6f3', new THREE.CylinderGeometry(0.35, 0.35, 0.16, 20), { p: [0, S + 4.25, -2.35] });
  p.add('chrome', rod([0.6, S + 4.1, -2.35], [0.6, S + 5.1, -2.35], 0.03));
  // Chrome rails along the foredeck and around the flybridge.
  for (const s of [-1, 1]) {
    const rail: V3[] = [];
    for (const t of [0.48, 0.62, 0.76, 0.88, 0.97]) {
      const z = -L + t * 2 * L, sx = (t < 0.5 ? B : B * Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2))) * 0.93;
      rail.push([s * sx, S + 0.35 * Math.max(0, (t - 0.45) / 0.55) ** 2 + 0.85, z]);
    }
    p.add('chrome', tube(rail, 0.025, 24, 6));
    p.add('chrome', rod([s * 1.65, S + 2.42, -0.6], [s * 1.65, S + 2.42, -4.3], 0.025));
    p.add('chrome', rod([s * 1.65, S + 2.42, -0.6], [s * 1.65, S + 3.1, -0.6], 0.02));
    p.add(s > 0 ? 'lamp:ff2a2a' : 'lamp:2aff6a', rbox(0.06, 0.08, 0.2, 0.02), { p: [s * 1.72, S + 1.0, 0.8] });
  }
  const root = p.build((k) => (k === 'teak' ? pbr('wood_floor_deck', { tile: 1.1 }) : vmat(k)));
  return { root, wheels: [], spinners: [] };
}
