// Data format for generated, enterable buildings + pure validation (unit-tested).
// Local frame: footprint x in [-w/2, w/2], z in [-d/2, d/2]; FRONT faces +z; y = 0 at floor of level 0.

export type StyleId = 'beach' | 'bamboo' | 'modern' | 'colonial' | 'industrial' | 'tiki';
export type RoofKind = 'hip' | 'gable' | 'flat' | 'cone' | 'none';
export type RoomKind =
  | 'living' | 'bedroom' | 'kitchen' | 'bath' | 'bar' | 'shop' | 'office' | 'vault' | 'games' | 'library'
  | 'cinema' | 'lobby' | 'workshop' | 'storage' | 'hall' | 'lookout' | 'checkin' | 'gate';

export interface Opening {
  /** Distance along the wall (from its start) to the opening center, meters. */
  at: number;
  width: number;
  kind: 'door' | 'window' | 'arch';
  /** Window sill height (default 0.9). */
  sill?: number;
  /** Top of opening (default door 2.2, window 2.1). */
  top?: number;
}

/** Wall segment (centerline a->b). Exterior walls are generated from `sides`; partitions listed here. */
export interface Wall { a: [number, number]; b: [number, number]; openings?: Opening[] }

export interface Room { name: string; kind: RoomKind; rect: [number, number, number, number] }

export interface Level {
  height: number;
  /** Openings on the 4 exterior sides. front = +z (runs -x..+x), back = -z, left = -x, right = +x. */
  sides: { front?: Opening[]; back?: Opening[]; left?: Opening[]; right?: Opening[] };
  partitions?: Wall[];
  rooms: Room[];
}

export interface Stair {
  /** Bottom step center position on the lower level and the climbing direction. */
  x: number; z: number; dir: 'x+' | 'x-' | 'z+' | 'z-'; width: number; fromLevel: number;
}

export interface BuildingSpec {
  style: StyleId;
  w: number;
  d: number;
  /** Raised foundation height (players step up, max ~0.5). */
  plinth: number;
  levels: Level[];
  roof: { kind: RoofKind; pitch?: number; overhang?: number; /** Air-traffic-control cab on a flat roof. */ atc?: boolean };
  stairs?: Stair[];
  /** Covered porch in front of the door. */
  porch?: { depth: number };
  /** Exterior wall tint (multiplies the texture), for pastel beach huts. */
  tint?: number;
}

export const WALL_T = 0.22;
export const STEP_RISE = 0.18;
export const STEP_RUN = 0.3;

/** Side length + start/end points of an exterior side, in the order openings are measured. */
export function sideLine(spec: BuildingSpec, side: keyof Level['sides']): { a: [number, number]; b: [number, number]; len: number } {
  const hw = spec.w / 2, hd = spec.d / 2;
  switch (side) {
    case 'front': return { a: [-hw, hd], b: [hw, hd], len: spec.w };
    case 'back': return { a: [hw, -hd], b: [-hw, -hd], len: spec.w };
    case 'left': return { a: [-hw, -hd], b: [-hw, hd], len: spec.d };
    case 'right': return { a: [hw, hd], b: [hw, -hd], len: spec.d };
  }
}

export function stairRun(spec: BuildingSpec, s: Stair): number {
  return Math.ceil(spec.levels[s.fromLevel].height / STEP_RISE) * STEP_RUN;
}

/** Returns a list of problems (empty = valid). */
export function validateSpec(spec: BuildingSpec): string[] {
  const errs: string[] = [];
  if (spec.w < 2 || spec.d < 2) errs.push('footprint too small');
  if (spec.plinth < 0 || spec.plinth > 0.55) errs.push('plinth must be 0..0.55 (character step height)');
  if (!spec.levels.length) errs.push('no levels');
  const checkOpenings = (label: string, len: number, ops: Opening[] = []) => {
    const sorted = [...ops].sort((a, b) => a.at - b.at);
    sorted.forEach((o, i) => {
      if (o.at - o.width / 2 < WALL_T || o.at + o.width / 2 > len - WALL_T) errs.push(`${label}: opening at ${o.at} exceeds wall`);
      const nx = sorted[i + 1];
      if (nx && o.at + o.width / 2 + 0.2 > nx.at - nx.width / 2) errs.push(`${label}: openings at ${o.at} and ${nx.at} overlap`);
    });
  };
  spec.levels.forEach((lv, li) => {
    if (lv.height < 2.4) errs.push(`level ${li} too low for a person`);
    for (const side of ['front', 'back', 'left', 'right'] as const) checkOpenings(`L${li} ${side}`, sideLine(spec, side).len, lv.sides[side]);
    lv.partitions?.forEach((p, pi) => checkOpenings(`L${li} partition ${pi}`, Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]), p.openings));
    for (const r of lv.rooms) {
      const [x0, z0, x1, z1] = r.rect;
      if (x0 >= x1 || z0 >= z1) errs.push(`room ${r.name} has empty rect`);
      if (x0 < -spec.w / 2 - 1e-6 || x1 > spec.w / 2 + 1e-6 || z0 < -spec.d / 2 - 1e-6 || z1 > spec.d / 2 + 1e-6) errs.push(`room ${r.name} outside footprint`);
    }
  });
  const hasEntrance = (spec.levels[0]?.sides.front ?? []).some((o) => o.kind !== 'window') ||
    (['back', 'left', 'right'] as const).some((s) => (spec.levels[0]?.sides[s] ?? []).some((o) => o.kind !== 'window'));
  if (!hasEntrance) errs.push('no entrance on level 0');
  spec.stairs?.forEach((s, i) => {
    if (s.fromLevel >= spec.levels.length - 1) errs.push(`stair ${i} leads nowhere`);
    const run = stairRun(spec, s);
    const end = { 'x+': [s.x + run, s.z], 'x-': [s.x - run, s.z], 'z+': [s.x, s.z + run], 'z-': [s.x, s.z - run] }[s.dir];
    const inside = (x: number, z: number) => Math.abs(x) <= spec.w / 2 - WALL_T / 2 + 1e-6 && Math.abs(z) <= spec.d / 2 - WALL_T / 2 + 1e-6;
    if (!inside(s.x, s.z) || !inside(end[0], end[1])) errs.push(`stair ${i} leaves the footprint`);
  });
  return errs;
}
