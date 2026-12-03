// Pure 1v1 football simulation: two field players and two auto goalkeepers on a full-size pitch.
// The view feeds player input and renders the state; tests and the smoke run let both sides be AI.
import { PITCH, GOAL, BALL_R, newBall, stepBall, type Ball, type Side } from './physics';
import { newMatch, onBallEvent, tickMatch, touch, resume, type Match, type Restart } from './rules';
import {
  newAgent, tickTimers, steer, canControl, dribble, kick, startLunge, keeperThink, startDive, keeperSave, parry,
  clampToBox, dist, dirOf, angleOf, ownGoalX, inward, SPEED, CONTROL_R, KICK_R, TACKLE_R, type Agent,
} from './agents';
import { fieldAI, type Intent } from './ai';

export interface PlayerInput {
  /** Desired direction in pitch space (|m| ≤ 1). */
  mx: number; mz: number;
  sprint: boolean;
  /** Shot power 0..1 released this frame, or null. */
  shoot: number | null;
  tackle: boolean;
}

export type SimEvent =
  | { type: 'kick'; who: number; power: number }
  | { type: 'lunge'; who: number }
  | { type: 'tackle'; who: number; won: boolean }
  | { type: 'dive'; who: number }
  | { type: 'save'; who: number; kind: 'catch' | 'parry' }
  | { type: 'goal'; scorer: Side }
  | { type: 'whistle'; restart: Restart }
  | { type: 'post' }
  | { type: 'end'; winner: Side | 'draw' };

export interface SimOptions { duration?: number; goalsToWin?: number; skill?: number; rng?: () => number; autoPlayer?: boolean }

const H = 1 / 60;
const THINK = 1 / 15;
const STEAL_RATE = 2.2;
export const P0 = 0, AI = 1, K0 = 2, K1 = 3;

/** Shot target for the human: the facing ray, nudged into the goal mouth when roughly on target. */
export function assistAim(a: Agent, b: Ball): [number, number] {
  const gx = -ownGoalX(a.side), i = inward(a.side);
  const [fx, fz] = dirOf(a.facing);
  if (fx * i > 0.25 && Math.abs(gx - b.x) < 42) {
    const zHit = b.z + (fz / fx) * (gx - b.x);
    if (Math.abs(zHit) < 15) return [gx, Math.max(-(GOAL.w / 2 - 0.45), Math.min(GOAL.w / 2 - 0.45, zHit))];
  }
  return [b.x + fx * 25, b.z + fz * 25];
}

export class FootballSim {
  ball: Ball = newBall();
  readonly agents: Agent[];
  match: Match;
  /** Agent index with the ball at their feet (or the keeper holding it). */
  owner: number | null = null;
  private intents: Intent[] = [{ mx: 0, mz: 0, sprint: false }, { mx: 0, mz: 0, sprint: false }];
  private thinkT = 0;
  private acc = 0;
  private pendingShot: { power: number; t: number } | null = null;
  private needSetup = true;
  private rng: () => number;
  private skill: number;
  private auto: boolean;

  constructor(o: SimOptions = {}) {
    this.rng = o.rng ?? Math.random;
    this.skill = o.skill ?? 0.6;
    this.auto = !!o.autoPlayer;
    this.match = newMatch(o.duration ?? 180, o.goalsToWin ?? 3, 0);
    this.agents = [newAgent(0, false, -1, 0), newAgent(1, false, 12, 0), newAgent(0, true, -PITCH.L / 2 + 1, 0), newAgent(1, true, PITCH.L / 2 - 1, 0)];
  }

  /** Advance by real time dt; returns what happened (for sounds, animations, the HUD). */
  step(dt: number, input: PlayerInput | null): SimEvent[] {
    const ev: SimEvent[] = [];
    if (input?.shoot !== null && input?.shoot !== undefined) this.pendingShot = { power: input.shoot, t: 0.28 };
    let tackle = !!input?.tackle;
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= H) {
      this.acc -= H;
      this.substep(input, tackle, ev);
      tackle = false;
    }
    return ev;
  }

  private takerIndex(r: Restart) { return r.kind === 'goalkick' ? (r.side === 0 ? K0 : K1) : r.side === 0 ? P0 : AI; }

  private setupRestart(ev: SimEvent[]) {
    const r = this.match.restart;
    this.ball = newBall(r.x, r.z);
    this.owner = null;
    this.pendingShot = null;
    const [a0, a1, k0, k1] = this.agents;
    for (const a of this.agents) { a.vx = a.vz = 0; a.lunge = a.dive = a.stun = a.hold = 0; a.kickCd = 0.2; }
    for (const k of [k0, k1]) { k.x = ownGoalX(k.side) + inward(k.side) * 1.2; k.z = 0; k.facing = angleOf(inward(k.side), 0); }
    const taker = this.agents[this.takerIndex(r)];
    if (r.kind === 'kickoff') {
      for (const a of [a0, a1]) {
        const isTaker = a === taker;
        a.x = -inward(a.side) * (isTaker ? 0.8 : 11);
        a.z = isTaker ? 0 : 2;
        a.facing = angleOf(inward(a.side), 0);
      }
    } else if (r.kind === 'goalkick') {
      taker.x = r.x; taker.z = r.z; taker.hold = 1.3;
      this.owner = this.takerIndex(r);
      const other = taker.side === 0 ? a1 : a0;
      other.x = ownGoalX(taker.side) + inward(taker.side) * 24;
      other.z = Math.max(-10, Math.min(10, other.z));
    } else {
      // Throw-in / corner: the taker stands just off the ball, on the pitch side.
      taker.x = r.x - Math.sign(r.x) * (r.kind === 'corner' ? 0.9 : 0);
      taker.z = r.z - Math.sign(r.z) * 0.9;
      taker.facing = angleOf(r.x - taker.x, r.z - taker.z);
    }
    this.keepAway(9.15);
    ev.push({ type: 'whistle', restart: r });
  }

  /** During restarts, players not taking it stay `rad` m from the ball. */
  private keepAway(rad: number) {
    const r = this.match.restart;
    const t = this.takerIndex(r);
    for (const idx of [P0, AI]) {
      if (idx === t) continue;
      const a = this.agents[idx];
      const d = dist(a, this.ball);
      if (d < rad) {
        const dx = a.x - this.ball.x || 0.01, dz = a.z - this.ball.z;
        const n = Math.hypot(dx, dz) || 1;
        a.x = this.ball.x + (dx / n) * rad; a.z = this.ball.z + (dz / n) * rad;
      }
    }
  }

  private situation(idx: number) {
    const keeperHolds: Side | null = this.owner === K0 ? 0 : this.owner === K1 ? 1 : null;
    const restart = this.match.phase === 'restart' ? this.match.restart : null;
    return {
      mine: this.owner === idx, theirs: this.owner === (idx === P0 ? AI : P0), keeperHolds, restart,
      taker: !!restart && this.takerIndex(restart) === idx,
    };
  }

  private doKick(idx: number, tx: number, tz: number, power: number, loft: number, ev: SimEvent[]) {
    const a = this.agents[idx];
    kick(a, this.ball, tx, tz, power, loft);
    this.owner = null;
    touch(this.match, a.side);
    if (this.match.phase === 'restart') resume(this.match);
    ev.push({ type: 'kick', who: idx, power });
  }

  private substep(input: PlayerInput | null, tackle: boolean, ev: SimEvent[]) {
    const m = this.match;
    const before = m.phase;
    tickMatch(m, H);
    if (m.phase === 'end') {
      if (before !== 'end') ev.push({ type: 'end', winner: m.winner! });
      return;
    }
    if (before === 'goal' && m.phase === 'restart') this.needSetup = true;
    if (this.needSetup && m.phase === 'restart') { this.needSetup = false; this.setupRestart(ev); }
    for (const a of this.agents) tickTimers(a, H);
    const b = this.ball;
    const live = m.phase === 'play' || m.phase === 'restart';

    // ---- field players: intents
    this.thinkT -= H;
    if (this.thinkT <= 0) {
      this.thinkT = THINK;
      this.intents[1] = fieldAI(this.agents[AI], this.agents[P0], this.agents[K0], b, this.situation(AI), this.skill, this.rng, THINK);
      if (this.auto) this.intents[0] = fieldAI(this.agents[P0], this.agents[AI], this.agents[K1], b, this.situation(P0), this.skill, this.rng, THINK);
    }
    const human: Intent | null = !this.auto && input ? { mx: input.mx, mz: input.mz, sprint: input.sprint, tackle } : null;
    for (const idx of [P0, AI]) {
      const a = this.agents[idx];
      const it = idx === P0 && human ? human : this.intents[idx];
      const owner = this.owner === idx;
      const speed = !live ? SPEED.jog * 0.5 : it.sprint ? (owner ? SPEED.dribble : SPEED.sprint) : SPEED.jog * (owner ? 0.92 : 1);
      if (live && it.tackle && !owner && m.phase === 'play') {
        if (dist(a, b) < 3.5) a.facing = angleOf(b.x - a.x, b.z - a.z);
        if (startLunge(a)) ev.push({ type: 'lunge', who: idx });
      }
      steer(a, it.mx, it.mz, speed * (idx === AI || this.auto ? 0.92 + 0.08 * this.skill : 1), H);
      if (live && it.shoot && (owner || (dist(a, b) < KICK_R && b.y < 1))) this.doKick(idx, it.shoot.x, it.shoot.z, it.shoot.power, it.shoot.loft, ev);
    }
    if (m.phase === 'restart') this.keepAway(9.15);

    // ---- human shot (buffered briefly so a slightly early release still connects)
    if (this.pendingShot && live) {
      const a = this.agents[P0];
      this.pendingShot.t -= H;
      if (this.owner === P0 || (dist(a, b) < KICK_R && b.y < 1 && a.stun <= 0)) {
        const [tx, tz] = assistAim(a, b);
        const p = this.pendingShot.power;
        this.doKick(P0, tx, tz, p, 0.04 + p * 0.12 + (Math.abs(tx - b.x) > 26 ? 0.05 : 0), ev);
        this.pendingShot = null;
      } else if (this.pendingShot.t <= 0) this.pendingShot = null;
    }

    // ---- keepers
    for (const idx of [K0, K1]) {
      const k = this.agents[idx];
      if (this.owner === idx) {
        const [fx, fz] = dirOf(k.facing);
        Object.assign(b, { x: k.x + fx * 0.35, y: 1.0, z: k.z + fz * 0.35, vx: 0, vy: 0, vz: 0 });
        k.hold -= H;
        k.vx = k.vz = 0;
        if (k.hold <= 0) {
          const i = inward(k.side);
          this.doKick(idx, k.x + i * 40, (this.rng() - 0.5) * 30, 0.5 + this.rng() * 0.15, 0.42, ev);
        }
        continue;
      }
      const threat = this.owner === (k.side === 0 ? AI : P0);
      const t = m.phase === 'goal' ? { mx: 0, mz: 0, speed: 0, dive: false } : keeperThink(k, b, threat);
      if (t.dive) { startDive(k, t.mz, t.speed); ev.push({ type: 'dive', who: idx }); }
      steer(k, t.mx, t.mz, t.speed, H);
      clampToBox(k);
      if (m.phase !== 'play') continue;
      const dribbled = this.owner === P0 || this.owner === AI;
      const res = keeperSave(k, b, dribbled ? this.rng() * 2.6 : this.rng());
      if (res === 'catch') {
        this.owner = idx; k.hold = 1.3; k.facing = angleOf(inward(k.side), 0);
        touch(m, k.side);
        ev.push({ type: 'save', who: idx, kind: 'catch' });
      } else if (res === 'parry') {
        parry(k, b, this.rng());
        this.owner = null;
        touch(m, k.side);
        ev.push({ type: 'save', who: idx, kind: 'parry' });
      }
    }

    // ---- tackles, ball control
    if (live && this.owner !== K0 && this.owner !== K1) {
      for (const idx of [P0, AI]) {
        const a = this.agents[idx];
        if (a.lunge <= 0 || this.owner === idx || dist(a, b) > TACKLE_R || b.y > 0.8) continue;
        const victim = this.owner;
        // Against a dribbler a tackle is a 50/50 (a little better for the human); loose balls are won.
        if (victim !== null && this.rng() > (idx === P0 && !this.auto ? 0.6 : 0.5)) {
          a.lunge = 0; a.stun = 0.55;
          ev.push({ type: 'tackle', who: idx, won: false });
          continue;
        }
        const [fx, fz] = dirOf(a.facing);
        b.vx = fx * 7 + (this.rng() - 0.5) * 3; b.vz = fz * 7 + (this.rng() - 0.5) * 3; b.vy = 1.2;
        if (victim !== null) this.agents[victim].stun = 0.75;
        this.owner = null;
        a.lunge = 0; a.kickCd = 0.25;
        touch(m, a.side);
        ev.push({ type: 'tackle', who: idx, won: true });
      }
      if (this.owner !== null) {
        const a = this.agents[this.owner];
        if (a.stun > 0 || dist(a, b) > CONTROL_R * 1.8) this.owner = null;
      }
      // A defender standing in the ball's path can nick it off the dribbler's feet.
      if ((this.owner === P0 || this.owner === AI) && m.phase === 'play') {
        const d = this.agents[this.owner === P0 ? AI : P0];
        if (d.stun <= 0 && d.lunge <= 0 && dist(d, b) < 0.7 && this.rng() < 1 - Math.exp(-STEAL_RATE * H)) {
          this.agents[this.owner].kickCd = 0.4;
          this.owner = null;
          touch(m, d.side);
          ev.push({ type: 'tackle', who: this.owner === P0 ? AI : P0, won: true });
        }
      }
      if (this.owner === null) {
        let best: number | null = null, bd = Infinity;
        for (const idx of [P0, AI]) {
          const a = this.agents[idx];
          if (!canControl(a, b)) continue;
          if (m.phase === 'restart' && this.takerIndex(m.restart) !== idx) continue;
          const d = dist(a, b);
          if (d < bd) { bd = d; best = idx; }
        }
        if (best !== null) {
          this.owner = best;
          touch(m, this.agents[best].side);
          if (m.phase === 'restart') resume(m);
        }
      }
      if (this.owner === P0 || this.owner === AI) dribble(this.agents[this.owner], b);
    }

    // ---- ball
    if (this.owner === K0 || this.owner === K1) return;
    if (m.phase === 'restart') { Object.assign(b, { y: BALL_R, vx: 0, vy: 0, vz: 0 }); return; }
    for (const e of stepBall(b, H)) {
      if (e.type === 'post') ev.push({ type: 'post' });
      if (!onBallEvent(m, e)) continue;
      this.owner = null;
      if (e.type === 'goal') ev.push({ type: 'goal', scorer: e.scorer });
      else this.setupRestart(ev);
      break;
    }
  }
}
