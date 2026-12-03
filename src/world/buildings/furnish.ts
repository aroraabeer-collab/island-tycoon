// Furnishes generated rooms by RoomKind: Poly Haven models (real-world scale) + batched procedural PBR
// pieces (beds, counters, game tables, rugs). Items avoid doors and stair holes; big ones get colliders.
import * as THREE from 'three';
import { assets } from '../../assets/AssetLoader';
import type { ModelId } from '../../assets/manifest';
import { MeshBucket } from './MeshBucket';
import { pbr, solid } from '../../assets/Materials';
import type { BuildingParts, ColliderBox, PlacedRoom } from './generate';

type V3 = [number, number, number];

/** Procedural material keys used by furniture buckets. */
const FURN_MATS: Record<string, () => THREE.Material> = {
  oak: () => pbr('oak_veneer_01', { tile: 1.2 }),
  dark: () => pbr('brown_planks_07', { tile: 1.2 }),
  bamboo: () => pbr('bamboo_wall', { tile: 1 }),
  linen: () => pbr('rough_linen', { tile: 0.8, tint: 0xf6f3ee }),
  duvet: () => pbr('rough_linen', { tile: 0.8, tint: 0x6d8fb3 }),
  rug: () => pbr('rough_linen', { tile: 0.6, tint: 0xb5684a }),
  felt: () => pbr('rough_linen', { tile: 0.5, tint: 0x1f7a4a }),
  ttblue: () => solid(0x1d4f8c, 0.45),
  white: () => solid(0xf1efe9, 0.25),
  granite: () => pbr('granite_tile', { tile: 1 }),
  marble: () => pbr('marble_01', { tile: 1.2 }),
  steel: () => solid(0xb9bec4, 0.3, 0.9),
  black: () => solid(0x1c1d20, 0.5),
  gold: () => solid(0xf3c147, 0.25, 1),
  screen: () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9fd4ff).multiplyScalar(2.2) }),
  net: () => solid(0xf4f4f4, 0.6, 0, { transparent: true, opacity: 0.7 }),
  mirror: () => solid(0xe6edf2, 0.02, 1),
  ...Object.fromEntries([['clothRed', 0xd33a2c], ['clothBlue', 0x2a6fdb], ['clothYellow', 0xf2d03a], ['clothGreen', 0x2e9e5b], ['clothNavy', 0x1c2f57], ['clothPink', 0xff6fae]]
    .map(([k, c]) => [k, () => pbr('rough_linen', { tile: 0.4, tint: c as number })])),
};
const matCache = new Map<string, THREE.Material>();
const furnMat = (k: string) => { let m = matCache.get(k); if (!m) { m = FURN_MATS[k](); matCache.set(k, m); } return m; };

interface Plan {
  models: { id: ModelId; x: number; y: number; z: number; rot: number; scale?: number }[];
  bucket: MeshBucket;
  colliders: ColliderBox[];
  stations: { kind: string; x: number; y: number; z: number; room: string }[];
}

/** Room-local helper: places things relative to the inner rect, rotating facing toward the room. */
class RoomCtx {
  readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number;
  readonly cx: number; readonly cz: number; readonly w: number; readonly d: number;
  constructor(readonly room: PlacedRoom, readonly plan: Plan, private blocked: (x: number, z: number, r: number) => boolean) {
    const m = 0.4;
    [this.x0, this.z0, this.x1, this.z1] = [room.rect[0] + m, room.rect[1] + m, room.rect[2] - m, room.rect[3] - m];
    this.cx = (this.x0 + this.x1) / 2; this.cz = (this.z0 + this.z1) / 2;
    this.w = this.x1 - this.x0; this.d = this.z1 - this.z0;
  }
  get y() { return this.room.y; }
  free(x: number, z: number, r: number) {
    return x - r >= this.x0 - 0.2 && x + r <= this.x1 + 0.2 && z - r >= this.z0 - 0.2 && z + r <= this.z1 + 0.2 && !this.blocked(x, z, r);
  }
  /** Place a model on the floor (or `yOff` above it, e.g. on a shelf). */
  model(id: ModelId, x: number, z: number, rot = 0, r = 0.5, collide = false, h = 0.9, yOff = 0) {
    if (!this.free(x, z, r)) return false;
    this.plan.models.push({ id, x, y: this.y + yOff, z, rot });
    if (collide) this.collider(x, z, r * 0.8, r * 0.8, h);
    return true;
  }
  box(min: V3, max: V3, key: string, collide = false) {
    this.plan.bucket.box([min[0], this.y + min[1], min[2]], [max[0], this.y + max[1], max[2]], { all: key });
    if (collide) this.collider((min[0] + max[0]) / 2, (min[2] + max[2]) / 2, (max[0] - min[0]) / 2, (max[2] - min[2]) / 2, max[1]);
  }
  collider(x: number, z: number, hx: number, hz: number, h: number) {
    this.plan.colliders.push({ center: [x, this.y + h / 2, z], half: [hx, h / 2, hz], prop: true });
  }
  station(kind: string, x: number, z: number) { this.plan.stations.push({ kind, x, y: this.y, z, room: this.room.name }); }
}

// ---------------------------------------------------------------- procedural pieces
function rug(c: RoomCtx, x: number, z: number, w: number, d: number) { c.box([x - w / 2, 0.002, z - d / 2], [x + w / 2, 0.012, z + d / 2], 'rug'); }

/** Walk-in wardrobe against the +x wall (open front facing -x): rail of clothes + a standing mirror. */
function wardrobe(c: RoomCtx, z: number) {
  const x1 = c.x1 + 0.35, x0 = x1 - 0.65, z0 = z - 0.9, z1 = z + 0.9;
  if (!c.free(c.x1 - 0.4, z, 0.45)) return false;
  c.box([x1 - 0.04, 0, z0], [x1, 2.3, z1], 'oak');
  for (const zz of [z0, z1 - 0.04]) c.box([x0, 0, zz], [x1, 2.3, zz + 0.04], 'oak');
  c.box([x0, 2.26, z0], [x1, 2.3, z1], 'oak');
  c.box([x0, 0, z0], [x1, 0.12, z1], 'oak');
  c.box([x0 + 0.25, 1.92, z0 + 0.04], [x0 + 0.29, 1.96, z1 - 0.04], 'steel');
  const cloth = ['clothRed', 'clothBlue', 'clothYellow', 'clothNavy', 'clothGreen', 'clothPink', 'clothBlue', 'white'];
  cloth.forEach((k, i) => {
    const zz = z0 + 0.18 + i * 0.2, len = i % 3 === 1 ? 1.0 : 0.75;
    c.box([x0 + 0.12, 1.9 - len, zz - 0.06], [x0 + 0.42, 1.9, zz + 0.06], k);
  });
  c.collider((x0 + x1) / 2, z, (x1 - x0) / 2, 0.9, 2.3);
  // Full-length mirror beside it, angled toward the room.
  const mz = z1 + 0.45;
  c.box([x1 - 0.12, 0, mz - 0.32], [x1 - 0.06, 1.9, mz + 0.32], 'oak');
  c.box([x1 - 0.14, 0.08, mz - 0.27], [x1 - 0.12, 1.82, mz + 0.27], 'mirror');
  c.station('wardrobe', x0, z);
  return true;
}

function bed(c: RoomCtx, x: number, z: number, alongX: boolean) {
  const W = 1.7, L = 2.1;
  const [hw, hl] = alongX ? [L / 2, W / 2] : [W / 2, L / 2];
  if (!c.free(x, z, Math.max(hw, hl))) return;
  c.box([x - hw, 0, z - hl], [x + hw, 0.35, z + hl], 'oak', true);
  c.box([x - hw + 0.05, 0.35, z - hl + 0.05], [x + hw - 0.05, 0.55, z + hl - 0.05], 'linen');
  if (alongX) {
    c.box([x - hw + 0.6, 0.55, z - hl + 0.05], [x + hw - 0.05, 0.62, z + hl - 0.05], 'duvet');
    c.box([x - hw, 0.35, z - hl], [x - hw + 0.08, 1.15, z + hl], 'dark');
    for (const s of [-0.42, 0.42]) c.box([x - hw + 0.15, 0.55, z + s - 0.3], [x - hw + 0.5, 0.7, z + s + 0.3], 'linen');
  } else {
    c.box([x - hw + 0.05, 0.55, z - hl + 0.6], [x + hw - 0.05, 0.62, z + hl - 0.05], 'duvet');
    c.box([x - hw, 0.35, z - hl], [x + hw, 1.15, z - hl + 0.08], 'dark');
    for (const s of [-0.42, 0.42]) c.box([x + s - 0.3, 0.55, z - hl + 0.15], [x + s + 0.3, 0.7, z - hl + 0.5], 'linen');
  }
}

/** Counter run along the room's back wall (z0, or `zAt` for a free-standing bar) with optional sink/stove. */
function counterRun(c: RoomCtx, x0: number, x1: number, top: string, body: string, kitchen: boolean, zAt?: number) {
  const z = zAt ?? c.z0;
  c.box([x0, 0, z - 0.2], [x1, 0.88, z + 0.42], body, true);
  c.box([x0 - 0.02, 0.88, z - 0.22], [x1 + 0.02, 0.92, z + 0.45], top);
  if (kitchen) {
    const sx = x0 + (x1 - x0) * 0.3, kx = x0 + (x1 - x0) * 0.72;
    c.box([sx - 0.3, 0.86, z - 0.05], [sx + 0.3, 0.925, z + 0.35], 'steel');
    c.box([kx - 0.35, 0.92, z - 0.1], [kx + 0.35, 0.94, z + 0.4], 'black');
    c.box([x0, 1.5, z - 0.2], [x1, 2.2, z + 0.15], body);
  }
}

function poolTable(c: RoomCtx, x: number, z: number) {
  const hw = 1.42, hd = 0.79;
  c.box([x - hw, 0, z - hd], [x + hw, 0.72, z + hd], 'dark', true);
  c.box([x - hw + 0.12, 0.72, z - hd + 0.12], [x + hw - 0.12, 0.78, z + hd - 0.12], 'felt');
  for (const [a, b, e, f] of [[-hw, -hd, hw, -hd + 0.12], [-hw, hd - 0.12, hw, hd], [-hw, -hd, -hw + 0.12, hd], [hw - 0.12, -hd, hw, hd]] as const) {
    c.box([x + a, 0.72, z + b], [x + e, 0.84, z + f], 'oak');
  }
  c.station('pool8', x, z);
}

function pingPongTable(c: RoomCtx, x: number, z: number) {
  const hw = 1.37, hd = 0.76;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) c.box([x + sx * (hw - 0.2) - 0.04, 0, z + sz * (hd - 0.15) - 0.04], [x + sx * (hw - 0.2) + 0.04, 0.73, z + sz * (hd - 0.15) + 0.04], 'black');
  c.box([x - hw, 0.73, z - hd], [x + hw, 0.76, z + hd], 'ttblue', true);
  c.box([x - 0.005, 0.76, z - hd], [x + 0.005, 0.76, z + hd], 'white');
  c.box([x - 0.01, 0.76, z - hd - 0.05], [x + 0.01, 0.91, z + hd + 0.05], 'net');
  c.station('tabletennis', x, z);
}

function goldStack(c: RoomCtx, x: number, z: number) {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4 - i; j++) {
    c.box([x - 0.6 + j * 0.3 + i * 0.15, i * 0.09, z - 0.1], [x - 0.36 + j * 0.3 + i * 0.15, i * 0.09 + 0.09, z + 0.1], 'gold');
  }
}

// ---------------------------------------------------------------- room recipes
const RECIPES: Partial<Record<PlacedRoom['kind'], (c: RoomCtx) => void>> = {
  living(c) {
    rug(c, c.cx, c.cz, Math.min(3.2, c.w - 1), Math.min(2.4, c.d - 1));
    c.model('sofa_03', c.cx, c.z0 + 0.6, 0, 1.3, true, 0.8);
    c.model('coffee_table_round_01', c.cx, c.cz, 0, 0.6);
    c.model('ArmChair_01', c.cx - 1.8, c.cz + 0.6, Math.PI / 2, 0.45, true);
    c.model('ArmChair_01', c.cx + 1.8, c.cz + 0.6, -Math.PI / 2, 0.45, true);
    c.model('potted_plant_01', c.x0 + 0.4, c.z1 - 0.4, 0, 0.3);
    c.model('modern_wooden_cabinet', c.cx, c.z1 - 0.3, Math.PI, 1.2, true);
    if (c.room.name === 'Lounge') {
      // The mansion's decorating kiosk: a tablet on a pedestal (paint, floors, roof, lighting).
      const kx = c.x1 - 0.3, kz = c.z0 + 1.1;
      c.box([kx - 0.15, 0, kz - 0.15], [kx + 0.15, 1.0, kz + 0.15], 'black', true);
      c.box([kx - 0.2, 1.0, kz - 0.3], [kx + 0.05, 1.04, kz + 0.3], 'steel');
      c.box([kx - 0.22, 1.04, kz - 0.26], [kx - 0.18, 1.4, kz + 0.26], 'screen');
      c.station('decorate', kx, kz);
    }
  },
  bedroom(c) {
    const along = c.w > c.d;
    bed(c, along ? c.x0 + 1.2 : c.cx, along ? c.cz : c.z0 + 1.15, along);
    rug(c, c.cx + (along ? 0.6 : 0), c.cz + (along ? 0 : 0.7), 1.8, 1.4);
    c.model('Lantern_01', along ? c.x0 + 0.3 : c.cx + 1.25, along ? c.cz + 1.2 : c.z0 + 0.3, 0, 0.15);
    if (c.room.name === 'Master Suite') wardrobe(c, c.cz - 2.4); // the mansion's dressing area
    c.model('Shelf_01', c.x1 - 0.2, c.cz, -Math.PI / 2, 0.5, true, 2);
    c.model('planter_pot_clay', c.x1 - 0.3, c.z1 - 0.3, 0, 0.2);
  },
  kitchen(c) {
    counterRun(c, c.x0, Math.min(c.x1, c.x0 + Math.max(2, c.w - 0.4)), 'granite', 'oak', true);
    c.model('WoodenTable_01', c.cx, c.cz + 0.6, 0, 0.9, true, 0.8);
    c.model('GreenChair_01', c.cx - 0.5, c.cz + 1.3, Math.PI, 0.35);
    c.model('GreenChair_01', c.cx + 0.5, c.cz + 1.3, Math.PI, 0.35);
  },
  bath(c) {
    c.box([c.x1 - 1.7, 0, c.z0], [c.x1, 0.55, c.z0 + 0.8], 'white', true);
    c.box([c.x1 - 1.6, 0.4, c.z0 + 0.1], [c.x1 - 0.1, 0.56, c.z0 + 0.7], 'steel');
    counterRun(c, c.x0, c.x0 + 1.3, 'marble', 'white', false);
    c.model('potted_plant_01', c.x0 + 0.35, c.z1 - 0.35, 0, 0.3);
  },
  bar(c) {
    // Free-standing bar: shelves on the back wall, an aisle for the bartender, then the counter and stools.
    const zc = c.z0 + 1.2;
    c.box([c.x0 + 0.4, 0, c.z0 - 0.15], [c.x1 - 0.4, 1.0, c.z0 + 0.25], 'bamboo', true);
    c.box([c.x0 + 0.4, 1.5, c.z0 - 0.15], [c.x1 - 0.4, 1.56, c.z0 + 0.15], 'oak');
    c.model('wine_bottles_01', c.cx, c.z0 + 0.05, 0, 0, false, 0.9, 1.0);
    c.model('wine_bottles_01', c.cx - 1.6, c.z0 + 0.05, 0, 0, false, 0.9, 1.56);
    counterRun(c, c.x0 + 0.8, c.x1 - 0.8, 'oak', 'bamboo', false, zc);
    c.station('bartending', c.cx, zc);
    for (let i = 0; i < 4; i++) c.model('bar_chair_round_01', c.x0 + 1.2 + i * ((c.w - 2.4) / 3), zc + 0.95, 0, 0.25);
    c.model('Barrel_01', c.x0 + 0.3, c.z1 - 0.3, 0, 0.3, true);
    c.model('Barrel_01', c.x1 - 0.3, c.z1 - 0.3, 0, 0.3, true);
    c.model('Lantern_01', c.cx - 1.5, zc + 0.15, 0, 0.1);
  },
  shop(c) {
    counterRun(c, c.x0 + 0.4, c.x1 - 0.4, 'steel', 'oak', false);
    c.model('wooden_crate_01', c.x0 + 0.5, c.z1 - 0.4, 0.3, 0.45, true);
    c.model('Barrel_01', c.x1 - 0.4, c.z1 - 0.4, 0, 0.3, true);
    c.station('fishmarket', c.cx, c.z0 + 1.0);
  },
  office(c) {
    counterRun(c, c.x0 + 0.6, c.x1 - 0.6, 'marble', 'oak', false);
    c.model('metal_stool_01', c.cx - 1, c.z0 + 1.1, 0, 0.2);
    c.model('metal_stool_01', c.cx + 1, c.z0 + 1.1, 0, 0.2);
    c.model('potted_plant_01', c.x0 + 0.35, c.z1 - 0.4, 0, 0.3);
    c.model('bronze_whale_statue', c.x1 - 0.7, c.z1 - 0.7, -Math.PI / 4, 0.6, true);
  },
  vault(c) {
    goldStack(c, c.cx - 1, c.cz);
    goldStack(c, c.cx + 1, c.cz);
    c.model('wooden_crate_01', c.x1 - 0.5, c.z0 + 0.3, 0, 0.45);
  },
  games(c) {
    if (c.w >= 3.6 && c.d >= 2.4) poolTable(c, c.cx, c.d > 5.2 ? c.z0 + 1.6 : c.cz);
    if (c.d > 5.2 && c.w >= 3.4) pingPongTable(c, c.cx, c.z1 - 1.5);
    c.model('bar_chair_round_01', c.x0 + 0.3, c.cz, 0, 0.25);
  },
  library(c) {
    for (let x = c.x0 + 0.8; x < c.x1 - 0.6; x += 1.5) c.model('wooden_bookshelf_worn', x, c.z0 + 0.3, 0, 0.7, true, 2);
    c.model('WoodenTable_01', c.cx, c.cz, 0, 0.9, true, 0.8);
    c.model('chess_set', c.cx, c.cz, 0, 0, false, 0.9, 0.55); // on the table top
    c.station('chess', c.cx, c.cz);
    c.model('ArmChair_01', c.cx, c.cz - 1.0, 0, 0.45);
    c.model('ArmChair_01', c.cx, c.cz + 1.0, Math.PI, 0.45);
  },
  cinema(c) {
    c.box([c.cx - Math.min(2.8, c.w / 2 - 0.3), 0.9, c.z0 - 0.15], [c.cx + Math.min(2.8, c.w / 2 - 0.3), 2.7, c.z0 - 0.08], 'screen');
    for (let r = 0; r < 2; r++) c.model('Sofa_01', c.cx, c.z0 + 3 + r * 1.6, Math.PI, 0.8, true, 0.8);
    c.station('cinema', c.cx, c.z0 + 3);
  },
  lobby(c) { RECIPES.hall!(c); },
  hall(c) {
    rug(c, c.cx, c.cz, Math.min(4, c.w - 2), Math.min(2.4, c.d - 1));
    c.model('bronze_whale_statue', c.cx, c.cz, 0, 0.7, true);
    c.model('potted_plant_01', c.x0 + 0.4, c.z1 - 0.4, 0, 0.3);
    c.model('potted_plant_01', c.x1 - 0.4, c.z1 - 0.4, 0, 0.3);
    c.model('painted_wooden_bench', c.x1 - 1.5, c.z0 + 0.35, 0, 0.6);
  },
  workshop(c) {
    c.box([c.x0 + 0.2, 0, c.z0], [c.x0 + 2.2, 0.9, c.z0 + 0.7], 'dark', true);
    c.model('wooden_crate_01', c.x1 - 0.6, c.z0 + 0.4, 0, 0.45, true);
    c.model('wooden_crate_01', c.x1 - 0.6, c.z0 + 1.0, 0.2, 0.45, true);
    c.model('Barrel_01', c.x1 - 0.4, c.z1 - 0.5, 0, 0.3, true);
    c.model('Shelf_01', c.x0 + 0.3, c.cz, Math.PI / 2, 0.5, true, 2);
    c.model('metal_stool_01', c.x0 + 1.2, c.z0 + 1, 0, 0.2);
    c.station('workshop', c.cx, c.cz);
  },
  checkin(c) {
    // Check-in islands (desk, scale, bag belt, logo screen) facing the landside entrances.
    for (const x of [-12.5, -4.5, 4.5, 12.5]) {
      if (!c.free(x, c.cz + 0.6, 1.6)) continue;
      const z = c.cz + 0.6;
      c.box([x - 1.6, 0, z - 0.45], [x + 1.6, 1.05, z + 0.25], 'white', true);
      c.box([x - 1.7, 1.05, z - 0.5], [x + 1.7, 1.1, z + 0.3], 'granite');
      c.box([x - 1.6, 0, z + 0.3], [x + 1.6, 0.45, z + 0.9], 'black', true); // bag belt
      c.box([x - 1.5, 0.45, z + 0.33], [x + 1.5, 0.48, z + 0.87], 'steel');
      c.box([x - 0.05, 0, z + 0.9], [x + 0.05, 2.4, z + 1.0], 'steel');
      c.box([x - 0.9, 2.0, z + 0.88], [x + 0.9, 2.6, z + 0.92], 'screen');
    }
    // Departures board on the security wall.
    c.box([c.cx - 3.2, 2.5, c.z1 + 0.2], [c.cx + 3.2, 3.9, c.z1 + 0.32], 'black');
    c.box([c.cx - 3.0, 2.6, c.z1 + 0.16], [c.cx + 3.0, 3.8, c.z1 + 0.2], 'screen');
    for (const x of [c.x0 + 0.5, c.x1 - 0.5]) c.model('potted_plant_01', x, c.z1 - 0.3, 0, 0.3);
    c.model('painted_wooden_bench', c.x0 + 2.2, c.z0 + 0.4, 0, 0.6);
    c.model('painted_wooden_bench', c.x1 - 2.2, c.z0 + 0.4, 0, 0.6);
  },
  gate(c) {
    // Rows of airport seating (back-to-back pairs), gate podiums by the gate doors, plants.
    const row = (x0: number, x1: number, z: number, facing: number) => {
      if (!c.free((x0 + x1) / 2, z, (x1 - x0) / 2) || !c.free(x0, z, 0.4) || !c.free(x1, z, 0.4)) return;
      c.box([x0, 0, z - 0.25], [x1, 0.08, z + 0.25], 'steel', true);
      for (let x = x0 + 0.3; x < x1 - 0.2; x += 0.62) {
        c.box([x - 0.26, 0.42, z - 0.24], [x + 0.26, 0.5, z + 0.24], 'ttblue');
        c.box([x - 0.26, 0.5, z + facing * 0.2], [x + 0.26, 0.95, z + facing * 0.26], 'ttblue');
        c.box([x - 0.03, 0.08, z - 0.03], [x + 0.03, 0.42, z + 0.03], 'steel');
      }
    };
    for (const [x0, x1] of [[-16.5, -12.5], [-7.5, -1.6], [1.6, 7.5], [12.5, 16.5]]) { row(x0, x1, c.cz - 0.35, -1); row(x0, x1, c.cz + 0.35, 1); }
    for (const x of [-11, 11]) {
      const z = c.z1 - 0.9, px = x + 2.4;
      if (!c.free(px, z, 0.6)) continue;
      c.box([px - 0.6, 0, z - 0.35], [px + 0.6, 1.05, z + 0.35], 'white', true);
      c.box([px - 0.5, 1.05, z - 0.25], [px + 0.5, 1.6, z - 0.2], 'screen');
    }
    c.model('potted_plant_01', c.x0 + 0.4, c.z1 - 0.4, 0, 0.3);
    c.model('potted_plant_01', c.x1 - 0.4, c.z1 - 0.4, 0, 0.3);
    c.model('potted_plant_01', c.cx, c.z1 - 0.4, 0, 0.3);
  },
  lookout(c) {
    c.model('painted_wooden_bench', c.cx, c.cz, 0, 0.6);
    c.model('potted_plant_01', c.x0 + 0.3, c.z0 + 0.3, 0, 0.3);
  },
};

/**
 * Lay out furniture for every room (synchronous: positions, procedural meshes, colliders) and start
 * loading the models. Returns the per-level groups and interaction stations (mini-game spots).
 */
export function furnish(parts: BuildingParts): { groups: THREE.Group[]; colliders: ColliderBox[]; stations: Plan['stations']; ready: Promise<void> } {
  const doorsLocal = parts.doors.map((d) => ({ x: d.position.x, z: d.position.z, level: d.level }));
  const holes = parts.colliders.filter((c) => c.pitch); // stair ramps
  const groups = parts.levels.map(() => new THREE.Group());
  const all = { colliders: [] as ColliderBox[], stations: [] as Plan['stations'] };
  const perLevel: Plan[] = parts.levels.map(() => ({ models: [], bucket: new MeshBucket(), colliders: [], stations: [] }));
  for (const room of parts.rooms) {
    const plan = perLevel[room.level];
    const blocked = (x: number, z: number, r: number) =>
      doorsLocal.some((d) => d.level === room.level && Math.hypot(d.x - x, d.z - z) < r + 1.1) ||
      holes.some((h) => Math.abs(h.center[1] - room.y) < 4 && Math.abs(h.center[0] - x) < h.half[0] + r + 0.5 && Math.abs(h.center[2] - z) < h.half[2] + r + 0.6);
    RECIPES[room.kind]?.(new RoomCtx(room, plan, blocked));
  }
  const loads: Promise<void>[] = [];
  perLevel.forEach((plan, i) => {
    if (!plan.bucket.empty) groups[i].add(plan.bucket.build(furnMat));
    for (const m of plan.models) {
      loads.push(assets.model(m.id).then((obj) => {
        obj.userData.furnId = m.id;
        obj.position.set(m.x, m.y, m.z);
        obj.rotation.y = m.rot;
        groups[i].add(obj);
      }).catch(() => { /* missing optional model: skip */ }));
    }
    all.colliders.push(...plan.colliders);
    all.stations.push(...plan.stations);
  });
  return { groups, colliders: all.colliders, stations: all.stations, ready: Promise.all(loads).then(() => undefined) };
}
