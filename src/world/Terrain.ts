// Terrain + road meshes built from the pure height functions. PBR splat terrain (see TerrainMaterial),
// asphalt road with painted lines. Also exports trimesh data for physics.
import * as THREE from 'three';
import { terrainHeight, ROAD, ROAD_HALF_WIDTH, ATOLL, SPORTS } from './heights';
import { Noise2D } from './noise';
import { splatWeights } from './splat';
import { createTerrainMaterial } from '../render/TerrainMaterial';
import { pbr, solid, worldUV } from '../assets/Materials';

export interface TrimeshData { vertices: Float32Array; indices: Uint32Array }

const patchNoise = new Noise2D(99);

/** A heightfield patch of sx × sz meters centered at (cx, cz), `step` meters between vertices. */
function buildPatch(cx: number, cz: number, sx: number, sz: number, step: number, mat: THREE.Material): { mesh: THREE.Mesh; tri: TrimeshData } {
  const segX = Math.round(sx / step), segZ = Math.round(sz / step);
  const n = segX + 1, m = segZ + 1;
  const pos = new Float32Array(n * m * 3);
  const splatA = new Float32Array(n * m * 4);
  const splatB = new Float32Array(n * m);
  const hs = new Float32Array(n * m);
  const x0 = cx - sx / 2, z0 = cz - sz / 2;
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) hs[j * n + i] = terrainHeight(x0 + i * step, z0 + j * step);
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const x = x0 + i * step, z = z0 + j * step;
    const h = hs[k];
    const hx = hs[j * n + Math.min(n - 1, i + 1)] - hs[j * n + Math.max(0, i - 1)];
    const hz = hs[Math.min(m - 1, j + 1) * n + i] - hs[Math.max(0, j - 1) * n + i];
    const slope = Math.hypot(hx, hz) / (2 * step);
    pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
    const w = splatWeights(x, z, h, slope, patchNoise.noise(x * 0.04, z * 0.04) * 0.5 + 0.5);
    splatA.set(w.slice(0, 4), k * 4);
    splatB[k] = w[4];
  }
  const idx = new Uint32Array(segX * segZ * 6);
  let p = 0;
  for (let j = 0; j < segZ; j++) for (let i = 0; i < segX; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx[p++] = a; idx[p++] = c; idx[p++] = b;
    idx[p++] = b; idx[p++] = c; idx[p++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('splat', new THREE.BufferAttribute(splatA, 4));
  geo.setAttribute('splat2', new THREE.BufferAttribute(splatB, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false; // big mesh; self-shadowing the hills isn't worth a second pass
  return { mesh, tri: { vertices: pos, indices: idx } };
}

/** A ribbon following the road spline between lateral offsets a..b (meters from centerline). */
function ribbon(a: number, b: number, lift: number, filter?: (i: number) => boolean): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  const N = ROAD.length;
  for (let i = 0; i <= N; i++) {
    const s = ROAD[i % N];
    const nx = -s.dirZ, nz = s.dirX;
    pos.push(s.x + nx * a, s.y + lift, s.z + nz * a, s.x + nx * b, s.y + lift, s.z + nz * b);
    if (i < N && (!filter || filter(i))) {
      const v = i * 2;
      idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return worldUV(geo, 'xz');
}

function buildRoad(): THREE.Group {
  const g = new THREE.Group();
  const asphalt = pbr('asphalt_02', { tile: 5 }).clone();
  asphalt.polygonOffset = true;
  asphalt.polygonOffsetFactor = -2;
  asphalt.polygonOffsetUnits = -2;
  const paint = (color: number) => {
    const m = solid(color, 0.55).clone();
    m.polygonOffset = true;
    m.polygonOffsetFactor = -4;
    m.polygonOffsetUnits = -4;
    return m;
  };
  const road = new THREE.Mesh(ribbon(-ROAD_HALF_WIDTH, ROAD_HALF_WIDTH, 0.03), asphalt);
  const edges = new THREE.Mesh(new THREE.BufferGeometry(), paint(0xe8e8e4));
  const l = ribbon(-ROAD_HALF_WIDTH + 0.25, -ROAD_HALF_WIDTH + 0.4, 0.045);
  const r = ribbon(ROAD_HALF_WIDTH - 0.4, ROAD_HALF_WIDTH - 0.25, 0.045);
  edges.geometry.dispose();
  edges.geometry = mergeTwo(l, r);
  const dashes = new THREE.Mesh(ribbon(-0.08, 0.08, 0.045, (i) => i % 3 === 0), paint(0xf2c440));
  for (const m of [road, edges, dashes]) m.receiveShadow = true;
  g.add(road, edges, dashes);
  return g;
}

function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const pa = a.attributes.position.array as Float32Array, pb = b.attributes.position.array as Float32Array;
  const pos = new Float32Array(pa.length + pb.length);
  pos.set(pa); pos.set(pb, pa.length);
  const off = pa.length / 3;
  const idx = Array.from(a.index!.array as ArrayLike<number>).concat(Array.from(b.index!.array as ArrayLike<number>, (v) => v + off));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class Terrain {
  readonly group = new THREE.Group();
  readonly trimeshes: TrimeshData[] = [];

  constructor(scene: THREE.Scene) {
    const mat = createTerrainMaterial();
    const main = buildPatch(0, 0, 440, 440, 440 / 300, mat);
    const atoll = buildPatch(ATOLL.x, ATOLL.z, 120, 120, 120 / 70, mat);
    // Sports Isle and its bridge abutment (the main patch ends at x = 220, this one starts there).
    const sx = SPORTS.x + SPORTS.hx + 30 - 220, sz = (SPORTS.hz + 30) * 2;
    const sports = buildPatch(220 + sx / 2, SPORTS.z, sx, sz, 2, mat);
    this.group.add(main.mesh, atoll.mesh, sports.mesh, buildRoad());
    this.trimeshes.push(main.tri, atoll.tri, sports.tri);

    const seabed = new THREE.Mesh(
      new THREE.PlaneGeometry(14000, 14000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x1d5f7a, roughness: 1 }),
    );
    seabed.position.y = -17;
    this.group.add(seabed);
    scene.add(this.group);
  }
}
