import { describe, it, expect } from 'vitest';
import { SaveSystem, parseSave, SAVE_KEY } from '../src/save/SaveSystem';
import { dayKey } from '../src/economy/playtime';

const META = { rebirths: 0, daily: { day: dayKey(), seconds: 0, claimed: [] }, avatar: { outfit: 'beach', colors: {} }, outfits: [], decor: { walls: 'sage', floor: 'oak', exterior: 'coral', roof: 'slate', lights: 'party' }, race: { day: dayKey(), count: 2, best: 71.5 } };

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    raw: m,
  };
}

describe('SaveSystem', () => {
  it('round-trips a save', () => {
    const st = memoryStorage();
    const s = new SaveSystem(st);
    s.save({ money: 123.5, pending: 7, totalEarned: 999, purchased: ['s_dropper', 's_solar'], playTime: 60, bestTrial: 42.1, records: { 'fish:best': 5 }, collection: ['fish:clown'], ...META, rebirths: 2, avatar: { outfit: 'business', colors: { shirt: '#ff8800' } }, outfits: ['gold'] }, 1000);
    const loaded = s.load()!;
    expect(loaded.money).toBe(123.5);
    expect(loaded.purchased).toEqual(['s_dropper', 's_solar']);
    expect(loaded.bestTrial).toBe(42.1);
    expect(loaded.savedAt).toBe(1000);
    expect(loaded.records).toEqual({ 'fish:best': 5 });
    expect(loaded.collection).toEqual(['fish:clown']);
    expect(loaded.rebirths).toBe(2);
    expect(loaded.avatar).toEqual({ outfit: 'business', colors: { shirt: '#ff8800' } });
    expect(loaded.outfits).toEqual(['gold']);
  });

  it('defaults and sanitizes the meta fields (rebirths, daily gifts, avatar)', () => {
    const old = parseSave(JSON.stringify({ v: 1, money: 5, purchased: [] }))!;
    expect(old.rebirths).toBe(0);
    expect(old.daily).toEqual({ day: dayKey(), seconds: 0, claimed: [] });
    expect(old.avatar.outfit).toBe('beach');
    const bad = parseSave(JSON.stringify({
      v: 1, rebirths: 1e9, daily: { day: '1999-01-01', seconds: 500, claimed: [0] },
      avatar: { outfit: '<script>', colors: { shirt: 'red', pants: '#00ff00', 'x y': '#000000' } }, outfits: ['ok', '../x', 5],
    }))!;
    expect(bad.rebirths).toBe(99);
    expect(bad.daily.seconds).toBe(0); // yesterday's progress doesn't carry over
    expect(bad.avatar).toEqual({ outfit: 'beach', colors: { pants: '#00ff00' } });
    expect(bad.outfits).toEqual(['ok']);
  });

  it('rejects garbage and sanitizes bad fields', () => {
    expect(parseSave(null)).toBeNull();
    expect(parseSave('{not json')).toBeNull();
    expect(parseSave(JSON.stringify({ v: 99 }))).toBeNull();
    const p = parseSave(JSON.stringify({ v: 1, money: -5, pending: 'x', purchased: ['s_dropper', 'hax', 's_dropper', 3], bestTrial: -1 }))!;
    expect(p.money).toBe(0);
    expect(p.pending).toBe(0);
    expect(p.purchased).toEqual(['s_dropper']);
    expect(p.bestTrial).toBeNull();
  });

  it('loads older saves without records/collection and filters bad entries', () => {
    const old = parseSave(JSON.stringify({ v: 1, money: 5, purchased: [] }))!;
    expect(old.records).toEqual({});
    expect(old.collection).toEqual([]);
    const bad = parseSave(JSON.stringify({ v: 1, records: { ok: 3, nan: 'x', inf: null }, collection: ['a', 7, 'b'] }))!;
    expect(bad.records).toEqual({ ok: 3 });
    expect(bad.collection).toEqual(['a', 'b']);
  });

  it('reset removes the save', () => {
    const st = memoryStorage();
    const s = new SaveSystem(st);
    s.save({ money: 1, pending: 0, totalEarned: 1, purchased: [], playTime: 0, bestTrial: null, records: {}, collection: [], ...META });
    expect(st.raw.has(SAVE_KEY)).toBe(true);
    s.reset();
    expect(s.load()).toBeNull();
  });
});
