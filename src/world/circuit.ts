// The Sundown street circuit on the Sports Isle (pure: no three/DOM). A twisty harbour-side street
// track wrapped around the stadium, in the spirit of the great principality street races:
// 1. harbour-front start straight and a tight first corner;
// 2. climb up the east hillside, sweep across the top, kink through the "casino square";
// 3. drop through switchbacks with a tight hairpin and a second hairpin onto the seafront;
// 4. a long tunnel under the seafront hotel, the harbour chicane, the bridge-road junction;
// 5. swimming-pool S-bends and a tight final corner back onto the straight.
// The terrain follows the track (heights.ts calls circuitCarve), so the climb is a real hillside.

export interface CircuitSample { x: number; z: number; /** height above the isle */ h: number; dirX: number; dirZ: number; /** distance along the lap (m) */ s: number }

export const CIRCUIT_HALF = 5;
/** Control points (x, z, height above the isle), in driving order. */
const CONTROL: [number, number, number][] = [
  [300, 109, 0], [340, 109, 0], [380, 109, 0], [420, 109, 0], [442, 111, 0], [456, 103, 0.2],
  [461, 82, 1.2], [462, 50, 3.5], [460, 18, 5.5], [459, -12, 6.3], [450, -31, 6.5], [433, -38, 6.4],
  [410, -37, 6.0], [385, -38, 5.2], [362, -37, 4.2], [348, -38, 3.6], [339, -44, 3.3], [338, -53, 3.0], [345, -58, 2.7], [360, -59, 2.4],
  [385, -59, 2.0], [408, -60, 1.6], [424, -63, 1.2], [431, -70, 0.9], [425, -77, 0.6], [408, -78, 0.3],
  [380, -78, 0], [350, -79, 0], [320, -79, 0], [298, -77, 0], [285, -71, 0.1],
  // Harbour chicane, then the bridge road joins the circuit (it's flat by here).
  [279, -61, 0.2], [284, -51, 0.3], [279, -40, 0.4], [277, -21, 0.5], [278, 5, 0.3],
  // Swimming-pool S-bends (the pool is just outside, to the west), then the last corner.
  [276, 30, 0], [282, 45, 0], [276, 60, 0], [271, 75, 0], [272, 92, 0], [276, 105, 0], [285, 112, 0], [296, 110, 0],
];

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export const CIRCUIT: CircuitSample[] = (() => {
  const pts: { x: number; z: number; h: number }[] = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [CONTROL[(i - 1 + n) % n], CONTROL[i], CONTROL[(i + 1) % n], CONTROL[(i + 2) % n]];
    const steps = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      pts.push({ x: catmull(a[0], b[0], c[0], d[0], t), z: catmull(a[1], b[1], c[1], d[1], t), h: catmull(a[2], b[2], c[2], d[2], t) });
    }
  }
  let s = 0;
  return pts.map((p, i) => {
    const nx = pts[(i + 1) % pts.length], pv = pts[(i - 1 + pts.length) % pts.length];
    const dx = nx.x - pv.x, dz = nx.z - pv.z, l = Math.hypot(dx, dz) || 1;
    if (i > 0) s += Math.hypot(p.x - pv.x, p.z - pv.z);
    return { x: p.x, z: p.z, h: Math.max(0, p.h), dirX: dx / l, dirZ: dz / l, s };
  });
})();

export const CIRCUIT_LENGTH = CIRCUIT[CIRCUIT.length - 1].s + Math.hypot(CIRCUIT[0].x - CIRCUIT[CIRCUIT.length - 1].x, CIRCUIT[0].z - CIRCUIT[CIRCUIT.length - 1].z);

// Spatial grid of samples (cells of CELL m, each listing samples within REACH of it).
const CELL = 12, REACH = CIRCUIT_HALF + 10;
const minX = Math.min(...CIRCUIT.map((p) => p.x)) - REACH, minZ = Math.min(...CIRCUIT.map((p) => p.z)) - REACH;
const maxX = Math.max(...CIRCUIT.map((p) => p.x)) + REACH, maxZ = Math.max(...CIRCUIT.map((p) => p.z)) + REACH;
const GW = Math.ceil((maxX - minX) / CELL), GH = Math.ceil((maxZ - minZ) / CELL);
const GRID: number[][] = Array.from({ length: GW * GH }, () => []);
CIRCUIT.forEach((p, i) => {
  const r = REACH + CELL;
  for (let gx = Math.floor((p.x - r - minX) / CELL); gx <= Math.floor((p.x + r - minX) / CELL); gx++)
    for (let gz = Math.floor((p.z - r - minZ) / CELL); gz <= Math.floor((p.z + r - minZ) / CELL); gz++)
      if (gx >= 0 && gz >= 0 && gx < GW && gz < GH) GRID[gz * GW + gx].push(i);
});

function cell(x: number, z: number): number[] | null {
  if (x < minX || z < minZ || x >= maxX || z >= maxZ) return null;
  return GRID[Math.floor((z - minZ) / CELL) * GW + Math.floor((x - minX) / CELL)];
}

/** Distance from (x, z) to the segment from sample i to the next, and the height there. */
function segDist(i: number, x: number, z: number): { d: number; h: number; t: number } {
  const a = CIRCUIT[i], b = CIRCUIT[(i + 1) % CIRCUIT.length];
  const ex = b.x - a.x, ez = b.z - a.z, L2 = ex * ex + ez * ez || 1;
  const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / L2));
  return { d: Math.hypot(x - (a.x + ex * t), z - (a.z + ez * t)), h: a.h + (b.h - a.h) * t, t };
}

/** Nearest point on the circuit within reach: distance from the centreline, track height, sample index. */
export function circuitQuery(x: number, z: number): { dist: number; h: number; i: number } | null {
  const list = cell(x, z);
  if (!list || !list.length) return null;
  let best: { dist: number; h: number; i: number } | null = null;
  for (const i of list) {
    const q = segDist(i, x, z);
    if (!best || q.d < best.dist) best = { dist: q.d, h: q.h, i };
  }
  return best && best.dist < REACH ? best : null;
}

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Terrain under and around the circuit: exactly the track height across the road (plus a kerb
 * margin), and embankments that blend back into the isle where the track climbs. The raise is a max
 * over nearby samples, so parallel switchbacks at different heights blend without seams.
 */
export function circuitCarve(x: number, z: number, h: number, base: number): number {
  const list = cell(x, z);
  if (!list || !list.length) return h;
  let near = Infinity, nearH = 0, raise = -Infinity;
  for (const i of list) {
    const q = segDist(i, x, z);
    if (q.d < near) { near = q.d; nearH = q.h; }
    const w = smooth(CIRCUIT_HALF + 9, CIRCUIT_HALF + 1.5, q.d);
    if (w > 0) raise = Math.max(raise, q.h * w + (h - base) * (1 - w));
  }
  if (near < CIRCUIT_HALF + 1.5) return base + nearH;
  return raise === -Infinity ? h : Math.max(h, base + raise);
}

/** Sample index of the start/finish line (on the harbour straight). */
export const START_INDEX = CIRCUIT.reduce((b, p, i) => (Math.abs(p.x - 330) + Math.abs(p.z - 109) < Math.abs(CIRCUIT[b].x - 330) + Math.abs(CIRCUIT[b].z - 109) ? i : b), 0);
/** Tunnel section (sample indices along the seafront, under the hotel). */
export const TUNNEL = (() => {
  const idx = CIRCUIT.map((p, i) => ({ p, i })).filter(({ p }) => p.z < -74 && p.x > 288 && p.x < 400).map(({ i }) => i);
  return { from: Math.min(...idx), to: Math.max(...idx) };
})();
