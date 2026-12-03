// Boats on force-based hydrodynamics: a buoyancy grid sampled from the same Gerstner waves the water
// shader draws, planing lift + trim for planing hulls, a steerable outboard pushing from below the
// stern (vectored thrust), keel and hull drag, banking into turns. Real gravity (9.8 m/s²).
import * as THREE from 'three';
import { Physics } from '../core/Physics';
import type { Input } from '../core/Input';
import { Vehicle } from './Vehicle';
import { waveHeight } from '../render/waves';
import { baseHeight } from '../world/heights';
import { bus } from '../core/EventBus';
import { BOAT_STATS } from './stats';
import { trimTarget, planingLift, hullDrag, propThrust } from './dynamics';

export { BOAT_STATS };
const GRAVITY_SCALE = 0.49; // world gravity is 20 m/s²: boats float in real gravity
const G = 20 * GRAVITY_SCALE;
const NX = 3, NZ = 5;
const v3 = new THREE.Vector3();
const fwd = new THREE.Vector3();
const left = new THREE.Vector3();
const axis = new THREE.Vector3();

export class Boat extends Vehicle {
  private wakeTimer = 0;
  private strandTimer = 0;
  private steer = 0;
  private thr = 0;
  private prop = 0;
  wet = false;

  protected createBody(tier: number) {
    const R = Physics.R;
    const st = BOAT_STATS[tier];
    const body = this.physics.world.createRigidBody(
      R.RigidBodyDesc.dynamic().setLinearDamping(0.02).setAngularDamping(0.3).setGravityScale(GRAVITY_SCALE).setCanSleep(false),
    );
    this.physics.world.createCollider(R.ColliderDesc.cuboid(...st.half).setMass(st.mass).setFriction(0.2), body);
    this.body = body;
  }

  protected exitScale() { return BOAT_STATS[Math.max(0, this.tier)].half[0] / 1.1; }
  get camPreset() { return this.tier === 2 ? 'yacht' : 'boat'; }

  /** Water surface height under a world point (shallows calm the waves). */
  private water(x: number, z: number, time: number) {
    const depth = Math.max(0, -baseHeight(x, z));
    return waveHeight(x, z, time, Math.min(1, Math.max(0.15, depth / 4)));
  }

  step(h: number, input: Input | null, time: number) {
    const body = this.body;
    if (!body) return;
    const st = BOAT_STATS[this.tier];
    const [hx, hy, hz] = st.half;
    const m = st.mass;
    const com = body.translation();
    const lin = body.linvel(), ang = body.angvel();
    fwd.set(0, 0, 1).applyQuaternion(this.quaternion);
    const bowUp = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
    fwd.setY(0).normalize();
    left.set(fwd.z, 0, -fwd.x);
    const vf = lin.x * fwd.x + lin.z * fwd.z;
    const vs = lin.x * left.x + lin.z * left.z;
    const ratio = vf / st.maxSpeed;

    // Buoyancy grid (+ heave damping), planing lift reduces how deep the hull needs to sit.
    const n = NX * NZ;
    const kPoint = (m * G) / (n * st.draft);
    const cPoint = 1.1 * (m / n) * Math.sqrt(G / st.draft);
    let wet = 0;
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const lx = (i / (NX - 1) - 0.5) * 1.6 * hx, lz = (j / (NZ - 1) - 0.5) * 1.8 * hz;
      v3.set(lx, -hy, lz).applyQuaternion(this.quaternion).add(this.position);
      const depth = this.water(v3.x, v3.z, time) - v3.y;
      if (depth <= 0) continue;
      wet++;
      const rx = v3.x - com.x, rz = v3.z - com.z;
      const vy = lin.y + ang.z * rx - ang.x * rz; // vertical point velocity: (v + ω × r).y
      const f = Math.min(depth, st.draft * 3) * kPoint - cPoint * vy;
      body.applyImpulseAtPoint({ x: 0, y: f * h, z: 0 }, { x: v3.x, y: v3.y, z: v3.z }, true);
    }
    const wf = wet / n;
    this.wet = wet > 0;
    const a = input ? input.axes() : { x: 0, y: 0 };
    // Throttle lever and helm move at human speed.
    this.thr += Math.max(-1.6 * h, Math.min(1.6 * h, a.y - this.thr));
    this.steer += Math.max(-2.4 * h, Math.min(2.4 * h, a.x - this.steer));
    this.throttle = Math.abs(this.thr);

    if (wet > 0) {
      const lift = planingLift(ratio, st.planing) * m * G * wf * 1.6;
      body.applyImpulse({ x: 0, y: lift * h, z: 0 }, true);
      // Outboard/prop below the stern: vectored thrust (steering) + lower-unit "rudder" in the flow.
      // The prop sits below the stern, but the hull's own side forces act low too: apply near the
      // waterline so the outboard steers the boat rather than rolling it over.
      v3.set(0, -hy - 0.3, -hz - 0.25).applyQuaternion(this.quaternion).add(this.position);
      const propWet = this.water(v3.x, v3.z, time) > v3.y - 0.1;
      v3.set(0, -hy * 0.5, -hz).applyQuaternion(this.quaternion).add(this.position);
      const delta = this.steer * st.steer;
      const thrust = propWet ? propThrust(vf, this.thr, st) : 0;
      const side = thrust * Math.sin(delta) + m * 0.012 * vf * Math.abs(vf) * Math.sin(delta) * wf;
      const push = thrust * Math.cos(delta);
      body.applyImpulseAtPoint({ x: (fwd.x * push + left.x * side) * h, y: 0, z: (fwd.z * push + left.z * side) * h }, { x: v3.x, y: v3.y, z: v3.z }, true);
      // Hull drag (with the planing hump) and keel: grips sideways but lets the boat slide when pushed.
      const drag = hullDrag(vf, st) * Math.max(wf, 0.3);
      const keel = -m * (st.keel * vs + 0.5 * vs * Math.abs(vs)) * wf;
      body.applyImpulse({ x: (fwd.x * drag + left.x * keel) * h, y: 0, z: (fwd.z * drag + left.z * keel) * h }, true);
      // Rotational hydrodynamics: yaw/roll/pitch damping, planing trim and banking into turns.
      const I = body.principalInertia();
      // Lateral resistance along the whole hull damps yaw harder the faster the boat goes.
      const yawDamp = st.yawDamp * (1 + Math.abs(vf) * 0.25);
      body.applyTorqueImpulse({ x: -ang.x * I.x * 1.2 * wf * h, y: -ang.y * I.y * yawDamp * wf * h, z: -ang.z * I.z * 1.2 * wf * h }, true);
      const trimErr = trimTarget(ratio, st.planing) - bowUp;
      axis.set(1, 0, 0).applyQuaternion(this.quaternion); // +X rotation = bow down
      const kt = -I.x * 9 * trimErr * wf * h;
      body.applyTorqueImpulse({ x: axis.x * kt, y: axis.y * kt, z: axis.z * kt }, true);
      const rollRight = Math.asin(Math.max(-1, Math.min(1, axis.y)));
      const bankTarget = Math.max(-0.3, Math.min(0.3, -st.bank * ang.y * vf));
      axis.set(0, 0, 1).applyQuaternion(this.quaternion); // +Z rotation = roll right
      const kb = I.z * 5 * (bankTarget - rollRight) * wf * h;
      body.applyTorqueImpulse({ x: axis.x * kb, y: axis.y * kb, z: axis.z * kb }, true);
    }
    // Safety: right a capsized hull.
    v3.set(0, 1, 0).applyQuaternion(this.quaternion);
    if (v3.y < 0.3) {
      const k = m * 8 * h;
      body.applyTorqueImpulse({ x: -v3.z * k, y: 0, z: v3.x * k }, true);
    }

    if (this.position.y < -4 || (!this.wet && this.speed < 0.5 && baseHeight(this.position.x, this.position.z) > 0.5)) {
      this.strandTimer += h;
      if (this.strandTimer > 3) { this.respawn(); this.strandTimer = 0; }
    } else this.strandTimer = 0;

    // Wake from the stern, spray off the bow when slamming into waves at speed.
    this.wakeTimer -= h;
    if (this.wet && Math.abs(vf) > 4 && this.wakeTimer <= 0) {
      this.wakeTimer = 0.07;
      v3.copy(this.position).addScaledVector(fwd, -hz);
      bus.emit('splash', { x: v3.x, z: v3.z });
      if (vf > 9 && Math.random() < 0.5) {
        const s = Math.random() < 0.5 ? -1 : 1;
        v3.copy(this.position).addScaledVector(fwd, hz * 0.45).addScaledVector(left, s * hx * 1.1);
        bus.emit('splash', { x: v3.x, z: v3.z });
      }
    }
  }

  animate(dt: number) {
    if (!this.model) return;
    const st = BOAT_STATS[Math.max(0, this.tier)];
    const ob = this.model.parts?.outboard;
    if (ob) ob.rotation.y = this.steer * st.steer;
    const wheel = this.model.parts?.steering;
    if (wheel) wheel.rotation.z = -this.steer * 2.6;
    this.prop += dt * (2 + Math.abs(this.thr) * 60) * Math.sign(this.thr || 1);
    for (const s of this.model.spinners) s.rotation.z = this.prop;
  }
}
