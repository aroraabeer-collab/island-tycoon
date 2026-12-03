// Runtime for enterable buildings: which building/level the player is in, dollhouse cutaway (roof and
// upper levels hidden from the camera but still casting shadows), automatic doors, pooled interior lights.
import * as THREE from 'three';
import type { BuildingParts } from './generate';
import type { BuildingSpec } from './BuildingSpec';

/** Layer seen only by the sun's shadow camera: cut-away geometry keeps casting shadows. */
export const SHADOW_ONLY_LAYER = 1;

export interface PlacedBuilding {
  id: string;
  name: string;
  spec: BuildingSpec;
  parts: BuildingParts;
  /** World -> local transform. */
  inverse: THREE.Matrix4;
  matrix: THREE.Matrix4;
  revealed: () => boolean;
  /** Furniture per level (added once the building is revealed); culled by distance. */
  furniture?: THREE.Group[];
  /** Mini-game / interaction spots found while furnishing (building-local). */
  stations?: { kind: string; x: number; y: number; z: number; room: string }[];
  /** Interior instances (enclosed buildings): the instance root, shown only while you're inside. */
  instanceRoot?: THREE.Object3D;
  /** Ceiling-light colour (the mansion's lighting mood). */
  lightColor?: number;
  /** Set once the furniture models have loaded (they arrive after the cutaway may have been applied). */
  loaded?: boolean;
}

export interface InsideInfo { building: PlacedBuilding; level: number; room: string | null }

const LIGHT_POOL = 2;

export class Interiors {
  private buildings: PlacedBuilding[] = [];
  private lights: THREE.PointLight[] = [];
  private cut: { b: PlacedBuilding; level: number; loaded: boolean } | null = null;
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();
  inside: InsideInfo | null = null;
  /** Diagnostics: number of cutaway changes (glitch probe). */
  cutChanges = 0;

  constructor(scene: THREE.Scene, sun: THREE.DirectionalLight) {
    sun.shadow.camera.layers.enable(SHADOW_ONLY_LAYER);
    // Fixed-size pool so the number of lights never changes (changing it recompiles every shader).
    for (let i = 0; i < LIGHT_POOL; i++) {
      const l = new THREE.PointLight(0xffd9a8, 0, 9, 1.6);
      l.castShadow = false;
      scene.add(l);
      this.lights.push(l);
    }
  }

  add(b: PlacedBuilding) { this.buildings.push(b); }

  /**
   * While inside: distance along a world ray (from a point inside) before it leaves the interior
   * footprint (minus a margin) — keeps the camera in the room even through open doorways.
   */
  interiorLimit(from: THREE.Vector3, dir: THREE.Vector3, max: number, margin = 0.4): number {
    const b = this.inside?.building;
    if (!b) return max;
    const o = this.v.copy(from).applyMatrix4(b.inverse);
    const d = this.w.copy(dir).transformDirection(b.inverse);
    const hx = b.spec.w / 2 - 0.22 - margin, hz = b.spec.d / 2 - 0.22 - margin;
    let t = max;
    if (Math.abs(d.x) > 1e-6) t = Math.min(t, ((d.x > 0 ? hx : -hx) - o.x) / d.x);
    if (Math.abs(d.z) > 1e-6) t = Math.min(t, ((d.z > 0 ? hz : -hz) - o.z) / d.z);
    return Math.max(0.3, t);
  }
  get all() { return this.buildings; }

  /** Is a world point inside this building's footprint (any level)? Returns level index or -1. */
  private levelAt(b: PlacedBuilding, p: THREE.Vector3): number {
    this.v.copy(p).applyMatrix4(b.inverse);
    const { w, d } = b.spec;
    if (Math.abs(this.v.x) > w / 2 - 0.05 || Math.abs(this.v.z) > d / 2 - 0.05) return -1;
    const ys = b.parts.levelY;
    if (this.v.y < ys[0] - 0.6 || this.v.y > b.parts.height) return -1;
    let lv = 0;
    for (let i = 0; i < ys.length; i++) if (this.v.y >= ys[i] - 0.4) lv = i;
    return lv;
  }

  private setCut(next: { b: PlacedBuilding; level: number } | null) {
    // Same cut, but furniture finished loading since: re-apply so late models get hidden too.
    const same = this.cut && next && this.cut.b === next.b && this.cut.level === next.level && this.cut.loaded === !!next.b.loaded;
    if (same || (!this.cut && !next)) return;
    this.cutChanges++;
    const show = (o: THREE.Object3D, visible: boolean) => o.traverse((c) => {
      if (visible) c.layers.set(0); else c.layers.set(SHADOW_ONLY_LAYER);
    });
    if (this.cut) {
      show(this.cut.b.parts.roof, true);
      this.cut.b.parts.levels.forEach((g) => show(g, true));
    }
    if (next) {
      show(next.b.parts.roof, false);
      next.b.parts.levels.forEach((g, i) => show(g, i <= next.level));
    }
    this.cut = next ? { ...next, loaded: !!next.b.loaded } : null;
  }

  update(player: THREE.Vector3, dt: number) {
    let info: InsideInfo | null = null;
    for (const b of this.buildings) {
      if (!b.revealed()) continue;
      const lv = this.levelAt(b, player);
      if (lv >= 0) {
        const room = b.parts.rooms.find((r) => r.level === lv && this.v.x >= r.rect[0] && this.v.x <= r.rect[2] && this.v.z >= r.rect[1] && this.v.z <= r.rect[3]);
        info = { building: b, level: lv, room: room?.name ?? null };
        break;
      }
    }
    this.inside = info;
    this.setCut(info ? { b: info.building, level: info.level } : null);

    // Doors swing open when the player is near (both sides), close otherwise. Furniture only draws nearby.
    for (const b of this.buildings) {
      if (!b.revealed()) continue;
      if (b.furniture) {
        const near = info?.building === b || this.w.setFromMatrixPosition(b.matrix).distanceToSquared(player) < 45 * 45;
        for (const g of b.furniture) g.visible = near;
      }
      for (const door of b.parts.doors) {
        this.w.copy(door.position).applyMatrix4(b.matrix);
        const near = this.w.distanceToSquared(player) < 2.6 * 2.6;
        const leaf = door.pivot.children[0];
        const target = near ? door.openAngle : 0;
        leaf.rotation.y += (target - leaf.rotation.y) * Math.min(1, dt * 6);
      }
    }

    // Warm interior lights at the nearest room spots on the current level.
    if (info) {
      const spots = info.building.parts.lights.filter((l) => l.level === info!.level)
        .map((l) => l.pos.clone().applyMatrix4(info!.building.matrix))
        .sort((a, b) => a.distanceToSquared(player) - b.distanceToSquared(player));
      this.lights.forEach((l, i) => {
        const s = spots[i];
        if (s) { l.position.copy(s); l.color.setHex(info!.building.lightColor ?? 0xffd9a8); l.intensity += (6 - l.intensity) * Math.min(1, dt * 4); }
        else l.intensity = 0;
      });
    } else {
      this.lights.forEach((l) => { l.intensity += (0 - l.intensity) * Math.min(1, dt * 4); });
    }
  }
}
