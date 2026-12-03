// Doors of enclosed buildings are portals between the world and the building's interior instance
// (see instances.ts).
// - Walk up to a door: "E  Enter the Mansion" (walking into the door works too). A loading card
//   fades in, you're moved into the instance, and the outside world is hidden until you leave.
// - Inside, the same at any ground-floor outer door takes you back out in front of it.
// Which instance you're in is derived from your position each frame, so teleports (dev/smoke tools,
// mini-game exits) keep the world visibility right.
import * as THREE from 'three';
import type { Island, Portal } from '../Island';
import type { Interiors } from './Interiors';
import type { Input } from '../../core/Input';
import type { Character } from '../../player/Character';
import type { CameraRig } from '../../player/CameraRig';
import { TransitionUi } from '../../ui/TransitionUi';

interface DoorPoint { portal: Portal; pos: THREE.Vector3; out: THREE.Vector3; inside: boolean }

const REACH = 1.9;
const WALK_IN = 0.85;

export class Portals {
  prompt: string | null = null;
  current: Portal | null = null;
  busy = false;
  private outside: DoorPoint[] = [];
  private inside = new Map<Portal, DoorPoint[]>();
  private hidden: [THREE.Object3D, boolean][] = [];
  private ui: TransitionUi;
  private v = new THREE.Vector3();

  constructor(private island: Island, private interiors: Interiors, private scene: THREE.Scene, private player: Character, private cam: CameraRig, uiRoot: HTMLElement) {
    this.ui = new TransitionUi(uiRoot);
    const n = new THREE.Matrix3();
    for (const portal of island.portals) {
      const list: DoorPoint[] = [];
      for (const d of portal.doors) {
        if (d.level !== 0) continue; // upper-floor balcony doors stay sealed
        const local = new THREE.Vector3(d.x, d.y, d.z), dir = new THREE.Vector3(d.nx, 0, d.nz);
        this.outside.push({ portal, inside: false, pos: local.clone().applyMatrix4(portal.shellMatrix), out: dir.clone().applyMatrix3(n.setFromMatrix4(portal.shellMatrix)).normalize() });
        list.push({ portal, inside: true, pos: local.clone().applyMatrix4(portal.building.matrix), out: dir.clone().applyMatrix3(n.setFromMatrix4(portal.building.matrix)).normalize() });
      }
      this.inside.set(portal, list);
    }
  }

  /** Nearest usable door within reach (horizontal distance; same floor level). */
  private nearest(): { door: DoorPoint; dist: number } | null {
    const p = this.player.position;
    const list = this.current ? this.inside.get(this.current) ?? [] : this.outside;
    let best: DoorPoint | null = null, bd = REACH;
    for (const d of list) {
      if (!d.portal.revealed() || Math.abs(p.y - d.pos.y) > 1.6) continue;
      const dist = Math.hypot(p.x - d.pos.x, p.z - d.pos.z);
      if (dist < bd) { bd = dist; best = d; }
    }
    return best ? { door: best, dist: bd } : null;
  }

  /** On foot: show the door prompt; E or walking into the door goes through. Returns true if used. */
  tryUse(input: Input): boolean {
    if (this.busy) { this.prompt = null; return false; }
    const hit = this.nearest();
    this.prompt = hit ? (hit.door.inside ? 'E  Go outside' : `E  Enter the ${hit.door.portal.name}`) : null;
    if (!hit || !(input.interact || hit.dist < WALK_IN)) return false;
    void this.go(hit.door);
    return true;
  }

  private async go(d: DoorPoint) {
    this.busy = true;
    const portal = d.portal;
    // The same door on the other side (shell and instance list their doors in the same order).
    const shellDoors = this.outside.filter((o) => o.portal === portal), roomDoors = this.inside.get(portal)!;
    const target = d.inside ? shellDoors[Math.max(0, roomDoors.indexOf(d))] : roomDoors[Math.max(0, shellDoors.indexOf(d))];
    const label = d.inside ? 'Heading outside…' : 'Loading…';
    await this.ui.run(portal.name, label, async () => {
      // Step through: inside, 1.6 m into the room; outside, out past the entrance steps.
      const pos = target.pos.clone().addScaledVector(target.out, d.inside ? 2.2 : -1.6);
      pos.y = target.pos.y + 0.3;
      this.player.teleport(pos);
      const face = d.inside ? target.out : target.out.clone().negate();
      this.player.face(Math.atan2(face.x, face.z));
      this.cam.snap(pos, Math.atan2(face.x, face.z));
      this.cam.pitch = d.inside ? 0.3 : 0.12;
      this.sync(d.inside ? null : portal);
      if (!d.inside) await this.island.whenFurnished(portal.id);
    });
    this.busy = false;
  }

  /** Call after Interiors.update: follow the player's position into/out of instances. */
  update() {
    const b = this.interiors.inside?.building;
    const now = b?.instanceRoot ? this.island.portals.find((p) => p.building === b) ?? null : null;
    if (now !== this.current && !this.busy) this.sync(now);
  }

  private sync(next: Portal | null) {
    if (next === this.current) return;
    for (const p of this.island.portals) p.building.instanceRoot!.visible = p === next;
    if (next && !this.current) {
      // Hide the outside world (everything but the interiors, the player and the lights).
      const keep = new Set<THREE.Object3D>([this.island.interiorRoot, this.player.root]);
      for (const o of this.scene.children) {
        if (keep.has(o) || (o as THREE.Light).isLight) continue;
        this.hidden.push([o, o.visible]);
        o.visible = false;
      }
    } else if (!next && this.current) {
      for (const [o, vis] of this.hidden) o.visible = vis;
      this.hidden = [];
    }
    this.current = next;
  }

  /** Ground-floor door points of a building (dev/smoke tools): outside (shell) or inside (instance). */
  doors(id: string, inside: boolean): { pos: THREE.Vector3; out: THREE.Vector3 }[] {
    const portal = this.island.portals.find((p) => p.id === id);
    if (!portal) return [];
    return inside ? this.inside.get(portal) ?? [] : this.outside.filter((o) => o.portal === portal);
  }

  /** Minimap position: inside an instance, the building's spot on the island. */
  mapFocus(p: THREE.Vector3): THREE.Vector3 {
    return this.current ? this.v.setFromMatrixPosition(this.current.shellMatrix) : p;
  }
}
