import { describe, it, expect } from 'vitest';
import { rack, step, simulate, clone, moving, R, TABLE, POCKETS, type Ball, type ShotEvents } from '../src/minigames/pool8/physics';
import { newState, resolveShot, targets, aiShot, groupOf } from '../src/minigames/pool8/rules';

const ball = (id: number, x: number, y: number, vx = 0, vy = 0): Ball => ({ id, x, y, vx, vy, pocketed: false, spin: 0 });
const ev = (): ShotEvents => ({ firstContact: null, pocketed: [], cushionsAfterContact: 0 });

describe('pool physics', () => {
  it('racks 16 balls without overlaps, 8 in the middle', () => {
    const b = rack();
    expect(b.length).toBe(16);
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) expect(Math.hypot(b[i].x - b[j].x, b[i].y - b[j].y)).toBeGreaterThanOrEqual(2 * R - 1e-9);
    const eight = b.find((x) => x.id === 8)!;
    expect(Math.abs(eight.y)).toBeLessThan(1e-9);
  });

  it('head-on collision transfers momentum (cue stops, object ball goes)', () => {
    const b = [ball(0, -0.3, 0, 2, 0), ball(1, 0, 0)];
    const e = ev();
    for (let i = 0; i < 30; i++) step(b, 1 / 60, e);
    expect(e.firstContact).toBe(1);
    expect(Math.abs(b[0].vx)).toBeLessThan(0.15);
    expect(b[1].vx).toBeGreaterThan(1.5);
  });

  it('momentum is conserved in a glancing collision (minus friction)', () => {
    const b = [ball(0, -0.2, 0.01, 3, 0), ball(1, 0, 0)];
    const e = ev();
    step(b, 0.1, e);
    const px = b[0].vx + b[1].vx;
    expect(px).toBeGreaterThan(2.7);
    expect(px).toBeLessThanOrEqual(3.0001);
  });

  it('balls roll to a stop', () => {
    const b = [ball(0, 0, 0, 1.5, 0.4)];
    const e = ev();
    for (let i = 0; i < 1200 && moving(b); i++) step(b, 1 / 60, e);
    expect(moving(b)).toBe(false);
  });

  it('stays on the table (cushions)', () => {
    const b = [ball(0, 0, 0, 5, 3)];
    const e = ev();
    for (let i = 0; i < 600; i++) {
      step(b, 1 / 60, e);
      if (!b[0].pocketed) { expect(Math.abs(b[0].x)).toBeLessThanOrEqual(TABLE.L / 2); expect(Math.abs(b[0].y)).toBeLessThanOrEqual(TABLE.W / 2); }
    }
  });

  it('a ball rolled straight at a corner pocket drops', () => {
    const p = POCKETS[5];
    const b = [ball(3, p.x - 0.5, p.y - 0.5 * (p.y / p.x), 0, 0)];
    const a = Math.atan2(p.y - b[0].y, p.x - b[0].x);
    b[0].vx = Math.cos(a) * 2; b[0].vy = Math.sin(a) * 2;
    const e = ev();
    for (let i = 0; i < 300 && !b[0].pocketed; i++) step(b, 1 / 60, e);
    expect(e.pocketed).toContain(3);
  });
});

describe('8-ball rules', () => {
  it('assigns groups on the first legal pot and keeps the turn', () => {
    const s = newState();
    const balls = rack();
    balls.find((x) => x.id === 3)!.pocketed = true;
    resolveShot(s, balls, { firstContact: 3, pocketed: [3], cushionsAfterContact: 1 });
    expect(s.groups).toEqual(['solids', 'stripes']);
    expect(s.turn).toBe(0);
  });

  it('scratch is a foul: turn passes and ball in hand', () => {
    const s = newState();
    const balls = rack();
    balls[0].pocketed = true;
    resolveShot(s, balls, { firstContact: 2, pocketed: [0], cushionsAfterContact: 0 });
    expect(s.turn).toBe(1);
    expect(s.ballInHand).toBe(true);
    expect(balls[0].pocketed).toBe(false);
  });

  it('potting the 8 early loses; potting it after clearing wins', () => {
    const early = newState();
    const balls = rack();
    balls.find((b) => b.id === 8)!.pocketed = true;
    resolveShot(early, balls, { firstContact: 1, pocketed: [8], cushionsAfterContact: 0 });
    expect(early.winner).toBe(1);

    const late = newState();
    late.groups = ['solids', 'stripes'];
    const b2 = rack();
    for (const b of b2) if (groupOf(b.id) === 'solids' || b.id === 8) b.pocketed = true;
    resolveShot(late, b2, { firstContact: 8, pocketed: [8], cushionsAfterContact: 0 });
    expect(late.winner).toBe(0);
  });

  it('targets switch to the 8 once your group is cleared', () => {
    const s = newState();
    s.groups = ['stripes', 'solids'];
    const b = rack();
    for (const x of b) if (groupOf(x.id) === 'stripes') x.pocketed = true;
    expect(targets(s, b)).toEqual([8]);
  });

  it('a skilled AI pots an easy hanging ball', () => {
    const p = POCKETS[2];
    const balls = [ball(0, 0.3, -0.2), ball(5, p.x - 0.15, p.y + 0.12), ball(12, -0.8, 0.4), ball(8, -1, -0.3)];
    const s = newState();
    s.groups = ['solids', 'stripes'];
    const shot = aiShot(s, balls, 1, () => 0.5);
    const sim = clone(balls);
    const e = simulate(sim, shot.angle, shot.power);
    expect(e.pocketed).toContain(5);
    expect(e.pocketed).not.toContain(0);
  });
});
