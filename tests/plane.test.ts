import { describe, it, expect } from 'vitest';
import { liftCoef, dragCoef, stallSpeed, thrustAt, aeroForces, holdAlpha, wingCommand, topSpeed, clMax, RHO, type WingParams } from '../src/vehicles/fixedWing';
import { PLANE_STATS } from '../src/vehicles/stats';

const [PROP, JET] = PLANE_STATS.map((s) => s.wing);
const W = (p: WingParams) => p.mass * p.g;

/** Ground roll at full power, nose on the ground (α = 0), until the plane reaches `vr`. */
function groundRoll(p: WingParams, vr: number) {
  let v = 0, x = 0, power = 0;
  const h = 1 / 60;
  for (let t = 0; t < 30 && v < vr; t += h) {
    power = Math.min(1, power + h / p.spool * 2); // throttle pushed up over ~half a second
    const q = 0.5 * RHO * v * v;
    const lift = q * p.area * liftCoef(0, p);
    const drag = q * p.area * dragCoef(liftCoef(0, p), 0, p, 1);
    const a = (thrustAt(v, power, p) - drag - p.rollMu * Math.max(0, W(p) - lift)) / p.mass;
    v += a * h; x += v * h;
  }
  return x;
}

/**
 * Longitudinal point-mass flight (speed, flight path, pitch attitude) driven by the control law,
 * with the body pitch rate tracking the command like the Rapier controller does.
 */
function fly(p: WingParams, o: { v: number; seconds: number; power: number; stick: (t: number) => number }) {
  let v = o.v, gamma = 0, alt = 0, x = 0, rate = 0;
  let theta = holdAlpha(v, 1, p);
  let maxAlpha = -1, minV = v, stalledFor = 0, longestStall = 0;
  const h = 1 / 60;
  for (let t = 0; t < o.seconds; t += h) {
    const alpha = theta - gamma;
    const u: [number, number, number] = [0, -v * Math.sin(alpha), v * Math.cos(alpha)];
    const aero = aeroForces(u, p, 0, 500);
    const T = thrustAt(v, o.power, p);
    const cmd = wingCommand({ v, alpha, beta: 0, gamma, bank: 0, pitch: theta, air: 1 }, { pitch: o.stick(t), roll: 0 }, p);
    rate += (cmd.pitchUp - rate) * Math.min(1, h * 6 * cmd.gain[0]);
    theta += rate * h;
    v += ((T * Math.cos(alpha) - aero.drag - W(p) * Math.sin(gamma)) / p.mass) * h;
    gamma += ((aero.lift + T * Math.sin(alpha) - W(p) * Math.cos(gamma)) / (p.mass * Math.max(v, 1))) * h;
    alt += v * Math.sin(gamma) * h; x += v * Math.cos(gamma) * h;
    maxAlpha = Math.max(maxAlpha, alpha); minV = Math.min(minV, v);
    stalledFor = alpha > p.alphaStall + 0.03 ? stalledFor + h : 0;
    longestStall = Math.max(longestStall, stalledFor);
  }
  return { v, gamma, alt, x, maxAlpha, minV, longestStall, theta };
}

describe('fixed-wing aerodynamics', () => {
  it('lift grows linearly to the stall, then collapses', () => {
    const s = PROP.alphaStall;
    expect(liftCoef(0.1, PROP)).toBeCloseTo(PROP.cl0 + PROP.clAlpha * 0.1, 6);
    expect(liftCoef(s, PROP)).toBeCloseTo(clMax(PROP), 6);
    expect(liftCoef(s + 0.12, PROP)).toBeLessThan(clMax(PROP) * 0.75);
    expect(liftCoef(-0.1, PROP)).toBeLessThan(0);
    // Stalled wings make much more drag.
    expect(dragCoef(liftCoef(s + 0.25, PROP), s + 0.25, PROP, 0)).toBeGreaterThan(1.6 * dragCoef(clMax(PROP), s, PROP, 0));
  });

  it('lift acts perpendicular to the airflow and drag against it', () => {
    const a = 0.08, v = 40;
    const f = aeroForces([0, -v * Math.sin(a), v * Math.cos(a)], PROP, 0, 500);
    expect(f.alpha).toBeCloseTo(a, 6);
    // Reconstruct: lift along (0, cos a, sin a), drag along (0, sin a, -cos a).
    expect(f.f[1]).toBeCloseTo(f.lift * Math.cos(a) + f.drag * Math.sin(a), 3);
    expect(f.f[2]).toBeCloseTo(f.lift * Math.sin(a) - f.drag * Math.cos(a), 3);
    // Sideslip from the left pushes the plane back to the right (-x).
    expect(aeroForces([3, 0, 40], PROP, 0, 500).f[0]).toBeLessThan(0);
  });

  it('the hold angle of attack carries the weight', () => {
    for (const p of [PROP, JET]) {
      const v = stallSpeed(p) * 2;
      const a = holdAlpha(v, 1, p);
      const f = aeroForces([0, -v * Math.sin(a), v * Math.cos(a)], p, 0, 500);
      expect(f.lift / W(p)).toBeCloseTo(1, 2);
    }
  });

  it('ground effect adds lift near the runway', () => {
    const u: [number, number, number] = [0, -2, 25];
    expect(aeroForces(u, PROP, 1, 0.5).lift).toBeGreaterThan(aeroForces(u, PROP, 1, 50).lift);
  });

  it('props lose thrust with speed; jets keep most of it', () => {
    expect(thrustAt(60, 1, PROP) / thrustAt(0, 1, PROP)).toBeLessThan(0.6);
    expect(thrustAt(60, 1, JET) / thrustAt(0, 1, JET)).toBeGreaterThan(0.85);
    expect(thrustAt(20, 0.5, JET)).toBeCloseTo(thrustAt(20, 1, JET) / 2, 6);
  });
});

describe('plane performance fits the hilltop airport (230 m runway)', () => {
  it('stall speeds are short-field friendly', () => {
    expect(stallSpeed(PROP)).toBeGreaterThan(22);
    expect(stallSpeed(PROP)).toBeLessThan(28);
    expect(stallSpeed(JET)).toBeGreaterThan(20);
    expect(stallSpeed(JET)).toBeLessThan(27);
  });

  it('both reach rotation speed with runway to spare (single-prop < 170 m, jet < 80 m)', () => {
    expect(groundRoll(PROP, stallSpeed(PROP) * 1.05)).toBeLessThan(170);
    expect(groundRoll(JET, stallSpeed(JET) * 1.05)).toBeLessThan(80);
  });

  it('top speeds: the twin-prop cruises, the jet is fast', () => {
    expect(topSpeed(PROP)).toBeGreaterThan(55);
    expect(topSpeed(PROP)).toBeLessThan(72);
    expect(topSpeed(JET)).toBeGreaterThan(85);
    expect(topSpeed(JET)).toBeLessThan(110);
  });

  it('wheel brakes stop a landing within the runway', () => {
    for (const p of [PROP, JET]) {
      const v = stallSpeed(p) * 1.1;
      // Brakes + reverse thrust, ignoring the (helpful) aerodynamic drag.
      const decel = p.brake + (p.reverse * p.thrust) / p.mass;
      expect((v * v) / (2 * decel)).toBeLessThan(110);
    }
  });
});

describe('assisted control law', () => {
  const level = (p: WingParams, v: number) => ({ v, alpha: holdAlpha(v, 1, p), beta: 0, gamma: 0, bank: 0, pitch: holdAlpha(v, 1, p), air: 1 });

  it('hands-off in trimmed flight: no commands', () => {
    const c = wingCommand(level(PROP, 45), { pitch: 0, roll: 0 }, PROP);
    expect(Math.abs(c.pitchUp)).toBeLessThan(1e-6);
    expect(Math.abs(c.rollRight)).toBeLessThan(1e-6);
    expect(Math.abs(c.yawRight)).toBeLessThan(1e-6);
  });

  it('pulls up on Space, rolls right on D, levels the wings when released', () => {
    expect(wingCommand(level(PROP, 45), { pitch: 1, roll: 0 }, PROP).pitchUp).toBeGreaterThan(0.5);
    expect(wingCommand(level(PROP, 45), { pitch: 0, roll: 1 }, PROP).rollRight).toBeGreaterThan(0.5);
    expect(wingCommand({ ...level(PROP, 45), bank: 0.5 }, { pitch: 0, roll: 0 }, PROP).rollRight).toBeLessThan(0);
    // Bank limit: holding D at the limit stops rolling.
    expect(wingCommand({ ...level(PROP, 45), bank: PROP.maxBank }, { pitch: 0, roll: 1 }, PROP).rollRight).toBeCloseTo(0, 6);
  });

  it('banked turns are coordinated: yaw toward the low wing, nose up a little', () => {
    const c = wingCommand({ ...level(PROP, 45), bank: 0.6 }, { pitch: 0, roll: 0.6 / PROP.maxBank }, PROP);
    expect(c.yawRight).toBeGreaterThan(0);
    expect(c.pitchUp).toBeGreaterThan(0);
    // Sideslip with air from the left: the nose yaws left into it.
    expect(wingCommand({ ...level(PROP, 45), beta: 0.1 }, { pitch: 0, roll: 0 }, PROP).yawRight).toBeLessThan(0);
  });

  it('on the wheels only the elevator works, and only with airflow', () => {
    const slow = wingCommand({ v: 3, alpha: 0, beta: 0, gamma: 0, bank: 0, pitch: 0, air: 0 }, { pitch: 1, roll: 1 }, PROP);
    expect(slow.pitchUp).toBeLessThan(0.02);
    expect(slow.rollRight).toBe(0);
    expect(slow.gain[2]).toBe(0);
    const rotate = wingCommand({ v: 22, alpha: 0, beta: 0, gamma: 0, bank: 0, pitch: 0, air: 0 }, { pitch: 1, roll: 0 }, PROP);
    expect(rotate.pitchUp).toBeGreaterThan(0.4);
  });

  it('hands-off flight holds its path (no runaway climb or dive)', () => {
    for (const p of [PROP, JET]) {
      // Spare thrust makes it speed up and drift up gently, like a real trimmed aircraft.
      const r = fly(p, { v: stallSpeed(p) * 2.2, seconds: 40, power: 0.6, stick: () => 0 });
      expect(Math.abs(r.alt)).toBeLessThan(60);
      expect(Math.abs(r.gamma)).toBeLessThan(0.04);
    }
  });

  it('holding the stick back stops at the pitch limit instead of looping', () => {
    const r = fly(JET, { v: 70, seconds: 15, power: 1, stick: () => 1 });
    expect(r.theta).toBeLessThan(JET.maxPitch + 0.15);
    expect(r.theta).toBeGreaterThan(0.2);
  });

  it('a short pull climbs, then hands-off eases back to level', () => {
    const r = fly(PROP, { v: 45, seconds: 20, power: 0.7, stick: (t) => (t < 1.5 ? 1 : 0) });
    expect(r.alt).toBeGreaterThan(25);
    expect(Math.abs(r.gamma)).toBeLessThan(0.05);
    const dive = fly(PROP, { v: 45, seconds: 20, power: 0.4, stick: (t) => (t < 1.5 ? -1 : 0) });
    expect(dive.alt).toBeLessThan(-15);
    expect(Math.abs(dive.gamma)).toBeLessThan(0.05);
  });

  it('stall protection: full back stick at idle stalls, drops the nose and recovers (no deep stall)', () => {
    for (const p of [PROP, JET]) {
      const r = fly(p, { v: stallSpeed(p) * 1.5, seconds: 25, power: 0, stick: () => 1 });
      expect(r.maxAlpha).toBeGreaterThan(p.alphaStall);
      expect(r.maxAlpha).toBeLessThan(p.alphaStall + 0.2);
      expect(r.longestStall).toBeLessThan(3);
      expect(r.minV).toBeGreaterThan(stallSpeed(p) * 0.6);
    }
  });
});
