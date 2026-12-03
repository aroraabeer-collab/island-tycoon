// Cable-stayed road bridge from the main island to the Sports Isle, plus the spur road surface on both
// approach ramps. Local frame: origin at SPUR_A (y = 0 = sea level), +z along the spur, x across.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBucket, finish, propMat } from './propKit';
import { pbr, solid } from '../../assets/Materials';
import { spurHeightAt, SPUR_LEN, BRIDGE_DECK, ROAD_HALF_WIDTH, terrainHeight, SPUR_A, SPUR_B } from '../heights';

type V3 = [number, number, number];
/** Deck span (along-spur meters): from the main-island abutment to the Sports Isle abutment. */
export const SPAN = { from: 37, to: 118 };
const PYLON_T = 78;
const D = BRIDGE_DECK - 0.04; // deck top (the asphalt sits a few cm above it)
const SEABED = -12;
const HALF = 6.2; // deck half width (road + sidewalks)

const lineMat = (color: number, offset: number) => {
  const m = solid(color, 0.55).clone();
  m.polygonOffset = true; m.polygonOffsetFactor = offset; m.polygonOffsetUnits = offset;
  return m;
};

let mats: Record<string, THREE.Material> | null = null;
function spurMats() {
  if (mats) return mats;
  // Draws over the loop road where they meet (stronger polygon offset than the loop's asphalt).
  const asphalt = pbr('asphalt_02', { tile: 5 }).clone();
  asphalt.polygonOffset = true; asphalt.polygonOffsetFactor = -5; asphalt.polygonOffsetUnits = -5;
  mats = { spurAsphalt: asphalt, spurWhite: lineMat(0xe8e8e4, -7), spurYellow: lineMat(0xf2c440, -7) };
  return mats;
}

/** A road strip between lateral offsets a..b, following the spur profile, `lift` above the surface. */
function strip(b: MeshBucket, key: string, a: number, c: number, lift: number, t0: number, t1: number, dash = 0) {
  const step = 1;
  for (let t = t0; t < t1 - 1e-6; t += step) {
    const u = Math.min(t1, t + step);
    if (dash && Math.floor(t / dash) % 3 !== 0) continue;
    const y0 = spurHeightAt(t) + lift, y1 = spurHeightAt(u) + lift;
    b.quad(key, [c, y0, t], [a, y0, t], [a, y1, u], [c, y1, u], 0, t);
  }
}

/** Thin cylinder between two points (cables, rails). */
function rod(p: V3, q: V3, r: number): THREE.BufferGeometry {
  const a = new THREE.Vector3(...p), b = new THREE.Vector3(...q);
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, 6, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

export function bridge(): THREE.Group {
  const b = new MeshBucket();
  const t0 = ROAD_HALF_WIDTH - 0.4; // start just inside the loop road's edge
  // Road surface + markings along the whole spur (ramps on land, deck over water).
  strip(b, 'spurAsphalt', -ROAD_HALF_WIDTH, ROAD_HALF_WIDTH, 0.03, t0, SPUR_LEN);
  strip(b, 'spurWhite', -ROAD_HALF_WIDTH + 0.25, -ROAD_HALF_WIDTH + 0.4, 0.035, t0 + 3, SPUR_LEN);
  strip(b, 'spurWhite', ROAD_HALF_WIDTH - 0.4, ROAD_HALF_WIDTH - 0.25, 0.035, t0 + 3, SPUR_LEN);
  strip(b, 'spurYellow', -0.08, 0.08, 0.035, t0 + 3, SPUR_LEN, 2);

  // Deck slab, sidewalks, abutments.
  const { from, to } = SPAN;
  b.box([-HALF, D - 1.1, from], [HALF, D, to], { all: 'concrete' });
  for (const s of [-1, 1]) {
    const [x0, x1] = s < 0 ? [-HALF, -ROAD_HALF_WIDTH] : [ROAD_HALF_WIDTH, HALF];
    b.box([x0, D, from], [x1, D + 0.18, to], { all: 'concrete' });
  }
  b.box([-HALF - 0.6, -4, from - 4], [HALF + 0.6, D - 1.1, from + 0.5], { all: 'concrete' });
  b.box([-HALF - 0.6, -4, to - 0.5], [HALF + 0.6, D - 1.1, to + 4], { all: 'concrete' });

  // Piers (twin columns + cap).
  for (const t of [50, 64, 92, 106]) {
    for (const x of [-3.8, 3.8]) b.box([x - 0.7, SEABED, t - 0.7], [x + 0.7, D - 1.9, t + 0.7], { all: 'concrete' });
    b.box([-HALF + 0.3, D - 1.9, t - 0.9], [HALF - 0.3, D - 1.1, t + 0.9], { all: 'concrete' });
  }
  // Pylon: two white legs outside the deck, cross beams, warning lights.
  const top = D + 26;
  for (const s of [-1, 1]) {
    b.box([s > 0 ? 6.9 : -8.5, SEABED, PYLON_T - 0.8], [s > 0 ? 8.5 : -6.9, top, PYLON_T + 0.8], { all: 'white' });
    b.box([s * 7.7 - 0.2, top, PYLON_T - 0.2], [s * 7.7 + 0.2, top + 0.4, PYLON_T + 0.2], { all: 'glowRed' });
  }
  for (const [y0, y1] of [[D - 2.6, D - 1.1], [D + 17.5, D + 18.7], [top - 2, top]]) b.box([-8.5, y0, PYLON_T - 0.7], [8.5, y1, PYLON_T + 0.7], { all: 'white' });

  // Railings and lamp posts.
  for (const s of [-1, 1]) {
    for (let t = from + 1; t <= to - 1; t += 2) b.box([s * 6.05 - 0.04, D + 0.18, t - 0.04], [s * 6.05 + 0.04, D + 1.2, t + 0.04], { all: 'steel' });
    for (const y of [D + 0.7, D + 1.15]) b.box([s * 6.05 - 0.05, y, from + 1], [s * 6.05 + 0.05, y + 0.07, to - 1], { all: 'steel' });
    for (let t = from + 6; t < to; t += 16) {
      if (Math.abs(t - PYLON_T) < 4) continue;
      b.box([s * 5.6 - 0.08, D + 0.18, t - 0.08], [s * 5.6 + 0.08, D + 6.5, t + 0.08], { all: 'alu' });
      b.box([s * 4.6, D + 6.4, t - 0.12], [s * 5.6, D + 6.55, t + 0.12], { all: 'alu' });
      b.box([s * 4.5 - 0.25, D + 6.25, t - 0.15], [s * 4.5 + 0.25, D + 6.4, t + 0.15], { all: 'glowWarm' });
    }
  }
  const g = finish(b);
  const m = spurMats();
  g.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh && m[mesh.name]) { mesh.material = m[mesh.name]; mesh.castShadow = false; } });

  // Stay cables fanning from the pylon to the deck edges.
  const cables: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) for (let i = 1; i <= 5; i++) for (const dir of [-1, 1]) {
    const y = top - 1 - i * 1.4;
    cables.push(rod([s * 7.2, y, PYLON_T + dir * 0.5], [s * 6.3, D + 0.1, PYLON_T + dir * (6 + i * 7)], 0.06));
  }
  const cableMesh = new THREE.Mesh(mergeGeometries(cables)!, propMat('steel'));
  cableMesh.castShadow = true;
  g.add(cableMesh);

  // Arrival plaza on the Sports Isle where the road ends: paved circle, palm planter, welcome sign.
  const pt = SPUR_LEN + 9;
  const dir = [(SPUR_B[0] - SPUR_A[0]) / SPUR_LEN, (SPUR_B[1] - SPUR_A[1]) / SPUR_LEN];
  const py = terrainHeight(SPUR_A[0] + dir[0] * pt, SPUR_A[1] + dir[1] * pt);
  const pb = new MeshBucket();
  pb.box([-9, py - 0.03, pt - 9], [9, py + 0.05, pt + 9], { all: 'sandstone' });
  pb.box([-2.4, py, pt - 2.4], [2.4, py + 0.6, pt + 2.4], { all: 'stone' });
  g.add(finish(pb));
  const sign = welcomeSign();
  sign.position.set(-ROAD_HALF_WIDTH - 2.5, spurHeightAt(SPUR_LEN - 6), SPUR_LEN - 6);
  sign.rotation.y = Math.PI;
  g.add(sign);

  // Colliders (local min/max): deck, sidewalks, railings, pylon legs, pier columns (boats hit them).
  const boxes: [V3, V3][] = [
    [[-HALF, D - 1.1, from], [HALF, D, to]],
    [[-HALF, D, from], [-ROAD_HALF_WIDTH, D + 0.18, to]],
    [[ROAD_HALF_WIDTH, D, from], [HALF, D + 0.18, to]],
    [[-6.15, D, from], [-5.95, D + 1.25, to]],
    [[5.95, D, from], [6.15, D + 1.25, to]],
    [[-8.5, SEABED, PYLON_T - 0.8], [-6.9, top, PYLON_T + 0.8]],
    [[6.9, SEABED, PYLON_T - 0.8], [8.5, top, PYLON_T + 0.8]],
  ];
  for (const t of [50, 64, 92, 106]) for (const x of [-3.8, 3.8]) boxes.push([[x - 0.7, SEABED, t - 0.7], [x + 0.7, D - 1.1, t + 0.7]]);
  boxes.push([[-2.4, py, pt - 2.4], [2.4, py + 0.6, pt + 2.4]]);
  g.userData.colliders = boxes.map(([lo, hi]) => ({
    center: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2],
    half: [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2],
  }));
  return g;
}

/** "SPORTS ISLE" welcome board on two posts (canvas-painted). */
function welcomeSign(): THREE.Group {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const x = c.getContext('2d')!;
  const grad = x.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0, '#0b5fa5'); grad.addColorStop(1, '#13a38f');
  x.fillStyle = grad; x.fillRect(0, 0, 1024, 256);
  x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '900 120px system-ui, sans-serif'; x.fillText('SPORTS ISLE', 512, 112);
  x.font = '700 44px system-ui, sans-serif'; x.fillStyle = '#ffe58a'; x.fillText('STADIUM  ·  1v1 FOOTBALL  ·  MORE SOON', 512, 205);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const b = new MeshBucket();
  for (const px of [-2.6, 2.6]) b.box([px - 0.1, 0, -0.1], [px + 0.1, 3.6, 0.1], { all: 'alu' });
  b.box([-3, 2.1, -0.08], [3, 3.7, 0.06], { all: 'alu' });
  const g = finish(b);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.45), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.25 }));
  face.position.set(0, 2.9, 0.07);
  g.add(face);
  return g;
}
