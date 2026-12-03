// Pure tuning data for every vehicle tier (real-world scale: meters, kilograms, newtons, watts).
import type { DriveStats, HullStats, HeliParams } from './dynamics';
import type { WingParams } from './fixedWing';

type V3 = [number, number, number];

export interface CarTier {
  drive: DriveStats;
  /** Wheel hard points (chassis-local; FL, FR, RL, RR) and tyre radius. */
  wheels: V3[];
  radius: number;
  /** Chassis collider half extents and its center offset. */
  half: V3;
  offsetY: number;
  /** Suspension rest length, travel, stiffness and damping (Rapier raycast-vehicle units). */
  rest: number;
  travel: number;
  stiffness: number;
  damping: [number, number];
  /** Tyre friction slip, steering lock (rad), driven axle. */
  grip: number;
  steer: number;
  drive4: boolean;
  brake: number;
  /** Two-wheeler: the model's wheels sit on the centreline and the body leans into turns. */
  twoWheel?: boolean;
}

export const CAR_STATS: CarTier[] = [
  {
    // Electric golf cart (a little "souped up"): ~420 kg with driver, 5.5 kW, governed to 40 km/h.
    drive: { mass: 420, maxForce: 1400, power: 5500, governor: 11, cdA: 0.95, crr: 0.022, reverseMax: 4 },
    wheels: [[0.52, 0, 0.83], [-0.52, 0, 0.83], [0.52, 0, -0.82], [-0.52, 0, -0.82]],
    radius: 0.23, half: [0.58, 0.2, 1.17], offsetY: 0.1,
    rest: 0.26, travel: 0.16, stiffness: 42, damping: [3.2, 4.0],
    grip: 1.35, steer: 0.62, drive4: false, brake: 8,
  },
  {
    // "Aloha Scooter": 125 cc step-through, ~130 kg with rider, tops out near 70 km/h. The raycast
    // vehicle needs four rays, so two sit just outboard as invisible outriggers (twoWheel: the model
    // shows two wheels and leans into corners instead).
    drive: { mass: 140, maxForce: 900, power: 6500, governor: 19, cdA: 0.5, crr: 0.015, reverseMax: 2.5 },
    wheels: [[0.22, 0, 0.76], [-0.22, 0, 0.76], [0.22, 0, -0.54], [-0.22, 0, -0.54]],
    radius: 0.2, half: [0.3, 0.25, 0.85], offsetY: 0.2,
    rest: 0.22, travel: 0.14, stiffness: 40, damping: [3.0, 3.8],
    grip: 1.8, steer: 0.5, drive4: false, brake: 4, twoWheel: true,
  },
  {
    // Off-road buggy.
    drive: { mass: 200, maxForce: 2600, power: 60000, governor: 24, cdA: 0.4, crr: 0.012, reverseMax: 8 },
    wheels: [[-0.85, 0, 1.2], [0.85, 0, 1.2], [-0.85, 0, -1.15], [0.85, 0, -1.15]],
    radius: 0.5, half: [0.85, 0.3, 1.8], offsetY: 0.15,
    rest: 0.35, travel: 0.4, stiffness: 32, damping: [2.6, 3.2],
    grip: 3.6, steer: 0.5, drive4: true, brake: 12,
  },
  {
    // V12 wedge supercar: 2.7 m wheelbase, 20"/21" wheels.
    drive: { mass: 200, maxForce: 3800, power: 160000, governor: 40, cdA: 0.25, crr: 0.01, reverseMax: 8 },
    wheels: [[-0.86, 0, 1.35], [0.86, 0, 1.35], [-0.86, 0, -1.35], [0.86, 0, -1.35]],
    radius: 0.37, half: [0.95, 0.28, 2.3], offsetY: 0.1,
    rest: 0.35, travel: 0.4, stiffness: 32, damping: [2.6, 3.2],
    grip: 4.2, steer: 0.42, drive4: true, brake: 12,
  },
];

export interface BoatTier extends HullStats {
  /** Hull box half extents (collider + buoyancy grid). */
  half: V3;
  /** Resting draft below the waterline (m). */
  draft: number;
  /** Outboard/rudder steering lock (rad) and hull yaw damping. */
  steer: number;
  yawDamp: number;
  /** Lean into turns (V-hull) and how much it slides sideways before the keel grips. */
  bank: number;
  keel: number;
}

export const BOAT_STATS: BoatTier[] = [
  { half: [1.2, 0.3, 1.7], mass: 260, draft: 0.16, maxSpeed: 7, accel: 2.4, planing: false, steer: 0.45, yawDamp: 1.6, bank: 0, keel: 2.2 },
  // 6.2 m sport boat with a big outboard: planes at ~10 m/s, tops out near 47 knots.
  { half: [1.1, 0.42, 3.05], mass: 1150, draft: 0.3, maxSpeed: 24, accel: 4.6, planing: true, steer: 0.5, yawDamp: 1.1, bank: 0.022, keel: 1.4 },
  { half: [2.2, 0.8, 6.5], mass: 14000, draft: 0.55, maxSpeed: 17, accel: 6, planing: false, steer: 0.4, yawDamp: 1.3, bank: 0.006, keel: 2.0 },
];

/** Light utility helicopter (assisted controls), real-world gravity. */
export const HELI: HeliParams = {
  mass: 1450, g: 9.81, maxPitch: 0.36, maxBank: 0.5, climb: 7, descend: 5, yawRate: 1.15,
  cLin: 0.02, cQuad: 0.0016, cVert: 0.03, rotorRadius: 5,
};
/** Seconds for the rotor to spool from stopped to flight speed (and back when shut down). */
export const HELI_SPOOL = { up: 2.2, down: 6 };

export interface PlaneTier {
  wing: WingParams;
  /** Tricycle gear: nose wheel first, then left and right mains (chassis-local attach points). */
  gear: V3[];
  wheelR: [number, number];
  rest: number;
  stiffness: number;
  damping: [number, number];
  /** Airframe colliders (massless; mass comes from `com`/`inertia`). */
  colliders: { center: V3; half: V3 }[];
  com: V3;
  inertia: V3;
  retractable: boolean;
}

// The hilltop runway is 230 m: the single-prop flies real light-aircraft numbers; the jet is a
// light, big-winged "STOL" version so it still fits.
export const PLANE_STATS: PlaneTier[] = [
  {
    // "Coastal Cruiser": four-seat high-wing single-engine trainer (~1100 kg, 120 kW, 16 m² wing).
    // Stalls ~25 m/s (91 km/h), lifts off in ~150 m, cruises ~55 m/s. No reverse thrust.
    wing: {
      mass: 1100, g: 9.81, area: 16.2, span: 11, cl0: 0.35, clAlpha: 5.0, alphaStall: 0.27,
      cd0: 0.032, k: 0.054, cdGear: 0, cyBeta: 0.6, jet: false, thrust: 3200, power: 120000, spool: 0.6, reverse: 0,
      pitchRate: 0.8, rollRate: 1.5, maxBank: 1.0, maxPitch: 0.42, vAuth: 27, rollMu: 0.02, brake: 4.5,
    },
    gear: [[0, 0, 2.55], [1.25, 0, -0.3], [-1.25, 0, -0.3]],
    wheelR: [0.2, 0.26], rest: 0.35, stiffness: 34, damping: [3.2, 4.2],
    colliders: [
      { center: [0, 1.25, -0.6], half: [0.56, 0.62, 4.0] },
      { center: [0, 2.05, 0.4], half: [5.5, 0.1, 0.8] },
      { center: [0, 2.1, -3.8], half: [0.1, 0.75, 0.6] },
    ],
    com: [0, 1.25, 0.2], inertia: [1300, 2600, 1500], retractable: false,
  },
  {
    // Business jet: swept low wing, T-tail, rear engines, retractable gear. Stalls ~24 m/s, tops ~98 m/s.
    wing: {
      mass: 2200, g: 9.81, area: 46, span: 14.4, cl0: 0.2, clAlpha: 5.2, alphaStall: 0.24,
      cd0: 0.033, k: 0.05, cdGear: 0.025, cyBeta: 0.5, jet: true, thrust: 11500, power: 0, spool: 1.3, reverse: 0.45,
      pitchRate: 0.62, rollRate: 1.6, maxBank: 1.05, maxPitch: 0.4, vAuth: 30, rollMu: 0.02, brake: 6.5,
    },
    gear: [[0, 0, 5.2], [1.55, 0, -0.55], [-1.55, 0, -0.55]],
    wheelR: [0.24, 0.32], rest: 0.4, stiffness: 36, damping: [3.2, 4.2],
    colliders: [
      { center: [0, 1.6, -0.4], half: [0.95, 0.95, 7.6] },
      { center: [0, 0.95, -0.4], half: [7.2, 0.16, 1.4] },
      { center: [0, 3.9, -8.0], half: [0.15, 1.6, 0.9] },
    ],
    com: [0, 1.5, 0.15], inertia: [9500, 20000, 11000], retractable: true,
  },
];
