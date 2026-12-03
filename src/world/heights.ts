// Pure terrain + road height functions. Shared by the terrain mesh, physics, placement,
// water depth texture and tests — so the world is defined in exactly one place.
import { Noise2D, smoothstep, lerp } from './noise';
import { circuitCarve } from './circuit';

export const ISLAND_RADIUS = 150;
export const WATER_LEVEL = 0;
export const ATOLL = { x: -330, z: 250, r: 30 };
export const PLATEAU = { x: 0, z: -82, r: 30, slope: 26, height: 17 };
export const AIRFIELD = { x: -104, z: -4, hx: 22, hz: 60, height: 11 };
/** The runway strip: a long level spine along the west coast, merged with AIRFIELD (same height). */
export const AIRSTRIP = { x: -128, z: -8, hx: 14, hz: 128 };
export const BEACH_PLAZA = { x: 0, z: 108, r: 32, height: 1.9 };
/** Sports & Leisure Isle (stadium, kart track, aquatic center), reached by a bridge from the Marina. */
export const SPORTS = { x: 350, z: 25, hx: 130, hz: 115, height: 2.4 };
/**
 * Level building pads (world-axis rectangles: center, half extents, ground height). Buildings sit on
 * their highest footprint corner, so on a slope the low side floats; these terraces keep them flat.
 * tests/buildings.test.ts fails if any generated building stands on uneven ground.
 */
export const PADS = [
  { id: 'mansion', x: 0, z: -102, hw: 11, hd: 8, y: 17.6 },
  { id: 'pool', x: 22, z: -99.5, hw: 8, hd: 6.5, y: 17.6 },
  { id: 'boathouse', x: 121, z: 44, hw: 5.6, hd: 5.2, y: 1.45 },
  { id: 'tikibar', x: 118, z: 8, hw: 4.2, hd: 4.7, y: 2.55 },
  { id: 'seafood', x: 112, z: 54, hw: 3.5, hd: 4.3, y: 2.25 },
  { id: 'lighthouse', x: 96, z: -70, hw: 4.2, hd: 4.2, y: 1.3 },
  { id: 'resort', x: -46, z: 14, hw: 6.5, hd: 6.5, y: 5.0 },
  { id: 'atoll_club', x: -335, z: 245, hw: 7, hd: 7, y: 2.8 },
];
const PAD_BLEND = 6;

function applyPads(x: number, z: number, h: number): number {
  for (const p of PADS) {
    const dx = Math.abs(x - p.x) - p.hw, dz = Math.abs(z - p.z) - p.hd;
    if (dx > PAD_BLEND || dz > PAD_BLEND) continue;
    const d = Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0);
    h = lerp(h, p.y, smoothstep(PAD_BLEND, 0, d));
  }
  return h;
}

/** Signed distance to the Sports Isle's rounded rectangle (negative inside). */
export function sportsDist(x: number, z: number): number {
  const r = 30;
  const ax = Math.abs(x - SPORTS.x) - (SPORTS.hx - r), az = Math.abs(z - SPORTS.z) - (SPORTS.hz - r);
  return Math.hypot(Math.max(ax, 0), Math.max(az, 0)) + Math.min(Math.max(ax, az), 0) - r;
}

const noise = new Noise2D(20261127);

/** Signed distance to an axis-aligned box (negative inside). */
function boxSdf(x: number, z: number, b: { x: number; z: number; hx: number; hz: number }): number {
  const ax = Math.abs(x - b.x) - b.hx, az = Math.abs(z - b.z) - b.hz;
  return Math.hypot(Math.max(ax, 0), Math.max(az, 0)) + Math.min(Math.max(ax, az), 0);
}

/** Raw island shape before roads are carved in. */
export function baseHeight(x: number, z: number): number {
  const ang = Math.atan2(z, x);
  const wobble =
    1 + 0.11 * noise.noise(Math.cos(ang) * 1.3 + 7, Math.sin(ang) * 1.3 + 7) +
    0.05 * noise.noise(x * 0.018, z * 0.018);
  const d = Math.hypot(x, z) / (ISLAND_RADIUS * wobble);

  // Beach profile: interior ~3m, shoreline ~d=0.94, shelf then deep ocean.
  let h = lerp(-7, 3, smoothstep(1.35, 0.7, d));
  h -= smoothstep(1.3, 2.4, d) * 9;

  // Rolling hills inland.
  const inland = smoothstep(0.85, 0.45, d);
  h += inland * (noise.fbm(x * 0.011 + 3, z * 0.011 - 2, 4) * 7 + 1.5);

  // Cliffside plateau to the north (mansion zone).
  const dp = Math.hypot(x - PLATEAU.x, z - PLATEAU.z);
  const plateau = smoothstep(PLATEAU.r + PLATEAU.slope, PLATEAU.r, dp);
  h = lerp(h, PLATEAU.height + noise.noise(x * 0.05, z * 0.05) * 0.4, plateau);
  // Rugged sea cliffs on the north coast.
  const northCliff = smoothstep(-95, -135, z) * smoothstep(70, 20, Math.abs(x)) * smoothstep(1.02, 0.85, d);
  h += northCliff * (8 + noise.fbm(x * 0.06, z * 0.06, 3) * 4);

  // Flat airfield plateau to the west: terminal/apron block + the long runway strip (it runs out
  // past the coastline at both ends, like an island airport built on reclaimed land).
  const boxDist = Math.min(boxSdf(x, z, AIRFIELD), boxSdf(x, z, AIRSTRIP));
  h = lerp(h, AIRFIELD.height, smoothstep(14, 0, boxDist));

  // Starter beach plaza: gentle and flat.
  const db = Math.hypot(x - BEACH_PLAZA.x, z - BEACH_PLAZA.z);
  h = lerp(h, BEACH_PLAZA.height, smoothstep(BEACH_PLAZA.r, BEACH_PLAZA.r * 0.45, db) * 0.9);

  // Mini-atoll far out to sea.
  const da = Math.hypot(x - ATOLL.x, z - ATOLL.z);
  const atoll = lerp(-9, 1.6, smoothstep(ATOLL.r + 16, ATOLL.r * 0.55, da)) +
    smoothstep(ATOLL.r * 0.6, 0, da) * 1.8;
  h = Math.max(h, atoll);

  // Sports Isle: flat plateau with a sandy rim, falling to the seabed.
  const sd = sportsDist(x, z) + noise.noise(x * 0.03, z * 0.03) * 4;
  const sports = lerp(-9, SPORTS.height, smoothstep(28, -2, sd)) + smoothstep(0, -14, sd) * 0.4;
  h = Math.max(h, sports);
  // The street circuit (and its hillside climb) shapes the isle around the stadium.
  if (sd < 30) h = circuitCarve(x, z, h, SPORTS.height);
  return applyPads(x, z, h);
}

// ---------------------------------------------------------------- roads
/** Closed loop around the island (x, z) — Catmull-Rom control points. */
export const ROAD_POINTS: [number, number][] = [
  [0, 90], [48, 84], [88, 58], [104, 18], [100, -28], [74, -56],
  [36, -62], [0, -58], [-36, -62], [-62, -50], [-70, -20], [-70, 22],
  [-60, 62], [-36, 84],
];
export const ROAD_HALF_WIDTH = 4.2;
const ROAD_BLEND = 7;

export interface RoadSample { x: number; z: number; y: number; dirX: number; dirZ: number }

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function buildRoad(): RoadSample[] {
  const pts = ROAD_POINTS;
  const n = pts.length;
  const raw: { x: number; z: number }[] = [];
  const perSeg = 24;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg;
      raw.push({ x: catmull(p0[0], p1[0], p2[0], p3[0], t), z: catmull(p0[1], p1[1], p2[1], p3[1], t) });
    }
  }
  const hs = raw.map((p) => baseHeight(p.x, p.z));
  // Smooth the vertical profile so the road climbs gently.
  const W = 10;
  const smooth = hs.map((_, i) => {
    let s = 0;
    for (let k = -W; k <= W; k++) s += hs[(i + k + hs.length) % hs.length];
    return Math.max(1.3, s / (2 * W + 1) + 0.15);
  });
  return raw.map((p, i) => {
    const q = raw[(i + 1) % raw.length];
    const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    return { x: p.x, z: p.z, y: smooth[i], dirX: (q.x - p.x) / len, dirZ: (q.z - p.z) / len };
  });
}

export const ROAD: RoadSample[] = buildRoad();

// Spatial hash of road segments for fast nearest queries.
const CELL = 16;
const grid = new Map<string, number[]>();
for (let i = 0; i < ROAD.length; i++) {
  const a = ROAD[i], b = ROAD[(i + 1) % ROAD.length];
  const minX = Math.floor((Math.min(a.x, b.x) - ROAD_BLEND - ROAD_HALF_WIDTH) / CELL);
  const maxX = Math.floor((Math.max(a.x, b.x) + ROAD_BLEND + ROAD_HALF_WIDTH) / CELL);
  const minZ = Math.floor((Math.min(a.z, b.z) - ROAD_BLEND - ROAD_HALF_WIDTH) / CELL);
  const maxZ = Math.floor((Math.max(a.z, b.z) + ROAD_BLEND + ROAD_HALF_WIDTH) / CELL);
  for (let gx = minX; gx <= maxX; gx++) for (let gz = minZ; gz <= maxZ; gz++) {
    const key = gx + ',' + gz;
    const list = grid.get(key);
    if (list) list.push(i); else grid.set(key, [i]);
  }
}

/** Distance to the road centerline and the road height at the closest point. */
export function roadQuery(x: number, z: number): { dist: number; y: number; index: number } {
  const list = grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
  let best = Infinity, by = 0, bi = -1;
  if (list) for (const i of list) {
    const a = ROAD[i], b = ROAD[(i + 1) % ROAD.length];
    const abx = b.x - a.x, abz = b.z - a.z;
    const l2 = abx * abx + abz * abz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / l2));
    const px = a.x + abx * t, pz = a.z + abz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; by = lerp(a.y, b.y, t); bi = i; }
  }
  return { dist: best, y: by, index: bi };
}

// ---------------------------------------------------------------- bridge spur road
/** Straight spur from the loop road (south of the Marina) across the strait to the Sports Isle. */
export const SPUR_A: [number, number] = [100, -28];
export const SPUR_B: [number, number] = [274, -21];
/** Deck height over the water: high enough for the yacht to pass underneath. */
export const BRIDGE_DECK = 6.0;
/** Along-spur distances (m from SPUR_A) where the ramps meet the flat deck. */
export const SPUR_LEN = Math.hypot(SPUR_B[0] - SPUR_A[0], SPUR_B[1] - SPUR_A[1]);
export const DECK_FROM = 40, DECK_TO = 130;
const SPUR_DIR = [(SPUR_B[0] - SPUR_A[0]) / SPUR_LEN, (SPUR_B[1] - SPUR_A[1]) / SPUR_LEN] as const;
let spurStartY = 0, spurEndY = 0;

/** Spur centerline height at an along-distance t (m from SPUR_A). */
export function spurHeightAt(t: number): number {
  if (t <= DECK_FROM) return lerp(spurStartY, BRIDGE_DECK, smoothstep(7, DECK_FROM, t)); // flat where it meets the loop
  if (t >= DECK_TO) return lerp(BRIDGE_DECK, spurEndY, smoothstep(DECK_TO, SPUR_LEN, t));
  return BRIDGE_DECK;
}

function buildSpur(): RoadSample[] {
  spurStartY = roadQuery(SPUR_A[0], SPUR_A[1]).y;
  spurEndY = baseHeight(SPUR_B[0], SPUR_B[1]) + 0.1;
  const n = Math.round(SPUR_LEN / 2);
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * SPUR_LEN;
    return { x: SPUR_A[0] + SPUR_DIR[0] * t, z: SPUR_A[1] + SPUR_DIR[1] * t, y: spurHeightAt(t), dirX: SPUR_DIR[0], dirZ: SPUR_DIR[1] };
  });
}

export const SPUR: RoadSample[] = buildSpur();

/** Distance to the spur centerline, the along-distance and the road height there. */
export function spurQuery(x: number, z: number): { dist: number; t: number; y: number } {
  const dx = x - SPUR_A[0], dz = z - SPUR_A[1];
  const along = dx * SPUR_DIR[0] + dz * SPUR_DIR[1];
  const t = Math.max(0, Math.min(SPUR_LEN, along));
  const side = Math.abs(-dx * SPUR_DIR[1] + dz * SPUR_DIR[0]);
  const dist = along === t ? side : Math.hypot(side, along - t);
  return { dist, t, y: spurHeightAt(t) };
}

// ---------------------------------------------------------------- airport access road
/** Straight road from the loop road (north-west) climbing diagonally up to the elevated airfield. */
export const AIRPORT_ROAD_A: [number, number] = [-51, 74];
export const AIRPORT_ROAD_B: [number, number] = [-112, 52];
const AR_LEN = Math.hypot(AIRPORT_ROAD_B[0] - AIRPORT_ROAD_A[0], AIRPORT_ROAD_B[1] - AIRPORT_ROAD_A[1]);
const AR_DIR = [(AIRPORT_ROAD_B[0] - AIRPORT_ROAD_A[0]) / AR_LEN, (AIRPORT_ROAD_B[1] - AIRPORT_ROAD_A[1]) / AR_LEN] as const;
let arY0 = 0;

/** Access-road centreline height at along-distance t: flat at the junction, then a steady climb. */
export function airportRoadHeightAt(t: number): number {
  const u = Math.max(0, Math.min(1, (t - 4) / (AR_LEN - 6)));
  return lerp(arY0, AIRFIELD.height + 0.08, u);
}

/** Distance to the access road, along-distance and road height there. */
export function airportRoadQuery(x: number, z: number): { dist: number; t: number; y: number } {
  const dx = x - AIRPORT_ROAD_A[0], dz = z - AIRPORT_ROAD_A[1];
  const along = dx * AR_DIR[0] + dz * AR_DIR[1];
  const t = Math.max(0, Math.min(AR_LEN, along));
  const side = Math.abs(-dx * AR_DIR[1] + dz * AR_DIR[0]);
  return { dist: along === t ? side : Math.hypot(side, along - t), t, y: airportRoadHeightAt(t) };
}

export const AIRPORT_ROAD: RoadSample[] = (() => {
  arY0 = roadQuery(AIRPORT_ROAD_A[0], AIRPORT_ROAD_A[1]).y;
  const n = Math.round(AR_LEN / 2);
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * AR_LEN;
    return { x: AIRPORT_ROAD_A[0] + AR_DIR[0] * t, z: AIRPORT_ROAD_A[1] + AR_DIR[1] * t, y: airportRoadHeightAt(t), dirX: AR_DIR[0], dirZ: AR_DIR[1] };
  });
})();
export const AIRPORT_ROAD_LEN = AR_LEN;

/** Final ground height including carved roads (and the bridge's raised embankments on land). */
export function terrainHeight(x: number, z: number): number {
  let h = baseHeight(x, z);
  const r = roadQuery(x, z);
  let onLoop = 0;
  if (r.index >= 0) {
    onLoop = smoothstep(ROAD_HALF_WIDTH + ROAD_BLEND, ROAD_HALF_WIDTH + 0.5, r.dist);
    h = lerp(h, r.y - 0.08, onLoop);
  }
  // Airport access road: cut and fill along its whole length (the loop road wins where they meet).
  if (x > -125 && x < -40 && z > 38 && z < 90) {
    const a = airportRoadQuery(x, z);
    const w = smoothstep(ROAD_HALF_WIDTH + 8, ROAD_HALF_WIDTH + 0.5, a.dist) * (1 - onLoop);
    if (w > 0) h = lerp(h, a.y - 0.08, w);
    // Right under the access road (but not on the loop road itself) the ground always carries it.
    if (a.dist < ROAD_HALF_WIDTH + 0.6 && (r.index < 0 || r.dist > ROAD_HALF_WIDTH + 0.6)) h = a.y - 0.08;
  }
  // Bridge embankments: only near the spur and only where there is land (the span itself is a deck).
  if (x > SPUR_A[0] - 16 && x < SPUR_B[0] + 16 && Math.abs(z - (SPUR_A[1] + SPUR_B[1]) / 2) < 24 && h > -0.6) {
    const s = spurQuery(x, z);
    const w = smoothstep(ROAD_HALF_WIDTH + 9, ROAD_HALF_WIDTH + 0.5, s.dist) * (1 - onLoop); // the loop road wins
    if (w > 0) h = Math.max(h, lerp(h, s.y - 0.08, w));
  }
  return h;
}

/** Water depth at a point (positive = underwater). */
export const waterDepth = (x: number, z: number) => WATER_LEVEL - baseHeight(x, z);
