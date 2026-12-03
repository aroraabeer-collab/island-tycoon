// Pure football ball physics on a full-size pitch. Stadium-local frame: x along the pitch, z across,
// y up, origin on the center spot at grass level. Side 0 attacks +x, side 1 attacks -x.

export const PITCH = { L: 105, W: 68 };
export const GOAL = { w: 7.32, h: 2.44, depth: 2.2, post: 0.06 };
export const BOX = { depth: 16.5, w: 40.32 };
export const BALL_R = 0.11;
/** Advertising boards around the pitch: the ball bounces off them once it's out of play. */
export const BOARDS = { x: PITCH.L / 2 + 5, z: PITCH.W / 2 + 4 };

const G = 9.81;
const DRAG = 0.011;      // quadratic air drag (1/m)
const ROLL = 1.5;        // rolling deceleration on grass (m/s²)
const ROLL_DAMP = 0.22;  // extra linear damping while rolling (1/s)
const BOUNCE = 0.55;
const POST_E = 0.65;
const STEP = 1 / 120;

export type Side = 0 | 1;
export interface Ball { x: number; y: number; z: number; vx: number; vy: number; vz: number }
export type BallEvent =
  | { type: 'goal'; scorer: Side }
  | { type: 'out'; line: 'touch' | 'goal'; x: number; z: number }
  | { type: 'post' }
  | { type: 'bounce'; speed: number };

export const newBall = (x = 0, z = 0): Ball => ({ x, y: BALL_R, z, vx: 0, vy: 0, vz: 0 });
export const ballSpeed = (b: Ball) => Math.hypot(b.vx, b.vy, b.vz);
export const groundSpeed = (b: Ball) => Math.hypot(b.vx, b.vz);

/** Inside the goal frame volume behind the line at end `sx` (±1)? */
const inNet = (b: Ball, sx: number) => sx * b.x > PITCH.L / 2 && Math.abs(b.z) < GOAL.w / 2 && b.y < GOAL.h;

function hitPost(b: Ball, px: number, pz: number, ev: BallEvent[]) {
  if (b.y > GOAL.h + BALL_R) return;
  const dx = b.x - px, dz = b.z - pz;
  const d = Math.hypot(dx, dz), min = BALL_R + GOAL.post;
  if (d >= min || d < 1e-6) return;
  const nx = dx / d, nz = dz / d;
  b.x = px + nx * min; b.z = pz + nz * min;
  const vn = b.vx * nx + b.vz * nz;
  if (vn < 0) {
    b.vx -= (1 + POST_E) * vn * nx; b.vz -= (1 + POST_E) * vn * nz;
    if (vn < -2) ev.push({ type: 'post' });
  }
}

function hitBar(b: Ball, gx: number, ev: BallEvent[]) {
  if (Math.abs(b.z) > GOAL.w / 2) return;
  const dx = b.x - gx, dy = b.y - GOAL.h;
  const d = Math.hypot(dx, dy), min = BALL_R + GOAL.post;
  if (d >= min || d < 1e-6) return;
  const nx = dx / d, ny = dy / d;
  b.x = gx + nx * min; b.y = GOAL.h + ny * min;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= (1 + POST_E) * vn * nx; b.vy -= (1 + POST_E) * vn * ny;
    if (vn < -2) ev.push({ type: 'post' });
  }
}

/** Keep a ball that's inside the goal in the net (back, sides, roof absorb most of its energy). */
function net(b: Ball, sx: number) {
  const back = PITCH.L / 2 + GOAL.depth - BALL_R;
  if (sx * b.x > back) { b.x = sx * back; b.vx *= -0.12; b.vz *= 0.5; b.vy *= 0.5; }
  const side = GOAL.w / 2 - BALL_R;
  if (sx * b.x > PITCH.L / 2 + BALL_R && Math.abs(b.z) > side) { b.z = Math.sign(b.z) * side; b.vz *= -0.15; b.vx *= 0.6; }
  if (b.y > GOAL.h - BALL_R) { b.y = GOAL.h - BALL_R; b.vy = -Math.abs(b.vy) * 0.1; }
}

function substep(b: Ball, dt: number, ev: BallEvent[]) {
  const prevX = b.x, prevZ = b.z;
  const wasInNet = inNet(b, 1) || inNet(b, -1);
  const airborne = b.y > BALL_R + 1e-4 || b.vy > 0;
  if (airborne) {
    b.vy -= G * dt;
    const k = Math.max(0, 1 - DRAG * ballSpeed(b) * dt);
    b.vx *= k; b.vy *= k; b.vz *= k;
  } else {
    const h = groundSpeed(b);
    if (h > 0) {
      const nh = Math.max(0, h - (ROLL + ROLL_DAMP * h) * dt);
      b.vx *= nh / h; b.vz *= nh / h;
    }
  }
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  if (b.y < BALL_R) {
    b.y = BALL_R;
    if (b.vy < -1.2) {
      ev.push({ type: 'bounce', speed: -b.vy });
      b.vy = -b.vy * BOUNCE; b.vx *= 0.9; b.vz *= 0.9;
    } else b.vy = 0;
  }
  for (const sx of [1, -1]) {
    const gx = sx * PITCH.L / 2;
    hitPost(b, gx, GOAL.w / 2, ev);
    hitPost(b, gx, -GOAL.w / 2, ev);
    hitBar(b, gx, ev);
    if (wasInNet || inNet(b, sx)) net(b, sx);
    // Goal: the whole ball crossed the line between the posts and under the bar.
    const line = PITCH.L / 2 + BALL_R;
    if (sx * prevX <= line && sx * b.x > line && Math.abs(b.z) < GOAL.w / 2 && b.y < GOAL.h) ev.push({ type: 'goal', scorer: sx > 0 ? 0 : 1 });
    else if (sx * prevX <= line && sx * b.x > line) ev.push({ type: 'out', line: 'goal', x: b.x, z: b.z });
  }
  if (Math.abs(b.z) > PITCH.W / 2 + BALL_R && Math.abs(prevZ) <= PITCH.W / 2 + BALL_R) ev.push({ type: 'out', line: 'touch', x: b.x, z: b.z });
  // Boards (only reachable once the ball is out of play).
  if (Math.abs(b.x) > BOARDS.x && !(inNet(b, 1) || inNet(b, -1))) { b.x = Math.sign(b.x) * BOARDS.x; b.vx *= -0.4; }
  if (Math.abs(b.z) > BOARDS.z) { b.z = Math.sign(b.z) * BOARDS.z; b.vz *= -0.4; }
}

/** Advance the ball by dt seconds (fixed internal substeps). Returns everything that happened. */
export function stepBall(b: Ball, dt: number): BallEvent[] {
  const ev: BallEvent[] = [];
  let left = Math.min(dt, 1);
  while (left > 1e-9) {
    const h = Math.min(STEP, left);
    substep(b, h, ev);
    left -= h;
  }
  return ev;
}

/** Ball positions every `dt` seconds for `seconds` (ignores events) — used by AI to intercept. */
export function trajectory(b: Ball, seconds: number, dt = 0.1): { t: number; x: number; y: number; z: number }[] {
  const sim = { ...b };
  const out = [{ t: 0, x: sim.x, y: sim.y, z: sim.z }];
  for (let t = dt; t <= seconds + 1e-9; t += dt) {
    stepBall(sim, dt);
    out.push({ t, x: sim.x, y: sim.y, z: sim.z });
  }
  return out;
}

/** Launch the ball toward (tx, tz) at `speed` m/s with a loft angle (radians). */
export function launch(b: Ball, tx: number, tz: number, speed: number, loft: number) {
  const dx = tx - b.x, dz = tz - b.z;
  const d = Math.hypot(dx, dz) || 1;
  const h = Math.cos(loft) * speed;
  b.vx = (dx / d) * h; b.vz = (dz / d) * h; b.vy = Math.sin(loft) * speed;
  b.y = Math.max(b.y, BALL_R + 0.001);
}
