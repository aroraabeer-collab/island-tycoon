// Vehicle model registry (3 tiers per kind). All are detailed PBR models built in src/vehicles/models/.
// Forward = +Z, origin = chassis/hull centre. Moving parts (wheels, rotors, propellers, steering
// wheel, outboard...) are returned separately so the controllers can animate them.
import * as THREE from 'three';
import { golfCart as pbrGolfCart } from '../../vehicles/models/golfCart';
import { speedboat as pbrSpeedboat } from '../../vehicles/models/speedboat';
import { helicopter as pbrHelicopter } from '../../vehicles/models/helicopter';
import { buggy } from '../../vehicles/models/cars';
import { supercar } from '../../vehicles/models/supercar';
import { scooter } from '../../vehicles/models/scooter';
import { raft, yacht } from '../../vehicles/models/boats';
import { glider, seaplane } from '../../vehicles/models/planes';
import { lightPlane } from '../../vehicles/models/lightPlane';
import { bizJet } from '../../vehicles/models/bizJet';

export interface VehicleModel {
  root: THREE.Group;
  wheels: THREE.Object3D[]; // FL, FR, RL, RR
  spinners: THREE.Object3D[]; // rotors / propellers, spun around local Y or Z
  /**
   * Extra animated bits of the PBR models: steering wheel, outboard, rotor blur, beacon, body (lean);
   * planes: aileronL/R, elevator(R), rudder (hinged flaps), strobe, blur0/1 (prop discs), gear legs.
   */
  parts?: Partial<Record<string, THREE.Object3D>>;
}

export const VEHICLE_MODELS = {
  car: [pbrGolfCart, scooter, buggy, supercar],
  boat: [raft, pbrSpeedboat, yacht],
  air: [glider, seaplane, pbrHelicopter],
  // Flown from the hilltop airport's runway (one of each, parked on the apron stands).
  plane: [() => lightPlane(), () => bizJet()],
} as const;

export const VEHICLE_NAMES = {
  car: ['Rusty Golf Cart', 'Aloha Scooter', 'Off-Road Buggy', 'Supercar'],
  boat: ['Wooden Raft', 'Speedboat', 'Luxury Yacht'],
  air: ['Ultralight Glider', 'Seaplane', 'Private Helicopter'],
  plane: ['Coastal Cruiser', 'Private Jet'],
} as const;
