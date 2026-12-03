// 6.2 m sport boat: lofted deep-V hull (20° deadrise aft, fine entry forward, flared topsides),
// navy bottom + red sheer stripe, open cockpit with wraparound screen, helm, bucket seats, rear
// bench, chrome bow rails, teak swim platform and a big outboard that steers and spins its prop.
// Origin = hull center (keel at y = -0.42), forward = +Z, port/left = +X.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { VehicleModel } from '../../world/models/vehicles';
import { loft, tube, rod, Parts, type Station, type Ring, type V3 } from './shapes';
import { vmat } from './vmat';

const HALF_L = 3.05;
const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, r);
const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

/** Hull section at t (0 = transom, 1 = stem). */
function section(t: number) {
  const sheerX = t < 0.55 ? 1.08 : 1.08 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2));
  const sheerY = 0.4 + 0.15 * smooth((t - 0.45) / 0.55);
  const keelY = t < 0.6 ? -0.42 : -0.42 + 0.68 * ((t - 0.6) / 0.4) ** 2.2;
  const chineX = Math.min(sheerX * 0.9, t < 0.6 ? 0.97 : 0.97 * Math.max(0, 1 - ((t - 0.6) / 0.33) ** 1.6));
  const deadrise = 0.36 + 0.75 * smooth((t - 0.45) / 0.5); // tan(angle): 20° aft to ~48° forward
  const chineY = Math.min(sheerY - 0.05, keelY + chineX * deadrise);
  return { sheerX, sheerY, keelY, chineX, chineY };
}

const T = [0, 0.08, 0.2, 0.35, 0.5, 0.6, 0.7, 0.78, 0.85, 0.91, 0.955, 0.985, 1];
const zOf = (t: number) => -HALF_L + t * HALF_L * 2;

function bands() {
  const bottom: Station[] = [], sideL: Station[] = [], sideR: Station[] = [], stripeL: Station[] = [], stripeR: Station[] = [];
  for (const t of T) {
    const s = section(t), z = zOf(t);
    const midX = (s.chineX + s.sheerX) / 2 + 0.03 * s.sheerX, midY = (s.chineY + s.sheerY) / 2;
    const stripeY = s.sheerY - 0.13;
    const b1x = s.chineX * 0.66, b1y = s.keelY + (s.chineY - s.keelY) * 0.62;
    const b2x = s.chineX * 0.33, b2y = s.keelY + (s.chineY - s.keelY) * 0.28;
    const ring = (pts: Ring) => ({ z, ring: pts });
    bottom.push(ring([[-s.chineX, s.chineY], [-b1x, b1y], [-b2x, b2y], [0, s.keelY], [b2x, b2y], [b1x, b1y], [s.chineX, s.chineY]]));
    const sx = s.sheerX + 0.01 * s.sheerX;
    stripeL.push(ring([[-sx, s.sheerY], [-(sx * 0.985), stripeY]]));
    sideL.push(ring([[-(sx * 0.985), stripeY], [-midX, midY], [-s.chineX, s.chineY]]));
    sideR.push(ring([[s.chineX, s.chineY], [midX, midY], [sx * 0.985, stripeY]]));
    stripeR.push(ring([[sx * 0.985, stripeY], [sx, s.sheerY]]));
  }
  return { bottom, sideL, sideR, stripeL, stripeR };
}

/** Quads between two polylines (windscreens etc.). */
function strip(a: V3[], b: V3[]): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], uv: number[] = [];
  a.forEach((p, i) => { pos.push(...p, ...b[i]); uv.push(i / (a.length - 1), 0, i / (a.length - 1), 1); });
  for (let i = 0; i < a.length - 1; i++) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function nameDecal(): THREE.Material {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d')!;
  g.font = 'italic 800 64px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#1c2f57'; g.fillText('Sea Star', 256, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
}

function outboard(): { group: THREE.Group; prop: THREE.Group } {
  const p = new Parts();
  p.add('gelcoat:f4f4f2', rbox(0.56, 0.62, 0.78, 0.14), { p: [0, 0.78, -0.42] });
  p.add('gelcoat:c8202a', rbox(0.565, 0.1, 0.785, 0.04), { p: [0, 0.62, -0.42] });
  p.add('plastic', rbox(0.3, 0.42, 0.42, 0.06), { p: [0, 0.32, -0.32] });
  p.add('plastic', rbox(0.16, 0.95, 0.3, 0.05), { p: [0, -0.3, -0.34] });
  p.add('plastic', new THREE.BoxGeometry(0.44, 0.02, 0.5), { p: [0, -0.58, -0.36] }); // anti-cavitation plate
  p.add('plastic', new THREE.CapsuleGeometry(0.075, 0.42, 4, 12).rotateX(Math.PI / 2), { p: [0, -0.8, -0.36] });
  p.add('plastic', new THREE.BoxGeometry(0.03, 0.22, 0.2), { p: [0, -0.94, -0.36] }); // skeg
  p.add('chrome', rbox(0.2, 0.06, 0.08, 0.02), { p: [0, 0.55, 0.0] }); // clamp bracket
  const group = p.build(vmat);
  const pp = new Parts();
  pp.add('alu', new THREE.CylinderGeometry(0.05, 0.035, 0.14, 12).rotateX(Math.PI / 2));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    pp.add('alu', new THREE.BoxGeometry(0.11, 0.015, 0.06), { p: [Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0], r: [0.5, 0, a] });
  }
  const prop = pp.build(vmat);
  prop.position.set(0, -0.8, -0.66);
  group.add(prop);
  return { group, prop };
}

export function speedboat(): VehicleModel {
  const p = new Parts();
  const b = bands();
  p.add('gelcoat:1c2f57', loft(b.bottom));
  p.add('gelcoat:f6f6f3', loft(b.sideL));
  p.add('gelcoat:f6f6f3', loft(b.sideR));
  p.add('gelcoat:c8202a', loft(b.stripeL));
  p.add('gelcoat:c8202a', loft(b.stripeR));
  // Transom panel.
  const s0 = section(0);
  const tr = new THREE.Shape();
  tr.moveTo(-s0.sheerX, s0.sheerY); tr.lineTo(-s0.chineX, s0.chineY); tr.lineTo(0, s0.keelY); tr.lineTo(s0.chineX, s0.chineY); tr.lineTo(s0.sheerX, s0.sheerY); tr.closePath();
  p.add('gelcoat:f6f6f3', new THREE.ShapeGeometry(tr).rotateY(Math.PI), { p: [0, 0, -HALF_L] });

  // Decks: foredeck (crowned), side decks beside the cockpit, aft sun deck.
  const deck = (t0: number, t1: number, n: number, inner = 0) => {
    const st: Station[] = [];
    for (let i = 0; i <= n; i++) {
      const t = t0 + ((t1 - t0) * i) / n, s = section(t), z = zOf(t), crown = 0.05 * (s.sheerX / 1.08);
      const X = s.sheerX * 1.01;
      st.push({ z, ring: inner ? [[X, s.sheerY], [X - inner, s.sheerY + 0.01]] : [[X, s.sheerY], [X * 0.5, s.sheerY + crown * 0.8], [0, s.sheerY + crown], [-X * 0.5, s.sheerY + crown * 0.8], [-X, s.sheerY]] });
    }
    return st;
  };
  const tScreen = 0.59, tAft = 0.075;
  p.add('gelcoat:f6f6f3', loft(deck(tScreen, 1, 12)));
  p.add('gelcoat:f6f6f3', loft(deck(0, tAft, 2)));
  const side = deck(tAft, tScreen, 6, 0.24);
  p.add('gelcoat:f6f6f3', loft(side));
  p.add('gelcoat:f6f6f3', loft(side.map((st) => ({ z: st.z, ring: [[-st.ring[1][0], st.ring[1][1]], [-st.ring[0][0], st.ring[0][1]]] as Ring }))));
  // Cockpit: liner walls, teak sole, rear bulkhead, dash bulkhead.
  const zA = zOf(tAft), zS = zOf(tScreen);
  p.add('teak', new THREE.BoxGeometry(1.66, 0.04, zS - zA), { p: [0, 0.05, (zA + zS) / 2] });
  for (const s of [-1, 1]) p.add('gelcoat:ecebe6', new THREE.BoxGeometry(0.03, 0.36, zS - zA), { p: [s * 0.84, 0.24, (zA + zS) / 2] });
  p.add('gelcoat:ecebe6', new THREE.BoxGeometry(1.7, 0.36, 0.03), { p: [0, 0.24, zA] });
  p.add('gelcoat:ecebe6', new THREE.BoxGeometry(1.7, 0.36, 0.03), { p: [0, 0.24, zS] });

  // Wraparound windscreen with chrome top rail.
  const base: V3[] = [], top: V3[] = [];
  for (let i = 0; i <= 12; i++) {
    const u = -1 + i / 6, sx = Math.sin((u * Math.PI) / 2);
    const z = zS + 0.32 * (1 - u * u);
    base.push([sx * 1.02, 0.48 + 0.02 * (1 - u * u), z]);
    top.push([sx * 0.92, 0.9, z - 0.3 - 0.06 * (1 - u * u)]);
  }
  p.add('glass', strip(top, base));
  p.add('glass', strip(base, top));
  p.add('chrome', tube(top, 0.014, 32, 6));

  // Helm console (starboard), passenger console, seats, rear bench.
  p.add('gelcoat:f6f6f3', rbox(0.62, 0.5, 0.5, 0.06), { p: [-0.5, 0.32, zS - 0.25] });
  p.add('plastic', rbox(0.58, 0.04, 0.32, 0.01), { p: [-0.5, 0.58, zS - 0.3], r: [-0.55, 0, 0] });
  for (const [x, y] of [[-0.62, 0.6], [-0.48, 0.62], [-0.36, 0.6]]) p.add('lamp:9fe8ff', new THREE.CircleGeometry(0.035, 16), { p: [x, y, zS - 0.38], r: [Math.PI + 0.55, 0, 0] }); // facing the driver
  p.add('chrome', rod([-0.22, 0.52, zS - 0.32], [-0.2, 0.68, zS - 0.38], 0.012)); // throttle lever
  p.add('gelcoat:f6f6f3', rbox(0.62, 0.42, 0.45, 0.06), { p: [0.5, 0.28, zS - 0.22] });
  for (const x of [-0.5, 0.5]) {
    p.add('vinyl:f2f0ea', rbox(0.5, 0.16, 0.48, 0.06), { p: [x, 0.3, zS - 1.0] });
    p.add('vinyl:f2f0ea', rbox(0.5, 0.56, 0.13, 0.06), { p: [x, 0.62, zS - 1.27], r: [-0.12, 0, 0] });
    p.add('vinyl:1c2f57', rbox(0.3, 0.3, 0.02, 0.01), { p: [x, 0.66, zS - 1.2], r: [-0.12, 0, 0] });
    p.add('chrome', new THREE.CylinderGeometry(0.05, 0.07, 0.22, 12), { p: [x, 0.13, zS - 1.0] });
  }
  p.add('vinyl:f2f0ea', rbox(1.62, 0.2, 0.55, 0.07), { p: [0, 0.27, zA + 0.33] });
  p.add('vinyl:f2f0ea', rbox(1.62, 0.36, 0.14, 0.06), { p: [0, 0.52, zA + 0.08] });
  p.add('vinyl:1c2f57', new THREE.BoxGeometry(1.6, 0.04, 0.56), { p: [0, 0.17, zA + 0.33] });

  // Bow rails, cleats, navigation lights.
  for (const s of [-1, 1]) {
    const rail: V3[] = [];
    for (const t of [0.66, 0.74, 0.82, 0.9, 0.96]) { const q = section(t); rail.push([s * q.sheerX * 0.9, q.sheerY + 0.28, zOf(t)]); }
    p.add('chrome', tube(rail, 0.016, 24, 6));
    for (const t of [0.66, 0.78, 0.9]) { const q = section(t); p.add('chrome', rod([s * q.sheerX * 0.9, q.sheerY, zOf(t)], [s * q.sheerX * 0.9, q.sheerY + 0.28, zOf(t)], 0.012)); }
    const q = section(0.1);
    p.add('chrome', rbox(0.04, 0.04, 0.18, 0.015), { p: [s * 0.92, q.sheerY + 0.03, zOf(0.1)] });
    const n = section(0.88);
    p.add(s > 0 ? 'lamp:ff2a2a' : 'lamp:2aff6a', rbox(0.05, 0.04, 0.1, 0.01), { p: [s * n.sheerX * 0.98, n.sheerY + 0.02, zOf(0.88)] });
  }
  // Swim platform + ladder.
  p.add('teak', rbox(1.8, 0.06, 0.42, 0.02), { p: [0, -0.02, -HALF_L - 0.2] });
  p.add('chrome', tube([[0.6, 0.0, -HALF_L - 0.38], [0.6, -0.25, -HALF_L - 0.42], [0.6, -0.55, -HALF_L - 0.42]], 0.012, 8, 6));
  p.add('chrome', tube([[0.8, 0.0, -HALF_L - 0.38], [0.8, -0.25, -HALF_L - 0.42], [0.8, -0.55, -HALF_L - 0.42]], 0.012, 8, 6));
  const root = p.build(vmat);

  // Hull name on both bows.
  const nm = nameDecal();
  for (const s of [-1, 1]) {
    // On the flared topsides: lean the decal out ~20° to sit on the surface.
    const d = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.19), nm);
    d.position.set(s * 1.04, 0.1, zOf(0.42));
    d.rotation.set(0, s * Math.PI / 2, -s * 0.35, 'ZYX');
    root.add(d);
  }
  // Helm wheel (animated) and outboard (steers + spins).
  const wheelParts = new Parts();
  wheelParts.add('chrome', new THREE.TorusGeometry(0.16, 0.014, 8, 32));
  for (let i = 0; i < 3; i++) wheelParts.add('chrome', new THREE.BoxGeometry(0.15, 0.016, 0.01), { p: [Math.cos(i * 2.1) * 0.08, Math.sin(i * 2.1) * 0.08, 0], r: [0, 0, i * 2.1] });
  wheelParts.add('plastic', new THREE.CylinderGeometry(0.035, 0.035, 0.05, 14).rotateX(Math.PI / 2));
  const steering = wheelParts.build(vmat);
  const helm = new THREE.Group();
  helm.position.set(-0.5, 0.72, zS - 0.48);
  helm.rotation.x = 0.75;
  helm.add(steering);
  root.add(helm);
  const ob = outboard();
  ob.group.position.set(0, 0.0, -HALF_L - 0.02);
  root.add(ob.group);
  return { root, wheels: [], spinners: [ob.prop], parts: { steering, outboard: ob.group } };
}
