import { describe, it, expect } from 'vitest';
import { Rooms, cleanState, cleanChat, cleanName, cleanAvatar, cleanIsland, makeCode, MAX_PLAYERS } from '../server/rooms.mjs';
import { Interp } from '../src/net/interp';

const seq = () => { let i = 0; return () => ((i++ * 0.37) % 1); };

describe('multiplayer rooms', () => {
  it('a host opens a room, a guest joins with the code and gets the island', () => {
    const r = new Rooms(seq());
    const [hosted] = r.handle('a', { t: 'host', name: 'Abeer', avatar: { outfit: 'hoodie', colors: { top: '#2e9e5b' } }, island: { purchased: ['s_dropper', 's_solar'] } });
    const code = hosted.msg.code as string;
    expect(code).toMatch(/^[A-Z2-9]{4}$/);
    const out = r.handle('b', { t: 'join', code: code.toLowerCase(), name: 'Friend' });
    expect(out[0].to).toEqual(['b']);
    expect(out[0].msg).toMatchObject({ t: 'room', code, host: 'a', island: { purchased: ['s_dropper', 's_solar'] } });
    expect(out[0].msg.players.map((p: { id: string }) => p.id)).toEqual(['a', 'b']);
    expect(out[1]).toMatchObject({ to: ['a'], msg: { t: 'peer+', id: 'b', name: 'Friend' } });
  });

  it('relays states to the others only, chat to everyone, island updates only from the host', () => {
    const r = new Rooms(seq());
    const code = r.handle('a', { t: 'host', name: 'A' })[0].msg.code;
    r.handle('b', { t: 'join', code, name: 'B' });
    r.handle('c', { t: 'join', code, name: 'C' });
    const st = r.handle('b', { t: 'state', s: { p: [1, 2, 3], yaw: 0.5, spd: 4 } });
    expect(st[0].to.sort()).toEqual(['a', 'c']);
    const chat = r.handle('c', { t: 'chat', text: 'hi <b>all</b>\n' });
    expect(chat[0].to.sort()).toEqual(['a', 'b', 'c']);
    expect(chat[0].msg.text).toBe('hi ball/b');
    expect(r.handle('b', { t: 'island', island: { purchased: ['x'] } })).toEqual([]);
    expect(r.handle('a', { t: 'island', island: { purchased: ['s_bank'] } })[0].to.sort()).toEqual(['b', 'c']);
  });

  it('rejects bad codes and full rooms; the host leaving closes the island', () => {
    const r = new Rooms(seq());
    expect(r.handle('z', { t: 'join', code: 'NOPE' })[0].msg.t).toBe('error');
    const code = r.handle('a', { t: 'host' })[0].msg.code;
    for (let i = 1; i < MAX_PLAYERS; i++) r.handle(`g${i}`, { t: 'join', code });
    expect(r.handle('late', { t: 'join', code })[0].msg.msg).toMatch(/full/);
    expect(r.leave('g1')[0].msg).toEqual({ t: 'peer-', id: 'g1' });
    const closed = r.leave('a');
    expect(closed[0].msg.t).toBe('closed');
    expect(r.rooms.size).toBe(0);
    expect(r.handle('g2', { t: 'chat', text: 'anyone?' })).toEqual([]);
  });

  it('sanitises every untrusted field', () => {
    expect(cleanName('<script>alert(1)</script>Bob')).toBe('scriptalert1scri'); // symbols stripped, 16 chars max
    expect(cleanName(42)).toBe('Islander');
    expect(cleanChat('x'.repeat(500)).length).toBe(140);
    expect(cleanAvatar({ outfit: '../evil', colors: { top: 'red', bottom: '#00ff00' } })).toEqual({ outfit: 'beach', colors: { bottom: '#00ff00' } });
    const s = cleanState({ p: [1e9, NaN, -5], yaw: 99, spd: -3, v: { kind: 'tank', tier: 9 } });
    expect(s).toEqual({ p: [2000, 0, -5], yaw: 10, spd: 0 });
    expect(cleanState({ p: [0, 0, 0], v: { kind: 'boat', tier: 7, q: [0, 2, 0, 1] } }).v).toEqual({ kind: 'boat', tier: 2, q: [0, 1, 0, 1] });
    // Planes: two tiers, and they fly high.
    const jet = cleanState({ p: [0, 900, 0], v: { kind: 'plane', tier: 5, q: [0, 0, 0, 1] } });
    expect(jet.v).toEqual({ kind: 'plane', tier: 1, q: [0, 0, 0, 1] });
    expect(jet.p[1]).toBe(900);
    expect(cleanIsland({ purchased: ['ok_1', 'BAD!', 'ok_1', 3] }).purchased).toEqual(['ok_1']);
    expect(makeCode(() => 0)).toBe('AAAA');
  });
});

describe('remote player interpolation', () => {
  it('renders slightly in the past, blending between snapshots (angles the short way round)', () => {
    const it = new Interp(0.1);
    it.push(0, { p: [0, 0, 0], yaw: 3.0, spd: 0 });
    it.push(0.1, { p: [10, 0, 0], yaw: -3.0, spd: 5 });
    const mid = it.sample(0.15)!;
    expect(mid.p[0]).toBeCloseTo(5);
    expect(Math.abs(mid.yaw)).toBeGreaterThan(3); // crossed ±π, not through 0
    expect(it.sample(5)!.p[0]).toBe(10);
    expect(new Interp().sample(1)).toBeNull();
  });
});
