import { describe, it, expect } from 'vitest';
import { OUTFITS, PALETTE, STYLES, tintsFor, resolveAvatar, isOwned, OUTFIT_BY_ID } from '../src/characters/outfits';
import { MODELS } from '../src/assets/manifest';
import { REBIRTH_UNLOCKS } from '../src/economy/rebirth';
import { PLAYTIME_REWARDS } from '../src/economy/playtime';

describe('wardrobe outfits', () => {
  it('every outfit uses a downloaded model and a known style, ids are unique', () => {
    expect(OUTFIT_BY_ID.size).toBe(OUTFITS.length);
    for (const o of OUTFITS) {
      expect(MODELS, o.id).toHaveProperty(o.model);
      expect(STYLES).toContain(o.style);
    }
    expect(OUTFITS.filter((o) => o.style === 'Professional').length).toBeGreaterThanOrEqual(2);
    expect(OUTFITS.filter((o) => o.style === 'Casual').length).toBeGreaterThanOrEqual(2);
  });

  it('every earnable outfit is actually earnable (rebirth unlocks / daily gift)', () => {
    const earned = new Set([...Object.values(REBIRTH_UNLOCKS).map((u) => u.id), ...PLAYTIME_REWARDS.map((r) => r.unlock).filter(Boolean)]);
    for (const o of OUTFITS) if (o.unlock) expect(earned.has(o.id), o.id).toBe(true);
  });

  it('tints map slot colours onto material names and ignore colours outside the palette', () => {
    const exec = OUTFIT_BY_ID.get('executive')!;
    expect(tintsFor(exec, { top: PALETTE[2], bottom: '#123456' })).toEqual({ Shirt: PALETTE[2] });
    expect(tintsFor(OUTFIT_BY_ID.get('gold')!, {})).toEqual({ Shirt: '#e8b923', Pants: '#7a5a10' });
  });

  it('a locked or unknown saved outfit falls back to the default', () => {
    expect(resolveAvatar({ outfit: 'gold', colors: {} }, []).outfit.id).toBe('beach');
    expect(resolveAvatar({ outfit: 'gold', colors: {} }, ['gold']).outfit.id).toBe('gold');
    expect(resolveAvatar({ outfit: 'nope', colors: {} }, []).outfit.id).toBe('beach');
    expect(isOwned(OUTFIT_BY_ID.get('hoodie')!, [])).toBe(true);
  });
});
