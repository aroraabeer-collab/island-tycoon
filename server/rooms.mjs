// Pure multiplayer room logic (no sockets): hosts open a room with their island snapshot, guests join
// by code, player states and chat are relayed. Every incoming field is validated and clamped; the
// socket layer (index.mjs) only moves JSON. Unit-tested in tests/server.test.ts.

export const MAX_PLAYERS = 8;
export const MAX_MSG_BYTES = 8192;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I confusion
const OUTFIT = /^[a-z0-9_-]{1,24}$/;
const HEX = /^#[0-9a-f]{6}$/;
const ID = /^[a-z0-9_]{1,24}$/;

export const cleanName = (v) => (typeof v === 'string' ? v.replace(/[^\w \-]/g, '').trim().slice(0, 16) : '') || 'Islander';
export const cleanChat = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 140) : '');
const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);

export function cleanAvatar(a) {
  const o = a && typeof a === 'object' ? a : {};
  const colors = {};
  if (o.colors && typeof o.colors === 'object') {
    for (const [k, v] of Object.entries(o.colors).slice(0, 4)) if (/^[a-z]{1,8}$/.test(k) && typeof v === 'string' && HEX.test(v)) colors[k] = v;
  }
  return { outfit: typeof o.outfit === 'string' && OUTFIT.test(o.outfit) ? o.outfit : 'beach', colors };
}

/** Player pose: position, yaw, animation speed, optional vehicle (kind/tier + quaternion). */
export function cleanState(s) {
  const o = s && typeof s === 'object' ? s : {};
  const p = Array.isArray(o.p) ? o.p : [];
  const out = { p: [num(p[0], -2000, 2000), num(p[1], -50, 3000), num(p[2], -2000, 2000)], yaw: num(o.yaw, -10, 10), spd: num(o.spd, 0, 120) };
  if (o.v && typeof o.v === 'object' && ['car', 'boat', 'air', 'plane'].includes(o.v.kind)) {
    const q = Array.isArray(o.v.q) ? o.v.q : [];
    out.v = { kind: o.v.kind, tier: Math.round(num(o.v.tier, 0, o.v.kind === 'plane' ? 1 : o.v.kind === 'car' ? 3 : 2)), q: [num(q[0], -1, 1), num(q[1], -1, 1), num(q[2], -1, 1), num(q[3], -1, 1)] };
  }
  return out;
}

/** Host island snapshot: purchased button ids + display name. */
export function cleanIsland(i) {
  const o = i && typeof i === 'object' ? i : {};
  const purchased = Array.isArray(o.purchased) ? [...new Set(o.purchased.filter((x) => typeof x === 'string' && ID.test(x)))].slice(0, 200) : [];
  return { purchased, rebirths: Math.round(num(o.rebirths, 0, 99)) };
}

export function makeCode(rand = Math.random) {
  let c = '';
  for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)];
  return c;
}

/**
 * Room registry. `handle(clientId, msg)` returns the messages to deliver: [{ to: clientId[], msg }].
 * `leave(clientId)` does the same for disconnects.
 */
export class Rooms {
  constructor(rand = Math.random) {
    this.rand = rand;
    this.rooms = new Map(); // code -> { host, island, players: Map<id, {name, avatar}> }
    this.where = new Map(); // clientId -> code
  }

  others(room, except) { return [...room.players.keys()].filter((id) => id !== except); }

  handle(id, msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return [];
    const code = this.where.get(id);
    const room = code ? this.rooms.get(code) : null;
    switch (msg.t) {
      case 'host': {
        if (room) return [];
        let c;
        do c = makeCode(this.rand); while (this.rooms.has(c));
        const me = { name: cleanName(msg.name), avatar: cleanAvatar(msg.avatar) };
        this.rooms.set(c, { host: id, island: cleanIsland(msg.island), players: new Map([[id, me]]) });
        this.where.set(id, c);
        return [{ to: [id], msg: { t: 'room', code: c, you: id, host: id, players: [{ id, ...me }] } }];
      }
      case 'join': {
        if (room) return [];
        const c = typeof msg.code === 'string' ? msg.code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) : '';
        const target = this.rooms.get(c);
        if (!target) return [{ to: [id], msg: { t: 'error', msg: `No island with code ${c || '?'} — check the code with your friend.` } }];
        if (target.players.size >= MAX_PLAYERS) return [{ to: [id], msg: { t: 'error', msg: 'That island is full (8 players).' } }];
        const me = { name: cleanName(msg.name), avatar: cleanAvatar(msg.avatar) };
        const before = this.others(target, id);
        target.players.set(id, me);
        this.where.set(id, c);
        const players = [...target.players.entries()].map(([pid, p]) => ({ id: pid, ...p }));
        return [
          { to: [id], msg: { t: 'room', code: c, you: id, host: target.host, players, island: target.island } },
          { to: before, msg: { t: 'peer+', id, ...me } },
        ];
      }
      case 'state':
        if (!room) return [];
        return [{ to: this.others(room, id), msg: { t: 'state', id, s: cleanState(msg.s) } }];
      case 'chat': {
        const text = cleanChat(msg.text);
        if (!room || !text) return [];
        return [{ to: [...room.players.keys()], msg: { t: 'chat', id, name: room.players.get(id).name, text } }];
      }
      case 'avatar': {
        if (!room) return [];
        const p = room.players.get(id);
        p.avatar = cleanAvatar(msg.avatar);
        return [{ to: this.others(room, id), msg: { t: 'avatar', id, avatar: p.avatar } }];
      }
      case 'island': {
        if (!room || room.host !== id) return [];
        room.island = cleanIsland(msg.island);
        return [{ to: this.others(room, id), msg: { t: 'island', island: room.island } }];
      }
      default:
        return [];
    }
  }

  leave(id) {
    const code = this.where.get(id);
    this.where.delete(id);
    const room = code ? this.rooms.get(code) : null;
    if (!room) return [];
    room.players.delete(id);
    if (room.host === id) {
      // The island goes away with its host: send everyone home.
      const rest = [...room.players.keys()];
      rest.forEach((pid) => this.where.delete(pid));
      this.rooms.delete(code);
      return rest.length ? [{ to: rest, msg: { t: 'closed', msg: 'The host closed their island.' } }] : [];
    }
    return [{ to: [...room.players.keys()], msg: { t: 'peer-', id } }];
  }
}
