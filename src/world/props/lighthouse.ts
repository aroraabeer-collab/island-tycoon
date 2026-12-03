// Enterable lighthouse: red/white striped tapered tower (doorway at the base, +Z), a 64-step spiral
// staircase around a central column, watch room + gallery with railing at 16 m, glass lantern room
// with a rotating lens and two sweeping beams, and a spyglass on the gallery (a mini-game station).
import * as THREE from 'three';
import { Parts } from '../../vehicles/models/shapes';
import { propMat } from './propKit';
import { solid } from '../../assets/Materials';

export const LH = { height: 16, rBase: 3.0, rTop: 2.3, wall: 0.35, top: 18.6, gallery: 3.45, steps: 62, stepIn: 0.55, stepOut: 1.85 };
/** Top floor (watch room + gallery) height; the stairs rise evenly from the plinth (0.5) to it. */
export const FLOOR = LH.height + 0.13;
const RISE = (FLOOR - 0.5) / LH.steps;
/** Spyglass spot on the gallery (local), facing out to sea (+X/-Z). */
export const SPYGLASS = { angle: Math.PI * 0.75, r: 2.85, facing: Math.PI * 0.75 };

const rOut = (y: number) => LH.rBase + ((LH.rTop - LH.rBase) * Math.min(y, LH.height)) / LH.height;
const DOOR = 0.16 * Math.PI; // doorway angular width
type Box = { center: [number, number, number]; half: [number, number, number]; yaw?: number; roll?: number };

/** Tapered wall shell between y0..y1 (outer + inner face + top cap), optionally leaving a gap around `gapAt`. */
function shell(p: Parts, key: string, y0: number, y1: number, gapAt: number | null) {
  const phiStart = gapAt === null ? 0 : gapAt + DOOR / 2, phiLen = gapAt === null ? Math.PI * 2 : Math.PI * 2 - DOOR;
  // Lathe phi is measured from +Z toward +X (three's lathe uses sin/cos(phi) for x/z).
  const outer = new THREE.LatheGeometry([new THREE.Vector2(rOut(y0), y0), new THREE.Vector2(rOut(y1), y1)], 48, phiStart, phiLen);
  const inner = new THREE.LatheGeometry([new THREE.Vector2(rOut(y1) - LH.wall, y1), new THREE.Vector2(rOut(y0) - LH.wall, y0)], 48, phiStart, phiLen);
  p.add(key, outer);
  p.add('lhInner', inner);
}

/** Box colliders approximating a ring wall (staves), skipping the doorway. */
function staves(out: Box[], y0: number, y1: number, gapAt: number | null, n = 24) {
  const ym = (y0 + y1) / 2, r = rOut(ym) - LH.wall / 2;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    if (gapAt !== null && Math.abs(Math.atan2(Math.sin(a - gapAt), Math.cos(a - gapAt))) < DOOR / 2 + 0.05) continue;
    out.push({ center: [Math.sin(a) * r, ym, Math.cos(a) * r], half: [(Math.PI * r) / n + 0.06, (y1 - y0) / 2, LH.wall / 2], yaw: a });
  }
}

export function lighthouse(): THREE.Group {
  const p = new Parts();
  const boxes: Box[] = [];
  // Stone plinth and ground floor.
  p.add('stone', new THREE.CylinderGeometry(3.7, 3.9, 1.1, 40).translate(0, -0.05, 0));
  boxes.push({ center: [0, 0.25, 0], half: [2.9, 0.25, 2.9] }, { center: [0, 0.25, 0], half: [2.9, 0.25, 2.9], yaw: Math.PI / 4 });
  // Striped tower: doorway at the base (+Z) and onto the gallery at the top (-X/+Z side away from the spyglass).
  const bands = [0.5, 2.9, 5.5, 8.1, 10.7, 13.3, LH.height];
  for (let i = 0; i < bands.length - 1; i++) shell(p, i % 2 ? 'red' : 'stucco', bands[i], bands[i + 1], i === 0 ? 0 : null);
  p.add('red', new THREE.LatheGeometry([new THREE.Vector2(rOut(2.9), 2.9), new THREE.Vector2(rOut(2.4) + 0.06, 2.4)], 48, DOOR / 2, Math.PI * 2 - DOOR)); // lintel line
  // Lintel over the doorway.
  const door0 = new THREE.LatheGeometry([new THREE.Vector2(rOut(2.4), 2.4), new THREE.Vector2(rOut(2.9), 2.9)], 6, -DOOR / 2, DOOR);
  const door1 = new THREE.LatheGeometry([new THREE.Vector2(rOut(2.9) - LH.wall, 2.9), new THREE.Vector2(rOut(2.4) - LH.wall, 2.4)], 6, -DOOR / 2, DOOR);
  p.add('stucco', door0); p.add('lhInner', door1);
  staves(boxes, 0.5, 2.4, 0);
  staves(boxes, 2.4, LH.height, null, 20);
  // Watch room wall above the gallery, door onto the gallery at the back (angle π).
  shell(p, 'black', LH.height, LH.top, Math.PI);
  staves(boxes, LH.height + 0.15, LH.top, Math.PI, 20);
  // Central column + spiral stairs (start right of the doorway, climb counter-clockwise).
  p.add('stucco', new THREE.CylinderGeometry(0.45, 0.45, LH.height, 20).translate(0, LH.height / 2, 0));
  boxes.push({ center: [0, LH.height / 2, 0], half: [0.42, LH.height / 2, 0.42] });
  const stepArc = (Math.PI * 2) / 20, rm = (LH.stepIn + LH.stepOut) / 2;
  for (let i = 0; i < LH.steps; i++) {
    const a = 0.35 + i * stepArc, y = 0.5 + (i + 1) * RISE;
    const tw = 2 * Math.tan(stepArc / 2) * LH.stepOut + 0.04, len = LH.stepOut - LH.stepIn;
    p.add('planks', new THREE.BoxGeometry(tw * 0.8, 0.1, len).translate(0, -0.05, 0), { p: [Math.sin(a) * rm, y, Math.cos(a) * rm], r: [0, a, 0] });
    // Collision is a smooth helical ramp (one tilted segment per step), like the building stairs: walking
    // up a ramp needs no auto-step, which would bump into the floor above near the top.
    const roll = Math.atan2(RISE, stepArc * rm);
    boxes.push({ center: [Math.sin(a) * rm, y - RISE / 2 - 0.05, Math.cos(a) * rm], half: [(stepArc * LH.stepOut) / 2 / Math.cos(roll) + 0.04, 0.05, len / 2], yaw: a, roll });
  }
  const arrive = 0.35 + (LH.steps - 1) * stepArc; // angle where the stairs reach the top floor
  // Top floor (watch room + gallery) with the stair opening, gallery railing.
  // Open over the last 10 steps (+ the body's width) so you never bump your head coming up.
  const hole = [arrive - 10 * stepArc - 0.3, arrive + 0.15];
  // Floor ring between angles a0..a1 (our angles: from +Z toward +X; RingGeometry's run from +X, so t = a - π/2).
  const ring = (r0: number, r1: number, a0: number, a1: number) => new THREE.RingGeometry(r0, r1, 48, 1, a0 - Math.PI / 2, a1 - a0).rotateX(-Math.PI / 2);
  p.add('deckTop', ring(0.45, 2.05, hole[1], hole[0] + Math.PI * 2), { p: [0, FLOOR, 0] });
  p.add('deckTop', ring(2.05, LH.gallery, 0, Math.PI * 2), { p: [0, FLOOR, 0] });
  p.add('black', new THREE.CylinderGeometry(LH.gallery, LH.gallery - 0.2, 0.26, 48, 1, true).translate(0, LH.height, 0));
  for (let s = 0; s < 16; s++) {
    const a0 = (s / 16) * Math.PI * 2, a1 = ((s + 1) / 16) * Math.PI * 2, am = (a0 + a1) / 2;
    const inHole = Math.atan2(Math.sin(am - (hole[0] + hole[1]) / 2), Math.cos(am - (hole[0] + hole[1]) / 2));
    for (const [r0, r1] of [[0.45, 2.05], [2.05, LH.gallery]]) {
      if (r1 <= 2.05 && Math.abs(inHole) < (hole[1] - hole[0]) / 2) continue;
      const rmid = (r0 + r1) / 2;
      boxes.push({ center: [Math.sin(am) * rmid, FLOOR - 0.1, Math.cos(am) * rmid], half: [Math.tan(Math.PI / 16) * r1 + 0.05, 0.1, (r1 - r0) / 2], yaw: am });
    }
    const rr = LH.gallery - 0.05;
    p.add('black', new THREE.CylinderGeometry(0.03, 0.03, 1.05, 6).translate(0, LH.height + 0.65, 0), { p: [Math.sin(a0) * rr, 0, Math.cos(a0) * rr] });
    boxes.push({ center: [Math.sin(am) * rr, LH.height + 0.7, Math.cos(am) * rr], half: [Math.tan(Math.PI / 16) * rr + 0.04, 0.55, 0.05], yaw: am });
  }
  p.add('black', new THREE.TorusGeometry(LH.gallery - 0.05, 0.035, 6, 64).rotateX(Math.PI / 2).translate(0, LH.height + 1.17, 0));
  p.add('black', new THREE.TorusGeometry(LH.gallery - 0.05, 0.02, 6, 64).rotateX(Math.PI / 2).translate(0, LH.height + 0.7, 0));
  // Lantern room: glass drum, roof, ventilator.
  p.add('black', new THREE.CylinderGeometry(1.75, 1.75, 0.2, 32).translate(0, LH.top + 0.1, 0));
  p.add('glass', new THREE.CylinderGeometry(1.5, 1.5, 2.2, 24, 1, true).translate(0, LH.top + 1.3, 0));
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; p.add('black', new THREE.BoxGeometry(0.06, 2.2, 0.06).translate(Math.sin(a) * 1.5, LH.top + 1.3, Math.cos(a) * 1.5)); }
  p.add('red', new THREE.ConeGeometry(1.85, 1.3, 32).translate(0, LH.top + 3.05, 0));
  p.add('black', new THREE.SphereGeometry(0.28, 12, 8).translate(0, LH.top + 3.8, 0));
  // Spyglass on its tripod.
  const sx = Math.sin(SPYGLASS.angle) * SPYGLASS.r, sz = Math.cos(SPYGLASS.angle) * SPYGLASS.r;
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; p.add('black', new THREE.CylinderGeometry(0.02, 0.02, 1.2, 5).translate(Math.sin(a) * 0.18, LH.height + 0.68, Math.cos(a) * 0.18), { p: [sx, 0, sz] }); }
  p.add('gold', new THREE.CylinderGeometry(0.06, 0.09, 0.8, 12).rotateX(Math.PI / 2 - 0.15).rotateY(SPYGLASS.facing), { p: [sx, LH.height + 1.32, sz] });

  const g = p.build((k) => (k === 'lhInner' ? interiorMat() : k === 'deckTop' ? deckMat() : propMat(k)));
  // Rotating lens + beams.
  const lens = new THREE.Group();
  lens.position.y = LH.top + 1.25;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 12), propMat('glowWarm'));
  lens.add(bulb);
  // Additive beams that fade out along their length (vertex colours = brightness, black = invisible).
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff1c4, vertexColors: true, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beamGeo = new THREE.ConeGeometry(5, 70, 24, 8, true).translate(0, -35, 0);
  const pos = beamGeo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const k = Math.pow(1 + pos.getY(i) / 70, 1.6); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k; }
  beamGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const s of [1, -1]) {
    const beam = new THREE.Mesh(beamGeo.clone().rotateZ(s * Math.PI / 2), beamMat);
    beam.renderOrder = 3;
    lens.add(beam);
  }
  g.add(lens);
  g.userData.spin = [{ obj: lens, speed: 0.9 }];
  g.userData.colliders = boxes;
  return g;
}

let inner: THREE.Material | null = null, deck: THREE.Material | null = null;
const interiorMat = () => (inner ??= solid(0xe9e3d6, 0.85));
const deckMat = () => (deck ??= solid(0x8a7a66, 0.8, 0, { side: THREE.DoubleSide }));
