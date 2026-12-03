import { describe, it, expect } from 'vitest';
import { parseDecor, DEFAULT_DECOR, DECOR_GROUPS, WALLS, FLOORS, swatch, floorOf } from '../src/world/buildings/decor';
import { parseSave, SaveSystem } from '../src/save/SaveSystem';
import { isPortalSpec, exteriorDoors, doorSeals } from '../src/world/buildings/instances';
import * as A from '../src/world/buildings/archetypes';

describe('mansion decor', () => {
  it('keeps valid choices and replaces unknown or hostile values with defaults', () => {
    expect(parseDecor({ walls: 'sage', floor: 'walnut', exterior: 'coral', roof: 'slate', lights: 'party' }))
      .toEqual({ walls: 'sage', floor: 'walnut', exterior: 'coral', roof: 'slate', lights: 'party' });
    expect(parseDecor({ walls: '<script>', floor: 7, roof: null })).toEqual(DEFAULT_DECOR);
    expect(parseDecor(undefined)).toEqual(DEFAULT_DECOR);
  });

  it('every option group has unique ids and the defaults exist', () => {
    for (const g of DECOR_GROUPS) {
      const ids = g.options.map((o) => o.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain(DEFAULT_DECOR[g.key]);
    }
    expect(swatch(WALLS, 'nope')).toBe(WALLS[0].color);
    expect(floorOf('nope')).toBe(FLOORS[0]);
  });

  it('older saves without decor load with the default design', () => {
    const s = new SaveSystem({ getItem: () => JSON.stringify({ v: 1, money: 5 }), setItem() {}, removeItem() {} });
    expect(s.load()!.decor).toEqual(DEFAULT_DECOR);
    expect(parseSave(JSON.stringify({ v: 1, decor: { floor: 'oak' } }))!.decor.floor).toBe('oak');
  });
});

describe('instanced interiors', () => {
  it('enclosed buildings get instances; open pavilions and the hangar stay in the world', () => {
    expect(isPortalSpec(A.mansion())).toBe(true);
    expect(isPortalSpec(A.bank())).toBe(true);
    expect(isPortalSpec(A.terminal())).toBe(true);
    expect(isPortalSpec(A.pavilion())).toBe(false);
    expect(isPortalSpec(A.hangar())).toBe(false);
  });

  it('exterior doors sit on the outer walls with outward normals, and every one is sealed', () => {
    const spec = A.bank();
    const doors = exteriorDoors(spec);
    expect(doors.length).toBe(1);
    const [d] = doors;
    expect(d.nz).toBe(1); // front door
    expect(d.z).toBeCloseTo(spec.d / 2 - 0.11, 2);
    expect(d.x).toBeCloseTo(0, 5);
    const [seal] = doorSeals(doors);
    expect(seal.half[0]).toBeGreaterThan(d.width / 2);
    for (const s of [A.mansion(), A.terminal(), A.villa(0)]) expect(doorSeals(exteriorDoors(s)).length).toBe(exteriorDoors(s).length);
  });
});
