// Pure 2D billiards physics for the 8-ball mini-game. Table frame: x along the length (±L/2),
// y across (±W/2), meters. Fixed sub-steps, rolling friction, elastic ball collisions, cushions, pockets.

export const R = 0.0286;          // ball radius (57 mm balls)
export const TABLE = { L: 2.6, W: 1.34 };
const CORNER_POCKET = 0.062, SIDE_POCKET = 0.058;
const FRICTION = 0.22;            // m/s^2 rolling deceleration
const CUSHION_E = 0.78;           // cushion restitution
const BALL_E = 0.96;              // ball-ball restitution
const SUB = 1 / 480;

export interface Ball { id: number; x: number; y: number; vx: number; vy: number; pocketed: boolean; spin: number }

export const POCKETS: { x: number; y: number; r: number }[] = [
  { x: -TABLE.L / 2, y: -TABLE.W / 2, r: CORNER_POCKET }, { x: 0, y: -TABLE.W / 2 - 0.01, r: SIDE_POCKET }, { x: TABLE.L / 2, y: -TABLE.W / 2, r: CORNER_POCKET },
  { x: -TABLE.L / 2, y: TABLE.W / 2, r: CORNER_POCKET }, { x: 0, y: TABLE.W / 2 + 0.01, r: SIDE_POCKET }, { x: TABLE.L / 2, y: TABLE.W / 2, r: CORNER_POCKET },
];

export const HEAD_SPOT = { x: -TABLE.L / 4, y: 0 };
export const FOOT_SPOT = { x: TABLE.L / 4, y: 0 };

/** Standard triangle rack with the 8 in the middle, a solid and a stripe in the back corners. */
export function rack(): Ball[] {
  const order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 15, 7];
  // Rows 0..4; row r has r+1 balls. Index 4 (row 2, middle) must be the 8.
  const balls: Ball[] = [{ id: 0, x: HEAD_SPOT.x, y: 0, vx: 0, vy: 0, pocketed: false, spin: 0 }];
  let k = 0;
  for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) {
    const x = FOOT_SPOT.x + row * R * 2 * 0.866;
    const y = (i - row / 2) * R * 2.002;
    balls.push({ id: order[k++], x, y, vx: 0, vy: 0, pocketed: false, spin: 0 });
  }
  return balls;
}

export interface ShotEvents { firstContact: number | null; pocketed: number[]; cushionsAfterContact: number }

export const moving = (balls: Ball[]) => balls.some((b) => !b.pocketed && (b.vx !== 0 || b.vy !== 0));

/** Advance physics by dt seconds (sub-stepped). Mutates balls; appends to events. */
export function step(balls: Ball[], dt: number, ev: ShotEvents) {
  const n = Math.max(1, Math.round(dt / SUB));
  const h = dt / n;
  for (let s = 0; s < n; s++) {
    for (const b of balls) {
      if (b.pocketed) continue;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 0) {
        const ns = Math.max(0, sp - FRICTION * h);
        if (ns < 0.004) { b.vx = 0; b.vy = 0; } else { b.vx *= ns / sp; b.vy *= ns / sp; }
        b.x += b.vx * h; b.y += b.vy * h;
        b.spin += (ns * h) / R;
      }
    }
    // Ball-ball collisions (equal masses).
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.pocketed) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (b.pocketed) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 4 * R * R || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        // Separate overlap.
        const push = (2 * R - d) / 2;
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        if (rel <= 0) continue;
        const imp = ((1 + BALL_E) / 2) * rel;
        a.vx -= imp * nx; a.vy -= imp * ny; b.vx += imp * nx; b.vy += imp * ny;
        if (ev.firstContact === null && (a.id === 0 || b.id === 0)) ev.firstContact = a.id === 0 ? b.id : a.id;
      }
    }
    // Pockets, then cushions (cushions are open at the pocket mouths).
    for (const b of balls) {
      if (b.pocketed) continue;
      let nearPocket = false;
      for (const p of POCKETS) {
        const dist = Math.hypot(b.x - p.x, b.y - p.y);
        if (dist < p.r) { b.pocketed = true; b.vx = 0; b.vy = 0; ev.pocketed.push(b.id); break; }
        if (dist < p.r + R * 2.2) nearPocket = true;
      }
      if (b.pocketed || nearPocket) continue;
      const mx = TABLE.L / 2 - R, my = TABLE.W / 2 - R;
      if (b.x < -mx) { b.x = -mx; b.vx = Math.abs(b.vx) * CUSHION_E; if (ev.firstContact !== null) ev.cushionsAfterContact++; }
      if (b.x > mx) { b.x = mx; b.vx = -Math.abs(b.vx) * CUSHION_E; if (ev.firstContact !== null) ev.cushionsAfterContact++; }
      if (b.y < -my) { b.y = -my; b.vy = Math.abs(b.vy) * CUSHION_E; if (ev.firstContact !== null) ev.cushionsAfterContact++; }
      if (b.y > my) { b.y = my; b.vy = -Math.abs(b.vy) * CUSHION_E; if (ev.firstContact !== null) ev.cushionsAfterContact++; }
    }
  }
}

export const MAX_SPEED = 6;

/** Strike the cue ball: angle in radians (table frame), power 0..1. */
export function strike(balls: Ball[], angle: number, power: number) {
  const cue = balls.find((b) => b.id === 0)!;
  const v = Math.max(0.2, Math.min(1, power)) * MAX_SPEED;
  cue.vx = Math.cos(angle) * v;
  cue.vy = Math.sin(angle) * v;
}

/** Run a shot to completion (for AI evaluation / tests). */
export function simulate(balls: Ball[], angle: number, power: number, maxSeconds = 12): ShotEvents {
  const ev: ShotEvents = { firstContact: null, pocketed: [], cushionsAfterContact: 0 };
  strike(balls, angle, power);
  for (let t = 0; t < maxSeconds && moving(balls); t += 1 / 60) step(balls, 1 / 60, ev);
  return ev;
}

export const clone = (balls: Ball[]) => balls.map((b) => ({ ...b }));
