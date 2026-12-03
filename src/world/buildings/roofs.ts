// Roof geometry (hip / gable / flat) emitted into a MeshBucket, with UVs laid along the slope in meters.
import type { MeshBucket } from './MeshBucket';
import type { BuildingSpec } from './BuildingSpec';

type V3 = [number, number, number];

/** Planar UV along a slope: u = position along the eave, v = distance up the slope. */
function slopeQuad(b: MeshBucket, key: string, e0: V3, e1: V3, r1: V3, r0: V3) {
  b.quad(key, e0, e1, r1, r0, 0, 0);
}

function slopeTri(b: MeshBucket, key: string, e0: V3, e1: V3, apex: V3) {
  const len = Math.hypot(e1[0] - e0[0], e1[2] - e0[2]);
  const mid: V3 = [(e0[0] + e1[0]) / 2, e0[1], (e0[2] + e1[2]) / 2];
  const up = Math.hypot(apex[0] - mid[0], apex[1] - mid[1], apex[2] - mid[2]);
  b.tri(key, e0, e1, apex, [0, 0], [len, 0], [len / 2, up]);
}

/**
 * Adds the roof on top of the building. `top` = y of the top of the last level's walls.
 * Returns the ridge height (for culling / bounds).
 */
export function addRoof(b: MeshBucket, spec: BuildingSpec, top: number): number {
  const o = spec.roof.overhang ?? 0.5;
  const pitch = spec.roof.pitch ?? 0.5;
  const hw = spec.w / 2 + o, hd = spec.d / 2 + o;
  const fascia = 0.18;
  // Eave fascia boards around the perimeter.
  if (spec.roof.kind !== 'none') {
    b.box([-hw, top - fascia, hd - 0.06], [hw, top, hd], { all: 'trim' });
    b.box([-hw, top - fascia, -hd], [hw, top, -hd + 0.06], { all: 'trim' });
    b.box([-hw, top - fascia, -hd], [-hw + 0.06, top, hd], { all: 'trim' });
    b.box([hw - 0.06, top - fascia, -hd], [hw, top, hd], { all: 'trim' });
    // Soffit (underside) so the overhang isn't see-through from below.
    b.quad('trim', [-hw, top - 0.01, -hd], [hw, top - 0.01, -hd], [hw, top - 0.01, hd], [-hw, top - 0.01, hd]);
  }
  switch (spec.roof.kind) {
    case 'flat': {
      b.box([-spec.w / 2 - 0.15, top, -spec.d / 2 - 0.15], [spec.w / 2 + 0.15, top + 0.25, spec.d / 2 + 0.15], { all: 'trim', py: 'roof' });
      // Parapet.
      const p = 0.5, t = 0.18, X = spec.w / 2 + 0.15, Z = spec.d / 2 + 0.15;
      b.box([-X, top + 0.25, Z - t], [X, top + 0.25 + p, Z], { all: 'ext' });
      b.box([-X, top + 0.25, -Z], [X, top + 0.25 + p, -Z + t], { all: 'ext' });
      b.box([-X, top + 0.25, -Z], [-X + t, top + 0.25 + p, Z], { all: 'ext' });
      b.box([X - t, top + 0.25, -Z], [X, top + 0.25 + p, Z], { all: 'ext' });
      return top + 0.75;
    }
    case 'hip': {
      const alongX = hw >= hd;
      const s = Math.min(hw, hd);
      const h = top + s * pitch;
      const rl = alongX ? hw - s : hd - s; // half ridge length
      const r0: V3 = alongX ? [-rl, h, 0] : [0, h, -rl];
      const r1: V3 = alongX ? [rl, h, 0] : [0, h, rl];
      const c = { fl: [-hw, top, hd] as V3, fr: [hw, top, hd] as V3, br: [hw, top, -hd] as V3, bl: [-hw, top, -hd] as V3 };
      if (alongX) {
        slopeQuad(b, 'roof', c.fl, c.fr, r1, r0);           // front slope
        slopeQuad(b, 'roof', c.br, c.bl, r0, r1);           // back slope
        slopeTri(b, 'roof', c.bl, c.fl, r0);                // left hip
        slopeTri(b, 'roof', c.fr, c.br, r1);                // right hip
      } else {
        slopeQuad(b, 'roof', c.fr, c.br, r0, r1);           // right slope
        slopeQuad(b, 'roof', c.bl, c.fl, r1, r0);           // left slope
        slopeTri(b, 'roof', c.fl, c.fr, r1);                // front hip
        slopeTri(b, 'roof', c.br, c.bl, r0);                // back hip
      }
      return h;
    }
    case 'gable': {
      // Ridge along x; gable ends on left/right walls (wall material).
      const h = top + hd * pitch;
      slopeQuad(b, 'roof', [-hw, top, hd], [hw, top, hd], [hw, h, 0], [-hw, h, 0]);
      slopeQuad(b, 'roof', [hw, top, -hd], [-hw, top, -hd], [-hw, h, 0], [hw, h, 0]);
      const gx = spec.w / 2, gd = spec.d / 2, gh = top + gd * pitch;
      b.tri('ext', [gx, top, gd], [gx, top, -gd], [gx, gh, 0], [0, 0], [spec.d, 0], [gd, gh - top]);
      b.tri('ext', [-gx, top, -gd], [-gx, top, gd], [-gx, gh, 0], [0, 0], [spec.d, 0], [gd, gh - top]);
      return h;
    }
    default:
      return top;
  }
}
