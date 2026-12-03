import { describe, it, expect } from 'vitest';
import { validateSpec, type BuildingSpec } from '../src/world/buildings/BuildingSpec';
import * as A from '../src/world/buildings/archetypes';
import { LAYOUT } from '../src/world/layout';
import { BUTTONS } from '../src/tycoon/progression';
import { specFor } from '../src/world/Island';
import { terrainHeight } from '../src/world/heights';

const ALL: [string, BuildingSpec][] = [
  ['beachHut', A.beachHut()], ['bambooShack', A.bambooShack()], ['bank', A.bank()], ['pavilion', A.pavilion()],
  ['beachClub', A.pavilion(12, 12)], ['seafoodShack', A.seafoodShack()], ['boathouse', A.boathouse()],
  ['villa0', A.villa(0)], ['villa1', A.villa(1)], ['mansion', A.mansion()], ['hangar', A.hangar()],
  ['controlTower', A.tower(5, 7, 7)], ['skyResort', A.tower(5, 11, 11)],
];

/** Is world point (px, pz) inside the rotated footprint of a layout item (+ margin)? */
function insideFootprint(item: (typeof LAYOUT)[number], spec: BuildingSpec, px: number, pz: number, margin: number) {
  const c = Math.cos(-(item.rot ?? 0)), s = Math.sin(-(item.rot ?? 0));
  const dx = px - item.x, dz = pz - item.z;
  const lx = dx * c + dz * s, lz = -dx * s + dz * c;
  const front = spec.d / 2 + (spec.porch?.depth ?? 0) + (spec.plinth > 0.12 ? 1.2 : 0);
  return Math.abs(lx) < spec.w / 2 + margin && lz > -spec.d / 2 - margin && lz < front + margin;
}

describe('building specs', () => {
  it.each(ALL)('%s is valid', (_name, spec) => {
    expect(validateSpec(spec)).toEqual([]);
  });

  it('validation catches broken specs', () => {
    const bad = A.beachHut();
    bad.levels[0].sides.front = [{ at: 0.1, width: 2, kind: 'door' }];
    bad.plinth = 2;
    const errs = validateSpec(bad);
    expect(errs.some((e) => e.includes('exceeds wall'))).toBe(true);
    expect(errs.some((e) => e.includes('plinth'))).toBe(true);
  });

  it('every enterable building has rooms for furnishing', () => {
    for (const [name, spec] of ALL) expect(spec.levels.every((l) => l.rooms.length > 0), name).toBe(true);
  });
});

describe('building placement', () => {
  const placed = LAYOUT.map((item) => ({ item, spec: specFor(item) })).filter((p) => p.spec) as { item: (typeof LAYOUT)[number]; spec: BuildingSpec }[];

  it('generated buildings exist for the main enterable types', () => {
    expect(placed.length).toBeGreaterThanOrEqual(14);
  });

  it('no purchase pad sits inside or in front of a building', () => {
    for (const b of BUTTONS) for (const p of placed) {
      expect(insideFootprint(p.item, p.spec, b.pad[0], b.pad[1], 1.0), `pad ${b.id} inside ${p.item.id}`).toBe(false);
    }
  });

  it('every building stands on level ground (its foundation covers any slope, nothing floats)', () => {
    for (const { item, spec } of placed) {
      const c = Math.cos(item.rot ?? 0), sn = Math.sin(item.rot ?? 0);
      const depth = spec.d + (spec.porch?.depth ?? 0) * 2;
      const hs: number[] = [];
      for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
        const x = (i / 6 - 0.5) * spec.w, z = (j / 6 - 0.5) * depth;
        hs.push(terrainHeight(item.x + x * c + z * sn, item.z - x * sn + z * c));
      }
      const spread = Math.max(...hs) - Math.min(...hs);
      expect(spread, `${item.id} ground varies ${spread.toFixed(2)} m (foundation ${(spec.plinth + 0.6).toFixed(2)} m)`).toBeLessThan(spec.plinth + 0.5);
    }
  });

  it('the infinity pool sits on a level terrace', () => {
    const pool = LAYOUT.find((l) => l.id === 'pool')!;
    const hs: number[] = [];
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) hs.push(terrainHeight(pool.x - 7 + (14 * i) / 6, pool.z - 4 + (11 * j) / 6));
    expect(Math.max(...hs) - Math.min(...hs)).toBeLessThan(0.4);
  });

  it('buildings do not swallow other layout objects', () => {
    for (const p of placed) for (const other of LAYOUT) {
      if (other === p.item || other.y === 0) continue; // water objects (pier, dock, buoys) are exempt
      expect(insideFootprint(p.item, p.spec, other.x, other.z, 0.5), `${other.id} inside ${p.item.id}`).toBe(false);
    }
  });
});
