// BuildingSpecs for every enterable building type, sized to fit the existing island layout.
// Front (+z) is the entrance side; layout rotations turn it to face roads/sea.
import type { BuildingSpec, Opening } from './BuildingSpec';

const door = (at: number, width = 1.1): Opening => ({ at, width, kind: 'door' });
const win = (at: number, width = 1.2, sill = 0.9, top = 2.1): Opening => ({ at, width, kind: 'window', sill, top });
const arch = (at: number, width: number, top = 2.6): Opening => ({ at, width, kind: 'arch', top });
/** Evenly spaced windows along a wall of length `len`, skipping a central door gap if given. */
function windows(len: number, n: number, width = 1.2, skipCenter = 0, sill = 0.9, top = 2.1): Opening[] {
  const out: Opening[] = [];
  for (let i = 0; i < n; i++) {
    const at = (len / (n + 1)) * (i + 1);
    if (skipCenter && Math.abs(at - len / 2) < skipCenter / 2 + width / 2 + 0.25) continue;
    out.push(win(at, width, sill, top));
  }
  return out;
}

export const HUT_TINTS = [0xffd9c9, 0xcdeee8, 0xfff0bf];

export function beachHut(tint = HUT_TINTS[0]): BuildingSpec {
  const w = 4.4, d = 4;
  return {
    style: 'beach', w, d, plinth: 0.3, tint,
    levels: [{ height: 2.9, sides: { front: [door(w / 2, 1)], left: [win(d / 2, 1)], right: [win(d / 2, 1)], back: [win(w / 2, 1.4)] },
      rooms: [{ name: 'Hut', kind: 'bedroom', rect: [-w / 2, -d / 2, w / 2, d / 2] }] }],
    roof: { kind: 'hip', pitch: 0.55, overhang: 0.55 },
    porch: { depth: 1.6 },
  };
}

export function bambooShack(): BuildingSpec {
  const w = 5.4, d = 4.6;
  return {
    style: 'bamboo', w, d, plinth: 0.45,
    levels: [{ height: 2.9, sides: { front: [door(w / 2, 1.1)], left: [win(d / 2, 1.2)], right: [win(d / 2, 1.2)] },
      rooms: [{ name: 'Shack', kind: 'living', rect: [-w / 2, -d / 2, w / 2, d / 2] }] }],
    roof: { kind: 'hip', pitch: 0.9, overhang: 0.8 },
  };
}

export function bank(): BuildingSpec {
  const w = 8, d = 7;
  return {
    style: 'colonial', w, d, plinth: 0.35,
    levels: [{
      height: 3.6,
      sides: { front: [win(1.7, 1.4, 0.9, 2.6), door(w / 2, 1.4), win(w - 1.7, 1.4, 0.9, 2.6)], left: windows(d, 2, 1.1, 0, 1, 2.6), right: windows(d, 2, 1.1, 0, 1, 2.6) },
      partitions: [{ a: [-w / 2, -1], b: [w / 2, -1], openings: [door(w / 2, 1.2)] }],
      rooms: [
        { name: 'Teller Hall', kind: 'office', rect: [-w / 2, -1, w / 2, d / 2] },
        { name: 'Vault', kind: 'vault', rect: [-w / 2, -d / 2, w / 2, -1] },
      ],
    }],
    roof: { kind: 'hip', pitch: 0.45, overhang: 0.6 },
  };
}

/** Open-sided thatched pavilion (tiki bar / beach club): corner posts, back wall for the bar shelves. */
export function pavilion(w = 7.4, d = 6.4): BuildingSpec {
  return {
    style: 'tiki', w, d, plinth: 0.25,
    levels: [{
      height: 3.0,
      sides: { front: [arch(w / 2, w - 1.0, 2.7)], left: [arch(d / 2, d - 1.0, 2.7)], right: [arch(d / 2, d - 1.0, 2.7)] },
      rooms: [{ name: 'Bar', kind: 'bar', rect: [-w / 2, -d / 2, w / 2, d / 2] }],
    }],
    roof: { kind: 'hip', pitch: 0.8, overhang: 0.9 },
  };
}

export function seafoodShack(): BuildingSpec {
  const w = 6.6, d = 5;
  return {
    style: 'beach', w, d, plinth: 0.25, tint: 0xcfe7f7,
    levels: [{
      height: 3.0,
      sides: { front: [win(w / 2, 3.2, 1.05, 2.2)], right: [door(d / 2, 1.1)], left: [win(d / 2, 1.2)] },
      rooms: [{ name: 'Fish Market', kind: 'shop', rect: [-w / 2, -d / 2, w / 2, d / 2] }],
    }],
    roof: { kind: 'hip', pitch: 0.5, overhang: 0.7 },
  };
}

export function boathouse(): BuildingSpec {
  const w = 8.4, d = 9.2;
  return {
    style: 'colonial', w, d, plinth: 0.2, tint: 0xd8efe9,
    levels: [{
      height: 4.2,
      sides: { front: [arch(w / 2, 4.2, 3.4)], left: windows(d, 2, 1.4, 0, 1.2, 2.6), right: windows(d, 2, 1.4, 0, 1.2, 2.6), back: [door(w / 2, 1.1)] },
      rooms: [{ name: 'Dive Shop', kind: 'workshop', rect: [-w / 2, -d / 2, w / 2, d / 2] }],
    }],
    roof: { kind: 'gable', pitch: 0.55, overhang: 0.5 },
  };
}

/** Two-storey modern villa: open living/kitchen below, bedroom + bath above, glass front. */
export function villa(variant = 0): BuildingSpec {
  const w = 11, d = 9;
  return {
    style: 'modern', w, d, plinth: 0.3,
    levels: [
      {
        height: 3.3,
        sides: { front: [win(2.2, 3.2, 0.15, 2.8), door(w / 2 + 0.4, 1.4), win(w - 2.2, 3.2, 0.15, 2.8)], back: windows(w, 3, 1.4), left: [win(d / 2 + 1.5, 1.4)], right: windows(d, 2, 1.4) },
        partitions: [{ a: [1.5, -d / 2], b: [1.5, -0.5], openings: [door(2, 1.2)] }],
        rooms: [
          { name: 'Living Room', kind: 'living', rect: [-w / 2, -0.5, w / 2, d / 2] },
          { name: 'Kitchen', kind: 'kitchen', rect: [1.5, -d / 2, w / 2, -0.5] },
          { name: 'Den', kind: 'games', rect: [-w / 2 + 1.6, -d / 2, 1.5, -0.5] },
        ],
      },
      {
        height: 3.1,
        sides: { front: windows(w, 3, 1.8, 0, 0.5, 2.5), back: windows(w, 2, 1.4), left: [win(d / 2 + 2, 1.2)], right: windows(d, 2, 1.2) },
        partitions: [{ a: [2.5, -d / 2], b: [2.5, d / 2], openings: [door(variant ? 6.5 : 6, 1)] }],
        rooms: [
          { name: 'Master Bedroom', kind: 'bedroom', rect: [-w / 2 + 1.6, -d / 2, 2.5, d / 2] },
          { name: 'Bathroom', kind: 'bath', rect: [2.5, -d / 2, w / 2, d / 2] },
        ],
      },
    ],
    stairs: [{ x: -w / 2 + 0.85, z: -d / 2 + 0.5, dir: 'z+', width: 1.1, fromLevel: 0 }],
    roof: { kind: 'flat' },
  };
}

/** Three-storey mansion: grand hall + games room + kitchen / library + cinema / bedrooms. */
export function mansion(): BuildingSpec {
  const w = 20, d = 14;
  const sideWins = windows(d, 3, 1.4);
  return {
    style: 'modern', w, d, plinth: 0.45,
    levels: [
      {
        height: 3.8,
        sides: { front: [...windows(w, 4, 2.2, 3, 0.3, 3.1), door(w / 2, 2.0)], back: windows(w, 5, 1.6), left: sideWins, right: sideWins },
        partitions: [
          { a: [-3, -d / 2], b: [-3, 1], openings: [door(4.5, 1.6)] },
          { a: [4, -d / 2], b: [4, 1], openings: [door(4.5, 1.4)] },
        ],
        rooms: [
          { name: 'Grand Hall', kind: 'hall', rect: [-w / 2, 1, w / 2, d / 2] },
          { name: 'Games Room', kind: 'games', rect: [-w / 2 + 1.6, -d / 2, -3, 1] },
          { name: 'Lounge', kind: 'living', rect: [-3, -d / 2, 4, 1] },
          { name: 'Kitchen', kind: 'kitchen', rect: [4, -d / 2, w / 2, 1] },
        ],
      },
      {
        height: 3.4,
        sides: { front: windows(w, 5, 2.2, 0, 0.5, 2.8), back: windows(w, 5, 1.6), left: sideWins, right: sideWins },
        partitions: [{ a: [2, -d / 2], b: [2, d / 2], openings: [door(10, 1.4)] }],
        rooms: [
          { name: 'Library', kind: 'library', rect: [-w / 2 + 1.6, -d / 2, 2, d / 2] },
          { name: 'Cinema', kind: 'cinema', rect: [2, -d / 2, w / 2, d / 2] },
        ],
      },
      {
        height: 3.2,
        sides: { front: windows(w, 5, 1.8, 0, 0.6, 2.6), back: windows(w, 5, 1.6), left: sideWins, right: sideWins },
        partitions: [{ a: [1, -d / 2], b: [1, d / 2], openings: [door(10, 1.2)] }],
        rooms: [
          { name: 'Master Suite', kind: 'bedroom', rect: [-w / 2 + 1.6, -d / 2, 1, d / 2] },
          { name: 'Guest Room', kind: 'bedroom', rect: [1, -d / 2, w / 2, d / 2] },
        ],
      },
    ],
    stairs: [
      { x: -w / 2 + 0.85, z: -d / 2 + 0.6, dir: 'z+', width: 1.3, fromLevel: 0 },
      { x: -w / 2 + 0.85, z: d / 2 - 0.6, dir: 'z-', width: 1.3, fromLevel: 1 },
    ],
    roof: { kind: 'flat' },
  };
}

export function hangar(): BuildingSpec {
  const w = 16, d = 18;
  return {
    style: 'industrial', w, d, plinth: 0.15,
    levels: [{
      height: 7.5,
      sides: { front: [arch(w / 2, 11, 6.2)], back: [door(3, 1.2)], left: windows(d, 3, 2, 0, 3.5, 5.5), right: windows(d, 3, 2, 0, 3.5, 5.5) },
      rooms: [{ name: 'Hangar', kind: 'workshop', rect: [-w / 2, -d / 2, w / 2, d / 2] }],
    }],
    roof: { kind: 'gable', pitch: 0.35, overhang: 0.4 },
  };
}

/** Tower with switchback stairs; top level is the glass control/lookout room. */
export function tower(levels = 4, w = 7, d = 7, style: BuildingSpec['style'] = 'modern'): BuildingSpec {
  const gw = (len: number) => Math.min(2.4, len / 3 - 0.35); // lookout glass width that fits two per wall
  const lv = Array.from({ length: levels }, (_, i) => {
    const topLevel = i === levels - 1;
    return {
      height: 3.0,
      sides: topLevel
        ? { front: windows(w, 2, gw(w), 0, 0.9, 2.6), back: windows(w, 2, gw(w), 0, 0.9, 2.6), left: windows(d, 2, gw(d), 0, 0.9, 2.6), right: windows(d, 2, gw(d), 0, 0.9, 2.6) }
        : { front: i === 0 ? [door(w / 2, 1.2)] : [win(w / 2, 1)], left: [win(d / 2, 0.9)], right: [win(d / 2, 0.9)] },
      rooms: [{ name: topLevel ? 'Lookout' : i === 0 ? 'Lobby' : `Floor ${i + 1}`, kind: topLevel ? 'lookout' as const : 'office' as const, rect: [-w / 2, -d / 2, w / 2, d / 2] as [number, number, number, number] }],
    };
  });
  const stairs = Array.from({ length: levels - 1 }, (_, i) => ({
    x: i % 2 === 0 ? -w / 2 + 0.75 : w / 2 - 0.75,
    z: i % 2 === 0 ? -d / 2 + 0.75 : d / 2 - 0.75 - 0.1,
    dir: (i % 2 === 0 ? 'z+' : 'z-') as 'z+' | 'z-',
    width: 1.0,
    fromLevel: i,
  }));
  return { style, w, d, plinth: 0.3, levels: lv, stairs, roof: { kind: 'flat' } };
}

/**
 * Passenger terminal: one tall glazed hall, 36 × 11 m. Landside (back): check-in desks and the
 * departures board. Airside (front): the departure lounge, with gate doors out to the jet bridges.
 * A security wall with three openings separates the two. The layout turns the front to face the apron.
 */
export function terminal(): BuildingSpec {
  const w = 36, d = 11, gz = 5.5 - 6; // partition z (local)
  const glass = (at: number, width = 2.8) => win(at, width, 0.45, 4.3);
  return {
    style: 'modern', w, d, plinth: 0.3,
    levels: [{
      height: 5.2,
      sides: {
        // Airside: gate doors at 7 and 29 (the jet-bridge gates), floor-to-ceiling glass between.
        front: [glass(2.6), door(7, 1.6), glass(11), glass(14.8), glass(18.6), glass(22.4), glass(26), door(29, 1.6), glass(33.4)],
        // Landside: three entrances with glass in between.
        back: [glass(3), door(8, 2), glass(12.4), door(18, 2), glass(22.6), door(28, 2), glass(32.8)],
        left: [glass(3.2, 2.4), glass(7.8, 2.4)],
        right: [door(3.2, 1.6), glass(7.8, 2.4)],
      },
      partitions: [{ a: [-w / 2, gz], b: [w / 2, gz], openings: [door(9, 2), door(18, 2.4), door(27, 2)] }],
      rooms: [
        { name: 'Check-in Hall', kind: 'checkin', rect: [-w / 2, -d / 2, w / 2, gz] },
        { name: 'Departure Lounge', kind: 'gate', rect: [-w / 2, gz, w / 2, d / 2] },
      ],
    }],
    roof: { kind: 'flat', overhang: 1.2 },
  };
}
