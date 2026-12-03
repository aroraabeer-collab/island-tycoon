// Pure fixed-wing flight model (no three/DOM) for the flyable airport planes.
// - Lift from airspeed and angle of attack, with a real stall: lift collapses past the critical angle.
// - Parasite drag, induced drag, landing-gear drag and stall drag, plus a sideslip force.
// - Ground effect near the runway, and propeller thrust (power-limited) or jet thrust.
// - An assisted control law ("fly-by-wire"):
//   * the stick commands pitch rate;
//   * hands-off, the flight path eases back to level over a few seconds;
//   * A/D command a bank angle, and centring the stick levels the wings;
//   * auto-rudder coordinates turns;
//   * soft stall protection pushes the nose down near the critical angle.
// Body frame used throughout: +z = nose, +y = up, +x = left wing. Plane.ts turns the results into
// Rapier forces and angular velocity. Unit-tested in tests/plane.test.ts.

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const RHO = 1.225;
/** Seconds for a hands-off climb or descent to ease back to level flight. */
const LEVEL_T = 5;

export interface WingParams {
  mass: number;
  g: number;
  /** Wing area (m²) and span (m, for ground effect). */
  area: number;
  span: number;
  /** Lift curve: CL = cl0 + clAlpha·α up to the stall angle (rad). */
  cl0: number;
  clAlpha: number;
  alphaStall: number;
  /** Parasite drag, induced-drag factor (1/(π·e·AR)), extra drag with the gear down. */
  cd0: number;
  k: number;
  cdGear: number;
  /** Side force per radian of sideslip. */
  cyBeta: number;
  jet: boolean;
  /** Static thrust (N, all engines) and shaft power (W, props: thrust ≈ η·P / V). */
  thrust: number;
  power: number;
  /** Engine response time (s) and reverse thrust fraction on the ground. */
  spool: number;
  reverse: number;
  /** Max pitch rate, roll rate (rad/s), bank and pitch-attitude limits (rad) at full authority. */
  pitchRate: number;
  rollRate: number;
  maxBank: number;
  maxPitch: number;
  /** Airspeed (m/s) at which the controls have full authority (scales with dynamic pressure). */
  vAuth: number;
  /** Rolling resistance and wheel-brake deceleration (m/s²). */
  rollMu: number;
  brake: number;
}

/** Lift coefficient: linear to the stall angle, then a sharp drop toward flat-plate lift. */
export function liftCoef(alpha: number, p: WingParams): number {
  const a = Math.abs(alpha), as = p.alphaStall;
  if (a <= as) return p.cl0 + p.clAlpha * alpha;
  const peak = p.cl0 + p.clAlpha * as * Math.sign(alpha);
  const drop = peak * (1 - 0.35 * smooth(as, as + 0.1, a));
  return mix(drop, 0.95 * Math.sin(2 * alpha), smooth(as + 0.1, as + 0.6, a));
}

/** Drag coefficient for a given lift coefficient and angle of attack. */
export function dragCoef(cl: number, alpha: number, p: WingParams, gear: number, groundEffect = 0): number {
  const stall = 1.1 * Math.sin(alpha) ** 2 * smooth(p.alphaStall, p.alphaStall + 0.3, Math.abs(alpha));
  return p.cd0 + p.k * (1 - 0.4 * groundEffect) * cl * cl + gear * p.cdGear + stall;
}

/** Highest lift coefficient (at the stall angle) and the 1 g stall speed. */
export const clMax = (p: WingParams) => p.cl0 + p.clAlpha * p.alphaStall;
export const stallSpeed = (p: WingParams) => Math.sqrt((2 * p.mass * p.g) / (RHO * p.area * clMax(p)));

/** Engine thrust (N) at airspeed v for power setting 0..1. */
export function thrustAt(v: number, power: number, p: WingParams): number {
  const t = p.jet ? p.thrust * (1 - 0.2 * clamp(v / 120, 0, 1)) : Math.min(p.thrust, (0.8 * p.power) / Math.max(v, 1));
  return t * clamp(power, 0, 1);
}

export interface Aero {
  /** Total aerodynamic force in the body frame (N). */
  f: [number, number, number];
  lift: number;
  drag: number;
  alpha: number;
  beta: number;
  stalled: boolean;
}

/**
 * Aerodynamic forces for body-frame air velocity u (m/s).
 * gear: 0 = retracted, 1 = down. agl: height above the surface (m), for ground effect.
 */
export function aeroForces(u: [number, number, number], p: WingParams, gear: number, agl: number): Aero {
  const V = Math.hypot(u[0], u[1], u[2]);
  if (V < 0.5) return { f: [0, 0, 0], lift: 0, drag: 0, alpha: 0, beta: 0, stalled: false };
  const alpha = Math.atan2(-u[1], u[2]);
  const beta = clamp(Math.atan2(u[0], Math.hypot(u[1], u[2])), -0.7, 0.7);
  const ge = 1 - clamp(agl / (0.5 * p.span), 0, 1);
  const q = 0.5 * RHO * V * V;
  const cl = liftCoef(alpha, p);
  const lift = q * p.area * cl * (1 + 0.1 * ge);
  const drag = q * p.area * dragCoef(cl, alpha, p, gear, ge);
  const side = -q * p.area * p.cyBeta * beta;
  // Lift ⟂ airflow in the plane of symmetry (= normalised v̂ × x̂), drag along -v̂, side force along x̂.
  const vx = u[0] / V, vy = u[1] / V, vz = u[2] / V;
  const ln = Math.hypot(vz, vy);
  const ly = ln > 1e-3 ? vz / ln : 0, lz = ln > 1e-3 ? -vy / ln : 0;
  return {
    f: [-drag * vx + side, lift * ly - drag * vy, lift * lz - drag * vz],
    lift, drag, alpha, beta,
    stalled: Math.abs(alpha) > p.alphaStall,
  };
}

/** Angle of attack that makes lift = n·weight at airspeed v (clamped short of the stall). */
export function holdAlpha(v: number, n: number, p: WingParams): number {
  const q = 0.5 * RHO * Math.max(v, 1) ** 2;
  return clamp(((n * p.mass * p.g) / (q * p.area) - p.cl0) / p.clAlpha, -0.15, p.alphaStall - 0.04);
}

export interface WingState {
  /** Airspeed, angle of attack, sideslip (+ = air from the left) and flight-path angle (+ = climbing). */
  v: number;
  alpha: number;
  beta: number;
  gamma: number;
  /** Bank angle (+ = right wing down) and pitch attitude (+ = nose up). */
  bank: number;
  pitch: number;
  /** 0 = weight on the wheels .. 1 = flying. */
  air: number;
}

/** pitch: +1 = pull up (Space), -1 = push (Shift). roll: +1 = right (D). */
export interface WingInput { pitch: number; roll: number }

/** Target body rates (rad/s) and how firmly to steer the airframe toward them (0..1 per axis). */
export interface WingCmd { pitchUp: number; rollRight: number; yawRight: number; gain: [number, number, number] }

export function wingCommand(s: WingState, i: WingInput, p: WingParams): WingCmd {
  const auth = clamp((s.v / p.vAuth) ** 2, 0, 1);
  const v = Math.max(s.v, 5);
  const phi = clamp(s.bank, -1.3, 1.3);
  // Coordinated-turn rate for this bank; its pitch and yaw components feed forward.
  const turn = (p.g * Math.tan(phi)) / v;
  // Hands-off: lift = weight·cosγ / cosφ holds the flight path; the last term eases it back to level
  // (time constant LEVEL_T). The stick adds pitch rate on top.
  const n = clamp(Math.cos(s.gamma) / Math.max(0.5, Math.cos(phi)) - (v * s.gamma) / (p.g * LEVEL_T), 0.3, 2);
  const hold = holdAlpha(s.v, n, p);
  const protect = Math.max(0, s.alpha - (p.alphaStall - 0.05));
  // Attitude protection: the nose stops near +maxPitch / -maxPitch however long you hold the stick.
  const attitude = 5 * (Math.max(0, s.pitch - p.maxPitch) + Math.min(0, s.pitch + p.maxPitch));
  // Feed-forward: the nose has to rotate with the flight path as it eases back to level (-γ/LEVEL_T).
  const airPitch = i.pitch * p.pitchRate * auth + 2.2 * (hold - s.alpha) * auth + turn * Math.sin(phi) - (s.gamma / LEVEL_T) * auth
    - 12 * protect * Math.max(auth, 0.45) - attitude;
  // On the wheels the elevator only lifts the nose once there's enough airflow (rotation).
  const groundPitch = i.pitch * p.pitchRate * auth - attitude;
  const pitchUp = mix(groundPitch, airPitch, s.air);
  // Stick = bank angle; centred = wings level.
  const rollRight = clamp(3 * (i.roll * p.maxBank - s.bank), -p.rollRate, p.rollRate) * auth * s.air;
  // Auto-rudder: weathervane into the relative wind and feed the turn's yaw rate.
  const yawRight = (turn * Math.cos(phi) - 2 * s.beta * auth) * s.air;
  return {
    pitchUp: clamp(pitchUp, -1.2, 1.2),
    rollRight,
    yawRight: clamp(yawRight, -0.8, 0.8),
    // On the wheels, pitch is held firmly only while rotating (the struts otherwise hold the nose).
    gain: [mix((i.pitch > 0 ? 1.6 : 0.4) * auth, 1, s.air), mix(0.05, 1, s.air), s.air],
  };
}

/** Level-flight top speed (m/s) at full power with the gear up (bisection on thrust = drag). */
export function topSpeed(p: WingParams): number {
  let lo = stallSpeed(p), hi = 300;
  for (let k = 0; k < 60; k++) {
    const v = (lo + hi) / 2;
    const a = holdAlpha(v, 1, p);
    const cl = liftCoef(a, p);
    const d = 0.5 * RHO * v * v * p.area * dragCoef(cl, a, p, 0);
    if (thrustAt(v, 1, p) > d) lo = v; else hi = v;
  }
  return lo;
}
