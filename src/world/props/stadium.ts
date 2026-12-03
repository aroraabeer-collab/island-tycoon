// Full-size football stadium for the Sports Isle: striped 105×68 pitch with markings, goals with nets,
// four stands (players' tunnel in the south stand) with seats, crowd and roofs, LED ad boards,
// floodlight towers and two scoreboards. Origin = center spot at ground level, pitch along x.
import * as THREE from 'three';
import { MeshBucket, finish, cyl, propMat } from './propKit';
import { pbr, solid } from '../../assets/Materials';
import { PITCH, GOAL, BOX, BOARDS } from '../../minigames/football/physics';
import { Crowd, Scoreboard, netMaterial, adMaterial, type Seat } from './stadiumParts';

type V3 = [number, number, number];
export const STAND = { long: 40.5, end: 60, rows: 16, rowD: 0.85, rise: 0.42, front: 1.4, longHalf: 56, endHalf: 36, tunnel: 3.2 };
const DEPTH = STAND.rows * STAND.rowD;
const TOP = STAND.front + (STAND.rows - 1) * STAND.rise;
const ROOF_Y = TOP + 4.6;
/** Where the player stands to start a match (local), at the south touchline by the halfway line. */
export const KICKOFF_STATION = { x: 0, z: -36.4 };

const lineMat = () => { const m = solid(0xf4f4ef, 0.7).clone(); m.polygonOffset = true; m.polygonOffsetFactor = -4; m.polygonOffsetUnits = -4; return m; };

let shared: Record<string, THREE.Material> | null = null;
function mats() {
  if (shared) return shared;
  shared = {
    grassA: pbr('leafy_grass', { tile: 4, tint: 0x9fd45c, roughness: 0.95 }),
    grassB: pbr('leafy_grass', { tile: 4, tint: 0x7fbc47, roughness: 0.95 }),
    line: lineMat(),
    seatBlue: solid(0x1f5fbf, 0.45), seatRed: solid(0xc8302b, 0.45), seatWhite: solid(0xeeeeea, 0.45),
    ads: adMaterial(), net: netMaterial(),
    roofTop: solid(0xbfc5cc, 0.85, 0.1),
  };
  return shared;
}

/** Box in stand coordinates: `a` along the stand, `d` outward from the pitch center. */
function sbox(b: MeshBucket, axis: 'x' | 'z', sign: number, a: [number, number], d: [number, number], y: [number, number], m: Parameters<MeshBucket['box']>[2]) {
  const [d0, d1] = [sign * d[0], sign * d[1]].sort((p, q) => p - q);
  if (axis === 'z') b.box([a[0], y[0], d0], [a[1], y[1], d1], m);
  else b.box([d0, y[0], a[0]], [d1, y[1], a[1]], m);
}

interface StandOut { boxes: [V3, V3][]; seats: Seat[] }

/** One stand side: stepped tiers with seat rows, back wall, roof (long sides), optional tunnel gap. */
function stand(b: MeshBucket, axis: 'x' | 'z', sign: number, out: StandOut, seat: string, roof: boolean, tunnel = 0) {
  const F = axis === 'z' ? STAND.long : STAND.end;
  const half = axis === 'z' ? STAND.longHalf : STAND.endHalf;
  const pieces: [number, number][] = tunnel ? [[-half, -tunnel], [tunnel, half]] : [[-half, half]];
  const toWorld = (a: number, d: number): [number, number] => (axis === 'z' ? [a, sign * d] : [sign * d, a]);
  const yaw = axis === 'z' ? (sign > 0 ? Math.PI : 0) : sign > 0 ? -Math.PI / 2 : Math.PI / 2;
  let rnd = 7 + sign * 3 + (axis === 'x' ? 11 : 0);
  const r = () => { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; };
  for (const a of pieces) {
    for (let i = 0; i < STAND.rows; i++) {
      const y = STAND.front + i * STAND.rise;
      const d0 = F + i * STAND.rowD;
      sbox(b, axis, sign, a, [d0, d0 + STAND.rowD], [0, y], { all: 'concrete' });
      const sm = i === 7 || i === 8 ? 'seatWhite' : seat;
      sbox(b, axis, sign, a, [d0 + 0.5, d0 + 0.72], [y, y + 0.45], { all: sm });
      for (let s = a[0] + 0.4; s < a[1] - 0.3; s += 0.62) {
        if (r() > 0.58) continue;
        const [x, z] = toWorld(s, d0 + 0.36);
        out.seats.push({ x, y: y + 0.05, z, yaw });
      }
    }
    sbox(b, axis, sign, a, [F + DEPTH, F + DEPTH + 0.45], [0, TOP + 1.7], { all: 'white' });
    sbox(b, axis, sign, a, [F + DEPTH + 0.45, F + DEPTH + 0.5], [TOP + 0.2, TOP + 1.2], { all: seat });
    // Collider: the whole tier block (fans only; the player can't climb it).
    const [x0, z0] = toWorld(a[0], F), [x1, z1] = toWorld(a[1], F + DEPTH + 0.45);
    out.boxes.push([[Math.min(x0, x1), 0, Math.min(z0, z1)], [Math.max(x0, x1), TOP + 1.7, Math.max(z0, z1)]]);
  }
  if (tunnel) {
    // Upper tiers bridge over the players' tunnel.
    sbox(b, axis, sign, [-tunnel, tunnel], [F, F + DEPTH + 0.45], [4.6, TOP + 1.7], { all: 'concrete' });
    const [x0, z0] = toWorld(-tunnel, F), [x1, z1] = toWorld(tunnel, F + DEPTH + 0.45);
    out.boxes.push([[Math.min(x0, x1), 4.6, Math.min(z0, z1)], [Math.max(x0, x1), TOP + 1.7, Math.max(z0, z1)]]);
  }
  if (roof) {
    sbox(b, axis, sign, [-half - 1, half + 1], [F + 2.2, F + DEPTH + 0.8], [ROOF_Y, ROOF_Y + 0.4], { all: 'metal', py: 'roofTop' });
    for (let s = -half; s <= half + 0.1; s += 14) sbox(b, axis, sign, [s - 0.3, s + 0.3], [F + DEPTH + 0.5, F + DEPTH + 1.1], [0, ROOF_Y], { all: 'alu' });
  }
}

function pitch(b: MeshBucket) {
  // Mowing stripes out to the stand fronts.
  const X = STAND.end, Z = STAND.long, n = 16;
  for (let i = 0; i < n; i++) {
    const x0 = -X + (i / n) * 2 * X, x1 = -X + ((i + 1) / n) * 2 * X;
    b.box([x0, 0, -Z], [x1, 0.03, Z], { py: i % 2 ? 'grassA' : 'grassB' });
  }
  const y = 0.035, w = 0.09; // lines a touch wider than real (12 cm) so they don't break up at distance
  const line = (x0: number, z0: number, x1: number, z1: number) => b.box([Math.min(x0, x1) - w, 0, Math.min(z0, z1) - w], [Math.max(x0, x1) + w, y, Math.max(z0, z1) + w], { py: 'line' });
  const arc = (cx: number, cz: number, r: number, a0: number, a1: number) => {
    const seg = Math.max(6, Math.round(((a1 - a0) * r) / 0.6));
    for (let i = 0; i < seg; i++) {
      const p = a0 + ((a1 - a0) * i) / seg, q = a0 + ((a1 - a0) * (i + 1)) / seg;
      const P = (a: number, rr: number): V3 => [cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr];
      b.quad('line', P(p, r - w), P(q, r - w), P(q, r + w), P(p, r + w));
    }
  };
  const L = PITCH.L / 2, W = PITCH.W / 2;
  line(-L, -W, L, -W); line(-L, W, L, W); line(-L, -W, -L, W); line(L, -W, L, W); line(0, -W, 0, W);
  arc(0, 0, 9.15, 0, Math.PI * 2);
  arc(0, 0, 0.15, 0, Math.PI * 2);
  for (const s of [-1, 1]) {
    const gx = s * L;
    const bx = gx - s * BOX.depth, gax = gx - s * 5.5;
    line(bx, -BOX.w / 2, bx, BOX.w / 2); line(gx, -BOX.w / 2, bx, -BOX.w / 2); line(gx, BOX.w / 2, bx, BOX.w / 2);
    line(gax, -9.16, gax, 9.16); line(gx, -9.16, gax, -9.16); line(gx, 9.16, gax, 9.16);
    const spot = gx - s * 11;
    arc(spot, 0, 0.13, 0, Math.PI * 2);
    const da = Math.acos((BOX.depth - 11) / 9.15);
    if (s > 0) arc(spot, 0, 9.15, Math.PI - da, Math.PI + da); else arc(spot, 0, 9.15, -da, da);
    for (const zs of [-1, 1]) {
      // Quarter circle facing into the pitch from each corner flag.
      const a0 = s > 0 ? (zs > 0 ? Math.PI : Math.PI / 2) : zs > 0 ? -Math.PI / 2 : 0;
      arc(gx, zs * W, 1, a0, a0 + Math.PI / 2);
    }
  }
}

function boards(b: MeshBucket, out: StandOut) {
  const h = 0.9, t = 0.12;
  const add = (min: V3, max: V3, face: 'px' | 'nx' | 'pz' | 'nz') => { b.box(min, max, { all: 'black', [face]: 'ads' }); out.boxes.push([min, max]); };
  for (const s of [-1, 1]) {
    const z = s * BOARDS.z;
    const spans: [number, number][] = s < 0 ? [[-54, -STAND.tunnel], [STAND.tunnel, 54]] : [[-54, 54]];
    for (const [x0, x1] of spans) add([x0, 0, z - t / 2], [x1, h, z + t / 2], s > 0 ? 'nz' : 'pz');
    const x = s * BOARDS.x;
    add([x - t / 2, 0, -34], [x + t / 2, h, 34], s > 0 ? 'nx' : 'px');
  }
}

function goals(g: THREE.Group, b: MeshBucket, out: StandOut) {
  const net = mats().net;
  const plane = (w: number, h: number, cell = 0.14) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / cell, (uv.getY(i) * h) / cell);
    return geo;
  };
  for (const s of [-1, 1]) {
    const gx = s * PITCH.L / 2, back = gx + s * GOAL.depth;
    for (const z of [-GOAL.w / 2, GOAL.w / 2]) {
      const p = cyl(GOAL.post, GOAL.post, GOAL.h + GOAL.post, 'paintWhite', 0, 12);
      p.position.set(gx, 0, z);
      g.add(p);
      b.box([Math.min(gx, back), GOAL.h - 0.03, z - 0.03], [Math.max(gx, back), GOAL.h + 0.03, z + 0.03], { all: 'steel' });
      b.box([back - 0.03, 0, z - 0.03], [back + 0.03, GOAL.h, z + 0.03], { all: 'steel' });
      out.boxes.push([[Math.min(gx, back), 0, z - 0.06], [Math.max(gx, back), GOAL.h, z + 0.06]]);
    }
    const bar = cyl(GOAL.post, GOAL.post, GOAL.w + GOAL.post * 2, 'paintWhite', -GOAL.w / 2 - GOAL.post, 12);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(gx, GOAL.h, 0);
    g.add(bar);
    const backNet = new THREE.Mesh(plane(GOAL.w, GOAL.h), net);
    backNet.position.set(back, GOAL.h / 2, 0);
    backNet.rotation.y = Math.PI / 2;
    const roof = new THREE.Mesh(plane(GOAL.depth, GOAL.w), net);
    roof.position.set((gx + back) / 2, GOAL.h, 0);
    roof.rotation.x = -Math.PI / 2;
    g.add(backNet, roof);
    for (const z of [-GOAL.w / 2, GOAL.w / 2]) {
      const side = new THREE.Mesh(plane(GOAL.depth, GOAL.h), net);
      side.position.set((gx + back) / 2, GOAL.h / 2, z);
      g.add(side);
    }
    out.boxes.push([[Math.min(back, back + s * 0.1), 0, -GOAL.w / 2], [Math.max(back, back + s * 0.1), GOAL.h, GOAL.w / 2]]);
  }
}

function floodlight(g: THREE.Group, x: number, z: number, out: StandOut) {
  const b = new MeshBucket();
  const H = 34;
  b.box([x - 0.6, 0, z - 0.6], [x + 0.6, H, z + 0.6], { all: 'steel' });
  g.add(finish(b));
  out.boxes.push([[x - 0.6, 0, z - 0.6], [x + 0.6, H, z + 0.6]]);
  const hb = new MeshBucket();
  hb.box([-3.6, -1.8, -0.3], [3.6, 1.8, 0.3], { all: 'black' });
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) hb.box([-3.1 + i * 1.75, -1.4 + j * 1.25, 0.3], [-1.9 + i * 1.75, -0.5 + j * 1.25, 0.36], { all: 'glowWarm' });
  const head = finish(hb);
  head.position.set(x, H + 1.5, z);
  head.lookAt(0, -8, 0);
  g.add(head);
}

export function stadium(): THREE.Group {
  const b = new MeshBucket();
  const out: StandOut = { boxes: [], seats: [] };
  pitch(b);
  stand(b, 'z', -1, out, 'seatBlue', true, STAND.tunnel);
  stand(b, 'z', 1, out, 'seatBlue', true);
  stand(b, 'x', -1, out, 'seatRed', false);
  stand(b, 'x', 1, out, 'seatRed', false);
  boards(b, out);
  // Forecourt outside the players' tunnel and a paved walk west to the bridge plaza.
  const back = -(STAND.long + DEPTH + 0.5);
  b.box([-12, 0, back - 12], [12, 0.06, back], { all: 'sandstone' });
  b.box([-84, 0, back - 9], [-12, 0.06, back - 4], { all: 'sandstone' });
  const extra = new THREE.Group();
  goals(extra, b, out);
  const M = mats();
  const g = b.build((k) => M[k] ?? propMat(k));
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.name.startsWith('glow') || m.name.startsWith('grass') || m.name === 'line' || m.name === 'ads')) m.castShadow = false; });
  g.add(extra);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) floodlight(g, sx * 70, sz * 50, out);

  const crowd = new Crowd(out.seats);
  g.add(crowd.group);
  const board = new Scoreboard();
  for (const s of [-1, 1]) {
    const x = s * (STAND.end + DEPTH + 0.8);
    const frame = new MeshBucket();
    frame.box([x - 0.4, TOP + 4.8, -9.6], [x + 0.4, TOP + 12.4, 9.6], { all: 'black' });
    for (const z of [-7, 7]) frame.box([x - 0.3, 0, z - 0.3], [x + 0.3, TOP + 4.8, z + 0.3], { all: 'steel' });
    g.add(finish(frame));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(18, 7), board.material);
    screen.position.set(x - s * 0.42, TOP + 8.6, 0);
    screen.rotation.y = -s * Math.PI / 2;
    g.add(screen);
  }
  g.userData.crowd = crowd;
  g.userData.scoreboard = board;
  g.userData.colliders = out.boxes.map(([lo, hi]) => ({
    center: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2],
    half: [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2],
  }));
  return g;
}
