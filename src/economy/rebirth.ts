// Pure rebirth (prestige) rules: finish the island (Golden Statue), then start over with a permanent
// income multiplier and a bigger starting purse. Records, collections and outfits are kept.
import { START_MONEY } from '../tycoon/progression';

/** The purchase that unlocks rebirth (the end of the main progression). */
export const REBIRTH_REQUIRES = 'a_statue';
export const MAX_REBIRTHS = 99;

/** Permanent income multiplier after n rebirths: ×1.5, ×2, ×2.5 … */
export const rebirthMultiplier = (n: number) => 1 + 0.5 * Math.max(0, Math.min(MAX_REBIRTHS, n));

/** Starting money after n rebirths (enough to skip the first few pads). */
export const rebirthStartMoney = (n: number) => START_MONEY + 600 * Math.max(0, n) * (n + 1);

/** Cosmetic unlocked when reaching a rebirth level (wardrobe ids). */
export const REBIRTH_UNLOCKS: Record<number, { id: string; label: string }> = {
  1: { id: 'gold', label: 'Golden Tycoon outfit' },
  3: { id: 'royal', label: 'Royal Purple outfit' },
  5: { id: 'diamond', label: 'Diamond Legend outfit' },
};

export function canRebirth(purchased: ReadonlySet<string>, rebirths: number): boolean {
  return purchased.has(REBIRTH_REQUIRES) && rebirths < MAX_REBIRTHS;
}

/** What the next rebirth gives (for the confirm dialog). */
export function nextRebirth(rebirths: number) {
  const n = rebirths + 1;
  return { level: n, multiplier: rebirthMultiplier(n), startMoney: rebirthStartMoney(n), unlock: REBIRTH_UNLOCKS[n] ?? null };
}

/** Cosmetics earned by having rebirthed `n` times. */
export const rebirthCosmetics = (n: number) => Object.entries(REBIRTH_UNLOCKS).filter(([k]) => Number(k) <= n).map(([, v]) => v.id);
