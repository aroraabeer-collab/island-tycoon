// Street-circuit race rules (pure, tested): daily prize allowance, par time and prize factor.
import { CIRCUIT_LENGTH } from '../world/circuit';

export const RACE_LAPS = 2;
export const RACES_PER_DAY = 5;
/** Par race time (s): two laps at a brisk street-circuit average. */
export const RACE_PAR = (RACE_LAPS * CIRCUIT_LENGTH) / 24;

export interface RaceSave { day: string; count: number; best: number | null }

/** Validate untrusted save data; a new calendar day resets the prize count. */
export function parseRaceSave(o: unknown, today: string): RaceSave {
  const r = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  const best = typeof r.best === 'number' && Number.isFinite(r.best) && r.best > 10 && r.best < 3600 ? r.best : null;
  const sameDay = r.day === today;
  const count = sameDay && Number.isInteger(r.count) ? Math.max(0, Math.min(RACES_PER_DAY, r.count as number)) : 0;
  return { day: today, count, best };
}

export const racesLeft = (s: RaceSave, today: string) => (s.day === today ? Math.max(0, RACES_PER_DAY - s.count) : RACES_PER_DAY);

/** Prize multiplier: faster than par pays more (0.5x .. 2x), quicker cars expect quicker times. */
export function prizeFactor(time: number, carTier: number): number {
  const par = RACE_PAR * (1 - carTier * 0.12);
  return Math.max(0.5, Math.min(2, par / time)) * (1 + carTier * 0.15);
}

export const fmtTime = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
