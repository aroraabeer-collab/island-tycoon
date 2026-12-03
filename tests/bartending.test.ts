import { describe, it, expect } from 'vitest';
import { RECIPES, INGREDIENTS, scoreDrink, shakeQuality, pickRecipe, arrivalInterval, patience, ROUND_SECONDS } from '../src/minigames/bartending/rules';

describe('bartending rules', () => {
  it('recipes only use known ingredients and have unique names', () => {
    const ids = new Set(INGREDIENTS.map((i) => i.id));
    for (const r of RECIPES) for (const s of r.steps) expect(ids.has(s), `${r.name}: ${s}`).toBe(true);
    expect(new Set(RECIPES.map((r) => r.name)).size).toBe(RECIPES.length);
    expect(INGREDIENTS.length).toBeLessThanOrEqual(10); // number keys 1-0
  });

  it('wrong or incomplete drinks earn nothing', () => {
    const r = RECIPES[0];
    expect(scoreDrink(r, r.steps.slice(0, -1), 0.7, 1).correct).toBe(false);
    expect(scoreDrink(r, [...r.steps, 'mint'], 0.7, 1).payment).toBe(0);
  });

  it('perfect, in-order, quick drinks get 3 stars and the best tip', () => {
    const r = RECIPES.find((x) => x.difficulty === 3)!;
    const best = scoreDrink(r, r.steps, 0.7, 0.9);
    const sloppy = scoreDrink(r, [...r.steps].reverse(), 0.2, 0.1);
    expect(best.stars).toBe(3);
    expect(sloppy.correct).toBe(true);
    expect(sloppy.stars).toBe(1);
    expect(best.tip).toBeGreaterThan(sloppy.tip);
  });

  it('shake sweet spot', () => {
    expect(shakeQuality(0.7)).toBe('perfect');
    expect(shakeQuality(0.4)).toBe('ok');
    expect(shakeQuality(0.1)).toBe('bad');
    expect(shakeQuality(1)).toBe('bad');
  });

  it('gets harder over the round', () => {
    expect(pickRecipe(0, 0.99).difficulty).toBe(1);
    expect(Math.max(...Array.from({ length: 50 }, (_, i) => pickRecipe(0.9, i / 50).difficulty))).toBe(3);
    expect(arrivalInterval(ROUND_SECONDS)).toBeLessThan(arrivalInterval(0));
    expect(patience(ROUND_SECONDS)).toBeLessThan(patience(0));
  });
});
