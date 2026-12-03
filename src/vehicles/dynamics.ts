// Pure vehicle dynamics (no three/DOM): drivetrain + resistance for cars, planing hydrodynamics for
// boats and an assisted attitude-based flight model for the helicopter. Controllers in Car/Boat/
// Aircraft turn these numbers into Rapier forces. Unit-tested in tests/vehicles.test.ts.

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const AIR = 1.225;

// ---------------------------------------------------------------- cars

export interface DriveStats {
  mass: number;
  /** Peak tractive force at the wheels (N): motor torque limit at low speed. */
  maxForce: number;
  /** Power limit (W): above the base speed force falls off as P / v. */
  power: number;
  /** Speed governor (m/s): force fades to zero over the last few percent. */
  governor: number;
  /** Drag area Cd·A (m²) and rolling-resistance coefficient. */
  cdA: number;
  crr: number;
  reverseMax: number;
}

/** Forward force from the motor for throttle 0..1 (or -1..0 in reverse) at signed speed v. */
export function tractiveForce(v: number, throttle: number, s: DriveStats): number {
  const sp = Math.abs(v);
  const limit = throttle >= 0 ? s.governor : s.reverseMax;
  const f = Math.min(s.maxForce, s.power / Math.max(sp, 0.1));
  const gov = clamp((limit - sp) / (limit * 0.08), 0, 1);
  return throttle * f * gov;
}

/** Aerodynamic drag + rolling resistance (N), signed to oppose the motion. */
export function resistance(v: number, s: DriveStats, g: number): number {
  const sp = Math.abs(v);
  if (sp < 0.02) return 0;
  return -Math.sign(v) * (0.5 * AIR * s.cdA * sp * sp + s.crr * s.mass * g * Math.min(1, sp / 0.5));
}

// ---------------------------------------------------------------- boats

export interface HullStats {
  mass: number;
  /** Top speed (m/s) at full thrust; thrust and drag are calibrated to meet there. */
  maxSpeed: number;
  /** Full-throttle thrust as an acceleration (m/s²) at rest. */
  accel: number;
  /** Planing hull (bow rises through the "hump", then levels off and lifts out of the water). */
  planing: boolean;
}

/** Bow-up trim (radians) the hull settles at for a speed ratio v / vmax. */
export function trimTarget(ratio: number, planing: boolean): number {
  const r = clamp(Math.abs(ratio), 0, 1.2);
  if (!planing) return 0.025 * smooth(0, 0.8, r);
  const hump = 0.11 * Math.exp(-(((r - 0.36) / 0.16) ** 2));
  return hump + 0.04 * smooth(0.25, 0.8, r);
}

/** Fraction of the weight carried by hydrodynamic lift (the hull rises out of the water). */
export function planingLift(ratio: number, planing: boolean): number {
  return planing ? 0.45 * smooth(0.3, 0.9, Math.abs(ratio)) : 0;
}

/** Forward hull drag (N, opposing v): quadratic, with extra "hump" resistance before planing. */
export function hullDrag(v: number, s: HullStats): number {
  // Calibrated so full thrust balances drag exactly at maxSpeed.
  const k = (propThrust(s.maxSpeed, 1, s) - s.mass * 0.15) / (s.maxSpeed * s.maxSpeed);
  const r = Math.abs(v) / s.maxSpeed;
  const hump = s.planing ? 1 + 2.2 * Math.exp(-(((r - 0.35) / 0.14) ** 2)) : 1;
  return -Math.sign(v) * (k * v * v * hump + s.mass * 0.15 * Math.min(1, Math.abs(v)));
}

/** Propeller thrust (N) for throttle -1..1: full forward, weaker astern, fading near top speed. */
export function propThrust(v: number, throttle: number, s: HullStats): number {
  const t = throttle >= 0 ? throttle : throttle * 0.45;
  const slip = clamp(1 - (v * Math.sign(t || 1)) / (s.maxSpeed * 1.25), 0.15, 1);
  return s.mass * s.accel * t * (0.55 + 0.45 * slip);
}

// ---------------------------------------------------------------- helicopter

export interface HeliParams {
  mass: number;
  g: number;
  maxPitch: number;
  maxBank: number;
  climb: number;
  descend: number;
  yawRate: number;
  /** Linear and quadratic horizontal drag (1/s and 1/m), vertical quadratic drag. */
  cLin: number;
  cQuad: number;
  cVert: number;
  rotorRadius: number;
}

export interface HeliState {
  vx: number; vy: number; vz: number;
  /** Heading: forward = (sin yaw, cos yaw). */
  yaw: number;
  /** cos of the tilt between the rotor axis and vertical. */
  upY: number;
  /** Height of the skids above ground/water (m). */
  agl: number;
  /** Rotor speed 0..1. */
  spool: number;
}

/** fwd: W/S (+1 = nose down), turn: A/D (+1 = right), collective: Space/Shift (+1 = up). */
export interface HeliInput { fwd: number; turn: number; collective: number }

export interface HeliCmd { pitch: number; roll: number; yawRate: number; thrust: number; drag: [number, number, number] }

/**
 * Assisted helicopter flight: the stick sets target attitudes (nose down to fly forward, banked
 * turns at speed), the collective sets a climb rate and the "autopilot" holds altitude and brakes
 * when the stick is released. Thrust acts along the rotor axis, so tilting is what moves you.
 */
export function heliCommand(s: HeliState, i: HeliInput, p: HeliParams): HeliCmd {
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  const vf = s.vx * fx + s.vz * fz;
  const vLeft = s.vx * fz - s.vz * fx; // sideways drift toward the left (+X when facing +Z)
  const flying = smooth(4, 18, Math.abs(vf));
  const pitch = i.fwd !== 0 ? i.fwd * p.maxPitch : clamp(-vf * 0.018, -0.22, 0.22);
  // Bank into turns at speed; at a hover, lean against sideways drift (roll right = push right).
  const roll = i.turn * p.maxBank * flying + clamp(vLeft * 0.03, -0.18, 0.18) * (1 - flying);
  const yawRate = -i.turn * p.yawRate * (1 - 0.35 * flying);
  // Ground cushion: descents soften near the ground.
  const cushion = 0.3 + 0.7 * clamp(s.agl / (p.rotorRadius * 0.8), 0, 1);
  const vyTarget = i.collective > 0 ? i.collective * p.climb : i.collective < 0 ? i.collective * p.descend * cushion : 0;
  let thrust = (p.mass * (p.g + 2.6 * (vyTarget - s.vy))) / Math.max(0.55, s.upY);
  // Ground effect: a little extra lift within about one rotor radius of the surface.
  thrust *= 1 + 0.08 * (1 - clamp(s.agl / p.rotorRadius, 0, 1));
  if (s.agl < 0.3 && i.collective <= 0) thrust = Math.min(thrust, 0.8 * p.mass * p.g); // stay planted
  thrust = clamp(thrust, 0, 2.1 * p.mass * p.g) * s.spool * s.spool;
  const vh = Math.hypot(s.vx, s.vz);
  const kh = p.mass * (p.cLin + p.cQuad * vh);
  return { pitch, roll, yawRate, thrust, drag: [-kh * s.vx, -p.mass * p.cVert * s.vy * Math.abs(s.vy) - p.mass * 0.4 * s.vy, -kh * s.vz] };
}
