// BuildingSpec -> enterable building: walls with door/window openings (exterior + interior faces),
// glass, frames, swinging doors, floor slabs (stair holes), stairs (+ ramp colliders), porch, roof.
// Output is in the building's local frame; Island places it in the world.
import * as THREE from 'three';
import { MeshBucket } from './MeshBucket';
import { addRoof } from './roofs';
import { atcCab } from './atc';
import { styleMaterial } from './styles';
import { type BuildingSpec, type Opening, type Level, type Room, WALL_T, STEP_RISE, STEP_RUN, sideLine, stairRun } from './BuildingSpec';

type V3 = [number, number, number];

export interface ColliderBox { center: V3; half: V3; /** rotation about x (ramps) */ pitch?: number; yaw?: number; /** furniture: camera ignores it */ prop?: boolean }
export interface DoorInfo { pivot: THREE.Object3D; position: THREE.Vector3; openAngle: number; level: number }
export interface PlacedRoom extends Room { level: number; y: number }

export interface BuildingParts {
  root: THREE.Group;
  /** levels[i] holds level i walls + its floor slab (= ceiling of level i-1). */
  levels: THREE.Group[];
  roof: THREE.Group;
  colliders: ColliderBox[];
  doors: DoorInfo[];
  rooms: PlacedRoom[];
  /** Ceiling light spots (local), one per room. */
  lights: { pos: THREE.Vector3; level: number }[];
  /** y of each level's floor (local). */
  levelY: number[];
  height: number;
}

const SLAB = 0.25;

interface Ctx { spec: BuildingSpec; buckets: MeshBucket[]; colliders: ColliderBox[]; doors: DoorInfo[]; doorGroup: THREE.Group[] }

function addCollider(ctx: Ctx, min: V3, max: V3) {
  ctx.colliders.push({
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    half: [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2],
  });
}

/**
 * Axis-aligned wall. `axis` x: runs along x at z = c; z: along z at x = c. u0..u1 = extent along the axis.
 * outward = +1/-1 for exterior walls (which side faces outside), 0 for interior partitions.
 */
function wall(ctx: Ctx, level: number, axis: 'x' | 'z', c: number, u0: number, u1: number, y0: number, h: number,
  openings: { lo: number; hi: number; o: Opening }[], outward: number) {
  const b = ctx.buckets[level];
  const t = WALL_T / 2;
  const outKey = outward === 0 ? 'int' : 'ext';
  // Face materials: the side pointing `outward` gets exterior, the other interior.
  const faces = axis === 'x'
    ? { pz: outward > 0 ? outKey : 'int', nz: outward < 0 ? outKey : 'int', px: 'trim', nx: 'trim', py: 'trim', ny: null }
    : { px: outward > 0 ? outKey : 'int', nx: outward < 0 ? outKey : 'int', pz: 'trim', nz: 'trim', py: 'trim', ny: null };
  const piece = (a0: number, a1: number, ya: number, yb: number, solid = true) => {
    if (a1 - a0 < 0.01 || yb - ya < 0.01) return;
    const min: V3 = axis === 'x' ? [a0, ya, c - t] : [c - t, ya, a0];
    const max: V3 = axis === 'x' ? [a1, yb, c + t] : [c + t, yb, a1];
    b.box(min, max, faces);
    if (solid) addCollider(ctx, min, max);
  };
  let cur = u0;
  for (const { lo, hi, o } of [...openings].sort((p, q) => p.lo - q.lo)) {
    piece(cur, lo, y0, y0 + h);
    const top = o.top ?? (o.kind === 'window' ? 2.1 : 2.2);
    const sill = o.kind === 'window' ? (o.sill ?? 0.9) : 0;
    piece(lo, hi, y0, y0 + sill);
    piece(lo, hi, y0 + Math.min(top, h), y0 + h);
    if (o.kind === 'window') windowFill(ctx, level, axis, c, lo, hi, y0 + sill, y0 + top);
    if (o.kind === 'door') door(ctx, level, axis, c, lo, hi, y0, y0 + top, outward);
    cur = hi;
  }
  piece(cur, u1, y0, y0 + h);
}

function windowFill(ctx: Ctx, level: number, axis: 'x' | 'z', c: number, lo: number, hi: number, ya: number, yb: number) {
  const b = ctx.buckets[level];
  const f = 0.06;
  const box = (a0: number, a1: number, y0: number, y1: number, d: number, key: string) => {
    const min: V3 = axis === 'x' ? [a0, y0, c - d] : [c - d, y0, a0];
    const max: V3 = axis === 'x' ? [a1, y1, c + d] : [c + d, y1, a1];
    b.box(min, max, { all: key });
  };
  box(lo, hi, ya, yb, 0.012, 'glass');
  box(lo, lo + f, ya, yb, 0.05, 'frame');
  box(hi - f, hi, ya, yb, 0.05, 'frame');
  box(lo, hi, ya, ya + f, 0.05, 'frame');
  box(lo, hi, yb - f, yb, 0.05, 'frame');
  box((lo + hi) / 2 - f / 2, (lo + hi) / 2 + f / 2, ya, yb, 0.04, 'frame');
  box(lo - 0.05, hi + 0.05, ya - 0.06, ya, WALL_T / 2 + 0.08, 'trim'); // sill
  const min: V3 = axis === 'x' ? [lo, ya, c - 0.05] : [c - 0.05, ya, lo];
  const max: V3 = axis === 'x' ? [hi, yb, c + 0.05] : [c + 0.05, yb, hi];
  addCollider(ctx, min, max);
}

function door(ctx: Ctx, level: number, axis: 'x' | 'z', c: number, lo: number, hi: number, ya: number, yb: number, outward: number) {
  const b = ctx.buckets[level];
  const f = 0.08;
  const frame = (a0: number, a1: number, y0: number, y1: number) => {
    const min: V3 = axis === 'x' ? [a0, y0, c - WALL_T / 2 - 0.02] : [c - WALL_T / 2 - 0.02, y0, a0];
    const max: V3 = axis === 'x' ? [a1, y1, c + WALL_T / 2 + 0.02] : [c + WALL_T / 2 + 0.02, y1, a1];
    b.box(min, max, { all: 'frame' });
  };
  frame(lo - f, lo, ya, yb + f);
  frame(hi, hi + f, ya, yb + f);
  frame(lo - f, hi + f, yb, yb + f);
  // Door leaf: hinged at `lo`, swings inward (away from outside).
  const w = hi - lo - 0.04, h = yb - ya - 0.02;
  const leafGeo = new THREE.BoxGeometry(w, h, 0.05);
  const uv = leafGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  leafGeo.translate(w / 2, h / 2, 0);
  const leaf = new THREE.Mesh(leafGeo, styleMaterial(ctx.spec.style, 'door'));
  leaf.castShadow = true;
  const pivot = new THREE.Group();
  pivot.add(leaf);
  if (axis === 'x') { pivot.position.set(lo + 0.02, ya + 0.01, c); }
  else { pivot.position.set(c, ya + 0.01, hi - 0.02); pivot.rotation.y = Math.PI / 2; }
  ctx.doorGroup[level].add(pivot);
  const dir = outward === 0 ? 1 : -outward;
  ctx.doors.push({ pivot, position: pivot.position.clone(), openAngle: (axis === 'x' ? -1 : 1) * dir * 1.6, level });
}

/** Openings on an exterior side converted to [lo, hi] along the wall axis (local coordinates). */
function sideOpenings(spec: BuildingSpec, side: keyof Level['sides'], ops: Opening[] = []) {
  const { a, b } = sideLine(spec, side);
  const horizontal = a[1] === b[1];
  const start = horizontal ? a[0] : a[1];
  const sign = horizontal ? Math.sign(b[0] - a[0]) : Math.sign(b[1] - a[1]);
  return ops.map((o) => {
    const center = start + sign * o.at;
    return { lo: center - o.width / 2, hi: center + o.width / 2, o };
  });
}

function slab(ctx: Ctx, level: number, y: number, hole: [number, number, number, number] | null) {
  const b = ctx.buckets[level];
  const hw = ctx.spec.w / 2 - WALL_T / 2, hd = ctx.spec.d / 2 - WALL_T / 2;
  const rects: [number, number, number, number][] = [];
  if (!hole) rects.push([-hw, -hd, hw, hd]);
  else {
    const [x0, z0, x1, z1] = hole;
    rects.push([-hw, -hd, hw, z0], [-hw, z1, hw, hd], [-hw, z0, x0, z1], [x1, z0, hw, z1]);
  }
  for (const [x0, z0, x1, z1] of rects) {
    if (x1 - x0 < 0.01 || z1 - z0 < 0.01) continue;
    const min: V3 = [x0, y - SLAB, z0], max: V3 = [x1, y, z1];
    b.box(min, max, { py: 'floor', ny: level === 0 ? null : 'ceil', px: 'trim', nx: 'trim', pz: 'trim', nz: 'trim' });
    addCollider(ctx, min, max);
  }
}

function stairs(ctx: Ctx, s: NonNullable<BuildingSpec['stairs']>[number], y0: number, rise: number): [number, number, number, number] {
  const b = ctx.buckets[s.fromLevel];
  const n = Math.ceil(rise / STEP_RISE);
  const step = rise / n, run = n * STEP_RUN;
  const d = { 'x+': [1, 0], 'x-': [-1, 0], 'z+': [0, 1], 'z-': [0, -1] }[s.dir];
  const hwid = s.width / 2;
  for (let i = 0; i < n; i++) {
    const a = i * STEP_RUN, a2 = a + STEP_RUN;
    const cx0 = s.x + d[0] * a, cz0 = s.z + d[1] * a, cx1 = s.x + d[0] * a2, cz1 = s.z + d[1] * a2;
    const min: V3 = [Math.min(cx0, cx1) - (d[0] ? 0 : hwid), y0, Math.min(cz0, cz1) - (d[1] ? 0 : hwid)];
    const max: V3 = [Math.max(cx0, cx1) + (d[0] ? 0 : hwid), y0 + step * (i + 1), Math.max(cz0, cz1) + (d[1] ? 0 : hwid)];
    b.box(min, max, { py: 'floor', all: 'trim' });
  }
  // One smooth ramp collider (character controllers climb ramps better than steps).
  const len = Math.hypot(run, rise);
  const ang = Math.atan2(rise, run);
  const cx = s.x + d[0] * run / 2, cz = s.z + d[1] * run / 2;
  const yaw = Math.atan2(d[0], d[1]);
  ctx.colliders.push({ center: [cx, y0 + rise / 2 - 0.05, cz], half: [hwid, 0.05, len / 2], pitch: -ang, yaw });
  const ex = s.x + d[0] * run, ez = s.z + d[1] * run;
  return [Math.min(s.x, ex) - hwid - 0.05, Math.min(s.z, ez) - hwid - 0.05, Math.max(s.x, ex) + hwid + 0.05, Math.max(s.z, ez) + hwid + 0.05];
}

export function generateBuilding(spec: BuildingSpec): BuildingParts {
  const nLv = spec.levels.length;
  const buckets = Array.from({ length: nLv }, () => new MeshBucket());
  const doorGroup = Array.from({ length: nLv }, () => new THREE.Group());
  const ctx: Ctx = { spec, buckets, colliders: [], doors: [], doorGroup };
  const hw = spec.w / 2, hd = spec.d / 2;
  const levelY: number[] = [];
  let y = 0;
  for (const lv of spec.levels) { levelY.push(y); y += lv.height; }
  const top = y;

  // Plinth (foundation) under level 0 + front entrance steps.
  buckets[0].box([-hw - 0.15, -spec.plinth - 0.6, -hd - 0.15], [hw + 0.15, -SLAB, hd + 0.15], { all: 'trim' });
  if (spec.plinth > 0.12) {
    const steps = Math.ceil(spec.plinth / 0.17);
    for (let i = 0; i < steps; i++) {
      const sy = -spec.plinth + (spec.plinth / steps) * (i + 1);
      buckets[0].box([-1.2, -spec.plinth - 0.6, hd + 0.15], [1.2, sy, hd + 0.15 + (steps - i) * 0.32], { all: 'trim', py: 'deck' });
    }
  }

  // Stair holes per upper level.
  const holes: ([number, number, number, number] | null)[] = spec.levels.map(() => null);
  spec.stairs?.forEach((s) => {
    holes[s.fromLevel + 1] = stairs(ctx, s, levelY[s.fromLevel], spec.levels[s.fromLevel].height);
    void stairRun;
  });

  spec.levels.forEach((lv, li) => {
    const y0 = levelY[li];
    slab(ctx, li, y0, holes[li]);
    const H = lv.height - (li < nLv - 1 ? SLAB : 0);
    const t = WALL_T / 2;
    wall(ctx, li, 'x', hd - t, -hw, hw, y0, H, sideOpenings(spec, 'front', lv.sides.front), +1);
    wall(ctx, li, 'x', -hd + t, -hw, hw, y0, H, sideOpenings(spec, 'back', lv.sides.back), -1);
    wall(ctx, li, 'z', -hw + t, -hd + WALL_T, hd - WALL_T, y0, H, sideOpenings(spec, 'left', lv.sides.left), -1);
    wall(ctx, li, 'z', hw - t, -hd + WALL_T, hd - WALL_T, y0, H, sideOpenings(spec, 'right', lv.sides.right), +1);
    for (const p of lv.partitions ?? []) {
      const axis = p.a[1] === p.b[1] ? 'x' : 'z';
      const c = axis === 'x' ? p.a[1] : p.a[0];
      const s0 = axis === 'x' ? p.a[0] : p.a[1], s1 = axis === 'x' ? p.b[0] : p.b[1];
      const sign = Math.sign(s1 - s0) || 1;
      const ops = (p.openings ?? []).map((o) => ({ lo: s0 + sign * o.at - o.width / 2, hi: s0 + sign * o.at + o.width / 2, o }));
      // Stop at the exterior walls' inner faces: a partition reaching the footprint edge would end
      // coplanar with the facade and z-fight (flickering seams on the outside of the building).
      const lim = (axis === 'x' ? hw : hd) - WALL_T;
      wall(ctx, li, axis, c, Math.max(-lim, Math.min(s0, s1)), Math.min(lim, Math.max(s0, s1)), y0, H, ops, 0);
    }
  });

  // Porch: deck + posts + flat roof in front of the building.
  if (spec.porch) {
    const pd = spec.porch.depth;
    buckets[0].box([-hw, -spec.plinth - 0.6, hd], [hw, -0.02, hd + pd], { all: 'trim', py: 'deck' });
    for (const x of [-hw + 0.2, hw - 0.2]) buckets[0].box([x - 0.1, 0, hd + pd - 0.3], [x + 0.1, spec.levels[0].height, hd + pd - 0.1], { all: 'trim' });
    buckets[0].box([-hw - 0.2, spec.levels[0].height, hd], [hw + 0.2, spec.levels[0].height + 0.15, hd + pd + 0.1], { all: 'trim', py: 'roof' });
  }

  const roofBucket = new MeshBucket();
  const ridge = addRoof(roofBucket, spec, top);

  const resolve = (key: string) => styleMaterial(spec.style, key, spec.tint);
  const root = new THREE.Group();
  const levels = buckets.map((b, i) => {
    const g = b.build(resolve);
    g.add(doorGroup[i]);
    g.name = `level${i}`;
    return g;
  });
  const roof = roofBucket.build(resolve);
  roof.name = 'roof';
  root.add(...levels, roof);
  if (spec.roof.atc) {
    const cab = atcCab(top);
    roof.add(cab.group);
    root.userData.spin = cab.spin;
  }
  // Glass shouldn't cast shadows (sunlight comes through windows).
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name === 'glass') o.castShadow = false; });

  const rooms: PlacedRoom[] = [];
  const lights: BuildingParts['lights'] = [];
  spec.levels.forEach((lv, li) => lv.rooms.forEach((r) => {
    rooms.push({ ...r, level: li, y: levelY[li] });
    const [x0, z0, x1, z1] = r.rect;
    lights.push({ pos: new THREE.Vector3((x0 + x1) / 2, levelY[li] + lv.height - SLAB - 0.4, (z0 + z1) / 2), level: li });
  }));

  return { root, levels, roof, colliders: ctx.colliders, doors: ctx.doors, rooms, lights, levelY, height: ridge };
}
