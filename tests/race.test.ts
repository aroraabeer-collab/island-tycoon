import { describe, it, expect } from 'vitest';
import { parseRaceSave, racesLeft, prizeFactor, RACE_PAR, RACES_PER_DAY, fmtTime } from '../src/activities/raceRules';

describe('street-circuit races', () => {
  it('five prize races a day; a new day resets the count', () => {
    const today = '2026-12-03';
    const s = parseRaceSave({ day: today, count: 3, best: 80 }, today);
    expect(racesLeft(s, today)).toBe(RACES_PER_DAY - 3);
    expect(parseRaceSave({ day: '2026-12-02', count: 5, best: 80 }, today).count).toBe(0);
    expect(racesLeft({ day: '2026-12-02', count: 5, best: null }, today)).toBe(RACES_PER_DAY);
    expect(parseRaceSave({ day: today, count: 99 }, today).count).toBe(RACES_PER_DAY);
  });

  it('rejects junk save values', () => {
    expect(parseRaceSave({ day: 5, count: 'x', best: -3 }, 'd')).toEqual({ day: 'd', count: 0, best: null });
    expect(parseRaceSave(null, 'd').best).toBeNull();
  });

  it('faster runs pay more, within limits', () => {
    expect(prizeFactor(RACE_PAR * 0.7, 0)).toBeGreaterThan(prizeFactor(RACE_PAR, 0));
    expect(prizeFactor(RACE_PAR * 10, 0)).toBe(0.5);
    expect(prizeFactor(1, 3)).toBeLessThanOrEqual(2 * 1.45 + 1e-9);
    expect(fmtTime(83.42)).toBe('1:23.4');
  });
});
