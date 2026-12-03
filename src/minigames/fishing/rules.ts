// Pure fishing rules: species table, cast distance, bite timing and the reel/tension mini-game.

export interface Species {
  id: string;
  name: string;
  model: string;
  /** Relative chance. */
  weight: number;
  /** Base value in $ before size and income scaling. */
  value: number;
  kg: [number, number];
  /** 0 (easy) .. 1 (fierce): how hard it pulls. */
  fight: number;
  /** Needs a cast at least this far (m) — big fish live further out. */
  minCast: number;
}

export const SPECIES: Species[] = [
  { id: 'mackerel', name: 'Mackerel', model: 'fish_mackerel', weight: 30, value: 60, kg: [0.4, 1.2], fight: 0.2, minCast: 0 },
  { id: 'cardinal', name: 'Cardinal Fish', model: 'fish_cardinal', weight: 26, value: 70, kg: [0.1, 0.3], fight: 0.15, minCast: 0 },
  { id: 'clown', name: 'Clownfish', model: 'fish_clown', weight: 22, value: 90, kg: [0.1, 0.25], fight: 0.2, minCast: 0 },
  { id: 'butterfly', name: 'Butterfly Fish', model: 'fish_butterfly', weight: 18, value: 110, kg: [0.2, 0.5], fight: 0.25, minCast: 4 },
  { id: 'zebraclown', name: 'Zebra Clownfish', model: 'fish_zebraclown', weight: 12, value: 140, kg: [0.1, 0.3], fight: 0.3, minCast: 6 },
  { id: 'parrot', name: 'Parrotfish', model: 'fish_parrot', weight: 14, value: 180, kg: [1, 4], fight: 0.4, minCast: 8 },
  { id: 'mandarin', name: 'Mandarin Fish', model: 'fish_mandarin', weight: 8, value: 260, kg: [0.1, 0.2], fight: 0.35, minCast: 10 },
  { id: 'flat', name: 'Flounder', model: 'fish_flat', weight: 10, value: 220, kg: [1, 5], fight: 0.45, minCast: 10 },
  { id: 'lion', name: 'Lionfish', model: 'fish_lion', weight: 7, value: 320, kg: [0.5, 1.3], fight: 0.5, minCast: 12 },
  { id: 'tuna', name: 'Yellowfin Tuna', model: 'fish_tuna', weight: 6, value: 520, kg: [20, 80], fight: 0.75, minCast: 16 },
  { id: 'sun', name: 'Ocean Sunfish', model: 'fish_sun', weight: 3, value: 700, kg: [60, 250], fight: 0.65, minCast: 18 },
  { id: 'sword', name: 'Swordfish', model: 'fish_sword', weight: 3, value: 900, kg: [50, 200], fight: 0.9, minCast: 20 },
  { id: 'angler', name: 'Anglerfish', model: 'fish_angler', weight: 1.5, value: 1400, kg: [2, 12], fight: 0.8, minCast: 22 },
];

export const MAX_CAST = 26;

/** Cast distance (m) from a 0..1 power meter value; the sweet spot near the top gives a bonus. */
export function castDistance(power: number): number {
  const p = Math.min(1, Math.max(0, power));
  const sweet = p > 0.9 && p < 0.98 ? 1.08 : 1;
  return Math.min(MAX_CAST, (4 + p * 21) * sweet);
}

/** Pick a species for a cast distance using a 0..1 random number. */
export function pickSpecies(distance: number, r: number): Species {
  const pool = SPECIES.filter((s) => s.minCast <= distance);
  const total = pool.reduce((a, s) => a + s.weight, 0);
  let t = r * total;
  for (const s of pool) { t -= s.weight; if (t <= 0) return s; }
  return pool[pool.length - 1];
}

/** Seconds until a bite: 2..7s, a little faster further out. */
export const biteDelay = (distance: number, r: number) => 2 + r * 5 - Math.min(1, distance / MAX_CAST) * 0.8;

export interface ReelState { progress: number; tension: number; t: number; outcome: 'playing' | 'caught' | 'snapped' | 'escaped' }

export const newReel = (): ReelState => ({ progress: 0.25, tension: 0.2, t: 0, outcome: 'playing' });

/** How hard the fish pulls right now (0..1): bursts that get stronger with `fight`. */
export function fishPull(fight: number, t: number): number {
  const surge = Math.max(0, Math.sin(t * (1.3 + fight * 1.7)) + Math.sin(t * 3.1 + 1.7) * 0.5);
  return Math.min(1, 0.15 + fight * 0.55 * surge);
}

/** Advance the reel mini-game. `reeling` = the player is holding the reel button. */
export function stepReel(s: ReelState, dt: number, reeling: boolean, fight: number): ReelState {
  if (s.outcome !== 'playing') return s;
  const pull = fishPull(fight, s.t);
  let { progress, tension } = s;
  if (reeling) {
    progress += dt * (0.32 - pull * 0.2);
    tension += dt * (0.25 + pull * 0.9);
  } else {
    progress -= dt * pull * 0.22;
    tension -= dt * 0.7;
  }
  tension = Math.max(0, tension);
  const t = s.t + dt;
  let outcome: ReelState['outcome'] = 'playing';
  if (tension >= 1) outcome = 'snapped';
  else if (progress >= 1) outcome = 'caught';
  else if (progress <= 0) outcome = 'escaped';
  return { progress: Math.min(1, Math.max(0, progress)), tension: Math.min(1, tension), t, outcome };
}

/** Value of a catch ($) before income scaling. */
export function catchValue(s: Species, kg: number): number {
  const sizeFactor = 0.7 + 0.6 * ((kg - s.kg[0]) / Math.max(0.001, s.kg[1] - s.kg[0]));
  return Math.round(s.value * sizeFactor);
}
