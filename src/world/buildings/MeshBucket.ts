// Accumulates quads/boxes per material key with meter-scaled UVs, then emits one mesh per material.
// Lets a whole building (hundreds of wall pieces) render in a handful of draw calls.
import * as THREE from 'three';

type V3 = [number, number, number];

interface Bucket { pos: number[]; nrm: number[]; uv: number[]; idx: number[] }

/** Which material each box face uses: px/nx = ±x, py/ny = ±y, pz/nz = ±z. `null` skips the face. */
export type FaceMats = Partial<Record<'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz', string | null>> & { all?: string };

export class MeshBucket {
  private buckets = new Map<string, Bucket>();

  private get(key: string): Bucket {
    let b = this.buckets.get(key);
    if (!b) { b = { pos: [], nrm: [], uv: [], idx: [] }; this.buckets.set(key, b); }
    return b;
  }

  /**
   * Quad from 4 corners (counter-clockwise seen from the front). UVs: u along p0->p1, v along p0->p3,
   * in meters, offset by (u0, v0) so neighbouring pieces line up.
   */
  quad(key: string, p0: V3, p1: V3, p2: V3, p3: V3, u0 = 0, v0 = 0) {
    const b = this.get(key);
    const base = b.pos.length / 3;
    const e1 = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    const e2 = new THREE.Vector3(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]);
    const n = new THREE.Vector3().crossVectors(e1, e2).normalize();
    const lu = e1.length(), lv = e2.length();
    b.pos.push(...p0, ...p1, ...p2, ...p3);
    for (let i = 0; i < 4; i++) b.nrm.push(n.x, n.y, n.z);
    b.uv.push(u0, v0, u0 + lu, v0, u0 + lu, v0 + lv, u0, v0 + lv);
    b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Axis-aligned box [min, max] with per-face materials. UVs are world-anchored (meters). */
  box(min: V3, max: V3, mats: FaceMats) {
    const [x0, y0, z0] = min, [x1, y1, z1] = max;
    const m = (f: keyof Omit<FaceMats, 'all'>) => (mats[f] === undefined ? mats.all : mats[f]);
    let k: string | null | undefined;
    if ((k = m('pz'))) this.quad(k, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], x0, y0);
    if ((k = m('nz'))) this.quad(k, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], -x1, y0);
    if ((k = m('px'))) this.quad(k, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], -z1, y0);
    if ((k = m('nx'))) this.quad(k, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], z0, y0);
    if ((k = m('py'))) this.quad(k, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], x0, -z1);
    if ((k = m('ny'))) this.quad(k, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], x0, z0);
  }

  /** Raw triangle (for roofs): positions + per-vertex planar UVs supplied by caller. */
  tri(key: string, a: V3, b2: V3, c: V3, ua: [number, number], ub: [number, number], uc: [number, number]) {
    const b = this.get(key);
    const base = b.pos.length / 3;
    const e1 = new THREE.Vector3(b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]);
    const e2 = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = new THREE.Vector3().crossVectors(e1, e2).normalize();
    b.pos.push(...a, ...b2, ...c);
    for (let i = 0; i < 3; i++) b.nrm.push(n.x, n.y, n.z);
    b.uv.push(...ua, ...ub, ...uc);
    b.idx.push(base, base + 1, base + 2);
  }

  get empty() { return this.buckets.size === 0; }

  /** Build meshes; `resolve` maps a material key to a three.js material. */
  build(resolve: (key: string) => THREE.Material, shadows = true): THREE.Group {
    const g = new THREE.Group();
    for (const [key, b] of this.buckets) {
      if (!b.idx.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      geo.setIndex(b.idx);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, resolve(key));
      mesh.name = key;
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    return g;
  }
}
