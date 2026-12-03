// Aircraft geometry kit:
// - real airfoil wings lofted through spanwise stations (cambered NACA-style sections, taper,
//   sweep, dihedral and thickness);
// - control surfaces cut from the wing on a hinge line, so they can deflect;
// - fuselage skins with paint bands and window glazing that follow the hull;
// - twisted propeller blades, spinners, and landing-gear legs.
// Body frame: +z = nose, +y = up, +x = left wing. A wing built here is the LEFT half; mirror for the right.
import * as THREE from 'three';
import { loft, mirrorX, tyre, type Ring, type V3 } from './shapes';

export interface WingSt {
  /** Span position (m from the centreline), leading-edge z, chord, section centre y. */
  s: number;
  le: number;
  chord: number;
  y: number;
  /** Thickness / chord (default 0.12). */
  t?: number;
}

const yt = (x: number, t: number) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
const yc = (x: number, m: number) => (x < 0.4 ? (m / 0.16) * (0.8 * x - x * x) : (m / 0.36) * (0.2 + 0.8 * x - x * x));

/**
 * Airfoil section between chord fractions t0..t1, in loft coordinates [-z, y] and counter-clockwise:
 * the upper surface from the rear to the front, then the lower surface back.
 */
function section(st: WingSt, t0: number, t1: number, n: number, camber: number): Ring {
  const th = st.t ?? 0.12;
  const xs: number[] = [];
  for (let i = 0; i <= n; i++) xs.push(t0 + (t1 - t0) * (1 - Math.cos((Math.PI * i) / n)) / 2);
  const pt = (x: number, side: number): [number, number] =>
    [-(st.le - x * st.chord), st.y + (yc(x, camber) + side * yt(x, th)) * st.chord];
  const ring: Ring = [];
  for (let i = n; i >= 0; i--) ring.push(pt(xs[i], 1));
  for (let i = t0 === 0 ? 1 : 0; i <= n; i++) ring.push(pt(xs[i], -1));
  return ring;
}

/** Left-half wing surface through the stations (increasing s), between chord fractions t0..t1. */
export function wing(sts: WingSt[], o: { t0?: number; t1?: number; n?: number; camber?: number; tip?: boolean } = {}): THREE.BufferGeometry {
  const t0 = o.t0 ?? 0, t1 = o.t1 ?? 1, n = o.n ?? 12, m = o.camber ?? 0.02;
  return loft(sts.map((st) => ({ z: st.s, ring: section(st, t0, t1, n, m) })), { closed: true, capStart: true, capEnd: o.tip ?? true })
    .rotateY(Math.PI / 2);
}

/** Station interpolated at span s (between the first and last station). */
export function stationAt(sts: WingSt[], s: number): WingSt {
  for (let i = 0; i < sts.length - 1; i++) {
    const a = sts[i], b = sts[i + 1];
    if (s <= b.s || i === sts.length - 2) {
      const k = (s - a.s) / (b.s - a.s);
      const l = (u: number, v: number) => u + (v - u) * k;
      return { s, le: l(a.le, b.le), chord: l(a.chord, b.chord), y: l(a.y, b.y), t: l(a.t ?? 0.12, b.t ?? 0.12) };
    }
  }
  return sts[0];
}

/** Hinge point (on the camber line) at chord fraction tc of a station. */
export const hingePoint = (st: WingSt, tc: number, m = 0.02): V3 => [st.s, st.y + yc(tc, m) * st.chord, st.le - tc * st.chord];

/**
 * A deflecting surface. The pivot sits on the hinge line a→b (pass a/b so a→b points toward +x for
 * wings/stabilisers, or +y for a rudder); rotating `flap.rotation.x` by +θ raises the trailing edge
 * (rudder: swings it to the right).
 */
export function hinged(g: THREE.BufferGeometry, mat: THREE.Material, a: V3, b: V3): { pivot: THREE.Group; flap: THREE.Group } {
  const A = new THREE.Vector3(...a);
  const pivot = new THREE.Group();
  pivot.position.copy(A);
  pivot.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...b).sub(A).normalize());
  const inv = new THREE.Matrix4().compose(A, pivot.quaternion, new THREE.Vector3(1, 1, 1)).invert();
  const flap = new THREE.Group();
  const mesh = new THREE.Mesh(g.applyMatrix4(inv), mat);
  mesh.castShadow = true;
  flap.add(mesh);
  pivot.add(flap);
  return { pivot, flap };
}

/** Mirror helpers for a left-half part and its hinge points. */
export const mirrorGeo = mirrorX;
export const mirrorPt = (p: V3): V3 => [-p[0], p[1], p[2]];

/** Fuselage cross-section at z: half width, height above/below the centre y, squareness. */
export interface Hull { z: number; w: number; top: number; bot: number; cy: number; e?: number }

function hullPoint(h: Hull, t: number, grow: number): [number, number] {
  const e = h.e ?? 2.4, c = Math.cos(t), s = Math.sin(t);
  const x = (h.w + grow) * Math.sign(c) * Math.abs(c) ** (2 / e);
  const y = ((s >= 0 ? h.top : h.bot) + grow) * Math.sign(s) * Math.abs(s) ** (2 / e);
  return [x, h.cy + y];
}

/** Closed fuselage skin through the hull stations (increasing z). */
export function hull(sts: Hull[], n = 24): THREE.BufferGeometry {
  return loft(sts.map((h) => ({ z: h.z, ring: Array.from({ length: n }, (_, i) => hullPoint(h, (i / n) * Math.PI * 2, 0)) })), { closed: true, capStart: true, capEnd: true });
}

/** Hull station interpolated at z. */
export function hullAt(sts: Hull[], z: number): Hull {
  for (let i = 0; i < sts.length - 1; i++) {
    const a = sts[i], b = sts[i + 1];
    if (z <= b.z || i === sts.length - 2) {
      const k = THREE.MathUtils.clamp((z - a.z) / (b.z - a.z), 0, 1);
      const l = (u: number, v: number) => u + (v - u) * k;
      return { z, w: l(a.w, b.w), top: l(a.top, b.top), bot: l(a.bot, b.bot), cy: l(a.cy, b.cy), e: l(a.e ?? 2.4, b.e ?? 2.4) };
    }
  }
  return sts[0];
}

/**
 * A band of skin over angles a0..a1 (radians; 0 = left side, π/2 = top) from z0 to z1, raised by
 * `grow` so it sits on the hull: cheatlines, windscreens, side glazing.
 */
export function band(sts: Hull[], z0: number, z1: number, a0: number, a1: number, grow = 0.012, steps = 10, n = 8): THREE.BufferGeometry {
  const stations = [];
  for (let i = 0; i <= steps; i++) {
    const h = hullAt(sts, z0 + ((z1 - z0) * i) / steps);
    stations.push({ z: h.z, ring: Array.from({ length: n + 1 }, (_, j) => hullPoint(h, a0 + ((a1 - a0) * j) / n, grow)) });
  }
  return loft(stations, { closed: false });
}

/** Spinner (prop hub cone), axis +z, base at z = 0. */
export function spinner(r: number, len: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(r * Math.sqrt(1 - t * t) + 0.001, t * len)); }
  return new THREE.LatheGeometry(pts, 20).rotateX(Math.PI / 2);
}

/** Twisted propeller blade along +y (rotation plane x/y, thrust +z): root pitch ~50°, tip ~18°. */
export function blade(len: number, rootChord: number, tipChord: number, root = 0.18): THREE.BufferGeometry {
  const stations = [];
  for (let i = 0; i <= 5; i++) {
    const k = i / 5, r = root + (len - root) * k;
    const chord = rootChord + (tipChord - rootChord) * Math.sin(k * Math.PI * 0.85) * (k < 0.15 ? k / 0.15 : 1) + (k > 0.9 ? -(k - 0.9) * 3 * tipChord : 0);
    const pitch = 0.9 - 0.6 * k;
    const ring = section({ s: 0, le: chord * 0.4, chord: Math.max(0.03, chord), y: 0, t: 0.12 - 0.06 * k }, 0, 1, 6, 0.03)
      .map(([x, y]): [number, number] => [x * Math.cos(pitch) - y * Math.sin(pitch), x * Math.sin(pitch) + y * Math.cos(pitch)]);
    stations.push({ z: r, ring });
  }
  return loft(stations, { closed: true, capEnd: true }).rotateX(-Math.PI / 2);
}

/** Oleo strut leg from the airframe (top) down to the axle, with a chrome piston. */
export function strut(top: V3, axleY: number, r = 0.06): { upper: THREE.BufferGeometry; piston: THREE.BufferGeometry } {
  const len = top[1] - axleY, cut = len * 0.45;
  return {
    upper: new THREE.CylinderGeometry(r, r * 1.1, len - cut, 10).translate(top[0], top[1] - (len - cut) / 2, top[2]),
    piston: new THREE.CylinderGeometry(r * 0.65, r * 0.65, cut + 0.05, 10).translate(top[0], axleY + cut / 2, top[2]),
  };
}

/** Wheel (tyre + hub) centred on its axle (along x). */
export function wheelGeo(r: number, w: number): { tyre: THREE.BufferGeometry; hub: THREE.BufferGeometry } {
  return { tyre: tyre(r, w, r * 0.62, 2), hub: new THREE.CylinderGeometry(r * 0.6, r * 0.6, w * 0.92, 16).rotateZ(Math.PI / 2) };
}

export { mirrorX };
