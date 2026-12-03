// Geometry generators for realistic-ish vegetation: palms (tapered leaning trunk + drooping frond cards
// + coconuts), shrubs (crossed leaf cards), grass tufts and noise-displaced rocks. All in meters.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, Noise2D } from '../../world/noise';

export interface PalmParts { trunk: THREE.BufferGeometry; fronds: THREE.BufferGeometry; nuts: THREE.BufferGeometry; height: number }

/** Trunk: rings along a gently curved spine; radius tapers with a flared base. UVs in meters. */
function trunk(height: number, lean: number, bendDir: number, rand: () => number) {
  const spine = (t: number) => new THREE.Vector3(
    Math.cos(bendDir) * lean * t * t * height,
    t * height,
    Math.sin(bendDir) * lean * t * t * height,
  );
  const rings = 22, sides = 12;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const c = spine(t);
    const r = 0.17 + (1 - t) * 0.09 + Math.max(0, 0.12 - t) * 2.2 + Math.sin(t * 70) * 0.006 + (rand() - 0.5) * 0.004;
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      pos.push(c.x + Math.cos(a) * r, c.y, c.z + Math.sin(a) * r);
      uv.push((s / sides) * 1.4, t * height);
    }
  }
  for (let i = 0; i < rings; i++) for (let s = 0; s < sides; s++) {
    const a = i * (sides + 1) + s, b = a + sides + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g, top: spine(1) };
}

/** One frond card: length L along local +X, drooping, slightly V-folded; UV u along, v across. */
function frond(L: number, droop: number, width: number): THREE.BufferGeometry {
  const seg = 10;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const x = t * L;
    const y = -droop * t * t * L + Math.sin(t * Math.PI) * 0.25;
    const w = width * (0.35 + Math.sin(Math.PI * Math.min(1, t * 1.1)) * 0.65) * (1 - t * 0.35);
    for (const side of [-1, 0, 1]) {
      const fold = side === 0 ? 0.08 * w : 0;
      pos.push(x, y + fold, side * w * 0.5);
      uv.push(t, 0.5 + side * 0.5);
    }
  }
  for (let i = 0; i < seg; i++) for (let k = 0; k < 2; k++) {
    const a = i * 3 + k, b = a + 3;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function palm(seed: number): PalmParts {
  const rand = mulberry32(seed);
  const height = 6.5 + rand() * 4.5;
  const { geo: trunkGeo, top } = trunk(height, 0.12 + rand() * 0.22, rand() * Math.PI * 2, rand);
  const fronds: THREE.BufferGeometry[] = [];
  const n = 11 + Math.floor(rand() * 5);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    const old = i >= n - 4; // a few older, more drooping fronds
    const L = 3.6 + rand() * 1.6 - (old ? 0 : 0.3);
    const f = frond(L, old ? 0.55 : 0.22 + rand() * 0.2, 1.3 + rand() * 0.3);
    const yaw = (i / n) * Math.PI * 2 + rand() * 0.4;
    const pitch = old ? -0.35 - rand() * 0.3 : 0.15 + rand() * 0.5;
    q.setFromEuler(e.set(0, yaw, pitch, 'YXZ'));
    m.compose(new THREE.Vector3(top.x, top.y - 0.05, top.z), q, new THREE.Vector3(1, 1, 1));
    f.applyMatrix4(m);
    fronds.push(f);
  }
  const nutGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3 + Math.floor(rand() * 4); i++) {
    const a = rand() * Math.PI * 2;
    const nut = new THREE.SphereGeometry(0.14, 10, 8);
    nut.scale(1, 1.15, 1);
    nut.translate(top.x + Math.cos(a) * 0.22, top.y - 0.28 - rand() * 0.15, top.z + Math.sin(a) * 0.22);
    nutGeos.push(nut);
  }
  return { trunk: trunkGeo, fronds: mergeGeometries(fronds)!, nuts: mergeGeometries(nutGeos)!, height };
}

/** Crossed vertical cards (3 planes at 60°) — for shrubs and grass tufts. Base at y=0. */
export function crossCards(w: number, h: number, planes = 3): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < planes; i++) {
    const p = new THREE.PlaneGeometry(w, h);
    p.translate(0, h / 2, 0);
    p.rotateY((i / planes) * Math.PI);
    geos.push(p);
  }
  return mergeGeometries(geos)!;
}

/** Lumpy rock: icosphere displaced by 3D-ish noise, flattened base; spherical UVs in meters. */
export function rock(seed: number, size = 1): THREE.BufferGeometry {
  const noise = new Noise2D(seed);
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(size, 4);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g); // shared vertices so displacement stays watertight and normals smooth
  const p = g.attributes.position as THREE.BufferAttribute;
  const uvs = new Float32Array(p.count * 2);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n = noise.fbm(v.x * 1.6 + v.y * 0.7, v.z * 1.6 - v.y * 0.9, 4);
    const r = size * (1 + n * 0.35);
    v.multiplyScalar(r);
    v.y = v.y < 0 ? v.y * 0.35 : v.y * 0.8;
    p.setXYZ(i, v.x, v.y, v.z);
    uvs[i * 2] = (Math.atan2(v.z, v.x) / (Math.PI * 2) + 0.5) * size * 6;
    uvs[i * 2 + 1] = v.y + size;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}
