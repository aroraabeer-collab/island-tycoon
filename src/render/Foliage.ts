// Deterministic instanced vegetation: realistic palms (4 variants), tropical shrubs, grass tufts, rocks.
import * as THREE from 'three';
import { terrainHeight, roadQuery, spurQuery, sportsDist, ROAD_HALF_WIDTH, ATOLL, SPORTS } from '../world/heights';
import { mulberry32 } from '../world/noise';
import { pbr, solid } from '../assets/Materials';
import { palm, crossCards, rock, type PalmParts } from './vegetation/plants';
import { frondTexture, leafTexture, grassTexture } from './vegetation/foliageTextures';
import { addWind } from './vegetation/wind';

export interface Exclusion { x: number; z: number; r: number }
interface Item { x: number; y: number; z: number; rot: number; scale: number }

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, items: Item[], shadows = true) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  items.forEach((it, i) => {
    q.setFromAxisAngle(up, it.rot);
    m4.compose(v.set(it.x, it.y, it.z), q, s.setScalar(it.scale));
    mesh.setMatrixAt(i, m4);
  });
  mesh.count = items.length;
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Point all normals up-ish so thin cards are lit like the ground instead of going dark edge-on. */
function upNormals(geo: THREE.BufferGeometry, upness: number) {
  const n = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) {
    v.set(n.getX(i) * (1 - upness), upness, n.getZ(i) * (1 - upness)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

/**
 * Alpha-tested card material. Alpha is boosted on distant mip levels (based on UV derivatives) so
 * thin leaves keep their coverage instead of dissolving with distance.
 */
function cardMaterial(map: THREE.Texture, wind: number, key: string) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.75 });
  const img = map.image as { width: number; height: number };
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
      vec2 texel = vMapUv * vec2(${img.width.toFixed(1)}, ${img.height.toFixed(1)});
      float mip = max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
      diffuseColor.a *= 1.0 + mip * 0.28;
      #include <alphatest_fragment>`);
  };
  void key;
  return addWind(m, wind, 'card');
}

export class Foliage {
  readonly palms: { x: number; z: number; y: number }[] = [];

  constructor(scene: THREE.Scene, exclusions: Exclusion[]) {
    const rand = mulberry32(42);
    const free = (x: number, z: number, pad = 0) => {
      if (roadQuery(x, z).dist < ROAD_HALF_WIDTH + 2 + pad) return false;
      for (const e of exclusions) if (Math.hypot(x - e.x, z - e.z) < e.r + pad) return false;
      return true;
    };
    const palmItems: Item[] = [];
    const bushItems: Item[] = [];
    const rockItems: Item[] = [];
    const grassItems: Item[] = [];

    let tries = 0;
    while (palmItems.length < 170 && tries++ < 20000) {
      const x = (rand() - 0.5) * 320, z = (rand() - 0.5) * 320;
      const h = terrainHeight(x, z);
      const beach = h > 0.8 && h < 3.2;
      if (!(beach || (h > 3.2 && h < 14 && rand() < 0.25))) continue;
      if (!free(x, z, 1.5)) continue;
      if (palmItems.some((p) => Math.hypot(p.x - x, p.z - z) < 5)) continue;
      palmItems.push({ x, y: h - 0.15, z, rot: rand() * Math.PI * 2, scale: 0.85 + rand() * 0.3 });
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rand() * 0.4, r = 10 + rand() * 8;
      const x = ATOLL.x + Math.cos(a) * r, z = ATOLL.z + Math.sin(a) * r;
      if (!free(x, z)) continue;
      palmItems.push({ x, y: terrainHeight(x, z) - 0.15, z, rot: rand() * 6.28, scale: 0.9 + rand() * 0.25 });
    }
    // Sports Isle: a ring of palms along its sandy rim (clear of the bridge road and venues).
    for (let a = 0; a < Math.PI * 2; a += 0.07) {
      if (rand() < 0.3) continue;
      const dx = Math.cos(a), dz = Math.sin(a);
      let lo = 0, hi = 220;
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (sportsDist(SPORTS.x + dx * m, SPORTS.z + dz * m) < -9) lo = m; else hi = m; }
      const r = lo + (rand() - 0.5) * 5;
      const x = SPORTS.x + dx * r, z = SPORTS.z + dz * r;
      if (spurQuery(x, z).dist < ROAD_HALF_WIDTH + 6 || !free(x, z, 1.5)) continue;
      palmItems.push({ x, y: terrainHeight(x, z) - 0.15, z, rot: rand() * 6.28, scale: 0.9 + rand() * 0.3 });
    }
    tries = 0;
    while (bushItems.length < 110 && tries++ < 20000) { // sparse: clumps read better than a carpet
      const x = (rand() - 0.5) * 300, z = (rand() - 0.5) * 300;
      const h = terrainHeight(x, z);
      if (h < 2.4 || !free(x, z)) continue;
      bushItems.push({ x, y: h - 0.1, z, rot: rand() * 6.28, scale: 0.7 + rand() * 0.9 });
    }
    tries = 0;
    while (rockItems.length < 120 && tries++ < 20000) {
      const x = (rand() - 0.5) * 330, z = (rand() - 0.5) * 330;
      const h = terrainHeight(x, z);
      const slope = Math.abs(terrainHeight(x + 1, z) - h) + Math.abs(terrainHeight(x, z + 1) - h);
      if (!(slope > 0.6 || (h > -2 && h < 0.6 && rand() < 0.3)) || !free(x, z)) continue;
      rockItems.push({ x, y: h - 0.25, z, rot: rand() * 6.28, scale: 0.4 + rand() * 1.4 });
    }
    tries = 0;
    while (grassItems.length < 3200 && tries++ < 40000) {
      const x = (rand() - 0.5) * 300, z = (rand() - 0.5) * 300;
      const h = terrainHeight(x, z);
      if (h < 2.9 || !free(x, z, -1.5)) continue;
      grassItems.push({ x, y: h - 0.05, z, rot: rand() * 6.28, scale: 0.6 + rand() * 0.8 });
    }

    // --- Palms: 4 variants, each = trunk + fronds + coconuts instanced meshes.
    const bark = addWind(pbr('palm_tree_bark', { tile: 1, tint: 0xa68c6c }).clone(), 0.12, 'bark');
    const frondMat = cardMaterial(frondTexture(), 0.8, 'frond');
    const nutMat = solid(0x5b4a23, 0.55);
    const variants: PalmParts[] = [11, 23, 37, 51].map((seed) => palm(seed));
    variants.forEach((p, vi) => {
      const items = palmItems.filter((_, i) => i % variants.length === vi);
      scene.add(instanced(p.trunk, bark, items), instanced(p.fronds, frondMat, items), instanced(p.nuts, nutMat, items));
    });

    // --- Shrubs, grass, rocks.
    scene.add(instanced(upNormals(crossCards(2.2, 1.7, 3), 0.6), cardMaterial(leafTexture(), 0.5, 'shrub'), bushItems));
    scene.add(instanced(upNormals(crossCards(0.9, 0.6, 2), 0.95), cardMaterial(grassTexture(), 1.6, 'grass'), grassItems, false));
    const rockMat = pbr('cliff_side', { tile: 2.5 });
    [3, 8, 13].forEach((seed, vi) => {
      scene.add(instanced(rock(seed, 1), rockMat, rockItems.filter((_, i) => i % 3 === vi)));
    });

    this.palms = palmItems.map((p) => ({ x: p.x, y: p.y, z: p.z }));
  }
}
