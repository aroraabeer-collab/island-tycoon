// Pure football agents: acceleration-limited movement, ball control (dribbling), kicks, sliding
// tackles and the goalkeeper (positioning, diving, saving, distribution). Frame: see physics.ts.
// Facing angle f: direction (sin f, cos f) in (x, z), the same convention as three's rotation.y.
import { PITCH, GOAL, BOX, BALL_R, launch, ballSpeed, groundSpeed, type Ball, type Side } from './physics';

export interface Agent {
  side: Side;
  keeper: boolean;
  x: number; z: number; vx: number; vz: number; facing: number;
  kickCd: number; stun: number; lunge: number; tackleCd: number; dive: number; hold: number;
}

export const SPEED = { jog: 5.4, sprint: 7.9, dribble: 7.0, keeper: 5.2, lunge: 9.5, dive: 7.2 };
const ACCEL = 22;
const TURN = 11;
export const CONTROL_R = 0.8;
export const KICK_R = 1.2;
export const TACKLE_R = 1.35;

export const newAgent = (side: Side, keeper: boolean, x: number, z: number): Agent => ({
  side, keeper, x, z, vx: 0, vz: 0, facing: side === 0 ? Math.PI / 2 : -Math.PI / 2,
  kickCd: 0, stun: 0, lunge: 0, tackleCd: 0, dive: 0, hold: 0,
});

export const dirOf = (f: number): [number, number] => [Math.sin(f), Math.cos(f)];
export const angleOf = (dx: number, dz: number) => Math.atan2(dx, dz);
export const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
/** x of the goal this side defends, and the direction from that goal into the field. */
export const ownGoalX = (s: Side) => (s === 0 ? -PITCH.L / 2 : PITCH.L / 2);
export const inward = (s: Side) => (s === 0 ? 1 : -1);

function wrap(a: number) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

export function turnToward(a: Agent, target: number, dt: number, rate = TURN) {
  const d = wrap(target - a.facing);
  a.facing = wrap(a.facing + Math.max(-rate * dt, Math.min(rate * dt, d)));
}

export function tickTimers(a: Agent, dt: number) {
  const wasLunging = a.lunge > 0 || a.dive > 0;
  a.kickCd = Math.max(0, a.kickCd - dt);
  a.stun = Math.max(0, a.stun - dt);
  a.lunge = Math.max(0, a.lunge - dt);
  a.dive = Math.max(0, a.dive - dt);
  a.tackleCd = Math.max(0, a.tackleCd - dt);
  if (wasLunging && a.lunge === 0 && a.dive === 0) { a.vx *= 0.25; a.vz *= 0.25; a.stun = Math.max(a.stun, a.keeper ? 0.2 : 0.35); }
}

/** Move toward a desired direction (|m| ≤ 1) at up to maxSpeed. Lunges/dives just carry momentum. */
export function steer(a: Agent, mx: number, mz: number, maxSpeed: number, dt: number) {
  if (a.lunge <= 0 && a.dive <= 0) {
    const k = a.stun > 0 ? 0.35 : 1;
    const len = Math.hypot(mx, mz);
    const s = len > 1 ? 1 / len : 1;
    const dvx = mx * s * maxSpeed * k - a.vx, dvz = mz * s * maxSpeed * k - a.vz;
    const d = Math.hypot(dvx, dvz), max = ACCEL * dt;
    const f = d > max ? max / d : 1;
    a.vx += dvx * f; a.vz += dvz * f;
    if (Math.hypot(a.vx, a.vz) > 0.6) turnToward(a, angleOf(a.vx, a.vz), dt);
  }
  a.x += a.vx * dt; a.z += a.vz * dt;
  // Players may run a little beyond the lines (restarts are taken from them) but not into the stands.
  a.x = Math.max(-PITCH.L / 2 - 3, Math.min(PITCH.L / 2 + 3, a.x));
  a.z = Math.max(-PITCH.W / 2 - 2.5, Math.min(PITCH.W / 2 + 2.5, a.z));
}

/** Can this field player take the ball under control right now? */
export function canControl(a: Agent, b: Ball): boolean {
  if (a.kickCd > 0 || a.stun > 0 || b.y > 0.7) return false;
  if (dist(a, b) > CONTROL_R) return false;
  return Math.hypot(b.vx - a.vx, b.vz - a.vz) < 9.5;
}

/** Keep the ball at the player's feet, just ahead of them. */
export function dribble(a: Agent, b: Ball) {
  const [fx, fz] = dirOf(a.facing);
  const tx = a.x + fx * 0.6, tz = a.z + fz * 0.6;
  b.vx = a.vx + (tx - b.x) * 10;
  b.vz = a.vz + (tz - b.z) * 10;
  if (b.y > BALL_R + 0.05) b.vy = Math.min(b.vy, 0);
}

/** Ball speed (m/s) for a kick of power 0..1. */
export const shotSpeed = (power: number) => 8 + 20 * Math.max(0, Math.min(1, power));

/** Strike the ball toward (tx, tz). power 0..1 sets speed; loft (radians) the lift. */
export function kick(a: Agent, b: Ball, tx: number, tz: number, power: number, loft: number) {
  launch(b, tx, tz, shotSpeed(power), loft);
  a.facing = angleOf(tx - a.x, tz - a.z);
  a.kickCd = 0.35;
}

/** Start a sliding tackle in the facing direction. */
export function startLunge(a: Agent): boolean {
  if (a.tackleCd > 0 || a.lunge > 0 || a.stun > 0) return false;
  const [fx, fz] = dirOf(a.facing);
  a.lunge = 0.32; a.tackleCd = 1.2;
  a.vx = fx * SPEED.lunge; a.vz = fz * SPEED.lunge;
  return true;
}

// ---------------------------------------------------------------- goalkeeper

const inBox = (s: Side, x: number, z: number) => inward(s) * (x - ownGoalX(s)) <= BOX.depth && Math.abs(z) <= BOX.w / 2;

export function clampToBox(k: Agent) {
  const gx = ownGoalX(k.side), i = inward(k.side);
  const along = Math.max(0.2, Math.min(BOX.depth - 0.5, i * (k.x - gx)));
  k.x = gx + i * along;
  k.z = Math.max(-BOX.w / 2 + 0.5, Math.min(BOX.w / 2 - 0.5, k.z));
}

/** Where the ball crosses the keeper's goal line, if it's heading there soon. */
export function shotOnGoal(k: Agent, b: Ball): { t: number; z: number; y: number } | null {
  const gx = ownGoalX(k.side) + inward(k.side) * 0.4;
  if (Math.sign(b.vx) !== -inward(k.side) || Math.abs(b.vx) < 2.5) return null;
  const t = (gx - b.x) / b.vx;
  if (t < 0 || t > 1.8) return null;
  const z = b.z + b.vz * t;
  const y = b.y + b.vy * t - 4.9 * t * t;
  if (Math.abs(z) > GOAL.w / 2 + 1.2 || y > GOAL.h + 0.6) return null;
  return { t, z, y: Math.max(BALL_R, y) };
}

/** Desired movement for the keeper (direction + speed) and whether to dive. */
export function keeperThink(k: Agent, b: Ball, threatNear: boolean): { mx: number; mz: number; speed: number; dive: boolean } {
  const gx = ownGoalX(k.side), i = inward(k.side);
  const shot = shotOnGoal(k, b);
  let tx: number, tz: number;
  if (shot) {
    tx = gx + i * 0.6;
    tz = Math.max(-GOAL.w / 2 - 0.3, Math.min(GOAL.w / 2 + 0.3, shot.z));
    const lateral = Math.abs(tz - k.z);
    // Dive at a speed that arrives where the ball will cross (not past it).
    if (k.dive <= 0 && lateral > 0.9 && shot.t < 0.6) return { mx: 0, mz: tz - k.z, speed: Math.min(SPEED.dive, lateral / Math.max(0.15, shot.t - 0.05)), dive: true };
  } else if (inBox(k.side, b.x, b.z) && groundSpeed(b) < 9 && !threatNear) {
    tx = b.x; tz = b.z; // loose ball in the box: come and claim it
  } else {
    const dx = b.x - gx, dz = b.z - 0;
    const d = Math.hypot(dx, dz) || 1;
    const off = Math.max(0.7, Math.min(5.5, d * 0.11));
    tx = gx + (dx / d) * off;
    tz = Math.max(-GOAL.w / 2 - 0.5, Math.min(GOAL.w / 2 + 0.5, (dz / d) * off * 1.6));
  }
  const dx = tx - k.x, dz = tz - k.z, d = Math.hypot(dx, dz);
  const speed = d < 0.15 ? 0 : SPEED.keeper * Math.min(1, d / 1.5);
  return { mx: d > 0 ? dx / d : 0, mz: d > 0 ? dz / d : 0, speed, dive: false };
}

export function startDive(k: Agent, dz: number, speed: number) {
  k.dive = 0.55;
  k.vx = 0; k.vz = Math.sign(dz) * Math.min(SPEED.dive, speed);
}

/** Try to save/claim the ball. Random roll `r` in [0, 1). */
export function keeperSave(k: Agent, b: Ball, r: number): 'catch' | 'parry' | 'miss' | null {
  if (k.kickCd > 0 || k.hold > 0 || !inBox(k.side, k.x, k.z)) return null;
  const reach = k.dive > 0 ? 1.7 : 0.95;
  const top = k.dive > 0 ? 2.1 : 2.5;
  if (dist(k, b) > reach || b.y > top) return null;
  const s = ballSpeed(b);
  if (s < 7) return 'catch';
  const p = Math.max(0.4, Math.min(0.95, 1.38 - s / 42)) * (k.dive > 0 ? 0.9 : 1);
  if (r >= p) { k.kickCd = 0.6; return 'miss'; }
  return s < 19 ? 'catch' : 'parry';
}

/** Deflect the ball away from goal after a parry. `r` in [0, 1). */
export function parry(k: Agent, b: Ball, r: number) {
  const i = inward(k.side);
  const s = Math.max(5, ballSpeed(b) * 0.4);
  // Push it wide, away from danger (often out for a corner) rather than back into the striker's path.
  const wide = Math.sign(b.z) || (r < 0.5 ? -1 : 1);
  b.vx = i * s * 0.3;
  b.vz = wide * s * 0.95;
  b.vy = 3 + r * 2;
  k.kickCd = 0.6;
}
