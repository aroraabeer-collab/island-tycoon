// Regional airliner in the modern E-jet mould (static, parked at the terminal gates), about 22 m
// long with an 18 m span. No logos.
// - Fuselage: double-bubble, with a four-pane flight-deck windscreen, a row of small cabin windows
//   and two doors per side.
// - Wing: low swept wing with winglets and underwing turbofans on pylons.
// - Tail: conventional low tail.
// - Gear: twin-wheel nose and mains.
// - Livery: randomly picked per aircraft (seeded): palette, cheatline style, tail colour and nacelles.
// Origin = ground under the fuselage, nose toward +Z, left wing +X. REGIONAL_DOOR = front-left door.
import * as THREE from 'three';
import { Parts, rod, type V3 } from './shapes';
import { vmat } from './vmat';
import { wing, stationAt, mirrorGeo, hull, hullAt, band, spinner, strut, wheelGeo, type WingSt, type Hull } from './wingKit';

const CY = 1.78;
const HULL: Hull[] = [
  { z: -11.0, w: 0.1, top: 0.2, bot: 0.05, cy: CY + 0.78, e: 2 },
  { z: -8.6, w: 0.56, top: 0.72, bot: 0.34, cy: CY + 0.46, e: 2.1 },
  { z: -6.2, w: 0.96, top: 1.02, bot: 0.84, cy: CY + 0.1, e: 2.2 },
  { z: -5.0, w: 1.05, top: 1.12, bot: 1.0, cy: CY, e: 2.25 },
  { z: 6.0, w: 1.05, top: 1.12, bot: 1.0, cy: CY, e: 2.25 },
  { z: 7.6, w: 0.98, top: 0.98, bot: 0.96, cy: CY - 0.06, e: 2.2 },
  { z: 9.2, w: 0.74, top: 0.68, bot: 0.8, cy: CY - 0.16, e: 2.1 },
  { z: 10.4, w: 0.4, top: 0.34, bot: 0.44, cy: CY - 0.26, e: 2 },
  { z: 11.0, w: 0.06, top: 0.06, bot: 0.06, cy: CY - 0.3, e: 2 },
];
const WY = CY - 0.62;
const W: WingSt[] = [
  { s: 0.9, le: 2.6, chord: 3.9, y: WY, t: 0.14 },
  { s: 3.6, le: 1.2, chord: 2.5, y: WY + 0.22, t: 0.12 },
  { s: 9.0, le: -1.9, chord: 1.0, y: WY + 0.68, t: 0.1 },
];
const FIN_BASE = CY + 0.9;
const FIN: WingSt[] = [
  { s: 0, le: -6.6, chord: 3.6, y: 0, t: 0.11 },
  { s: 3.6, le: -9.9, chord: 1.7, y: 0, t: 0.1 },
];
const STAB: WingSt[] = [
  { s: 0.3, le: -8.6, chord: 2.0, y: CY + 0.62, t: 0.1 },
  { s: 3.8, le: -10.1, chord: 0.9, y: CY + 0.82, t: 0.09 },
];
const ENG = { s: 3.3, r: 0.56, z0: 0.8, z1: 3.7 };
/** Front-left passenger door (local), where a jet bridge docks. */
export const REGIONAL_DOOR: V3 = [1.05, CY + 0.05, 7.1];
export const REGIONAL_LEN = { nose: 11.0, tail: 11.0, span: 9.4 };

const PALETTES = [
  ['0e8a8a', 'f2783a'], ['1c4fa0', 'e63946'], ['6a4c93', 'ffca3a'], ['2a9d8f', 'e9c46a'],
  ['d62828', '003049'], ['0077b6', '90e0ef'], ['ff006e', '3a86ff'], ['2b9348', 'f6aa1c'],
];

/** Small deterministic RNG so each gate keeps its livery between sessions. */
function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
}

export function regionalJet(seed = 1): THREE.Group {
  const r = rng(seed);
  const [ca, cb] = PALETTES[Math.floor(r() * PALETTES.length)];
  const A = `paint:${ca}`, B = `paint:${cb}`, WHITE = 'gelcoat:fbfbfb';
  const style = Math.floor(r() * 3);
  const p = new Parts();
  p.add(WHITE, hull(HULL, 30));
  // Livery stripes (angles: left side around 0, right side around π; always increasing).
  const side = (a0: number, a1: number, key: string, z0 = -10.2, z1 = 10.0) => {
    p.add(key, band(HULL, z0, z1, a0, a1, 0.014, 30, 4));
    p.add(key, band(HULL, z0, z1, Math.PI - a1, Math.PI - a0, 0.014, 30, 4));
  };
  if (style === 0) { side(-0.42, -0.2, A); side(-0.52, -0.45, B); }
  else if (style === 1) { p.add(A, band(HULL, -9, 9.6, -Math.PI * 0.8, -Math.PI * 0.2, 0.012, 24, 10)); side(-0.2, -0.13, B, -8, 9.4); }
  else { side(0.34, 0.5, A, -10.4, 3); side(0.52, 0.58, B, -10.4, 2.5); }
  // Flight deck windscreen, cabin windows, doors.
  p.add('tint', band(HULL, 9.15, 9.95, Math.PI * 0.2, Math.PI * 0.8, 0.016, 6, 12));
  for (let i = 0; i < 17; i++) for (const s of [-1, 1]) {
    const z = 5.8 - i * 0.72, h = hullAt(HULL, z);
    p.add('plastic:1b2026', new THREE.CylinderGeometry(0.13, 0.13, 0.03, 14).rotateZ(Math.PI / 2).scale(1, 1.25, 1).translate(s * (h.w + 0.006), h.cy + 0.32, z));
  }
  for (const [z, s] of [[7.1, 1], [7.1, -1], [-6.4, 1], [-6.4, -1]]) {
    const h = hullAt(HULL, z);
    for (const dz of [-0.42, 0.42]) p.add('plastic:4a5058', new THREE.BoxGeometry(0.02, 1.6, 0.03).translate(s * (h.w + 0.008), h.cy + 0.05, z + dz));
  }
  // Wing, winglets, wing-root fairing, engines on pylons.
  for (const sd of [1, -1]) {
    const m = (g: THREE.BufferGeometry) => (sd > 0 ? g : mirrorGeo(g));
    p.add(WHITE, m(wing(W)));
    const tip = W[2];
    p.add(A, m(wing([{ s: 0, le: tip.le - 0.05, chord: tip.chord * 0.95, y: 0, t: 0.09 }, { s: 1.3, le: tip.le - 0.9, chord: 0.5, y: 0, t: 0.08 }], { camber: 0 })
      .rotateZ(Math.PI / 2 - 0.25).translate(tip.s - 0.02, tip.y, 0)));
    p.add(WHITE, m(new THREE.SphereGeometry(1, 16, 10).scale(0.7, 0.55, 3.3).translate(0.85, WY + 0.05, 0.6)));
    const ws = stationAt(W, ENG.s), ey = ws.y - 0.78, ex = ENG.s;
    const nac: Hull[] = [
      { z: ENG.z0, w: ENG.r * 0.6, top: ENG.r * 0.6, bot: ENG.r * 0.6, cy: ey, e: 2 },
      { z: ENG.z0 + 0.6, w: ENG.r * 0.88, top: ENG.r * 0.88, bot: ENG.r * 0.88, cy: ey, e: 2 },
      { z: ENG.z1 - 0.9, w: ENG.r, top: ENG.r, bot: ENG.r, cy: ey, e: 2 },
      { z: ENG.z1, w: ENG.r * 0.94, top: ENG.r * 0.94, bot: ENG.r * 0.94, cy: ey, e: 2 },
    ];
    p.add(r() < 0.5 ? A : WHITE, m(hull(nac, 22).translate(ex, 0, 0)));
    p.add('alu', m(new THREE.TorusGeometry(ENG.r * 0.92, 0.05, 8, 24).translate(ex, ey, ENG.z1)));
    p.add('plastic:1d1f22', m(new THREE.CircleGeometry(ENG.r * 0.88, 24).translate(ex, ey, ENG.z1 - 0.3)));
    p.add('alu', m(spinner(0.17, 0.32).translate(ex, ey, ENG.z1 - 0.32)));
    p.add('alu', m(new THREE.ConeGeometry(ENG.r * 0.45, 0.7, 16).rotateX(-Math.PI / 2).translate(ex, ey, ENG.z0 - 0.25)));
    p.add(WHITE, m(new THREE.BoxGeometry(0.16, 0.6, 2.2).translate(ex, ws.y - 0.3, 2.0)));
  }
  // Tail: fin in the livery colour with an accent band, stabiliser.
  const fin = (g: THREE.BufferGeometry) => g.rotateZ(Math.PI / 2).translate(0, FIN_BASE, 0);
  const fMid = stationAt(FIN, 1.2);
  p.add(A, fin(wing([FIN[0], fMid], { camber: 0 })));
  p.add(B, fin(wing([fMid, stationAt(FIN, 1.7)], { camber: 0 })));
  p.add(A, fin(wing([stationAt(FIN, 1.7), FIN[1]], { camber: 0 })));
  p.add(A, fin(wing([{ s: 0, le: -4.6, chord: 2.2, y: 0, t: 0.06 }, { s: 0.5, le: -6.5, chord: 0.4, y: 0, t: 0.06 }], { camber: 0 })));
  for (const sd of [1, -1]) { const g = wing(STAB, { camber: 0 }); p.add(WHITE, sd > 0 ? g : mirrorGeo(g)); }
  // Gear: twin nose wheels, twin-wheel mains under the wing roots.
  const gear = (x: number, z: number, top: number, rw: number) => {
    const s = strut([x, top, z], rw, 0.08);
    p.add('paint:d8dadd', s.upper); p.add('chrome', s.piston);
    const g = wheelGeo(rw, 0.22);
    for (const dx of [-0.17, 0.17]) { p.add('rubber', g.tyre.clone().translate(x + dx, rw, z)); p.add('alu', g.hub.clone().translate(x + dx, rw, z)); }
  };
  gear(0, 9.0, CY - 0.9, 0.3);
  for (const s of [1, -1]) { gear(s * 1.9, -0.2, WY - 0.05, 0.42); p.add('alu', rod([s * 1.9, 0.9, -0.2], [s * 1.2, WY - 0.1, -0.5], 0.04)); }
  // Lights (static, dimmed: parked).
  p.add('glow:ff2a1a', new THREE.SphereGeometry(0.07, 10, 8).translate(W[2].s + 0.03, W[2].y + 0.1, W[2].le - 0.3));
  p.add('glow:1aff4a', new THREE.SphereGeometry(0.07, 10, 8).translate(-W[2].s - 0.03, W[2].y + 0.1, W[2].le - 0.3));
  return p.build(vmat);
}
