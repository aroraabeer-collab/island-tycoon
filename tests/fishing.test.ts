import { describe, it, expect } from 'vitest';
import { SPECIES, castDistance, pickSpecies, biteDelay, newReel, stepReel, catchValue, MAX_CAST } from '../src/minigames/fishing/rules';

describe('fishing rules', () => {
  it('cast distance grows with power and is capped', () => {
    expect(castDistance(0)).toBe(4);
    expect(castDistance(0.5)).toBeGreaterThan(castDistance(0.2));
    expect(castDistance(5)).toBeLessThanOrEqual(MAX_CAST);
    expect(castDistance(0.95)).toBeGreaterThan(castDistance(0.89)); // sweet-spot bonus
  });

  it('only shallow species bite on short casts; far casts unlock big fish', () => {
    const short = new Set(Array.from({ length: 200 }, (_, i) => pickSpecies(3, i / 200).id));
    expect([...short].every((id) => SPECIES.find((s) => s.id === id)!.minCast <= 3)).toBe(true);
    const far = new Set(Array.from({ length: 400 }, (_, i) => pickSpecies(MAX_CAST, i / 400).id));
    expect(far.has('sword') || far.has('angler') || far.has('tuna')).toBe(true);
  });

  it('bite delay stays within 1-7 seconds', () => {
    for (const r of [0, 0.5, 1]) for (const d of [0, 10, MAX_CAST]) {
      const t = biteDelay(d, r);
      expect(t).toBeGreaterThanOrEqual(1);
      expect(t).toBeLessThanOrEqual(7);
    }
  });

  it('holding the reel forever snaps the line on a fighter', () => {
    let s = newReel();
    for (let i = 0; i < 600 && s.outcome === 'playing'; i++) s = stepReel(s, 1 / 60, true, 0.9);
    expect(s.outcome).toBe('snapped');
  });

  it('never reeling lets the fish escape', () => {
    let s = newReel();
    for (let i = 0; i < 3000 && s.outcome === 'playing'; i++) s = stepReel(s, 1 / 60, false, 0.5);
    expect(s.outcome).toBe('escaped');
  });

  it('pulsing the reel (reel when tension is low) lands an easy fish', () => {
    let s = newReel();
    for (let i = 0; i < 6000 && s.outcome === 'playing'; i++) s = stepReel(s, 1 / 60, s.tension < 0.55, 0.2);
    expect(s.outcome).toBe('caught');
  });

  it('bigger fish are worth more', () => {
    const tuna = SPECIES.find((s) => s.id === 'tuna')!;
    expect(catchValue(tuna, tuna.kg[1])).toBeGreaterThan(catchValue(tuna, tuna.kg[0]));
  });
});
