// Flyable airport aircraft: the "Coastal Cruiser" single-prop (tier 0) and the private jet (tier 1).
// - On the ground: Rapier's raycast-vehicle tricycle gear handles taxiing, nose-wheel steering,
//   wheel brakes and the suspension that absorbs landings.
// - In the air: fixedWing.ts supplies lift, drag, stall and thrust as forces, and its assisted
//   control law steers the airframe's angular velocity.
// - Gravity is real (setGravityScale).
// Controls:
//   W/S        move the throttle lever, which stays where you leave it
//   Space      pull up
//   Shift      push down
//   A/D        bank (nose-wheel steering on the ground)
//   S at idle  on the ground: brakes + reverse thrust
//   T          line up on runway 36
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { Physics } from '../core/Physics';
import type { Input } from '../core/Input';
import { bus } from '../core/EventBus';
import { Vehicle, type Spawn } from './Vehicle';
import { terrainHeight } from '../world/heights';
import { PLANE_STATS } from './stats';
import { aeroForces, thrustAt, wingCommand, stallSpeed } from './fixedWing';

const WORLD_G = 20;
const BOUNDARY = 1400;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();
const _v = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3(), _w = new THREE.Vector3();
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();

export class Plane extends Vehicle {
  private ctrl: RAPIER.DynamicRayCastVehicleController | null = null;
  /** Throttle lever 0..1 and the engines' actual output (they spool up and down). */
  lever = 0;
  power = 0;
  private rpm = 0;
  private steer = 0;
  private air = 0;
  private gear = 1;
  private gearWant = 1;
  private clock = 0;
  private spin = 0;
  private stick = { pitch: 0, roll: 0 };
  private lastSpeed = 0;
  private flipT = 0;
  private attachY: number[] = [];
  private contacts = 0;
  stalled = false;
  agl = 0;
  /** Far out to sea: the autopilot is turning back toward the island. */
  homing = false;

  constructor(kind: 'plane', scene: THREE.Scene, physics: Physics, spawn: Spawn, readonly lineup: Spawn) {
    super(kind, scene, physics, spawn);
  }

  get camPreset() { return this.tier === 1 ? 'jet' : 'plane'; }
  get onGround() { return this.contacts > 0; }
  get canExit() { return this.onGround && this.speed < 3; }

  protected createBody(tier: number) {
    const R = Physics.R, w = this.physics.world, st = PLANE_STATS[tier], p = st.wing;
    const body = w.createRigidBody(
      R.RigidBodyDesc.dynamic().setGravityScale(p.g / WORLD_G).setLinearDamping(0).setAngularDamping(0.6).setCanSleep(false).setCcdEnabled(true)
        .setAdditionalMassProperties(p.mass, { x: st.com[0], y: st.com[1], z: st.com[2] }, { x: st.inertia[0], y: st.inertia[1], z: st.inertia[2] }, { x: 0, y: 0, z: 0, w: 1 }),
    );
    for (const c of st.colliders) {
      w.createCollider(R.ColliderDesc.cuboid(c.half[0], c.half[1], c.half[2]).setTranslation(c.center[0], c.center[1], c.center[2]).setDensity(0).setFriction(0.5), body);
    }
    const ctrl = w.createVehicleController(body);
    ctrl.indexUpAxis = 1;
    ctrl.setIndexForwardAxis = 2;
    // Static load per wheel from the centre of mass (nose ~15%), so each strut sits at its design height.
    const zn = st.gear[0][2], zm = st.gear[1][2];
    const nose = clamp((st.com[2] - zm) / (zn - zm), 0.05, 0.5);
    this.attachY = st.gear.map((g, i) => {
      const r = st.wheelR[i === 0 ? 0 : 1];
      const load = i === 0 ? nose : (1 - nose) / 2;
      const y = r + st.rest - (load * p.g) / st.stiffness; // ground at y = 0 under the static load
      ctrl.addWheel({ x: g[0], y, z: g[2] }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, st.rest, r);
      return y;
    });
    for (let i = 0; i < 3; i++) {
      ctrl.setWheelSuspensionStiffness(i, st.stiffness);
      ctrl.setWheelSuspensionCompression(i, st.damping[0]);
      ctrl.setWheelSuspensionRelaxation(i, st.damping[1]);
      ctrl.setWheelMaxSuspensionTravel(i, 0.3);
      ctrl.setWheelMaxSuspensionForce(i, 1e7);
      ctrl.setWheelFrictionSlip(i, 1.6);
      ctrl.setWheelSideFrictionStiffness(i, 1);
    }
    this.body = body;
    this.ctrl = ctrl;
  }

  protected destroyBody() {
    if (this.ctrl) this.physics.world.removeVehicleController(this.ctrl);
    this.ctrl = null;
    super.destroyBody();
  }

  /** Climb out on the left, by the cabin door. */
  exitPoint(): THREE.Vector3 {
    return new THREE.Vector3(this.tier === 1 ? 2.4 : 1.9, 0.3, this.tier === 1 ? 4.2 : 1.1).applyQuaternion(this.quaternion).add(this.position);
  }

  respawn() {
    super.respawn();
    this.reset();
  }

  private reset() {
    this.lever = this.power = 0;
    this.steer = 0;
    this.gear = this.gearWant = 1;
    this.lastSpeed = 0;
    this.flipT = 0;
  }

  /** T: taxi-free start at the runway 36 threshold, nose north. */
  lineUp() {
    if (!this.body) return;
    this.body.setTranslation({ x: this.lineup.x, y: this.lineup.y, z: this.lineup.z }, true);
    this.body.setRotation(_q.setFromAxisAngle(Y.set(0, 1, 0), this.lineup.rot), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.reset();
    this.sync(0);
  }

  private crash(water: boolean) {
    const p = this.position;
    if (water) for (let i = 0; i < 8; i++) bus.emit('splash', { x: p.x + (Math.random() - 0.5) * 8, z: p.z + (Math.random() - 0.5) * 8 });
    bus.emit('toast', { text: water ? '🌊 Ditched in the sea! Your plane was towed back to the apron.' : '💥 Crashed! Your plane was towed back to the apron.', kind: 'info' });
    this.respawn();
  }

  step(h: number, input: Input | null) {
    const body = this.body, ctrl = this.ctrl;
    if (!body || !ctrl) return;
    const st = PLANE_STATS[this.tier], p = st.wing;
    const r = body.rotation(), t = body.translation(), lv = body.linvel();
    _q.set(r.x, r.y, r.z, r.w);
    _qi.copy(_q).invert();
    _v.set(lv.x, lv.y, lv.z);
    const V = _v.length();
    X.set(1, 0, 0).applyQuaternion(_q); Y.set(0, 1, 0).applyQuaternion(_q); Z.set(0, 0, 1).applyQuaternion(_q);

    // Controls. The lever moves with W/S and stays put; the engines follow it.
    const a = input ? input.axes() : { x: 0, y: 0 };
    let pitchIn = input ? (input.jump ? 1 : 0) - (input.descend ? 1 : 0) : 0;
    let rollIn = a.x;
    this.lever = input ? clamp(this.lever + a.y * h, 0, 1) : 0;
    this.power += (this.lever - this.power) * Math.min(1, h / p.spool);
    this.rpm += ((input ? 0.25 + 0.75 * this.power : 0) - this.rpm) * Math.min(1, h * 0.9);
    this.contacts = 0;
    for (let i = 0; i < 3; i++) if (ctrl.wheelIsInContact(i)) this.contacts++;
    this.air += ((this.contacts ? 0 : 1) - this.air) * Math.min(1, h * 6);
    const ground = Math.max(terrainHeight(t.x, t.z), 0);
    this.agl = t.y - ground;
    // Far out to sea: the autopilot banks back toward the island.
    const dist = Math.hypot(t.x, t.z);
    this.homing = dist > BOUNDARY && this.air > 0.5;
    if (this.homing) {
      const d = Math.atan2(Math.sin(Math.atan2(-t.x, -t.z) - this.heading), Math.cos(Math.atan2(-t.x, -t.z) - this.heading));
      rollIn = clamp(-d * 2, -1, 1);
    }

    // Aerodynamics + thrust (body frame), rolling resistance, reverse thrust when braking.
    _u.copy(_v).applyQuaternion(_qi);
    const aero = aeroForces([_u.x, _u.y, _u.z], p, this.gear, this.agl);
    this.stalled = aero.stalled && this.air > 0.5 && V > 3;
    const braking = !input || (this.contacts > 0 && a.y < 0 && this.lever < 0.01);
    let thrust = thrustAt(V, this.power, p);
    if (input && braking && _u.z > 0.5) thrust -= p.reverse * p.thrust * Math.min(1, _u.z / 6);
    _f.set(aero.f[0], aero.f[1], aero.f[2] + thrust);
    if (this.contacts) _f.z -= Math.sign(_u.z) * p.rollMu * p.mass * p.g * Math.min(1, Math.abs(_u.z) / 0.5);
    _f.applyQuaternion(_q);
    body.applyImpulse({ x: _f.x * h, y: _f.y * h, z: _f.z * h }, true);

    // Attitude: steer the airframe's body rates toward the control law's command.
    const bank = Math.atan2(X.y, Y.y);
    const pitchAtt = Math.asin(clamp(Z.y, -1, 1));
    const gamma = V > 1 ? Math.asin(clamp(_v.y / V, -1, 1)) : 0;
    if (!input && this.air > 0.5) pitchIn = 0;
    const cmd = wingCommand({ v: V, alpha: aero.alpha, beta: aero.beta, gamma, bank, pitch: pitchAtt, air: this.air }, { pitch: pitchIn, roll: rollIn }, p);
    if (this.stalled) cmd.rollRight += Math.sin(this.clock * 13) * 0.35 + Math.sin(this.clock * 2.3) * 0.2; // buffet + wing drop
    const av = body.angvel();
    _w.set(av.x, av.y, av.z).applyQuaternion(_qi);
    const k = (g: number) => Math.min(1, h * 6 * g);
    _w.x += (-cmd.pitchUp - _w.x) * k(cmd.gain[0]); // +x rotation = nose down
    _w.y += (-cmd.yawRight - _w.y) * k(cmd.gain[2]); // +y rotation = nose left
    _w.z += (cmd.rollRight - _w.z) * k(cmd.gain[1]); // +z rotation = roll right
    _w.applyQuaternion(_q);
    body.setAngvel({ x: _w.x, y: _w.y, z: _w.z }, true);

    // Wheels: nose-wheel steering (less lock as speed builds), brakes on the mains.
    const lock = 0.65 / (1 + (V / 7) ** 2);
    const want = this.contacts ? -a.x * lock : 0;
    this.steer += clamp(want - this.steer, -2 * h, 2 * h);
    ctrl.setWheelSteering(0, this.steer);
    const brake = braking ? (p.brake * p.mass * h) / 2 : 0;
    for (let i = 0; i < 3; i++) { ctrl.setWheelEngineForce(i, 0); ctrl.setWheelBrake(i, i ? brake : 0); }
    ctrl.updateVehicle(h);

    // Retractable gear: up after a positive climb, down on approach or when slow.
    if (st.retractable) {
      const vs = stallSpeed(p);
      if (this.agl < 12 || V < vs * 1.2 || (_v.y < -1.5 && this.agl < 45)) this.gearWant = 1;
      else if (this.agl > 20 && _v.y > 1 && V > vs * 1.3 && this.air > 0.9) this.gearWant = 0;
      this.gear += clamp(this.gearWant - this.gear, -h / 3.5, h / 3.5);
    }

    this.throttle = input ? 0.2 + 0.8 * this.power : 0;
    this.stick.pitch += (pitchIn - this.stick.pitch) * Math.min(1, h * 8);
    this.stick.roll += ((this.air > 0.5 ? rollIn : 0) - this.stick.roll) * Math.min(1, h * 8);
    this.clock += h;

    // Crashes: the sea, a hard hit (big speed loss in one step), or flipped over.
    const water = t.y < 0.25 && ground <= 0.01;
    const impact = this.lastSpeed - V > 12 && this.lastSpeed > 14;
    this.lastSpeed = V;
    this.flipT = Y.y < 0.15 && this.agl < 4 && V < 6 ? this.flipT + h : 0;
    if (water || impact || this.flipT > 1.2) return this.crash(water);
    if (t.y < -5) this.respawn();
  }

  /** HUD readout while flying. */
  get status(): string {
    const kmh = Math.round(this.speed * 3.6);
    if (this.onGround && this.speed < 2 && this.lever < 0.05) {
      const vr = Math.round(stallSpeed(PLANE_STATS[this.tier].wing) * 1.1 * 3.6);
      return `W throttle · Space lifts off at ${vr} km/h · T line up on the runway`;
    }
    const gear = PLANE_STATS[this.tier].retractable ? (this.gear > 0.99 ? ' · GEAR ▼' : this.gear < 0.01 ? ' · GEAR ▲' : ' · GEAR …') : '';
    return `THR ${Math.round(this.lever * 100)}% · ${kmh} km/h · ALT ${Math.max(0, Math.round(this.agl))} m${gear}${this.stalled ? ' · ⚠ STALL' : ''}${this.homing ? ' · Turning back to the island' : ''}`;
  }

  animate(dt: number) {
    const m = this.model, ctrl = this.ctrl;
    if (!m || !ctrl) return;
    // Props/fans: the visual rate stays below the strobe limit; blur discs sell the real speed.
    this.spin += dt * this.rpm * Math.PI * 2 * (this.tier === 1 ? 2.2 : 4.2);
    m.spinners.forEach((s, i) => { s.rotation.z = i ? -this.spin : this.spin; });
    for (const key of ['blur0', 'blur1']) {
      const b = m.parts?.[key] as THREE.Mesh | undefined;
      if (b) (b.material as THREE.MeshBasicMaterial).opacity = 0.32 * clamp((this.rpm - 0.3) / 0.5, 0, 1);
    }
    // Control surfaces follow the stick.
    const P = m.parts ?? {};
    if (P.aileronL) P.aileronL.rotation.x = -0.35 * this.stick.roll;
    if (P.aileronR) P.aileronR.rotation.x = 0.35 * this.stick.roll;
    if (P.elevator) P.elevator.rotation.x = 0.32 * this.stick.pitch;
    if (P.elevatorR) P.elevatorR.rotation.x = 0.32 * this.stick.pitch;
    if (P.rudder) P.rudder.rotation.x = this.onGround ? -this.steer * 0.6 : 0.25 * this.stick.roll;
    // Gear: suspension travel, rolling wheels, nose-wheel steering, retraction.
    m.wheels.forEach((w, i) => {
      const base = w.parent && w.parent !== m.root ? w.parent.position.y : 0;
      w.position.y = this.attachY[i] - (ctrl.wheelSuspensionLength(i) ?? PLANE_STATS[this.tier].rest) - base;
      w.rotation.set(ctrl.wheelRotation(i) ?? 0, i === 0 ? this.steer : 0, 0, 'YXZ');
    });
    const up = 1 - this.gear;
    if (P.gear0) P.gear0.rotation.x = -1.65 * up;
    if (P.gear1) P.gear1.rotation.z = -1.57 * up;
    if (P.gear2) P.gear2.rotation.z = 1.57 * up;
    // Lights: red beacon while the engines run, double-flash white strobes when airborne.
    const on = this.rpm > 0.05;
    if (P.beacon) P.beacon.visible = on && this.clock % 1.0 < 0.1;
    const s = this.clock % 1.2;
    if (P.strobe) P.strobe.visible = on && this.air > 0.5 && (s < 0.05 || (s > 0.12 && s < 0.17));
  }
}
