// Pure field-player AI for 1v1 football: intercept loose balls, dribble at goal and around the
// defender, shoot at the corner away from the keeper, and defend goal-side with timed tackles.
import { GOAL, trajectory, type Ball } from './physics';
import { dist, ownGoalX, inward, SPEED, type Agent } from './agents';
import type { Restart } from './rules';

export interface Intent {
  mx: number; mz: number; sprint: boolean;
  shoot?: { x: number; z: number; power: number; loft: number };
  tackle?: boolean;
}

export interface Situation {
  /** I have the ball at my feet. */
  mine: boolean;
  /** The opponent's field player has it. */
  theirs: boolean;
  /** Which keeper holds the ball (side), if any. */
  keeperHolds: 0 | 1 | null;
  /** Restart in progress (null during open play). */
  restart: Restart | null;
  /** I'm the one taking the restart. */
  taker: boolean;
}

const toward = (a: { x: number; z: number }, x: number, z: number, sprint: boolean): Intent => {
  const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz);
  if (d < 0.25) return { mx: 0, mz: 0, sprint: false };
  const k = d < 1.5 ? d / 1.5 : 1;
  return { mx: (dx / d) * k, mz: (dz / d) * k, sprint };
};

/** First point on the ball's path this player can reach in time. */
export function intercept(me: Agent, b: Ball, speed: number): { x: number; z: number } {
  const path = trajectory(b, 3, 0.1);
  for (const p of path) if (p.y < 1.3 && dist(me, p) <= speed * p.t + 0.6) return p;
  return path[path.length - 1];
}

/**
 * Decide what the AI field player does this "think" tick. `skill` 0..1 scales accuracy and
 * aggression; `r` is a random source in [0, 1).
 */
export function fieldAI(me: Agent, opp: Agent, oppKeeper: Agent, b: Ball, s: Situation, skill: number, r: () => number, thinkDt: number): Intent {
  const i = inward(me.side);
  const myGoal = ownGoalX(me.side), theirGoal = -myGoal;

  if (s.restart) {
    if (!s.taker) {
      // Stand 10+ m off the ball, goal-side.
      const dx = myGoal - b.x, dz = -b.z, d = Math.hypot(dx, dz) || 1;
      const k = Math.min(1, 11 / d);
      return toward(me, b.x + dx * k, b.z + dz * k, false);
    }
    if (s.restart.kind === 'goalkick') return { mx: 0, mz: 0, sprint: false };
    // Walk round behind the ball (relative to a point upfield), then run through it to restart.
    const ux = theirGoal - b.x, uz = -b.z * 1.5, ul = Math.hypot(ux, uz) || 1;
    const dx = ux / ul, dz = uz / ul;
    const bx = b.x - dx * 0.65, bz = b.z - dz * 0.65;
    if (dist(me, { x: bx, z: bz }) > 0.35 && dist(me, b) > 0.75) return toward(me, bx, bz, true);
    return { mx: dx, mz: dz, sprint: false };
  }

  if (s.keeperHolds !== null) {
    // Mine: push up to receive. Theirs: drop back to midfield.
    const x = s.keeperHolds === me.side ? myGoal + i * 48 : myGoal + i * 30;
    return toward(me, x, Math.max(-12, Math.min(12, b.z * 0.4)), false);
  }

  if (s.mine) {
    const toGoal = Math.hypot(theirGoal - me.x, me.z);
    const pressed = dist(opp, me) < 1.9;
    if ((toGoal < 19 + 7 * skill && Math.abs(me.z) < 17) || (pressed && toGoal < 28 && r() < 0.5)) {
      const far = oppKeeper.z > 0 ? -1 : 1;
      const spread = 0.35 + 1.5 * (1 - skill);
      const z = far * (GOAL.w / 2 - 0.75) + (r() - 0.5) * 2 * spread;
      const power = Math.max(0.55, Math.min(0.95, 0.42 + toGoal / 38));
      return { mx: 0, mz: 0, sprint: false, shoot: { x: theirGoal, z, power, loft: 0.04 + power * 0.11 } };
    }
    // Dribble at goal; sidestep a defender standing in the way.
    let tz = Math.max(-9, Math.min(9, me.z * 0.6));
    const ahead = (opp.x - me.x) * i;
    if (ahead > 0 && ahead < 7 && Math.abs(opp.z - me.z) < 3.2) tz = me.z + (opp.z > me.z ? -9 : 9);
    return toward(me, theirGoal, tz, true);
  }

  if (s.theirs) {
    // Goal-side of the ball; lunge when close (rate scales with skill).
    const dx = myGoal - b.x, dz = -b.z, d = Math.hypot(dx, dz) || 1;
    const close = dist(me, b);
    const rate = 0.9 + 1.8 * skill;
    if (close < 2.1 && me.tackleCd <= 0 && r() < 1 - Math.exp(-rate * thinkDt)) return { mx: 0, mz: 0, sprint: false, tackle: true };
    const gap = close < 4 ? 1.2 : 1.8;
    return toward(me, b.x + (dx / d) * gap, b.z + (dz / d) * gap, close > 3);
  }

  // Loose ball: get there first.
  const p = intercept(me, b, SPEED.sprint * (0.85 + 0.15 * skill));
  return toward(me, p.x, p.z, true);
}
