// Thin wrapper around Rapier: init, static colliders, fixed-step stepping.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export type { RAPIER };

/**
 * Collision groups (Rapier InteractionGroups = memberships << 16 | filter).
 * WORLD: terrain, walls, floors, decks. PROP: palm trunks, furniture — they block the player but the
 * camera ignores them (otherwise it snaps in and out every time a trunk passes behind you).
 */
export const GROUP_WORLD = 0x0001;
export const GROUP_PROP = 0x0002;
export const groups = (memberships: number, filter: number) => ((memberships & 0xffff) << 16) | (filter & 0xffff);
export const PROP_GROUPS = groups(GROUP_PROP, 0xffff);
/** Query groups for the camera: only WORLD colliders. */
export const CAMERA_QUERY = groups(0xffff, GROUP_WORLD);

export class Physics {
  static R: typeof RAPIER;
  world!: RAPIER.World;
  readonly step = 1 / 60;
  private acc = 0;

  static async create(): Promise<Physics> {
    await RAPIER.init();
    Physics.R = RAPIER;
    const p = new Physics();
    p.world = new RAPIER.World({ x: 0, y: -20, z: 0 });
    p.world.timestep = p.step;
    return p;
  }

  addTrimesh(vertices: Float32Array, indices: Uint32Array) {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices).setFriction(0.9), body);
  }

  /** Static oriented box: center + half extents + yaw (or a full rotation quaternion). */
  addBox(center: THREE.Vector3, half: THREE.Vector3, yaw: number | THREE.Quaternion = 0, prop = false): RAPIER.Collider {
    const q = typeof yaw === 'number' ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw) : yaw;
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(center.x, center.y, center.z).setRotation(q),
    );
    const desc = RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z);
    if (prop) desc.setCollisionGroups(PROP_GROUPS);
    return this.world.createCollider(desc, body);
  }

  addCylinder(x: number, y: number, z: number, halfH: number, r: number) {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y + halfH, z));
    this.world.createCollider(RAPIER.ColliderDesc.cylinder(halfH, r).setCollisionGroups(PROP_GROUPS), body);
  }

  /** Run as many fixed steps as needed; `before` runs before each step (controllers apply forces). */
  update(dt: number, before: (h: number) => void) {
    this.acc += Math.min(dt, 0.1);
    let n = 0;
    while (this.acc >= this.step && n < 5) {
      before(this.step);
      this.world.step();
      this.acc -= this.step;
      n++;
    }
  }
}

/** Sphere cast (0.22 m) against WORLD colliders only, for camera collision. Returns the free distance. */
export function cameraCaster(physics: Physics) {
  const R = Physics.R;
  const ball = new R.Ball(0.22);
  const rot = { x: 0, y: 0, z: 0, w: 1 };
  const flags = R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_KINEMATIC | R.QueryFilterFlags.EXCLUDE_SENSORS;
  return (from: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, max: number) => {
    const hit = physics.world.castShape({ x: from.x, y: from.y, z: from.z }, rot, { x: dir.x, y: dir.y, z: dir.z }, ball, 0, max, false, flags, CAMERA_QUERY);
    return hit ? hit.time_of_impact : max;
  };
}
