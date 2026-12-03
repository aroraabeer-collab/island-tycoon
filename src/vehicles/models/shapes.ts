// Geometry toolkit for the PBR vehicle models: lofted surfaces from cross-sections, superellipse
// sections, tubes along curves, lathe tyres, and a per-material bucket that merges parts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type V3 = [number, number, number];
export type Ring = [number, number][];
export interface Station { z: number; ring: Ring }

/**
 * Skin a surface through cross-sections (rings of the same length, counter-clockwise seen from +z,
 * stations in increasing z). `closed` joins the last point to the first; caps fan the ends.
 * UVs are in meters (u around the section, v along z) so tiled PBR textures keep their scale.
 */
export function loft(stations: Station[], o: { closed?: boolean; capStart?: boolean; capEnd?: boolean } = {}): THREE.BufferGeometry {
  const n = stations[0].ring.length;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const st of stations) {
    let u = 0;
    st.ring.forEach(([x, y], j) => {
      if (j > 0) u += Math.hypot(x - st.ring[j - 1][0], y - st.ring[j - 1][1]);
      pos.push(x, y, st.z);
      uv.push(u, st.z);
    });
  }
  const segs = o.closed ? n : n - 1;
  for (let i = 0; i < stations.length - 1; i++) for (let j = 0; j < segs; j++) {
    const a = i * n + j, b = i * n + ((j + 1) % n), c = (i + 1) * n + j, d = (i + 1) * n + ((j + 1) % n);
    idx.push(a, b, d, a, d, c);
  }
  const cap = (si: number, flip: boolean) => {
    const st = stations[si];
    const cx = st.ring.reduce((s, p) => s + p[0], 0) / n, cy = st.ring.reduce((s, p) => s + p[1], 0) / n;
    const c = pos.length / 3;
    pos.push(cx, cy, st.z); uv.push(cx, cy);
    for (let j = 0; j < n; j++) {
      const a = si * n + j, b = si * n + ((j + 1) % n);
      if (flip) idx.push(c, b, a); else idx.push(c, a, b);
    }
  };
  if (o.capStart) cap(0, true);
  if (o.capEnd) cap(stations.length - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Superellipse section: half width w, extending `top` above and `bottom` below cy. e = squareness (2 = ellipse). */
export function superRing(n: number, w: number, top: number, bottom: number, e = 2.5, cy = 0): Ring {
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    const x = w * Math.sign(c) * Math.abs(c) ** (2 / e);
    const y = (s >= 0 ? top : bottom) * Math.sign(s) * Math.abs(s) ** (2 / e);
    out.push([x, cy + y]);
  }
  return out;
}

/** Tube through points (Catmull-Rom). */
export function tube(points: V3[], r: number, seg = 24, radial = 8): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  return new THREE.TubeGeometry(curve, seg, r, radial, false);
}

/** Cylinder between two points. */
export function rod(a: V3, b: V3, r: number, radial = 10): THREE.BufferGeometry {
  const pa = new THREE.Vector3(...a), pb = new THREE.Vector3(...b);
  const g = new THREE.CylinderGeometry(r, r, pa.distanceTo(pb), radial, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), pb.clone().sub(pa).normalize()));
  g.translate((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, (pa.z + pb.z) / 2);
  return g;
}

/**
 * Tyre (axle along X): lathe of a rounded profile with tread grooves. r = outer radius,
 * w = width, rim = radius where the sidewall meets the wheel.
 */
export function tyre(r: number, w: number, rim: number, grooves = 3): THREE.BufferGeometry {
  const h = w / 2, pts: THREE.Vector2[] = [];
  const side = 8;
  for (let i = 0; i <= side; i++) { // inner sidewall, bulging out
    const t = i / side;
    pts.push(new THREE.Vector2(rim + (r - rim) * t, -h * (0.82 + 0.18 * Math.sin(t * Math.PI))));
  }
  const tread = grooves * 2 + 1;
  for (let i = 1; i < tread; i++) {
    const y = -h * 0.82 + (1.64 * h * i) / tread;
    pts.push(new THREE.Vector2(i % 2 ? r : r * 0.985, y));
  }
  for (let i = side; i >= 0; i--) {
    const t = i / side;
    pts.push(new THREE.Vector2(rim + (r - rim) * t, h * (0.82 + 0.18 * Math.sin(t * Math.PI))));
  }
  return new THREE.LatheGeometry(pts, 40).rotateZ(Math.PI / 2);
}

/** Collects geometries per material key and merges each set into a single mesh. */
export class Parts {
  private sets = new Map<string, THREE.BufferGeometry[]>();

  add(key: string, g: THREE.BufferGeometry, at?: { p?: V3; r?: V3; s?: V3 }): this {
    if (at) {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(...(at.p ?? [0, 0, 0])),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...(at.r ?? [0, 0, 0]))),
        new THREE.Vector3(...(at.s ?? [1, 1, 1])),
      );
      g.applyMatrix4(m);
    }
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    let list = this.sets.get(key);
    if (!list) { list = []; this.sets.set(key, list); }
    list.push(g);
    return this;
  }

  /** One merged mesh per material key. */
  build(mat: (key: string) => THREE.Material, shadows = true): THREE.Group {
    const g = new THREE.Group();
    for (const [key, list] of this.sets) {
      const norm = list.map((x) => (x.index ? x.toNonIndexed() : x)).map((x) => {
        for (const name of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(name)) x.deleteAttribute(name);
        if (!x.attributes.normal) x.computeVertexNormals();
        return x;
      });
      const merged = mergeGeometries(norm, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat(key));
      mesh.name = key;
      mesh.castShadow = shadows && !key.startsWith('glow') && !key.startsWith('glass');
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    return g;
  }
}

/** Mirror a geometry across x = 0 (fixes winding so normals still face out). */
export function mirrorX(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const m = g.clone().applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
  const idx = m.index;
  if (idx) {
    const a = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
    idx.needsUpdate = true;
  }
  m.computeVertexNormals();
  return m;
}
