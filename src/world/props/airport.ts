// The elevated airport's ground infrastructure (layout item 'runway', origin = runway centre, runway
// along Z).
// - Runway 18/36 (230 m) on a strip along the west coast: threshold "piano keys", painted numbers,
//   centreline, touchdown and aiming-point markings, edge/threshold/approach lights, PAPIs.
// - A wide apron beside it: runway holding line, a taxi lane, parking stands for the flyable planes
//   (see VehicleManager) and nose-in gates in front of the terminal (jet bridges: airportGates.ts).
// - A jet on display in the hangar, a windsock, runway signs, and the paved access road up the hill.
import * as THREE from 'three';
import { MeshBucket, finish, cyl, propMat } from './propKit';
import { pbr, solid } from '../../assets/Materials';
import { AIRPORT_ROAD, ROAD_HALF_WIDTH, airportRoadQuery, terrainHeight } from '../heights';
import { LAYOUT_BY_ID } from '../layout';
import { bizJet } from '../../vehicles/models/bizJet';

type V3 = [number, number, number];
type Box = { center: V3; half: V3; yaw?: number };
/** Runway half-length/width; apron blocks [x0, z0, x1, z1]; taxi lane x; terminal gate z's (all local). */
export const RWY = {
  half: 115, w: 8,
  apron: [[9.2, -31, 34, 42], [9.2, -38, 29, -31], [34, -31, 46, -18]] as [number, number, number, number][],
  taxiLane: 14,
  gates: [-9, 13],
};
const Y = 0.15; // pavement top
const P = Y + 0.012; // paint top
/** World positions of the flyable planes' stands (nose toward the runway). */
const STANDS = [{ x: -107, z: 24 }, { x: -108, z: -37 }];

/** World spawn points for the flyable planes: apron stands and runway 36's threshold. */
export function airportSpots() {
  const it = LAYOUT_BY_ID.get('runway')!;
  const y = terrainHeight(it.x, it.z) + Y + 0.05;
  return {
    stands: STANDS.map((s) => ({ x: s.x, y, z: s.z, rot: -Math.PI / 2 })), // Coastal Cruiser, Private Jet
    lineup: { x: it.x, y, z: it.z - RWY.half + 4, rot: 0 },
  };
}

let paintMats: Record<string, THREE.Material> | null = null;
function mats() {
  if (paintMats) return paintMats;
  const paint = (c: number) => { const m = solid(c, 0.6).clone(); m.polygonOffset = true; m.polygonOffsetFactor = -4; m.polygonOffsetUnits = -4; return m; };
  const road = pbr('asphalt_02', { tile: 5 }).clone();
  road.polygonOffset = true; road.polygonOffsetFactor = -5; road.polygonOffsetUnits = -5;
  paintMats = { paintW: paint(0xf4f4f0), paintY: paint(0xf2c230), apron: pbr('brushed_concrete', { tile: 4 }), accessRoad: road };
  return paintMats;
}

/** Runway designator ("36", "18") as an alpha-tested decal lying on the pavement. */
function numberDecal(text: string): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 384;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 300px "Arial Narrow", Arial, sans-serif';
  g.fillText(text, 128, 200, 240);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  return new THREE.Mesh(new THREE.PlaneGeometry(6, 9).rotateX(-Math.PI / 2), m);
}

/** Red-and-white runway sign on two legs. */
function sign(text: string): THREE.Group {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c8102e'; g.fillRect(0, 0, 256, 96);
  g.fillStyle = '#fff'; g.font = '800 64px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const grp = new THREE.Group();
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 0.12), [propMat('black'), propMat('black'), propMat('black'), propMat('black'), face, face]);
  board.position.y = 1.0;
  grp.add(board, cyl(0.04, 0.04, 0.7, 'steel', 0, 6).translateX(-0.8), cyl(0.04, 0.04, 0.7, 'steel', 0, 6).translateX(0.8));
  return grp;
}

export function airport(baseY: number, origin: { x: number; z: number }): THREE.Group {
  const b = new MeshBucket();
  const boxes: Box[] = [];
  const H = RWY.half, W = RWY.w;
  const line = (x0: number, z0: number, x1: number, z1: number, key = 'paintW') =>
    b.box([Math.min(x0, x1), Y, Math.min(z0, z1)], [Math.max(x0, x1), P, Math.max(z0, z1)], { py: key });
  // Runway pavement + shoulders.
  b.box([-W - 1.2, 0, -H - 2], [W + 1.2, Y - 0.02, H + 2], { all: 'concrete' });
  b.box([-W, 0, -H], [W, Y, H], { all: 'asphalt' });
  // Edge lines, centreline dashes.
  for (const x of [-W + 0.5, W - 0.5]) line(x - 0.15, -H, x + 0.15, H);
  for (let z = -H + 16; z <= H - 16; z += 9) line(-0.2, z - 2.5, 0.2, z + 2.5);
  for (const s of [-1, 1]) {
    const end = s * H;
    // Threshold bar + piano keys (6 each side of the centreline).
    line(-W + 0.5, end, W - 0.5, end - s * 0.6);
    for (let i = 0; i < 6; i++) for (const side of [-1, 1]) {
      const x = side * (1.0 + i * 1.05);
      line(x - 0.35, end - s * 1.4, x + 0.35, end - s * 7.4);
    }
    // Touchdown-zone bars (three sets) and the aiming-point blocks.
    for (const [d, n] of [[22, 3], [32, 2], [42, 1]] as const) for (const side of [-1, 1]) for (let k = 0; k < n; k++) {
      const x = side * (2.2 + k * 1.0);
      line(x - 0.3, end - s * d, x + 0.3, end - s * (d + 4.5));
    }
    for (const side of [-1, 1]) line(side * 2.0 - 0.7, end - s * 52, side * 2.0 + 0.7, end - s * 62);
  }
  // Apron: concrete blocks beside the runway.
  for (const [x0, z0, x1, z1] of RWY.apron) b.box([x0, 0, z0], [x1, Y - 0.01, z1], { py: 'apron', all: 'concrete' });
  const [ax0, az0, ax1, az1] = RWY.apron[0];
  const zs = RWY.apron[1][1];
  // Runway holding position (two solid + two dashed yellow lines) along the apron's runway edge.
  for (const dx of [0.6, 1.0]) line(ax0 + dx - 0.07, zs, ax0 + dx + 0.07, az1, 'paintY');
  for (let z = zs; z < az1 - 1; z += 2) for (const dx of [1.6, 2.0]) line(ax0 + dx - 0.07, z, ax0 + dx + 0.07, z + 1.1, 'paintY');
  // Taxi lane, stand lead-in lines + stop bars for the flyable planes, gate lead-ins for the airliners.
  const tl = RWY.taxiLane;
  line(tl - 0.12, zs, tl + 0.12, az1, 'paintY');
  for (const s of STANDS) {
    const lx = s.x - origin.x, lz = s.z - origin.z;
    line(tl, lz - 0.12, lx + 7, lz + 0.12, 'paintY');
    line(lx + 6.8, lz - 2, lx + 7.0, lz + 2, 'paintY');
  }
  for (const gz of RWY.gates) {
    line(tl, gz - 0.12, ax1 - 1.5, gz + 0.12, 'paintY');
    line(ax1 - 3.2, gz - 2.2, ax1 - 3.0, gz + 2.2, 'paintY');
    for (const s of [-1, 1]) line(tl + 8, gz + s * 10.4 - 0.08, ax1 - 0.5, gz + s * 10.4 + 0.08); // stand safety lines
  }
  void az0;
  const g = finish(b);
  const M = mats();
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && M[m.name]) { m.material = M[m.name]; m.castShadow = false; } });
  // Runway edge lights, threshold/end bars, approach lights (south).
  for (let z = -H + 3; z <= H - 3; z += 11.2) for (const x of [-W - 0.4, W + 0.4]) { const l = cyl(0.09, 0.11, 0.35, 'glowWarm', 0, 8); l.position.set(x, 0, z); g.add(l); }
  for (const s of [-1, 1]) for (let x = -W + 1; x <= W - 1; x += 2) { const l = cyl(0.1, 0.1, 0.2, s > 0 ? 'glowGreen' : 'glowRed', 0, 8); l.position.set(x, 0, s * (H + 1.2)); g.add(l); }
  for (const row of [3, 5, 7]) for (let x = -3; x <= 3; x += 1.5) { const l = cyl(0.1, 0.1, 0.3, 'glowWarm', 0, 8); l.position.set(x, 0, -H - row); g.add(l); }
  // PAPIs (two red, two white = on the glide path) on the west side of each runway end.
  for (const s of [-1, 1]) ['glowRed', 'glowRed', 'glowWarm', 'glowWarm'].forEach((k, i) => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.5), propMat('black'));
    box.position.set(-(W + 2.5 + i * 1.0), 0.35, s * (H - 24));
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12).rotateY(s < 0 ? Math.PI : 0), propMat(k));
    lens.position.set(box.position.x, 0.4, box.position.z - s * 0.26);
    g.add(box, lens);
  });
  // Runway numbers: "36" read landing northbound, "18" landing southbound.
  const n36 = numberDecal('36'); n36.position.set(0, P + 0.002, -H + 13); g.add(n36);
  const n18 = numberDecal('18'); n18.rotation.y = Math.PI; n18.position.set(0, P + 0.002, H - 13); g.add(n18);
  // Runway signs at the apron's holding points, windsock beyond the west edge.
  for (const z of [zs - 3, az1 + 2]) { const sg = sign('18-36'); sg.position.set(W + 4.5, 0, z); sg.rotation.y = -Math.PI / 2; g.add(sg); }
  const sock = new THREE.Group();
  sock.add(cyl(0.06, 0.08, 6, 'steel', 0, 8));
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.22, 2.4, 12, 4, true).rotateZ(Math.PI / 2).translate(1.25, 5.6, 0), new THREE.MeshStandardMaterial({ color: 0xff6a1a, side: THREE.DoubleSide, roughness: 0.8 }));
  cone.rotation.z = -0.15;
  sock.add(cone);
  sock.position.set(-W - 4, 0, 30);
  sock.rotation.y = 0.6;
  g.add(sock);
  boxes.push({ center: [-W - 4, 3, 30], half: [0.1, 3, 0.1] });

  // Pavement colliders, flush with the asphalt top, so wheels roll on the surface you see.
  const pave = (x0: number, z0: number, x1: number, z1: number) => boxes.push({ center: [(x0 + x1) / 2, (Y - 0.6) / 2, (z0 + z1) / 2], half: [(x1 - x0) / 2, (Y + 0.6) / 2, (z1 - z0) / 2] });
  pave(-W - 1.2, -H - 2, W + 1.2, H + 2);
  for (const [x0, z0, x1, z1] of RWY.apron) pave(Math.max(x0, W + 1.2), z0, x1, z1);

  // A smaller jet on display in the hangar (doors face south). The flyable planes park on the stands.
  const hangar = LAYOUT_BY_ID.get('hangar')!;
  const jet = bizJet('gelcoat:f4f5f7', 'paint:c8302b');
  jet.parts!.beacon!.visible = jet.parts!.strobe!.visible = false;
  const deco = jet.root;
  const hx = hangar.x - origin.x, hz = hangar.z - origin.z;
  deco.position.set(hx, Y, hz + 1);
  deco.rotation.y = Math.PI;
  deco.scale.setScalar(0.8);
  g.add(deco);
  boxes.push({ center: [hx, Y + 1.3, hz + 1], half: [0.8, 0.8, 6.2] }, { center: [hx, Y + 0.8, hz + 1], half: [5.8, 0.15, 1.2] });

  // Access road surface (world samples → this prop's frame).
  const road = new MeshBucket();
  const pts = AIRPORT_ROAD.filter((s) => airportRoadQuery(s.x, s.z).t > ROAD_HALF_WIDTH - 0.4);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], c = pts[i + 1];
    const nx = -a.dirZ * ROAD_HALF_WIDTH, nz = a.dirX * ROAD_HALF_WIDTH;
    const L = (s: typeof a, k: number): V3 => [s.x - origin.x + nx * k, s.y - baseY + 0.03, s.z - origin.z + nz * k];
    road.quad('accessRoad', L(a, -1), L(a, 1), L(c, 1), L(c, -1), 0, i * 2); // wound to face up
    const ln = (k0: number, k1: number, key: string) => {
      const P0 = (s: typeof a, k: number): V3 => { const v = L(s, k); v[1] += 0.008; return v; };
      road.quad(key, P0(a, k0), P0(a, k1), P0(c, k1), P0(c, k0));
    };
    ln(-0.94, -0.9, 'paintW'); ln(0.9, 0.94, 'paintW');
    if (i % 3 === 0) ln(-0.02, 0.02, 'paintY');
  }
  const rg = road.build((k) => M[k] ?? propMat(k));
  rg.traverse((o) => { o.castShadow = false; });
  g.add(rg);
  g.userData.colliders = boxes;
  return g;
}
