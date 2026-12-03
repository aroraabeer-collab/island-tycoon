// Aircraft. Glider + seaplane: arcade flight (W/S thrust, A/D yaw, Space climb, Shift descend).
// Helicopter: rotor-thrust flight model (dynamics.ts heliCommand) — the rotor spools up, the body
// really pitches and banks, tilting the thrust is what moves you, with ground cushion and downwash.
import * as THREE from 'three';
import { Physics } from '../core/Physics';
import type { Input } from '../core/Input';
import { Vehicle } from './Vehicle';
import { terrainHeight } from '../world/heights';
import { bus } from '../core/EventBus';
import { heliCommand } from './dynamics';
import { HELI, HELI_SPOOL } from './stats';
import { ROTOR_R } from './models/helicopter';

export const AIR_STATS = [
  { half: [1.2, 0.6, 1.6], speed: 20, climb: 5, turn: 1.0, sink: 1.6, mass: 120 },
  { half: [1.6, 0.9, 2.4], speed: 34, climb: 8, turn: 1.1, sink: 0, mass: 400 },
  { half: [1.4, 1.2, 2.4], speed: 46, climb: 13, turn: 1.6, sink: 0, mass: 600 },
] as const;

const HELI_GRAVITY = HELI.g / 20; // world gravity is 20 m/s²
const SKID = 1.25; // skid bottom below the body origin
const fwd = new THREE.Vector3();
const up = new THREE.Vector3();
const ax = new THREE.Vector3();
const az = new THREE.Vector3();

export class Aircraft extends Vehicle {
  private tiltX = 0;
  private tiltZ = 0;
  private spin = 0;
  private time = 0;
  private washTimer = 0;
  /** Helicopter rotor speed 0..1. */
  spool = 0;
  airborne = false;

  private get heli() { return this.tier === 2; }

  protected createBody(tier: number) {
    const R = Physics.R;
    const w = this.physics.world;
    if (tier === 2) {
      const body = w.createRigidBody(R.RigidBodyDesc.dynamic().setGravityScale(HELI_GRAVITY).setLinearDamping(0).setAngularDamping(1.5).setCanSleep(false));
      w.createCollider(R.ColliderDesc.cuboid(0.78, 0.72, 1.6).setTranslation(0, 0.15, 0.45).setMass(HELI.mass - 300).setFriction(0.5), body);
      w.createCollider(R.ColliderDesc.cuboid(0.2, 0.2, 1.9).setTranslation(0, 0.5, -3.4).setMass(100).setFriction(0.5), body);
      for (const s of [-1, 1]) w.createCollider(R.ColliderDesc.cuboid(0.05, 0.05, 1.5).setTranslation(s * 0.98, -SKID + 0.05, 0.15).setMass(100).setFriction(0.9), body);
      this.body = body;
      return;
    }
    const st = AIR_STATS[tier];
    const body = w.createRigidBody(R.RigidBodyDesc.dynamic().setLinearDamping(0.6).setCanSleep(false).enabledRotations(false, true, false));
    w.createCollider(R.ColliderDesc.cuboid(st.half[0], st.half[1], st.half[2]).setMass(st.mass).setFriction(0.6).setTranslation(0, -0.2, 0), body);
    this.body = body;
  }

  protected exitScale() { return this.heli ? 0.9 : 1.4; }
  get camPreset() { return 'air'; }
  get canExit() { return this.speed < 6; }

  step(h: number, input: Input | null) {
    if (this.heli) return this.stepHeli(h, input);
    const body = this.body;
    if (!body) return;
    const st = AIR_STATS[this.tier];
    const a = input ? input.axes() : { x: 0, y: 0 };
    const climb = input ? (input.jump ? 1 : 0) - (input.descend ? 1 : 0) : 0;
    const ground = Math.max(terrainHeight(this.position.x, this.position.z), 0);
    const alt = this.position.y - ground - st.half[1];
    this.airborne = alt > 0.6;
    const powered = !!input;

    fwd.set(0, 0, 1).applyQuaternion(this.quaternion).setY(0).normalize();
    const lin = body.linvel();
    if (powered) {
      body.setGravityScale(0, true);
      const vf = a.y * st.speed;
      let vy = climb * st.climb;
      if (climb === 0 && this.airborne) vy = -st.sink;
      if (alt < 0.4 && climb <= 0 && this.position.y < 0.6) vy = Math.max(vy, 0.5); // skim water
      const k = Math.min(1, h * 1.6);
      body.setLinvel({
        x: lin.x + (fwd.x * vf - lin.x) * k,
        y: lin.y + (vy - lin.y) * Math.min(1, h * 3),
        z: lin.z + (fwd.z * vf - lin.z) * k,
      }, true);
      const yawRate = this.airborne || Math.abs(a.y) > 0 ? -a.x * st.turn : 0;
      body.setAngvel({ x: 0, y: yawRate, z: 0 }, true);
    } else {
      body.setGravityScale(1, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      // Unattended aircraft settle on water instead of sinking.
      if (this.position.y < 0.6 && ground <= 0.01) body.setLinvel({ x: lin.x * 0.95, y: Math.max(lin.y, 1), z: lin.z * 0.95 }, true);
    }
    this.throttle = powered ? Math.max(0.35, Math.abs(a.y), Math.abs(climb)) : 0;
    this.tiltX += ((powered ? a.y * 0.18 : 0) - this.tiltX) * Math.min(1, h * 3);
    this.tiltZ += ((powered && this.airborne ? -a.x * 0.35 : 0) - this.tiltZ) * Math.min(1, h * 3);
    if (this.position.y < -3) this.respawn();
  }

  private stepHeli(h: number, input: Input | null) {
    const body = this.body;
    if (!body) return;
    const powered = !!input;
    this.spool = Math.max(0, Math.min(1, this.spool + (powered ? h / HELI_SPOOL.up : -h / HELI_SPOOL.down)));
    const a = input ? input.axes() : { x: 0, y: 0 };
    const collective = input ? (input.jump ? 1 : 0) - (input.descend ? 1 : 0) : 0;
    const p = this.position;
    const surface = Math.max(terrainHeight(p.x, p.z), 0);
    const agl = p.y - SKID - surface;
    this.airborne = agl > 0.25;
    up.set(0, 1, 0).applyQuaternion(this.quaternion);
    fwd.set(0, 0, 1).applyQuaternion(this.quaternion);
    ax.set(1, 0, 0).applyQuaternion(this.quaternion);
    const lin = body.linvel();
    const cmd = heliCommand(
      { vx: lin.x, vy: lin.y, vz: lin.z, yaw: this.heading, upY: up.y, agl: Math.max(0, agl), spool: this.spool },
      powered ? { fwd: a.y, turn: a.x, collective } : { fwd: 0, turn: 0, collective: -1 },
      HELI,
    );
    // Thrust along the rotor axis, plus airframe drag.
    body.applyImpulse({ x: (up.x * cmd.thrust + cmd.drag[0]) * h, y: (up.y * cmd.thrust + cmd.drag[1]) * h, z: (up.z * cmd.thrust + cmd.drag[2]) * h }, true);
    // Attitude: steer the body toward the commanded pitch/bank; yaw from the pedals.
    if (this.spool > 0.35 && (this.airborne || collective > 0)) {
      const pitch = Math.asin(Math.max(-1, Math.min(1, -fwd.y)));
      const roll = Math.asin(Math.max(-1, Math.min(1, ax.y)));
      az.set(0, 0, 1).applyQuaternion(this.quaternion);
      const wp = 3.2 * (cmd.pitch - pitch), wr = 3.2 * (cmd.roll - roll);
      const yaw = this.airborne ? cmd.yawRate : cmd.yawRate * 0.3;
      const target = { x: ax.x * wp + az.x * wr, y: ax.y * wp + az.y * wr + yaw, z: ax.z * wp + az.z * wr };
      const cur = body.angvel(), k = Math.min(1, h * 7);
      body.setAngvel({ x: cur.x + (target.x - cur.x) * k, y: cur.y + (target.y - cur.y) * k, z: cur.z + (target.z - cur.z) * k }, true);
    }
    // Skids on water: float rather than sink.
    const wet = p.y - SKID;
    if (wet < 0 && surface <= 0.01) body.applyImpulse({ x: -lin.x * HELI.mass * 0.6 * h, y: (-wet * 40 - lin.y * 4) * HELI.mass * h, z: -lin.z * HELI.mass * 0.6 * h }, true);
    this.throttle = this.spool * (0.55 + 0.25 * Math.abs(collective) + 0.2 * Math.abs(a.y));
    // Rotor downwash whips up spray over water.
    this.washTimer -= h;
    if (this.spool > 0.8 && agl < 9 && surface <= 0.01 && this.washTimer <= 0) {
      this.washTimer = 0.05;
      const ang = Math.random() * Math.PI * 2, r = 2 + Math.random() * (ROTOR_R + 1 - agl * 0.3);
      bus.emit('splash', { x: p.x + Math.cos(ang) * r, z: p.z + Math.sin(ang) * r });
    }
    if (p.y < -3) this.respawn();
  }

  respawn() {
    super.respawn();
    this.spool = 0;
  }

  animate(dt: number) {
    if (!this.model) return;
    this.time += dt;
    if (this.heli) {
      this.model.root.rotation.set(0, 0, 0);
      // Visual rotor rate stays below the frame-rate strobe; the blur disc sells the real speed.
      this.spin += dt * this.spool * Math.PI * 2 * 3.1;
      const [main, tail] = this.model.spinners;
      main.rotation.y = this.spin;
      tail.rotation.x = this.spin * 3.4;
      const blur = this.model.parts?.rotorBlur as THREE.Mesh | undefined;
      if (blur) (blur.material as THREE.MeshBasicMaterial).opacity = 0.28 * Math.max(0, (this.spool - 0.45) / 0.55);
      const beacon = this.model.parts?.beacon;
      if (beacon) beacon.visible = this.spool > 0.05 && this.time % 1.1 < 0.12;
      return;
    }
    this.model.root.rotation.set(this.tiltX, 0, this.tiltZ);
    this.spin += dt * (4 + this.throttle * 40);
    this.model.spinners.forEach((s) => { s.rotation.z = this.spin * 1.5; });
  }
}
