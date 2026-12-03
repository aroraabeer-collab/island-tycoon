import { describe, it, expect } from 'vitest';
import { PITCH, GOAL, BALL_R, newBall, stepBall, launch, trajectory, type BallEvent } from '../src/minigames/football/physics';
import { newMatch, onBallEvent, tickMatch, touch, resume, GOAL_PAUSE } from '../src/minigames/football/rules';
import { newAgent, keeperSave, shotOnGoal, canControl, steer, SPEED } from '../src/minigames/football/agents';
import { FootballSim, assistAim, type SimEvent } from '../src/minigames/football/sim';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function run(b: ReturnType<typeof newBall>, seconds: number): BallEvent[] {
  const ev: BallEvent[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) ev.push(...stepBall(b, 1 / 60));
  return ev;
}

describe('football ball physics', () => {
  it('a ground pass decelerates and stops', () => {
    const b = newBall(-20, 0);
    launch(b, 0, 0, 10, 0);
    run(b, 12);
    expect(Math.hypot(b.vx, b.vz)).toBe(0);
    expect(b.x).toBeGreaterThan(-12);
    expect(b.x).toBeLessThan(5);
    expect(b.y).toBeCloseTo(BALL_R, 3);
  });

  it('a lofted ball bounces lower each time', () => {
    const b = newBall(-30, 0);
    launch(b, 0, 0, 20, 0.6);
    const bounces = run(b, 6).filter((e) => e.type === 'bounce').map((e) => (e as { speed: number }).speed);
    expect(bounces.length).toBeGreaterThan(1);
    expect(bounces[1]).toBeLessThan(bounces[0]);
  });

  it('a shot between the posts is a goal for the attacking side, and stays in the net', () => {
    const b = newBall(PITCH.L / 2 - 16, 2);
    launch(b, PITCH.L / 2, 1, 25, 0.08);
    const ev = run(b, 3);
    expect(ev.some((e) => e.type === 'goal' && e.scorer === 0)).toBe(true);
    expect(b.x).toBeGreaterThan(PITCH.L / 2);
    expect(b.x).toBeLessThan(PITCH.L / 2 + GOAL.depth);
    const left = newBall(-PITCH.L / 2 + 12, 0);
    launch(left, -PITCH.L / 2, 0, 20, 0.05);
    expect(run(left, 3).some((e) => e.type === 'goal' && e.scorer === 1)).toBe(true);
  });

  it('wide and high shots go out over the goal line; the touchline is detected', () => {
    const wide = newBall(30, 0);
    launch(wide, PITCH.L / 2, 12, 25, 0.05);
    const e1 = run(wide, 3);
    expect(e1.some((e) => e.type === 'goal')).toBe(false);
    expect(e1.some((e) => e.type === 'out' && e.line === 'goal')).toBe(true);
    const high = newBall(40, 0);
    launch(high, PITCH.L / 2, 0, 28, 0.5);
    expect(run(high, 3).some((e) => e.type === 'goal')).toBe(false);
    const side = newBall(0, 20);
    launch(side, 0, 40, 15, 0);
    expect(run(side, 3).some((e) => e.type === 'out' && e.line === 'touch')).toBe(true);
  });

  it('hits the post and bounces back into play', () => {
    const b = newBall(PITCH.L / 2 - 10, GOAL.w / 2 + 0.05);
    launch(b, PITCH.L / 2, GOAL.w / 2 + 0.05, 20, 0.02);
    const ev = run(b, 1.2);
    expect(ev.some((e) => e.type === 'post')).toBe(true);
    expect(b.x).toBeLessThan(PITCH.L / 2);
  });

  it('trajectory prediction matches simulation', () => {
    const b = newBall(0, 0);
    launch(b, 30, 10, 18, 0.2);
    const path = trajectory(b, 2, 0.5);
    run(b, 2);
    const last = path[path.length - 1];
    expect(Math.abs(last.x - b.x)).toBeLessThan(0.5);
  });
});

describe('football rules', () => {
  it('scores, pauses, restarts with a kick-off for the side that conceded, and ends at the goal limit', () => {
    const m = newMatch(180, 2);
    resume(m);
    touch(m, 0);
    expect(onBallEvent(m, { type: 'goal', scorer: 0 })).toBe(true);
    expect(m.score).toEqual([1, 0]);
    expect(m.phase).toBe('goal');
    for (let t = 0; t < GOAL_PAUSE + 0.1; t += 0.05) tickMatch(m, 0.05);
    expect(m.phase).toBe('restart');
    expect(m.restart).toMatchObject({ kind: 'kickoff', side: 1 });
    resume(m);
    onBallEvent(m, { type: 'goal', scorer: 0 });
    for (let t = 0; t < GOAL_PAUSE + 0.1; t += 0.05) tickMatch(m, 0.05);
    expect(m.phase).toBe('end');
    expect(m.winner).toBe(0);
  });

  it('awards throw-ins, goal kicks and corners correctly', () => {
    const m = newMatch();
    resume(m); touch(m, 0);
    onBallEvent(m, { type: 'out', line: 'touch', x: 10, z: 34.5 });
    expect(m.restart).toMatchObject({ kind: 'throw', side: 1 });
    resume(m); touch(m, 0); // side 0 shoots wide of the +x goal
    onBallEvent(m, { type: 'out', line: 'goal', x: 52.6, z: 9 });
    expect(m.restart).toMatchObject({ kind: 'goalkick', side: 1 });
    resume(m); touch(m, 1); // side 1 puts it behind its own goal line
    onBallEvent(m, { type: 'out', line: 'goal', x: 52.6, z: -9 });
    expect(m.restart.kind).toBe('corner');
    expect(m.restart.side).toBe(0);
    expect(m.restart.z).toBeLessThan(0);
  });

  it('the clock runs out to a result', () => {
    const m = newMatch(5);
    resume(m);
    for (let t = 0; t < 6; t += 0.1) tickMatch(m, 0.1);
    expect(m.phase).toBe('end');
    expect(m.winner).toBe('draw');
  });
});

describe('football agents', () => {
  it('accelerates toward a target speed and can only control a nearby, slow-ish ball', () => {
    const a = newAgent(0, false, 0, 0);
    for (let i = 0; i < 60; i++) steer(a, 1, 0, SPEED.sprint, 1 / 60);
    expect(Math.hypot(a.vx, a.vz)).toBeCloseTo(SPEED.sprint, 1);
    const b = newBall(a.x + 0.5, a.z);
    b.vx = a.vx;
    expect(canControl(a, b)).toBe(true);
    b.x += 2;
    expect(canControl(a, b)).toBe(false);
  });

  it('the keeper reads a shot and saves a slow one more often than a rocket', () => {
    const k = newAgent(1, true, PITCH.L / 2 - 0.6, 0);
    const b = newBall(PITCH.L / 2 - 15, 0);
    launch(b, PITCH.L / 2, 0.5, 15, 0.05);
    const s = shotOnGoal(k, b)!;
    expect(s).not.toBeNull();
    expect(Math.abs(s.z - 0.5)).toBeLessThan(0.2);
    let slow = 0, fast = 0;
    for (let i = 0; i < 200; i++) {
      const r = i / 200;
      const kb = newBall(k.x - 0.3, 0); kb.vx = 10; kb.y = 1;
      k.kickCd = 0; if (keeperSave(k, kb, r) !== 'miss') slow++;
      kb.vx = 31; k.kickCd = 0; if (keeperSave(k, kb, r) !== 'miss') fast++;
    }
    expect(slow).toBeGreaterThan(fast);
    expect(fast).toBeGreaterThan(30);
  });

  it('aim assist puts an on-target shot inside the posts', () => {
    const a = newAgent(0, false, 35, 6);
    a.facing = Math.atan2(1, -0.3); // toward the +x goal, slightly left
    const [x, z] = assistAim(a, newBall(35.5, 6));
    expect(x).toBe(PITCH.L / 2);
    expect(Math.abs(z)).toBeLessThan(GOAL.w / 2);
  });
});

describe('football simulation', () => {
  it('AI vs AI plays a sane 3-minute match: goals, saves, restarts, no NaN', () => {
    let goals = 0, kicks = 0, saves = 0, whistles = 0, ended = false;
    const totals = { goals: 0 };
    for (const seed of [1, 2, 3]) {
      const sim = new FootballSim({ rng: rng(seed), autoPlayer: true, goalsToWin: 99, duration: 180 });
      for (let t = 0; t < 300 && !ended; t += 1 / 30) {
        for (const e of sim.step(1 / 30, null) as SimEvent[]) {
          if (e.type === 'goal') goals++;
          if (e.type === 'kick') kicks++;
          if (e.type === 'save') saves++;
          if (e.type === 'whistle') whistles++;
          if (e.type === 'end') ended = true;
        }
        const b = sim.ball;
        expect(Number.isFinite(b.x + b.y + b.z)).toBe(true);
        expect(Math.abs(b.x)).toBeLessThan(PITCH.L / 2 + 8);
        expect(Math.abs(b.z)).toBeLessThan(PITCH.W / 2 + 6);
        for (const a of sim.agents) expect(Number.isFinite(a.x + a.z)).toBe(true);
      }
      expect(ended, `seed ${seed}: ${sim.match.phase} ${sim.match.clock.toFixed(0)}s ${sim.match.score}`).toBe(true);
      expect(sim.match.score[0] + sim.match.score[1]).toBe(goals - totals.goals);
      totals.goals = goals;
      ended = false;
    }
    expect(goals).toBeGreaterThan(0);
    expect(kicks).toBeGreaterThan(10);
    expect(saves).toBeGreaterThan(0);
    expect(whistles).toBeGreaterThan(3);
  }, 60_000); // ~1 s normally; generous for slow/busy machines

  it('a human can dribble from kick-off and get a shot away that the keeper has to deal with', () => {
    const sim = new FootballSim({ rng: rng(7), skill: 0 });
    let shotAt: number | null = null, outcome = '';
    for (let t = 0; t < 20 && !outcome; t += 1 / 60) {
      const me = sim.agents[0];
      sim.agents[1].x = -40; sim.agents[1].z = 30; // AI stays out of the way
      const near = PITCH.L / 2 - me.x < 15;
      for (const e of sim.step(1 / 60, { mx: 1, mz: (2 - me.z) * 0.2, sprint: true, shoot: near && sim.owner === 0 ? 0.8 : null, tackle: false })) {
        if (e.type === 'kick' && e.who === 0) shotAt = me.x;
        if (shotAt !== null && (e.type === 'goal' || e.type === 'save' || e.type === 'whistle')) outcome = e.type;
      }
    }
    expect(shotAt).not.toBeNull();
    expect(PITCH.L / 2 - shotAt!).toBeLessThan(16);
    expect(['goal', 'save', 'whistle']).toContain(outcome);
  });
});
