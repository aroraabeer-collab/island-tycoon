// Ground vehicle on Rapier's raycast vehicle controller. Tiers: golf cart -> buggy -> supercar.
// Per-tier chassis, wheel layout and suspension (stats.ts); drivetrain force curve + aero drag and
// rolling resistance from dynamics.ts; progressive, speed-sensitive steering.
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { Physics } from '../core/Physics';
import type { Input } from '../core/Input';
import { Vehicle } from './Vehicle';
import { CAR_STATS } from './stats';
import { tractiveForce, resistance } from './dynamics';

export { CAR_STATS };
const G = 20; // world gravity
const fwd = new THREE.Vector3();

export class Car extends Vehicle {
  private ctrl: RAPIER.DynamicRayCastVehicleController | null = null;
  private steer = 0;
  private flipTimer = 0;
  /** Visual body roll/pitch springs (the raycast vehicle keeps the chassis almost flat). */
  private lean = { roll: 0, rollV: 0, pitch: 0, pitchV: 0, lastV: 0 };

  protected createBody(tier: number) {
    const R = Physics.R;
    const st = CAR_STATS[tier];
    const body = this.physics.world.createRigidBody(
      R.RigidBodyDesc.dynamic().setLinearDamping(0.02).setAngularDamping(tier === 0 ? 0.7 : 1.2).setCanSleep(false),
    );
    this.physics.world.createCollider(
      R.ColliderDesc.cuboid(...st.half).setMass(st.drive.mass).setTranslation(0, st.offsetY, 0).setFriction(0.3),
      body,
    );
    const ctrl = this.physics.world.createVehicleController(body);
    ctrl.indexUpAxis = 1;
    ctrl.setIndexForwardAxis = 2; // our models face +Z (Rapier's setter is oddly named)
    st.wheels.forEach(([x, , z]) => {
      ctrl.addWheel({ x, y: 0, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, st.rest, st.radius);
    });
    for (let i = 0; i < 4; i++) {
      ctrl.setWheelSuspensionStiffness(i, st.stiffness);
      ctrl.setWheelSuspensionCompression(i, st.damping[0]);
      ctrl.setWheelSuspensionRelaxation(i, st.damping[1]);
      ctrl.setWheelMaxSuspensionTravel(i, st.travel);
      ctrl.setWheelMaxSuspensionForce(i, 1e6);
      ctrl.setWheelFrictionSlip(i, st.grip);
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

  get camPreset() { return this.tier <= 1 ? 'cart' : 'car'; }

  /** Signed forward speed (m/s). */
  get forwardSpeed() { return this.ctrl?.currentVehicleSpeed() ?? 0; }

  step(h: number, input: Input | null) {
    if (!this.ctrl || !this.body) return;
    const st = CAR_STATS[this.tier];
    const a = input ? input.axes() : { x: 0, y: 0 };
    const v = this.forwardSpeed;
    let throttle = 0, brake = 0;
    if (a.y > 0) { if (v < -0.4) brake = 1; else throttle = a.y; }
    else if (a.y < 0) { if (v > 0.4) brake = 1; else throttle = a.y; }
    else brake = input ? 0.06 : 0.6; // regen / engine braking when coasting, parking brake when empty
    const force = tractiveForce(v, throttle, st.drive);
    const driven = st.drive4 ? [0, 1, 2, 3] : [2, 3];
    for (let i = 0; i < 4; i++) {
      this.ctrl.setWheelEngineForce(i, driven.includes(i) ? force / driven.length : 0);
      // Handbrake (Space) locks the rear axle.
      this.ctrl.setWheelBrake(i, (input?.jump && i >= 2 ? 1.6 : brake) * st.brake);
    }
    // Progressive steering: the wheel turns at a finite rate, with less lock at speed.
    const lock = st.steer / (1 + (Math.abs(v) / (st.drive.governor * 0.55)) ** 2 * 0.9);
    const target = -a.x * lock;
    const rate = (a.x === 0 ? 3.2 : 2.2) * h;
    this.steer += Math.max(-rate, Math.min(rate, target - this.steer));
    this.ctrl.setWheelSteering(0, this.steer);
    this.ctrl.setWheelSteering(1, this.steer);
    this.ctrl.updateVehicle(h);
    // Aerodynamic drag + rolling resistance along the chassis' forward axis.
    const drag = resistance(v, st.drive, G);
    fwd.set(0, 0, 1).applyQuaternion(this.quaternion);
    this.body.applyImpulse({ x: fwd.x * drag * h, y: fwd.y * drag * h, z: fwd.z * drag * h }, true);
    this.throttle = Math.abs(throttle);

    // Auto-right if flipped for a while, and keep out of the sea.
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion);
    if (up.y < 0.2 && this.speed < 1) this.flipTimer += h; else this.flipTimer = 0;
    if (this.flipTimer > 1.5 || this.position.y < -1.5) {
      const t = this.body.translation();
      if (this.position.y < -1.5) this.respawn();
      else {
        this.body.setTranslation({ x: t.x, y: t.y + 1.5, z: t.z }, true);
        this.body.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.heading), true);
        this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
      this.flipTimer = 0;
    }
  }

  animate(dt: number) {
    if (!this.ctrl || !this.model) return;
    const st = CAR_STATS[this.tier];
    const body = this.model.parts?.body;
    if (body && this.body && dt > 0) {
      // Lean out of corners (lateral accel = v·yaw rate), dive under braking, squat on throttle.
      const v = this.forwardSpeed, L = this.lean;
      const aLat = v * this.body.angvel().y, aLong = (v - L.lastV) / dt;
      L.lastV = v;
      const spring = (x: number, vel: number, target: number) => { const acc = 90 * (target - x) - 11 * vel; return vel + acc * dt; };
      // Cars roll out of corners; a two-wheeler leans into them (and much further).
      const lean = st.twoWheel ? Math.max(-0.45, Math.min(0.45, -aLat * 0.05)) : Math.max(-0.1, Math.min(0.1, aLat * 0.008));
      L.rollV = spring(L.roll, L.rollV, lean);
      L.pitchV = spring(L.pitch, L.pitchV, Math.max(-0.05, Math.min(0.05, -aLong * 0.006)));
      L.roll += L.rollV * dt; L.pitch += L.pitchV * dt;
      body.rotation.set(L.pitch, 0, L.roll);
    }
    this.model.wheels.forEach((w, i) => {
      const susp = this.ctrl!.wheelSuspensionLength(i) ?? st.rest;
      const p = st.wheels[i];
      w.position.set(st.twoWheel ? 0 : p[0], -susp, p[2]);
      w.rotation.set(this.ctrl!.wheelRotation(i) ?? 0, i < 2 ? this.steer : 0, 0, 'YXZ');
    });
    const wheel = this.model.parts?.steering;
    if (wheel) wheel.rotation.z = this.steer * 3.2;
    const fork = this.model.parts?.fork;
    if (fork) fork.rotation.y = this.steer * 1.4;
  }
}
