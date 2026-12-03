// Pure table-tennis physics + point rules. Frame: x along the table (player side x < 0, AI side x > 0),
// z across, y up with the table surface at y = 0.

export const TABLE = { L: 2.74, W: 1.525 };
export const NET_H = 0.1525;
export const BALL_R = 0.02;
const G = 9.81;
const DRAG = 0.12;
const TABLE_E = 0.88;

export interface BallState { x: number; y: number; z: number; vx: number; vy: number; vz: number }
export type Side = 0 | 1; // 0 = player (x < 0), 1 = AI (x > 0)
export type Event = { type: 'bounce'; side: Side } | { type: 'net' } | { type: 'floor' };

export const sideOf = (x: number): Side => (x < 0 ? 0 : 1);
const onTable = (x: number, z: number) => Math.abs(x) <= TABLE.L / 2 && Math.abs(z) <= TABLE.W / 2;

/** Advance the ball; returns events that happened during the step. */
export function stepBall(b: BallState, dt: number): Event[] {
  const ev: Event[] = [];
  const n = Math.max(1, Math.ceil(dt / (1 / 480)));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    const px = b.x;
    const d = 1 - DRAG * h;
    b.vx *= d; b.vz *= d;
    b.vy -= G * h;
    b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    // Net: crossing x = 0 below the net top (and over the table width + posts).
    if (Math.sign(px) !== Math.sign(b.x) && b.y < NET_H + BALL_R && b.y > -0.05 && Math.abs(b.z) < TABLE.W / 2 + 0.15) {
      b.x = px > 0 ? BALL_R : -BALL_R;
      b.vx = -b.vx * 0.15; b.vz *= 0.3;
      ev.push({ type: 'net' });
    }
    if (b.y < BALL_R && b.vy < 0 && onTable(b.x, b.z)) {
      b.y = BALL_R;
      b.vy = -b.vy * TABLE_E;
      b.vx *= 0.97; b.vz *= 0.97;
      ev.push({ type: 'bounce', side: sideOf(b.x) });
    }
    if (b.y < -0.76) { ev.push({ type: 'floor' }); break; }
  }
  return ev;
}

/**
 * Velocity that sends the ball from `from` to land at (tx, tz) on the table after `t` seconds
 * (ignoring the small drag). Raises the arc until it clears the net when the shot crosses it.
 */
export function aimVelocity(from: { x: number; y: number; z: number }, tx: number, tz: number, t: number): { vx: number; vy: number; vz: number } {
  let T = t;
  for (let k = 0; k < 12; k++) {
    const vx = (tx - from.x) / T, vz = (tz - from.z) / T;
    const vy = (BALL_R - from.y + 0.5 * G * T * T) / T;
    if (Math.sign(from.x) === Math.sign(tx)) return { vx, vy, vz };
    const tNet = -from.x / vx;
    const yNet = from.y + vy * tNet - 0.5 * G * tNet * tNet;
    if (yNet > NET_H + BALL_R + 0.04) return { vx: vx * 1.012, vy, vz: vz * 1.012 };
    T *= 1.12;
  }
  const vx = (tx - from.x) / T, vz = (tz - from.z) / T;
  return { vx, vy: (BALL_R - from.y + 0.5 * G * T * T) / T, vz };
}

// ---------------------------------------------------------------- rally rules
export interface Rally {
  lastHitter: Side | null;
  /** Bounces on each side since the last hit. */
  bounces: [number, number];
  serving: boolean;
  server: Side;
}

export const newRally = (server: Side): Rally => ({ lastHitter: null, bounces: [0, 0], serving: true, server });

export function onHit(r: Rally, by: Side): Side | null {
  // Hitting before the ball bounced on your side (volley) loses the point — except the serve.
  if (r.lastHitter !== null && r.lastHitter !== by && r.bounces[by] === 0) return (1 - by) as Side;
  r.lastHitter = by;
  r.bounces = [0, 0];
  return null;
}

/** Apply a physics event; returns the side that wins the point, or null if play continues. */
export function onEvent(r: Rally, e: Event): Side | null {
  if (r.lastHitter === null) return null;
  const hitter = r.lastHitter, receiver = (1 - hitter) as Side;
  if (e.type === 'net') return receiver;
  if (e.type === 'floor') return r.bounces[receiver] > 0 ? hitter : receiver;
  r.bounces[e.side]++;
  if (e.side === hitter) return r.serving && r.bounces[hitter] === 1 && hitter === r.server ? null : receiver; // own-side bounce (serves bounce once on your side first)
  if (r.bounces[receiver] >= 2) return hitter;
  r.serving = false;
  return null;
}

export interface Match { score: [number, number]; server: Side; winner: Side | null }

export const newMatch = (): Match => ({ score: [0, 0], server: 0, winner: null });

/** Award a point: games to 11, win by 2; serve changes every 2 points (every point at 10-10). */
export function award(m: Match, to: Side): Match {
  m.score[to]++;
  const [a, b] = m.score;
  if ((a >= 11 || b >= 11) && Math.abs(a - b) >= 2) m.winner = a > b ? 0 : 1;
  const total = a + b;
  const deuce = a >= 10 && b >= 10;
  if (deuce || total % 2 === 0) m.server = (1 - m.server) as Side;
  return m;
}
