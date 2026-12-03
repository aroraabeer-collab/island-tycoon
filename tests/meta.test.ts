import { describe, it, expect } from 'vitest';
import { PLAYTIME_REWARDS, newDaily, tickDaily, claimable, claimReward, nextLocked, rollDay, parseDaily } from '../src/economy/playtime';
import { canRebirth, nextRebirth, rebirthMultiplier, rebirthStartMoney, rebirthCosmetics, REBIRTH_REQUIRES } from '../src/economy/rebirth';
import { MoneyManager } from '../src/economy/MoneyManager';
import { START_MONEY } from '../src/tycoon/progression';

const play = (s: ReturnType<typeof newDaily>, minutes: number) => { for (let t = 0; t < minutes * 60; t += 1) tickDaily(s, 1); };

describe('daily playtime gifts', () => {
  it('unlock in order as you play, each claimable once', () => {
    const s = newDaily('2026-12-03');
    expect(claimable(s)).toEqual([]);
    expect(nextLocked(s)).toEqual({ index: 0, inSeconds: 120 });
    play(s, 5);
    expect(claimable(s)).toEqual([0, 1]);
    const p = claimReward(s, 0, 1)!; // tiny income: the minimum applies
    expect(p).toEqual({ kind: 'cash', amount: PLAYTIME_REWARDS[0].min });
    expect(claimReward(s, 0, 10)).toBeNull();
    expect(claimReward(s, 2, 10)).toBeNull(); // not unlocked yet
    expect(claimable(s)).toEqual([1]);
  });

  it('cash scales with income, boosts give a multiplier', () => {
    const s = newDaily('d');
    play(s, 60);
    expect(claimReward(s, 7, 1000)).toEqual({ kind: 'cash', amount: 1800 * 1000 });
    expect(claimReward(s, 2, 1000)).toEqual({ kind: 'boost', mult: 2, seconds: 300 });
    expect(nextLocked(s)).toBeNull();
  });

  it('ignores huge frame gaps and resets on a new day; validates saved state', () => {
    const s = newDaily('d1');
    tickDaily(s, 3600);
    expect(s.seconds).toBe(0);
    play(s, 3);
    expect(rollDay(s, 'd1')).toBe(s);
    expect(rollDay(s, 'd2')).toEqual({ day: 'd2', seconds: 0, claimed: [] });
    expect(parseDaily({ day: 'd2', seconds: -4, claimed: [0, 0, 99, 'x', 2] }, 'd2')).toEqual({ day: 'd2', seconds: 0, claimed: [0, 2] });
  });
});

describe('rebirth', () => {
  it('needs the Golden Statue and gives a growing permanent multiplier + start money', () => {
    expect(canRebirth(new Set(['s_dropper']), 0)).toBe(false);
    expect(canRebirth(new Set([REBIRTH_REQUIRES]), 0)).toBe(true);
    expect(rebirthMultiplier(0)).toBe(1);
    expect(rebirthMultiplier(1)).toBe(1.5);
    expect(rebirthMultiplier(2)).toBe(2);
    expect(rebirthStartMoney(0)).toBe(START_MONEY);
    expect(rebirthStartMoney(2)).toBeGreaterThan(rebirthStartMoney(1));
    expect(nextRebirth(0)).toMatchObject({ level: 1, multiplier: 1.5 });
    expect(nextRebirth(0).unlock?.id).toBe('gold');
    expect(rebirthCosmetics(3)).toEqual(['gold', 'royal']);
  });

  it('the multiplier applies to passive and active income; boosts expire', () => {
    const m = new MoneyManager();
    m.baseIncome = 10;
    m.autoDeposit = true;
    m.rebirthMultiplier = 2;
    expect(m.incomePerSec).toBe(20);
    m.addBoost(3, 10);
    expect(m.incomePerSec).toBe(60);
    m.addBoost(2, 100); // weaker boost doesn't replace a stronger one
    expect(m.boostMult).toBe(3);
    for (let i = 0; i < 11; i++) m.tick(1);
    expect(m.boostMult).toBe(1);
    expect(m.earn(100)).toBe(200);
  });
});
