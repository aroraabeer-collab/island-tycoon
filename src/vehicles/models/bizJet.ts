// Private jet in the long-range business-jet mould (long nose, big oval windows, T-tail, rear
// engines), about 15.8 m long with a 14.4 m span. No logos.
// - Wing: low, swept and cranked, with winglets and ailerons on hinges.
// - Tail: T-tail with a hinged rudder and elevator.
// - Engines: two rear-mounted turbofans on pylons, with spinning fans and exhaust cones.
// - Gear: retractable. The mains fold inward and the nose leg folds forward (parts.gear0..2 pivots).
// - Fuselage: lofted, with a long nose, wrap-around windscreen, oval cabin windows and a cheatline livery.
// Origin = ground under the fuselage, nose toward +Z, left wing +X.
import * as THREE from 'three';
import type { VehicleModel } from '../../world/models/vehicles';
import { Parts, rod, type V3 } from './shapes';
import { vmat } from './vmat';
import { wing, stationAt, hingePoint, hinged, mirrorGeo, mirrorPt, hull, hullAt, band, spinner, strut, wheelGeo, type WingSt, type Hull } from './wingKit';

const CY = 1.62;
export const JET_HULL: Hull[] = [
  { z: -8.2, w: 0.08, top: 0.1, bot: 0.05, cy: CY + 0.62, e: 2 },
  { z: -7.0, w: 0.45, top: 0.55, bot: 0.3, cy: CY + 0.4, e: 2.2 },
  { z: -5.4, w: 0.8, top: 0.88, bot: 0.66, cy: CY + 0.14, e: 2.4 },
  { z: -3.6, w: 0.95, top: 1.0, bot: 0.92, cy: CY, e: 2.4 },
  { z: 4.5, w: 0.95, top: 1.0, bot: 0.92, cy: CY, e: 2.4 },
  { z: 5.5, w: 0.86, top: 0.86, bot: 0.86, cy: CY - 0.08, e: 2.3 },
  { z: 6.5, w: 0.62, top: 0.56, bot: 0.66, cy: CY - 0.2, e: 2.15 },
  { z: 7.2, w: 0.34, top: 0.3, bot: 0.36, cy: CY - 0.27, e: 2 },
  { z: 7.62, w: 0.04, top: 0.04, bot: 0.04, cy: CY - 0.3, e: 2 },
];

const WY = CY - 0.62;
const W: WingSt[] = [
  { s: 0.7, le: 1.7, chord: 3.3, y: WY, t: 0.14 },
  { s: 2.6, le: 0.75, chord: 2.25, y: WY + 0.1, t: 0.12 },
  { s: 7.0, le: -1.75, chord: 1.0, y: WY + 0.34, t: 0.1 },
];
const AIL = [4.3, 6.75], AIL_T = 0.72;
const FIN_BASE = CY + 0.72;
const FIN: WingSt[] = [
  { s: 0, le: -4.9, chord: 3.0, y: 0, t: 0.11 },
  { s: 3.0, le: -7.55, chord: 1.55, y: 0, t: 0.1 },
];
const STAB: WingSt[] = [
  { s: 0.1, le: -7.4, chord: 1.6, y: FIN_BASE + 3.05, t: 0.1 },
  { s: 3.1, le: -8.65, chord: 0.85, y: FIN_BASE + 3.12, t: 0.09 },
];
const ENG = { x: 1.82, y: CY + 0.5, z0: -6.1, z1: -3.25, r: 0.5 };
export const JET_GEAR = { nose: [0, 0, 5.2] as V3, main: [1.55, 0, -0.55] as V3, rNose: 0.24, rMain: 0.32 };

function engineHull(): Hull[] {
  const { y, z0, z1, r } = ENG;
  return [
    { z: z0, w: r * 0.62, top: r * 0.62, bot: r * 0.62, cy: y, e: 2 },
    { z: z0 + 0.5, w: r * 0.86, top: r * 0.86, bot: r * 0.86, cy: y, e: 2 },
    { z: z1 - 0.9, w: r, top: r, bot: r, cy: y, e: 2 },
    { z: z1 - 0.1, w: r * 0.96, top: r * 0.96, bot: r * 0.96, cy: y, e: 2 },
    { z: z1, w: r * 0.9, top: r * 0.9, bot: r * 0.9, cy: y, e: 2 },
  ];
}

export function bizJet(paint = 'gelcoat:f4f5f7', stripe = 'paint:1c4fa0', accent = 'paint:c9a227'): VehicleModel {
  const p = new Parts();
  const H = JET_HULL;
  p.add(paint, hull(H, 28));
  // Livery: a sweeping cheatline that rises toward the tail, gold pinstripe, dark belly.
  for (const [a0, a1, b0, b1] of [[-0.16, -0.02, -0.22, -0.19], [Math.PI + 0.02, Math.PI + 0.16, Math.PI + 0.19, Math.PI + 0.22]]) {
    p.add(stripe, band(H, -7.4, 6.9, a0, a1, 0.012, 28, 4));
    p.add(accent, band(H, -7.2, 6.7, b0, b1, 0.012, 28, 2));
  }
  p.add('paint:3a3f47', band(H, -5.0, 6.2, -Math.PI * 0.75, -Math.PI * 0.25, 0.01, 16, 8));
  // Glazing.
  p.add('tint', band(H, 5.55, 6.45, Math.PI * 0.2, Math.PI * 0.8, 0.014, 8, 12));
  for (const [a0, a1] of [[0.06, 0.2], [0.8, 0.94]]) p.add('tint', band(H, 4.9, 5.6, Math.PI * a0, Math.PI * a1, 0.014, 6, 4));
  // Large horizontal oval cabin windows (the long-range private-jet signature).
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {
    const z = 3.75 - i * 0.92, h = hullAt(H, z);
    p.add('tint', new THREE.CylinderGeometry(0.2, 0.2, 0.03, 22).rotateZ(Math.PI / 2).scale(1, 1, 1.4).translate(s * (h.w + 0.004), h.cy + 0.26, z));
    p.add('chrome', new THREE.TorusGeometry(0.205, 0.012, 6, 22).rotateY(Math.PI / 2).scale(1, 1, 1.4).translate(s * (h.w + 0.008), h.cy + 0.26, z));
  }
  // Airstair door outline (left, behind the cockpit).
  for (const z of [3.95, 4.75]) p.add('plastic:2a2c30', new THREE.BoxGeometry(0.02, 1.4, 0.03).translate(0.955, CY + 0.05, z));

  // Wing: inboard, the part ahead of the aileron, tip; winglet.
  const a0 = stationAt(W, AIL[0]), a1 = stationAt(W, AIL[1]);
  for (const side of [1, -1]) {
    const m = (g: THREE.BufferGeometry) => (side > 0 ? g : mirrorGeo(g));
    p.add(paint, m(wing([W[0], W[1], a0].filter((st, i, arr) => i === 0 || st.s > arr[i - 1].s))));
    p.add(paint, m(wing([a0, a1], { t1: AIL_T })));
    p.add(paint, m(wing([a1, W[2]])));
    const tip = W[2];
    const winglet: WingSt[] = [
      { s: 0, le: tip.le - 0.05, chord: tip.chord * 0.95, y: 0, t: 0.09 },
      { s: 1.15, le: tip.le - 0.75, chord: 0.45, y: 0, t: 0.08 },
    ];
    p.add(stripe, m(wing(winglet, { camber: 0 }).rotateZ(Math.PI / 2 - 0.2).translate(tip.s - 0.02, tip.y, 0)));
    // Wing-root fairing.
    p.add(paint, m(new THREE.SphereGeometry(1, 16, 10).scale(0.5, 0.4, 2.2).translate(0.78, WY + 0.1, 0.2)));
    // Engine on a pylon, inlet lip, exhaust cone.
    p.add(paint, m(hull(engineHull(), 22).translate(ENG.x, 0, 0)));
    p.add('alu', m(new THREE.TorusGeometry(ENG.r * 0.9, 0.05, 8, 24).translate(ENG.x, ENG.y, ENG.z1)));
    p.add('plastic:1d1f22', m(new THREE.CylinderGeometry(ENG.r * 0.85, ENG.r * 0.85, 0.05, 24).rotateX(Math.PI / 2).translate(ENG.x, ENG.y, ENG.z1 - 0.35)));
    p.add('alu', m(new THREE.ConeGeometry(ENG.r * 0.42, 0.7, 18).rotateX(-Math.PI / 2).translate(ENG.x, ENG.y, ENG.z0 - 0.2)));
    p.add(stripe, m(new THREE.BoxGeometry(0.85, 0.16, 1.3).translate(1.15, ENG.y - 0.02, -4.75)));
  }

  // T-tail: fin (stripe on top), bullet fairing, stabiliser.
  const fin = (g: THREE.BufferGeometry) => g.rotateZ(Math.PI / 2).translate(0, FIN_BASE, 0);
  const fMid = stationAt(FIN, 1.9);
  p.add(paint, fin(wing([FIN[0], fMid], { t1: 0.7, camber: 0 })));
  p.add(stripe, fin(wing([fMid, FIN[1]], { t1: 0.7, camber: 0 })));
  p.add(paint, new THREE.SphereGeometry(1, 16, 10).scale(0.22, 0.2, 1.3).translate(0, FIN_BASE + 3.1, -7.85));
  for (const side of [1, -1]) { const g = wing(STAB, { t1: 0.66, camber: 0 }); p.add(paint, side > 0 ? g : mirrorGeo(g)); }
  const root = p.build(vmat);

  // Retractable gear: each leg hangs from a pivot so it can fold away.
  const G = JET_GEAR;
  const leg = (x: number, z: number, top: number, r: number, w: number, twin: boolean) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, top, z);
    const lp = new Parts();
    const s = strut([0, 0, 0], r - top, 0.065);
    lp.add('paint:d8dadd', s.upper); lp.add('chrome', s.piston);
    lp.add('alu', rod([0, -0.3, 0], [0, r - top + 0.2, -0.35], 0.03));
    pivot.add(lp.build(vmat));
    const wheel = new THREE.Group();
    const wp = new Parts();
    const g = wheelGeo(r, w);
    for (const dx of twin ? [-w * 0.55, w * 0.55] : [0]) { wp.add('rubber', g.tyre.clone().translate(dx, 0, 0)); wp.add('alu', g.hub.clone().translate(dx, 0, 0)); }
    wheel.add(wp.build(vmat));
    wheel.position.set(0, r - top, 0);
    pivot.add(wheel);
    root.add(pivot);
    return { pivot, wheel };
  };
  const nose = leg(0, G.nose[2], CY - 0.86, G.rNose, 0.14, true);
  const mL = leg(G.main[0], G.main[2], WY - 0.05, G.rMain, 0.2, false);
  const mR = leg(-G.main[0], G.main[2], WY - 0.05, G.rMain, 0.2, false);

  // Control surfaces.
  const pm = vmat(paint);
  const ailG = wing([a0, a1], { t0: AIL_T });
  const hA = hingePoint(a0, AIL_T), hB = hingePoint(a1, AIL_T);
  const ailL = hinged(ailG.clone(), pm, hA, hB);
  const ailR = hinged(mirrorGeo(ailG), pm, mirrorPt(hB), mirrorPt(hA));
  const elevG = wing(STAB, { t0: 0.66, camber: 0 });
  const eRoot = hingePoint(STAB[0], 0.66, 0), eTip = hingePoint(STAB[1], 0.66, 0);
  const elevL = hinged(elevG.clone(), pm, eRoot, eTip);
  const elevR = hinged(mirrorGeo(elevG), pm, mirrorPt(eTip), mirrorPt(eRoot));
  elevR.flap.userData.follow = elevL.flap;
  const rudG = wing(FIN, { t0: 0.7, camber: 0 }).rotateZ(Math.PI / 2).translate(0, FIN_BASE, 0);
  const r0 = hingePoint(FIN[0], 0.7, 0), r1 = hingePoint(FIN[1], 0.7, 0);
  const rudder = hinged(rudG, pm, [0, FIN_BASE + r0[0], r0[2]], [0, FIN_BASE + r1[0], r1[2]]);
  root.add(ailL.pivot, ailR.pivot, elevL.pivot, elevR.pivot, rudder.pivot);

  // Fans (spin about local Z) behind the inlet lips.
  const fans: THREE.Group[] = [];
  for (const s of [1, -1]) {
    const fp = new Parts();
    fp.add('alu', spinner(0.16, 0.3));
    for (let k = 0; k < 14; k++) fp.add('alu', new THREE.BoxGeometry(0.09, ENG.r * 0.66, 0.02).translate(0, ENG.r * 0.47, 0).rotateY(0.5).rotateZ((k / 14) * Math.PI * 2));
    const fan = fp.build(vmat);
    fan.position.set(s * ENG.x, ENG.y, ENG.z1 - 0.32);
    root.add(fan);
    fans.push(fan);
  }

  // Lights.
  const tip = W[2];
  const navP = new Parts();
  navP.add('glow:ff2a1a', new THREE.SphereGeometry(0.07, 10, 8).translate(tip.s + 0.02, tip.y + 0.05, tip.le - 0.3));
  navP.add('glow:1aff4a', new THREE.SphereGeometry(0.07, 10, 8).translate(-tip.s - 0.02, tip.y + 0.05, tip.le - 0.3));
  navP.add('glow:ffffff', new THREE.SphereGeometry(0.06, 10, 8).translate(0, FIN_BASE + 3.1, -9.15));
  root.add(navP.build(vmat, false));
  const stP = new Parts();
  for (const s of [1, -1]) stP.add('glow:ffffff', new THREE.SphereGeometry(0.08, 10, 8).translate(s * (tip.s + 0.03), tip.y + 0.05, tip.le - 0.7));
  const strobe = stP.build(vmat, false);
  const bcP = new Parts();
  bcP.add('glow:ff1010', new THREE.SphereGeometry(0.09, 10, 8).scale(1, 0.7, 1).translate(0, CY + 1.0, -1.5));
  bcP.add('glow:ff1010', new THREE.SphereGeometry(0.09, 10, 8).scale(1, 0.7, 1).translate(0, CY - 0.93, 1.0));
  const beacon = bcP.build(vmat, false);
  root.add(strobe, beacon);

  return {
    root,
    wheels: [nose.wheel, mL.wheel, mR.wheel],
    spinners: fans,
    parts: { aileronL: ailL.flap, aileronR: ailR.flap, elevator: elevL.flap, elevatorR: elevR.flap, rudder: rudder.flap, beacon, strobe, gear0: nose.pivot, gear1: mL.pivot, gear2: mR.pivot },
  };
}
