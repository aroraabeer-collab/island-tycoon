// Owns the vehicles. Car, boat and aircraft are one vehicle each, upgraded through tiers; the two
// airport planes are separate vehicles parked on the apron stands. Handles unlock/upgrade events and
// entering/exiting (E).
import * as THREE from 'three';
import type { Physics } from '../core/Physics';
import type { Input } from '../core/Input';
import { bus, type VehicleKind } from '../core/EventBus';
import { SPOTS } from '../world/layout';
import { terrainHeight } from '../world/heights';
import { VEHICLE_NAMES } from '../world/models/vehicles';
import { airportSpots } from '../world/props/airport';
import type { Vehicle } from './Vehicle';
import { Car } from './Car';
import { Boat } from './Boat';
import { Aircraft } from './Aircraft';
import { Plane } from './Plane';

export class VehicleManager {
  readonly car: Car;
  readonly boat: Boat;
  readonly air: Aircraft;
  /** The upgradeable trio (car, boat, aircraft). */
  readonly all: Vehicle[];
  /** Island Hopper (tier 0) and Business Jet (tier 1). */
  readonly planes: Plane[];
  /** Everything drivable. */
  readonly every: Vehicle[];
  active: Vehicle | null = null;
  prompt: string | null = null;

  constructor(scene: THREE.Scene, physics: Physics) {
    const c = SPOTS.car, b = SPOTS.boat, a = SPOTS.air;
    this.car = new Car('car', scene, physics, { x: c.x, y: terrainHeight(c.x, c.z) + 1.2, z: c.z, rot: c.rot });
    this.boat = new Boat('boat', scene, physics, { x: b.x, y: 0.6, z: b.z, rot: b.rot });
    this.air = new Aircraft('air', scene, physics, { x: a.x, y: terrainHeight(a.x, a.z) + 2.4, z: a.z, rot: a.rot });
    this.all = [this.car, this.boat, this.air];
    const spots = airportSpots();
    this.planes = spots.stands.map((s) => new Plane('plane', scene, physics, s, spots.lineup));
    this.every = [...this.all, ...this.planes];
    bus.on('vehicleUnlocked', ({ kind, tier }) => this.unlock(kind, tier));
  }

  unlock(kind: VehicleKind, tier: number) {
    if (kind === 'plane') this.planes[tier]?.setTier(tier, true);
    else this.byKind(kind).setTier(tier, true);
  }

  byKind(kind: VehicleKind): Vehicle {
    if (kind === 'plane') return [...this.planes].reverse().find((p) => p.unlocked) ?? this.planes[0];
    return kind === 'car' ? this.car : kind === 'boat' ? this.boat : this.air;
  }

  /** Flight readout for the HUD while a plane is being flown. */
  get status(): string | null {
    return this.active instanceof Plane ? this.active.status : null;
  }

  private reach(v: Vehicle) {
    return v.kind === 'boat' ? 4 + v.tier * 2.5 : v.kind === 'air' ? 5 : v.kind === 'plane' ? 8 : 3.5;
  }

  /** Handle E to enter/exit. Returns the vehicle change, if any. */
  handleInteract(input: Input, player: THREE.Vector3): { entered?: Vehicle; exited?: Vehicle } {
    this.prompt = null;
    if (this.active) {
      const v = this.active;
      const slow = v.canExit;
      const plane = v instanceof Plane ? v : null;
      this.prompt = slow ? `E  Exit ${VEHICLE_NAMES[v.kind][v.tier]}   ·   R  Reset${plane ? '   ·   T  Line up on the runway' : ''}` : null;
      if (input.wasPressed('KeyR')) v.respawn();
      if (plane && slow && input.wasPressed('KeyT')) plane.lineUp();
      if (input.interact && slow) {
        this.active = null;
        v.occupied = false;
        bus.emit('vehicleExited', { kind: v.kind });
        return { exited: v };
      }
      return {};
    }
    let best: Vehicle | null = null, bd = Infinity;
    for (const v of this.every) {
      if (!v.unlocked) continue;
      const d = v.position.distanceTo(player);
      if (d < this.reach(v) && d < bd) { bd = d; best = v; }
    }
    if (!best) return {};
    this.prompt = `E  ${best.kind === 'plane' ? 'Board' : 'Enter'} ${VEHICLE_NAMES[best.kind][best.tier]}`;
    if (input.interact) {
      this.active = best;
      best.occupied = true;
      bus.emit('vehicleEntered', { kind: best.kind, tier: best.tier });
      return { entered: best };
    }
    return {};
  }

  step(h: number, input: Input, time: number) {
    for (const v of this.every) if (v.unlocked) v.step(h, v === this.active ? input : null, time);
  }

  sync(dt: number) {
    for (const v of this.every) if (v.unlocked) { v.sync(dt); v.animate(dt); }
  }
}
