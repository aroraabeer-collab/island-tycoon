// Spawns every layout object hidden (scale 0) and reveals them with a bouncy scale-in.
import * as THREE from 'three';
import gsap from 'gsap';
import { LAYOUT, LAYOUT_BY_ID, COLLIDER_DEFAULTS, type LayoutItem, type ModelKey } from './layout';
import { terrainHeight, SPUR, AIRPORT_ROAD } from './heights';
import { waveHeight } from '../render/waves';
import { Physics } from '../core/Physics';
import * as B from './models/buildings';
import * as P from './props/props';
import { bridge } from './props/bridge';
import { stadium } from './props/stadium';
import { lighthouse } from './props/lighthouse';
import { airport } from './props/airport';
import { airportGates } from './props/airportGates';
import { circuitProp } from './props/circuitProp';
import { CIRCUIT } from './circuit';
import * as A from './buildings/archetypes';
import { generateBuilding } from './buildings/generate';
import { furnish } from './buildings/furnish';
import type { BuildingSpec } from './buildings/BuildingSpec';
import type { PlacedBuilding } from './buildings/Interiors';
import type { ColliderBox, BuildingParts } from './buildings/generate';
import { isPortalSpec, exteriorDoors, doorSeals, shellify, ownMaterials, instanceGround, INSTANCE_ORIGIN, INSTANCE_SPACING, type PortalDoor } from './buildings/instances';
import { applyDecorTo } from './buildings/applyDecor';
import type { Decor } from './buildings/decor';

/** An enclosed building: exterior shell in the world, furnished interior in a private instance. */
export interface Portal {
  id: string;
  name: string;
  /** The interior instance (furnishing, stations, cutaway all work on this). */
  building: PlacedBuilding;
  /** Exterior shell root (in the world) and its world matrix at full scale. */
  shell: THREE.Object3D;
  shellMatrix: THREE.Matrix4;
  doors: PortalDoor[];
  revealed: () => boolean;
}

/** Model keys that are real, enterable generated buildings (index = nth item using that model). */
export const BUILDING_SPECS: Partial<Record<ModelKey, (index: number) => BuildingSpec>> = {
  bambooShack: () => A.bambooShack(),
  beachHut: (i) => A.beachHut(A.HUT_TINTS[i % A.HUT_TINTS.length]),
  bank: () => A.bank(),
  tikiBar: () => A.pavilion(),
  seafoodShack: () => A.seafoodShack(),
  boathouse: () => A.boathouse(),
  villa0: () => A.villa(0),
  villa1: () => A.villa(1),
  mansion: () => A.mansion(),
  hangar: () => A.hangar(),
  controlTower: () => ({ ...A.tower(5, 7, 7, 'modern'), roof: { kind: 'flat', atc: true } }),
  skyResort: () => A.tower(5, 11, 11, 'modern'),
  beachClub: () => A.pavilion(12, 12),
  terminal: () => A.terminal(),
};

/** Spec for a layout item if it is a generated building. */
export function specFor(item: LayoutItem): BuildingSpec | null {
  const make = BUILDING_SPECS[item.model];
  if (!make) return null;
  const index = LAYOUT.filter((l) => l.model === item.model).indexOf(item);
  return make(index);
}

/** Ground height under a rotated footprint: the highest corner, so floors never float above a dip. */
function footprintGround(item: LayoutItem, spec: BuildingSpec): number {
  const c = Math.cos(item.rot ?? 0), s = Math.sin(item.rot ?? 0);
  let h = terrainHeight(item.x, item.z);
  for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const x = (lx * spec.w) / 2, z = (lz * spec.d) / 2;
    h = Math.max(h, terrainHeight(item.x + x * c + z * s, item.z - x * s + z * c));
  }
  return h;
}

/** Friendly names for door prompts ("E  Enter the Mansion"). */
const PORTAL_NAMES: Record<string, string> = {
  shack_1: 'Bamboo Shack', hut_1: 'Beach Hut', hut_2: 'Beach Hut', hut_3: 'Beach Hut', bank: 'Bank', seafood: 'Seafood Shack',
  boathouse: 'Boathouse', villa_1: 'Ocean Villa', villa_2: 'Hillside Villa', mansion: 'Mansion', tower: 'Control Tower',
  resort: 'Sky Resort', terminal: 'Terminal',
};

// Non-building props use the PBR rebuilds; generated buildings (BUILDING_SPECS) override the v1 entries below.
const FACTORY: Record<ModelKey, () => THREE.Object3D> = {
  collector: P.collector, cashDropper: P.cashDropper, solarPanel: P.solarPanel, bambooShack: B.bambooShack,
  beachHut: B.beachHut, palmPath: P.palmPath, carport: P.carport, bank: B.bank, pier: () => P.pier(24),
  tikiBar: B.tikiBar, dock: P.dock, boathouse: B.boathouse, lighthouse, seafoodShack: B.seafoodShack,
  buoy: P.buoy, cliffGate: P.cliffGate, villa0: () => B.villa(0), villa1: () => B.villa(1),
  mansion: B.mansion, garden: P.garden, infinityPool: P.infinityPool, concierge: P.concierge, raceArch: P.raceArch,
  runway: () => { const it = LAYOUT_BY_ID.get('runway')!; return airport(terrainHeight(it.x, it.z), it); }, hangar: B.hangar, helipad: P.helipad, controlTower: B.controlTower, beachClub: B.beachClub,
  skyResort: B.skyResort, goldenStatue: P.goldenStatue, bridge, stadium,
  terminal: () => new THREE.Group(), airportGates, // terminal: generated building (BUILDING_SPECS)
  circuit: () => circuitProp(LAYOUT_BY_ID.get('circuit')!),
};

interface Placed { item: LayoutItem; obj: THREE.Object3D; baseY: number; revealed: boolean; building?: PlacedBuilding; shell?: { colliders: ColliderBox[]; matrix: THREE.Matrix4 } }

export class Island {
  private placed = new Map<string, Placed>();
  private floaters: Placed[] = [];
  readonly buildings: PlacedBuilding[] = [];
  readonly portals: Portal[] = [];
  /** Parent of every interior instance (hidden unless you're inside one). */
  readonly interiorRoot = new THREE.Group();

  constructor(scene: THREE.Scene, private physics: Physics) {
    this.interiorRoot.name = 'interiors';
    scene.add(this.interiorRoot);
    for (const item of LAYOUT) {
      const spec = specFor(item);
      const parts = spec ? generateBuilding(spec) : null;
      const obj = parts ? parts.root : FACTORY[item.model]();
      const baseY = item.y ?? (spec ? footprintGround(item, spec) + spec.plinth : terrainHeight(item.x, item.z));
      obj.position.set(item.x, baseY, item.z);
      obj.rotation.y = item.rot ?? 0;
      obj.name = item.id;
      const p: Placed = { item, obj, baseY, revealed: false };
      if (spec && parts && isPortalSpec(spec)) this.makePortal(p, spec, parts);
      else if (spec && parts) {
        obj.updateMatrix();
        const matrix = obj.matrix.clone();
        p.building = {
          id: item.id, name: parts.rooms[0]?.name ?? item.id, spec, parts, matrix,
          inverse: matrix.clone().invert(), revealed: () => p.revealed,
        };
        this.buildings.push(p.building);
      }
      this.placed.set(item.id, p);
      if (item.float) this.floaters.push(p);
      if (item.alwaysVisible) this.reveal(item.id, false);
      else { obj.scale.setScalar(0.0001); obj.visible = false; }
      scene.add(obj);
    }
  }

  /**
   * Enclosed building: the generated building becomes the exterior shell (sealed doors, mirrored
   * glass); a second copy, furnished, is the interior instance in its own slot far away.
   */
  private makePortal(p: Placed, spec: BuildingSpec, shellParts: BuildingParts) {
    const { item } = p, shellRoot = shellParts.root;
    const doors = exteriorDoors(spec), seals = doorSeals(doors);
    shellify(shellRoot);
    shellRoot.updateMatrix();
    const shellMatrix = shellRoot.matrix.clone();
    p.shell = { colliders: [...shellParts.colliders, ...seals], matrix: shellMatrix };
    const inner = generateBuilding(spec);
    const slot = this.portals.length;
    inner.root.position.set(INSTANCE_ORIGIN.x + slot * INSTANCE_SPACING, INSTANCE_ORIGIN.y + spec.plinth, INSTANCE_ORIGIN.z);
    inner.root.add(instanceGround(spec));
    inner.root.visible = false;
    inner.root.name = `${item.id}:interior`;
    inner.colliders.push(...seals);
    this.interiorRoot.add(inner.root);
    inner.root.updateMatrix();
    const matrix = inner.root.matrix.clone();
    if (item.id === 'mansion') { ownMaterials(shellRoot, ['ext', 'roof']); ownMaterials(inner.root, ['int', 'ext', 'roof']); }
    const building: PlacedBuilding = {
      id: item.id, name: inner.rooms[0]?.name ?? item.id, spec, parts: inner, matrix,
      inverse: matrix.clone().invert(), revealed: () => p.revealed, instanceRoot: inner.root,
    };
    p.building = building;
    this.buildings.push(building);
    this.portals.push({ id: item.id, name: PORTAL_NAMES[item.id] ?? building.name, building, shell: shellRoot, shellMatrix, doors, revealed: () => p.revealed });
  }

  /** Paint the mansion (shell outside + interior instance) with a decor choice. */
  applyDecor(d: Decor) {
    const m = this.portals.find((x) => x.id === 'mansion');
    if (m) applyDecorTo(d, m.shell, m.building);
  }

  get(id: string) { return this.placed.get(id)?.obj; }
  isRevealed(id: string) { return !!this.placed.get(id)?.revealed; }

  /** World position at the top-center of an object (for particles / labels). */
  topOf(id: string): THREE.Vector3 {
    const p = this.placed.get(id);
    if (!p) return new THREE.Vector3();
    const box = new THREE.Box3().setFromObject(p.obj);
    return new THREE.Vector3(p.item.x, Number.isFinite(box.max.y) ? box.max.y : p.baseY + 3, p.item.z);
  }

  reveal(id: string, animate: boolean) {
    const p = this.placed.get(id);
    if (!p || p.revealed) return;
    p.revealed = true;
    p.obj.visible = true;
    if (animate) {
      p.obj.scale.setScalar(0.0001);
      gsap.to(p.obj.scale, { x: 1, y: 1, z: 1, duration: 1.1, ease: 'elastic.out(1, 0.45)' });
    } else {
      p.obj.scale.setScalar(1);
    }
    this.addCollider(p);
  }

  private addCollider(p: Placed) {
    if (p.building) {
      this.furnishBuilding(p.building);
      if (p.shell) this.addColliderList(p.shell.colliders, p.shell.matrix);
      return this.addColliderList(p.building.parts.colliders, p.building.matrix);
    }
    const explicit = p.obj.userData.colliders as { center: [number, number, number]; half: [number, number, number]; yaw?: number; roll?: number }[] | undefined;
    if (explicit) {
      // Use the final (scale 1) transform: on animated reveals the object is still scaled ~0 here.
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.obj.rotation.y);
      const m = new THREE.Matrix4().compose(p.obj.position, q, new THREE.Vector3(1, 1, 1));
      const e = new THREE.Euler();
      for (const c of explicit) {
        const rot = c.yaw || c.roll ? q.clone().multiply(new THREE.Quaternion().setFromEuler(e.set(0, c.yaw ?? 0, c.roll ?? 0, 'YXZ'))) : q;
        this.physics.addBox(new THREE.Vector3(...c.center).applyMatrix4(m), new THREE.Vector3(...c.half), rot);
      }
      return;
    }
    const mode = p.item.collider ?? COLLIDER_DEFAULTS[p.item.model] ?? 'box';
    if (mode === 'none') return;
    // Compute local-space bounds (unrotated, unscaled).
    const saved = { s: p.obj.scale.clone(), r: p.obj.rotation.y, pos: p.obj.position.clone() };
    p.obj.scale.setScalar(1);
    p.obj.rotation.y = 0;
    p.obj.position.set(0, 0, 0);
    p.obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(p.obj);
    p.obj.scale.copy(saved.s);
    p.obj.rotation.y = saved.r;
    p.obj.position.copy(saved.pos);
    p.obj.updateMatrixWorld(true);
    if (mode === 'deck') box.min.y = box.max.y - 0.4;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    center.applyAxisAngle(new THREE.Vector3(0, 1, 0), saved.r).add(saved.pos);
    this.physics.addBox(center, size.multiplyScalar(0.5), saved.r);
  }

  private furnishing = new Map<string, Promise<void>>();

  private furnishBuilding(b: PlacedBuilding): Promise<void> {
    const done = this.furnishing.get(b.id);
    if (done) return done;
    const f = furnish(b.parts);
    f.groups.forEach((g, i) => b.parts.levels[i].add(g));
    b.furniture = f.groups;
    b.stations = f.stations;
    b.parts.colliders.push(...f.colliders);
    const ready = f.ready.then(() => { b.loaded = true; });
    this.furnishing.set(b.id, ready);
    return ready;
  }

  /** Resolves once a building's furniture models have loaded (immediately if it has none). */
  whenFurnished(id: string): Promise<void> {
    return this.furnishing.get(id) ?? Promise.resolve();
  }

  /** Furnish every building now (models load in parallel). Colliders are still added on reveal. */
  furnishAll(): Promise<void> {
    return Promise.all(this.buildings.map((b) => this.furnishBuilding(b))).then(() => undefined);
  }

  /** Temporarily make hidden objects visible (still scaled ~0) so shaders can be precompiled. */
  showAllForCompile(): () => void {
    const hidden = [...this.placed.values()].filter((p) => !p.obj.visible);
    hidden.forEach((p) => { p.obj.visible = true; });
    const rooms = this.portals.map((x) => x.building.instanceRoot!).filter((r) => !r.visible);
    rooms.forEach((r) => { r.visible = true; });
    return () => { hidden.forEach((p) => { if (!p.revealed) p.obj.visible = false; }); rooms.forEach((r) => { r.visible = false; }); };
  }

  /** Per-piece colliders (walls, slabs, stair ramps) transformed from building-local to world. */
  private addColliderList(list: ColliderBox[], matrix: THREE.Matrix4) {
    const yaw = new THREE.Quaternion().setFromRotationMatrix(matrix);
    const e = new THREE.Euler();
    for (const c of list) {
      const center = new THREE.Vector3(...c.center).applyMatrix4(matrix);
      const local = new THREE.Quaternion().setFromEuler(e.set(c.pitch ?? 0, c.yaw ?? 0, 0, 'YXZ'));
      this.physics.addBox(center, new THREE.Vector3(...c.half), yaw.clone().multiply(local), !!c.prop);
    }
  }

  /** Item ids considered "income buildings" that are currently visible. */
  incomeSources(): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (const p of this.placed.values()) if (p.revealed && p.item.income) out.push(p.obj.position);
    return out;
  }

  update(time: number) {
    // Spinning parts (lighthouse lens + beams): userData.spin = [{ obj, speed }] on revealed props.
    for (const p of this.placed.values()) {
      const spin = p.revealed ? (p.obj.userData.spin as { obj: THREE.Object3D; speed: number }[] | undefined) : undefined;
      if (spin) for (const s of spin) s.obj.rotation.y = time * s.speed;
    }
    for (const f of this.floaters) {
      if (!f.revealed) continue;
      f.obj.position.y = f.baseY + waveHeight(f.item.x, f.item.z, time) * 0.8;
      f.obj.rotation.z = Math.sin(time * 1.3 + f.item.x) * 0.08;
    }
  }

  static exclusions() {
    return LAYOUT.flatMap((l) => {
      if (l.model === 'bridge') return SPUR.filter((_, i) => i % 3 === 0).map((s) => ({ x: s.x, z: s.z, r: 9 }));
      // The runway strip + apron: a column of circles down its length; the access road.
      if (l.model === 'runway') return [...[0, 24].flatMap((dx) => Array.from({ length: 11 }, (_, i) => ({ x: l.x + dx, z: l.z - 125 + i * 25, r: 20 }))), ...AIRPORT_ROAD.filter((_, i) => i % 3 === 0).map((s) => ({ x: s.x, z: s.z, r: 7 }))];
      if (l.model === 'airportGates') return [{ x: l.x, z: l.z, r: 24 }];
      if (l.model === 'circuit') return [...CIRCUIT.filter((_, i) => i % 4 === 0).map((s) => ({ x: s.x, z: s.z, r: 10 })), { x: 370, z: 121, r: 14 }, { x: 254, z: 46, r: 18 }, { x: 350, z: -80, r: 30 }];
      // The stadium is a 150×110 m rectangle: cover it with a grid of circles.
      if (l.model === 'stadium') return [-60, -20, 20, 60].flatMap((dx) => [-40, 0, 40].map((dz) => ({ x: l.x + dx, z: l.z + dz, r: 27 })));
      const spec = specFor(l);
      const r = spec ? Math.hypot(spec.w, spec.d + (spec.porch?.depth ?? 0) * 2) / 2 + 2.5 : 9;
      return [{ x: l.x, z: l.z, r }];
    });
  }

  static item(id: string) { return LAYOUT_BY_ID.get(id); }
}
