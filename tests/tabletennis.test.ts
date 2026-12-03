import { describe, it, expect } from 'vitest';
import { stepBall, aimVelocity, newRally, onHit, onEvent, newMatch, award, NET_H, TABLE, type BallState, type Event } from '../src/minigames/tabletennis/physics';

function fly(b: BallState, seconds: number): Event[] {
  const all: Event[] = [];
  for (let t = 0; t < seconds; t += 1 / 120) { const e = stepBall(b, 1 / 120); all.push(...e); if (e.some((x) => x.type === 'floor')) break; }
  return all;
}

describe('table tennis physics', () => {
  it('a dropped ball bounces lower each time', () => {
    const b: BallState = { x: 0.5, y: 0.5, z: 0, vx: 0, vy: 0, vz: 0 };
    let peak = 0, peaks: number[] = [], up = false;
    for (let t = 0; t < 2.5; t += 1 / 240) {
      stepBall(b, 1 / 240);
      if (b.vy > 0) { up = true; peak = Math.max(peak, b.y); } else if (up) { peaks.push(peak); peak = 0; up = false; }
    }
    expect(peaks.length).toBeGreaterThanOrEqual(2);
    expect(peaks[1]).toBeLessThan(peaks[0]);
    expect(peaks[0]).toBeLessThan(0.5);
  });

  it('aimVelocity lands the ball near the target and clears the net', () => {
    const from = { x: -1.6, y: 0.3, z: 0.2 };
    const v = aimVelocity(from, 0.8, -0.3, 0.5);
    const b: BallState = { ...from, ...v };
    const ev = fly(b, 2);
    expect(ev.some((e) => e.type === 'net')).toBe(false);
    const first = ev.find((e) => e.type === 'bounce');
    expect(first).toEqual({ type: 'bounce', side: 1 });
  });

  it('a low flat shot into the net is stopped by the net', () => {
    const b: BallState = { x: -0.6, y: NET_H * 0.5, z: 0, vx: 6, vy: 0, vz: 0 };
    expect(fly(b, 1).some((e) => e.type === 'net')).toBe(true);
  });

  it('balls off the end reach the floor', () => {
    const b: BallState = { x: TABLE.L / 2 + 0.1, y: 0.3, z: 0, vx: 2, vy: 0, vz: 0 };
    expect(fly(b, 2).some((e) => e.type === 'floor')).toBe(true);
  });
});

describe('table tennis rules', () => {
  it('good return then the receiver misses: point to the hitter', () => {
    const r = newRally(0);
    onHit(r, 0);
    expect(onEvent(r, { type: 'bounce', side: 0 })).toBeNull(); // serve bounces on own side first
    expect(onEvent(r, { type: 'bounce', side: 1 })).toBeNull();
    expect(onEvent(r, { type: 'floor' })).toBe(0);
  });

  it('net or own-side bounce in a rally loses the point', () => {
    const r = newRally(0);
    onHit(r, 0); onEvent(r, { type: 'bounce', side: 0 }); onEvent(r, { type: 'bounce', side: 1 });
    expect(onHit(r, 1)).toBeNull();
    expect(onEvent(r, { type: 'bounce', side: 1 })).toBe(0); // AI hit it into its own side
    const r2 = newRally(1);
    onHit(r2, 1);
    expect(onEvent(r2, { type: 'net' })).toBe(0);
  });

  it('double bounce on the receiver side wins for the hitter; volleys lose', () => {
    const r = newRally(1);
    onHit(r, 1); onEvent(r, { type: 'bounce', side: 1 }); onEvent(r, { type: 'bounce', side: 0 });
    expect(onEvent(r, { type: 'bounce', side: 0 })).toBe(1);
    const v = newRally(0);
    onHit(v, 0); onEvent(v, { type: 'bounce', side: 0 }); onEvent(v, { type: 'bounce', side: 1 }); onHit(v, 1);
    expect(onHit(v, 0)).toBe(1); // volley before it bounced on my side
  });

  it('games to 11, win by 2, serve every 2 points', () => {
    const m = newMatch();
    award(m, 0); expect(m.server).toBe(0);
    award(m, 1); expect(m.server).toBe(1);
    for (let i = 0; i < 9; i++) award(m, 0);
    expect(m.winner).toBeNull(); // 10-1
    award(m, 0);
    expect(m.winner).toBe(0); // 11-1
    const d = newMatch();
    for (let i = 0; i < 10; i++) { award(d, 0); award(d, 1); }
    award(d, 0);
    expect(d.winner).toBeNull();
    award(d, 0);
    expect(d.winner).toBe(0);
  });
});
