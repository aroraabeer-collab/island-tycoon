// localStorage persistence with a versioned, validated schema.
import { BUTTON_BY_ID } from '../tycoon/progression';
import { parseDaily, dayKey, type DailyState } from '../economy/playtime';
import { MAX_REBIRTHS } from '../economy/rebirth';
import { parseDecor, type Decor } from '../world/buildings/decor';
import { parseRaceSave, type RaceSave } from '../activities/raceRules';

export const SAVE_KEY = 'island-tycoon-save';
export const SAVE_VERSION = 1;

export interface SaveData {
  v: number;
  money: number;
  pending: number;
  totalEarned: number;
  purchased: string[];
  playTime: number;
  bestTrial: number | null;
  savedAt: number;
  /** Mini-game personal records and collection log (fish species etc.). */
  records: Record<string, number>;
  collection: string[];
  /** Rebirth (prestige) count. */
  rebirths: number;
  /** Today's playtime-reward progress. */
  daily: DailyState;
  /** Avatar: chosen outfit id + colour choices, and unlocked outfit ids. */
  avatar: { outfit: string; colors: Record<string, string> };
  outfits: string[];
  /** Mansion customisation (paint, flooring, roof, lighting). */
  decor: Decor;
  /** Street-circuit races: today's prize count and the best time. */
  race: RaceSave;
}

const HEX = /^#[0-9a-f]{6}$/i;
/** Validate an avatar record (outfit id + named hex colours). */
export function parseAvatar(o: unknown): SaveData['avatar'] {
  const a = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  const outfit = typeof a.outfit === 'string' && /^[a-z0-9_-]{1,24}$/.test(a.outfit) ? a.outfit : 'beach';
  const colors: Record<string, string> = {};
  if (a.colors && typeof a.colors === 'object') {
    for (const [k, v] of Object.entries(a.colors as Record<string, unknown>).slice(0, 8)) {
      if (/^[a-z]{1,12}$/.test(k) && typeof v === 'string' && HEX.test(v)) colors[k] = v.toLowerCase();
    }
  }
  return { outfit, colors };
}

type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback);

/** Validate untrusted data from storage. Returns null if unusable. */
export function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  let o: any;
  try { o = JSON.parse(raw); } catch { return null; }
  if (!o || typeof o !== 'object' || o.v !== SAVE_VERSION) return null;
  const purchased: string[] = Array.isArray(o.purchased)
    ? [...new Set<string>(o.purchased.filter((id: unknown): id is string => typeof id === 'string' && BUTTON_BY_ID.has(id)))]
    : [];
  return {
    v: SAVE_VERSION,
    money: num(o.money),
    pending: num(o.pending),
    totalEarned: num(o.totalEarned),
    purchased,
    playTime: num(o.playTime),
    bestTrial: typeof o.bestTrial === 'number' && Number.isFinite(o.bestTrial) && o.bestTrial > 0 ? o.bestTrial : null,
    savedAt: num(o.savedAt, Date.now()),
    records: o.records && typeof o.records === 'object'
      ? Object.fromEntries(Object.entries(o.records).filter(([k, v]) => typeof k === 'string' && k.length < 40 && typeof v === 'number' && Number.isFinite(v)).slice(0, 100)) as Record<string, number>
      : {},
    collection: Array.isArray(o.collection) ? o.collection.filter((x: unknown): x is string => typeof x === 'string' && x.length < 40).slice(0, 500) : [],
    rebirths: Number.isInteger(o.rebirths) ? Math.max(0, Math.min(MAX_REBIRTHS, o.rebirths)) : 0,
    daily: parseDaily(o.daily, dayKey()),
    avatar: parseAvatar(o.avatar),
    outfits: Array.isArray(o.outfits) ? [...new Set<string>(o.outfits.filter((x: unknown): x is string => typeof x === 'string' && /^[a-z0-9_-]{1,24}$/.test(x)))].slice(0, 64) : [],
    decor: parseDecor(o.decor),
    race: parseRaceSave(o.race, dayKey()),
  };
}

export class SaveSystem {
  constructor(private storage: KV | null = typeof localStorage !== 'undefined' ? localStorage : null) {}

  load(): SaveData | null {
    try { return parseSave(this.storage?.getItem(SAVE_KEY) ?? null); } catch { return null; }
  }

  save(data: Omit<SaveData, 'v' | 'savedAt'>, now = Date.now()) {
    const full: SaveData = { ...data, v: SAVE_VERSION, savedAt: now };
    try { this.storage?.setItem(SAVE_KEY, JSON.stringify(full)); } catch { /* quota / private mode */ }
  }

  reset() { try { this.storage?.removeItem(SAVE_KEY); } catch { /* ignore */ } }
}
