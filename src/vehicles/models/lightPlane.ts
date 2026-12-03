// "Coastal Cruiser": a four-seat high-wing single-engine trainer in the classic light-aircraft mould,
// about 8.3 m long with an 11 m span. No logos.
// - Fuselage: lofted, with a cowling and two-blade prop, wrap-around windscreen, side and rear windows.
// - Wing: strut-braced high wing (airfoil) with hinged ailerons.
// - Tail: swept fin with a hinged rudder, stabiliser with an elevator.
// - Gear: spring-steel main legs and nose leg, with wheel spats.
// - Livery: white with navy and gold swooshes; nav, strobe and beacon lights.
// Origin = ground under the fuselage, nose toward +Z, left wing +X.
import * as THREE from 'three';
import type { VehicleModel } from '../../world/models/vehicles';
import { Parts, rod, tube } from './shapes';
import { vmat } from './vmat';
import { wing, stationAt, hingePoint, hinged, mirrorGeo, mirrorPt, hull, hullAt, band, spinner, blade, strut, wheelGeo, type WingSt, type Hull } from './wingKit';

const CY = 1.25;
export const LIGHT_HULL: Hull[] = [
  { z: -4.7, w: 0.06, top: 0.1, bot: 0.05, cy: CY + 0.22, e: 2 },
  { z: -3.2, w: 0.3, top: 0.36, bot: 0.24, cy: CY + 0.12, e: 2.2 },
  { z: -1.6, w: 0.5, top: 0.56, bot: 0.4, cy: CY + 0.06, e: 2.4 },
  { z: -0.6, w: 0.56, top: 0.72, bot: 0.48, cy: CY + 0.03, e: 2.6 },
  { z: 0.7, w: 0.57, top: 0.74, bot: 0.5, cy: CY + 0.02, e: 2.7 },
  { z: 1.45, w: 0.55, top: 0.48, bot: 0.52, cy: CY - 0.04, e: 2.5 },
  { z: 2.4, w: 0.46, top: 0.4, bot: 0.45, cy: CY - 0.1, e: 2.4 },
  { z: 3.2, w: 0.32, top: 0.3, bot: 0.33, cy: CY - 0.13, e: 2.2 },
  { z: 3.48, w: 0.16, top: 0.16, bot: 0.16, cy: CY - 0.14, e: 2 },
];
const WY = CY + 0.8;
const W: WingSt[] = [
  { s: 0.45, le: 1.15, chord: 1.6, y: WY, t: 0.15 },
  { s: 2.7, le: 1.15, chord: 1.6, y: WY + 0.05, t: 0.14 },
  { s: 5.5, le: 0.95, chord: 1.1, y: WY + 0.12, t: 0.12 },
];
const AIL = [3.0, 5.2], AIL_T = 0.72;
const FIN_BASE = CY + 0.32;
const FIN: WingSt[] = [
  { s: 0, le: -3.0, chord: 1.6, y: 0, t: 0.1 },
  { s: 1.45, le: -4.25, chord: 0.8, y: 0, t: 0.09 },
];
const STAB: WingSt[] = [
  { s: 0.15, le: -3.75, chord: 1.0, y: CY + 0.2, t: 0.09 },
  { s: 1.75, le: -4.0, chord: 0.7, y: CY + 0.24, t: 0.08 },
];
export const LIGHT_GEAR = { nose: 2.55, mainX: 1.25, mainZ: -0.3, rNose: 0.2, rMain: 0.26 };

export function lightPlane(paint = 'gelcoat:f7f7f4', stripe = 'paint:1d3557', accent = 'paint:e9b949'): VehicleModel {
  const p = new Parts();
  const H = LIGHT_HULL;
  p.add(paint, hull(H, 24));
  // Swooshes: navy band rising toward the tail, gold pinstripe under it; navy cowling top.
  for (const [a0, a1, b0, b1] of [[-0.28, -0.08, -0.36, -0.31], [Math.PI + 0.08, Math.PI + 0.28, Math.PI + 0.31, Math.PI + 0.36]]) {
    p.add(stripe, band(H, -4.4, 3.3, a0, a1, 0.012, 24, 4));
    p.add(accent, band(H, -4.2, 3.1, b0, b1, 0.012, 24, 2));
  }
  p.add(stripe, band(H, 1.6, 3.35, Math.PI * 0.3, Math.PI * 0.7, 0.01, 8, 8));
  // Glazing: windscreen, door windows, rear windows; door outline.
  p.add('tint', band(H, 1.4, 1.95, Math.PI * 0.15, Math.PI * 0.85, 0.014, 6, 12));
  for (const [a0, a1] of [[0.05, 0.3], [0.7, 0.95]]) {
    p.add('tint', band(H, -0.2, 1.3, Math.PI * a0, Math.PI * a1, 0.014, 6, 4));
    p.add('tint', band(H, -1.35, -0.45, Math.PI * a0, Math.PI * a1 * 0.98, 0.014, 6, 4));
  }
  for (const z of [-0.15, 1.25]) p.add('plastic:2a2c30', new THREE.BoxGeometry(0.02, 1.0, 0.03).translate(0.575, CY + 0.15, z));
  // Wing with ailerons cut out; struts.
  const a0 = stationAt(W, AIL[0]), a1 = stationAt(W, AIL[1]);
  for (const side of [1, -1]) {
    const m = (g: THREE.BufferGeometry) => (side > 0 ? g : mirrorGeo(g));
    p.add(paint, m(wing([W[0], W[1], a0].filter((st, i, arr) => i === 0 || st.s > arr[i - 1].s))));
    p.add(paint, m(wing([a0, a1], { t1: AIL_T })));
    p.add(stripe, m(wing([a1, W[2]])));
    p.add('alu', m(rod([0.52, CY - 0.38, 0.55], [2.7, WY - 0.08, 0.65], 0.035)));
    p.add(paint, m(new THREE.SphereGeometry(1, 12, 8).scale(0.06, 0.06, 0.25).translate(0.55, CY - 0.38, 0.55)));
  }
  // Tail: fin + dorsal fillet, stabiliser.
  const fin = (g: THREE.BufferGeometry) => g.rotateZ(Math.PI / 2).translate(0, FIN_BASE, 0);
  p.add(paint, fin(wing(FIN, { t1: 0.65, camber: 0 })));
  p.add(paint, fin(wing([{ s: 0, le: -1.9, chord: 1.2, y: 0, t: 0.06 }, { s: 0.3, le: -2.95, chord: 0.3, y: 0, t: 0.06 }], { camber: 0 })));
  for (const side of [1, -1]) { const g = wing(STAB, { t1: 0.6, camber: 0 }); p.add(paint, side > 0 ? g : mirrorGeo(g)); }
  // Exhaust stack, step, antenna.
  p.add('chrome', rod([0.22, CY - 0.35, 2.4], [0.26, CY - 0.45, 2.1], 0.035));
  p.add('plastic:2a2c30', rod([0, CY + 0.75, -1.0], [0, CY + 1.05, -1.25], 0.012));
  // Spring-steel main legs, nose leg.
  const G = LIGHT_GEAR;
  for (const s of [1, -1]) p.add('paint:cfd2d6', tube([[s * 0.42, CY - 0.42, G.mainZ], [s * 0.85, 0.6, G.mainZ], [s * (G.mainX - 0.12), G.rMain, G.mainZ]], 0.04, 12, 6));
  const nl = strut([0, CY - 0.5, G.nose], G.rNose, 0.045);
  p.add('paint:cfd2d6', nl.upper); p.add('chrome', nl.piston);
  const root = p.build(vmat);

  const wheel = (r: number, w: number) => {
    const wp = new Parts();
    const g = wheelGeo(r, w);
    wp.add('rubber', g.tyre); wp.add('alu', g.hub);
    wp.add(paint, new THREE.SphereGeometry(1, 16, 10).scale(w * 0.9, r * 0.8, r * 1.55).translate(0, r * 0.25, -0.04));
    wp.add(stripe, new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, 0.5).scale(w * 0.92, r * 0.82, r * 1.57).translate(0, r * 0.25, -0.04));
    return wp.build(vmat);
  };
  const wNose = wheel(G.rNose, 0.12), wL = wheel(G.rMain, 0.15), wR = wheel(G.rMain, 0.15);
  wNose.position.set(0, G.rNose, G.nose);
  wL.position.set(G.mainX, G.rMain, G.mainZ);
  wR.position.set(-G.mainX, G.rMain, G.mainZ);
  root.add(wNose, wL, wR);

  // Control surfaces.
  const pm = vmat(paint);
  const ailG = wing([a0, a1], { t0: AIL_T });
  const hA = hingePoint(a0, AIL_T), hB = hingePoint(a1, AIL_T);
  const ailL = hinged(ailG.clone(), pm, hA, hB);
  const ailR = hinged(mirrorGeo(ailG), pm, mirrorPt(hB), mirrorPt(hA));
  const elevG = wing(STAB, { t0: 0.6, camber: 0 });
  const eRoot = hingePoint(STAB[0], 0.6, 0), eTip = hingePoint(STAB[1], 0.6, 0);
  const elevL = hinged(elevG.clone(), pm, eRoot, eTip);
  const elevR = hinged(mirrorGeo(elevG), pm, mirrorPt(eTip), mirrorPt(eRoot));
  const rudG = wing(FIN, { t0: 0.65, camber: 0 }).rotateZ(Math.PI / 2).translate(0, FIN_BASE, 0);
  const r0 = hingePoint(FIN[0], 0.65, 0), r1 = hingePoint(FIN[1], 0.65, 0);
  const rudder = hinged(rudG, vmat(stripe), [0, FIN_BASE + r0[0], r0[2]], [0, FIN_BASE + r1[0], r1[2]]);
  root.add(ailL.pivot, ailR.pivot, elevL.pivot, elevR.pivot, rudder.pivot);

  // Two-blade prop with spinner and blur disc.
  const pp = new Parts();
  pp.add('paint:f7f7f4', spinner(0.17, 0.42));
  for (let k = 0; k < 2; k++) pp.add('plastic:1d1e21', blade(0.95, 0.16, 0.11, 0.12).rotateZ(k * Math.PI + 0.3).translate(0, 0, 0.1));
  for (let k = 0; k < 2; k++) pp.add('paint:f2c230', new THREE.BoxGeometry(0.08, 0.1, 0.02).translate(0, 0.88, 0.11).rotateZ(k * Math.PI + 0.3));
  const prop = pp.build(vmat);
  const hullNose = hullAt(H, 3.48);
  prop.position.set(0, hullNose.cy, 3.48);
  const blur = new THREE.Mesh(new THREE.CircleGeometry(0.95, 36), vmat('blur').clone());
  blur.position.set(0, hullNose.cy, 3.6);
  blur.castShadow = false;
  root.add(prop, blur);

  // Lights: red left tip, green right tip, white tail; strobes; red beacon on the fin.
  const tip = W[2];
  const lp = new Parts();
  lp.add('glow:ff2a1a', new THREE.SphereGeometry(0.06, 10, 8).translate(tip.s + 0.02, tip.y, tip.le - 0.2));
  lp.add('glow:1aff4a', new THREE.SphereGeometry(0.06, 10, 8).translate(-tip.s - 0.02, tip.y, tip.le - 0.2));
  lp.add('glow:ffffff', new THREE.SphereGeometry(0.05, 10, 8).translate(0, FIN_BASE + 0.15, -4.75));
  root.add(lp.build(vmat, false));
  const sp = new Parts();
  for (const s of [1, -1]) sp.add('glow:ffffff', new THREE.SphereGeometry(0.07, 10, 8).translate(s * (tip.s + 0.03), tip.y, tip.le - 0.55));
  const strobe = sp.build(vmat, false);
  const bp = new Parts();
  bp.add('glow:ff1010', new THREE.SphereGeometry(0.07, 10, 8).scale(1, 0.7, 1).translate(0, FIN_BASE + 1.48, -4.35));
  const beacon = bp.build(vmat, false);
  root.add(strobe, beacon);

  return {
    root,
    wheels: [wNose, wL, wR],
    spinners: [prop],
    parts: { aileronL: ailL.flap, aileronR: ailR.flap, elevator: elevL.flap, elevatorR: elevR.flap, rudder: rudder.flap, beacon, strobe, blur0: blur },
  };
}
