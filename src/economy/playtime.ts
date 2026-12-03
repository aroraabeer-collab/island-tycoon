// Pure daily playtime rewards: gifts unlock as you play (2 min, 5 min … 60 min); progress resets each
// calendar day. Cash gifts scale with your income so they stay worthwhile late in the game.

export type RewardKind = 'cash' | 'boost';

export interface PlaytimeReward {
  /** Minutes of play (today) needed. */
  at: number;
  kind: RewardKind;
  label: string;
  /** Cash = this many seconds of current income (at least `min`). */
  incomeSeconds?: number;
  min?: number;
  /** Boost = income multiplier for `seconds`. */
  mult?: number;
  seconds?: number;
  icon: string;
  /** Wardrobe outfit unlocked when claimed. */
  unlock?: string;
}

export const PLAYTIME_REWARDS: PlaytimeReward[] = [
  { at: 2, kind: 'cash', label: 'Coin pouch', incomeSeconds: 60, min: 250, icon: '💰' },
  { at: 5, kind: 'cash', label: 'Coin bag', incomeSeconds: 150, min: 700, icon: '💰' },
  { at: 10, kind: 'boost', label: '2× income for 5 min', mult: 2, seconds: 300, icon: '⚡' },
  { at: 15, kind: 'cash', label: 'Treasure chest', incomeSeconds: 300, min: 2000, icon: '🧰' },
  { at: 20, kind: 'cash', label: 'Gold chest', incomeSeconds: 450, min: 3500, icon: '🏆' },
  { at: 30, kind: 'boost', label: '3× income for 5 min', mult: 3, seconds: 300, icon: '⚡' },
  { at: 45, kind: 'cash', label: 'Diamond chest', incomeSeconds: 900, min: 8000, icon: '💎' },
  { at: 60, kind: 'cash', label: 'Mega chest + Captain outfit', incomeSeconds: 1800, min: 20000, icon: '👑', unlock: 'captain' },
];

export interface DailyState { day: string; seconds: number; claimed: number[] }

/** Local calendar day, e.g. "2026-12-03". */
export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const newDaily = (day: string): DailyState => ({ day, seconds: 0, claimed: [] });

/** Start a fresh day if the date changed. */
export function rollDay(s: DailyState, day: string): DailyState {
  return s.day === day ? s : newDaily(day);
}

export function tickDaily(s: DailyState, dt: number) {
  if (dt > 0 && dt < 5) s.seconds += dt;
}

export const isUnlocked = (s: DailyState, i: number) => s.seconds >= PLAYTIME_REWARDS[i].at * 60;

/** Indices ready to claim. */
export const claimable = (s: DailyState) => PLAYTIME_REWARDS.map((_, i) => i).filter((i) => isUnlocked(s, i) && !s.claimed.includes(i));

/** The next locked reward and the seconds until it unlocks. */
export function nextLocked(s: DailyState): { index: number; inSeconds: number } | null {
  const i = PLAYTIME_REWARDS.findIndex((_, k) => !isUnlocked(s, k));
  return i < 0 ? null : { index: i, inSeconds: PLAYTIME_REWARDS[i].at * 60 - s.seconds };
}

export type Payout = { kind: 'cash'; amount: number } | { kind: 'boost'; mult: number; seconds: number };

/** Claim reward i. Returns what to pay out, or null if it isn't ready / was already claimed. */
export function claimReward(s: DailyState, i: number, incomePerSec: number): Payout | null {
  const r = PLAYTIME_REWARDS[i];
  if (!r || !isUnlocked(s, i) || s.claimed.includes(i)) return null;
  s.claimed.push(i);
  if (r.kind === 'boost') return { kind: 'boost', mult: r.mult!, seconds: r.seconds! };
  return { kind: 'cash', amount: Math.round(Math.max(r.min ?? 0, (r.incomeSeconds ?? 0) * Math.max(0, incomePerSec))) };
}

/** Validate untrusted saved daily state. */
export function parseDaily(o: unknown, today: string): DailyState {
  if (!o || typeof o !== 'object') return newDaily(today);
  const d = o as Record<string, unknown>;
  if (typeof d.day !== 'string' || d.day !== today) return newDaily(today);
  const seconds = typeof d.seconds === 'number' && Number.isFinite(d.seconds) ? Math.max(0, Math.min(86400, d.seconds)) : 0;
  const claimed = Array.isArray(d.claimed)
    ? [...new Set(d.claimed.filter((x): x is number => Number.isInteger(x) && x >= 0 && x < PLAYTIME_REWARDS.length))]
    : [];
  return { day: today, seconds, claimed };
}
