import { describe, it, expect } from 'vitest';
import { tractiveForce, resistance, trimTarget, planingLift, hullDrag, propThrust, heliCommand, type DriveStats, type HullStats, type HeliParams } from '../src/vehicles/dynamics';
import { CAR_STATS, BOAT_STATS, HELI } from '../src/vehicles/stats';

/** Integrate a 1D vehicle: returns [speed after `secs`, time to reach `mark` m/s]. */
function run1d(force: (v: number) => number, mass: number, secs: number, mark: number): [number, number] {
  let v = 0, t = 0, hit = Infinity;
  for (; t < secs; t += 1 / 60) {
    v += (force(v) / mass) / 60;
    if (v >= mark && hit === Infinity) hit = t;
  }
  return [v, hit];
}

describe('car drivetrain', () => {
  const cart: DriveStats = CAR_STATS[0].drive;
  it('golf cart: governed top speed ~40 km/h, brisk electric pull from rest', () => {
    const [top, t8] = run1d((v) => tractiveForce(v, 1, cart) + resistance(v, cart, 20), cart.mass, 30, 8);
    expect(top).toBeGreaterThan(10);
    expect(top).toBeLessThan(11.5);
    expect(t8).toBeGreaterThan(2.5);
    expect(t8).toBeLessThan(6);
  });
  it('coasts down under drag + rolling resistance and reverses slowly', () => {
    const [v] = run1d((x) => resistance(x + 10, cart, 20), cart.mass, 0.0001, 0);
    expect(v).toBeLessThan(0);
    expect(tractiveForce(cart.reverseMax + 0.1, -1, cart)).toBe(-0);
    expect(Math.abs(tractiveForce(1, -1, cart))).toBeGreaterThan(0);
  });
  it('every tier is faster than the one before', () => {
    const tops = CAR_STATS.map((c) => run1d((v) => tractiveForce(v, 1, c.drive) + resistance(v, c.drive, 20), c.drive.mass, 40, 1)[0]);
    expect(tops[1]).toBeGreaterThan(tops[0]);
    expect(tops[2]).toBeGreaterThan(tops[1]);
  });
});

describe('boat hydrodynamics', () => {
  const speedboat: HullStats = BOAT_STATS[1];
  it('full thrust settles at the rated top speed', () => {
    for (const s of BOAT_STATS) {
      const [top] = run1d((v) => propThrust(v, 1, s) + hullDrag(v, s), s.mass, 90, 1);
      expect(top).toBeGreaterThan(s.maxSpeed * 0.93);
      expect(top).toBeLessThan(s.maxSpeed * 1.03);
    }
  });
  it('a planing hull pitches bow-up through the hump, then levels and lifts out', () => {
    const hump = trimTarget(0.36, true), plane = trimTarget(0.95, true), rest = trimTarget(0, true);
    expect(hump).toBeGreaterThan(plane);
    expect(plane).toBeGreaterThan(rest);
    expect(hump).toBeGreaterThan(0.08);
    expect(planingLift(1, true)).toBeGreaterThan(0.3);
    expect(planingLift(1, false)).toBe(0);
  });
  it('the speedboat is slowed by the hump, then accelerates hard once planing', () => {
    const [v4] = run1d((v) => propThrust(v, 1, speedboat) + hullDrag(v, speedboat), speedboat.mass, 4, 1);
    const [v10] = run1d((v) => propThrust(v, 1, speedboat) + hullDrag(v, speedboat), speedboat.mass, 10, 1);
    expect(v4).toBeGreaterThan(6);
    expect(v10).toBeGreaterThan(speedboat.maxSpeed * 0.8);
  });
});

describe('helicopter flight model', () => {
  const p: HeliParams = HELI;
  const hover = { vx: 0, vy: 0, vz: 0, yaw: 0, upY: 1, agl: 50, spool: 1 };
  it('hovers: thrust balances weight with the stick released', () => {
    const c = heliCommand(hover, { fwd: 0, turn: 0, collective: 0 }, p);
    expect(c.thrust / (p.mass * p.g)).toBeCloseTo(1, 2);
    expect(c.pitch).toBeCloseTo(0, 6);
  });
  it('collective climbs, a cold rotor gives no lift', () => {
    expect(heliCommand(hover, { fwd: 0, turn: 0, collective: 1 }, p).thrust).toBeGreaterThan(p.mass * p.g * 1.3);
    expect(heliCommand({ ...hover, spool: 0 }, { fwd: 0, turn: 0, collective: 1 }, p).thrust).toBe(0);
  });
  it('nose-down flight reaches a realistic cruise speed (drag-limited)', () => {
    let v = 0;
    for (let t = 0; t < 60; t += 1 / 60) {
      const c = heliCommand({ ...hover, vz: v }, { fwd: 1, turn: 0, collective: 0 }, p);
      v += (p.g * Math.tan(c.pitch) + c.drag[2] / p.mass) / 60;
    }
    expect(v).toBeGreaterThan(38);
    expect(v).toBeLessThan(55);
  });
  it('releasing the stick flares nose-up to brake; turning at speed banks', () => {
    const fast = { ...hover, vz: 30 };
    expect(heliCommand(fast, { fwd: 0, turn: 0, collective: 0 }, p).pitch).toBeLessThan(-0.1);
    const turn = heliCommand(fast, { fwd: 1, turn: 1, collective: 0 }, p);
    expect(turn.roll).toBeGreaterThan(0.3);
    expect(turn.yawRate).toBeLessThan(0);
    expect(heliCommand(hover, { fwd: 0, turn: 1, collective: 0 }, p).roll).toBeCloseTo(0, 5);
  });
  it('at a hover, leans against sideways drift', () => {
    const driftLeft = heliCommand({ ...hover, vx: 3 }, { fwd: 0, turn: 0, collective: 0 }, p); // facing +Z, +X is left
    expect(driftLeft.roll).toBeGreaterThan(0); // roll right to stop it
  });
  it('sits on the ground with the collective down', () => {
    const c = heliCommand({ ...hover, agl: 0.05 }, { fwd: 0, turn: 0, collective: 0 }, p);
    expect(c.thrust).toBeLessThan(p.mass * p.g);
  });
});
