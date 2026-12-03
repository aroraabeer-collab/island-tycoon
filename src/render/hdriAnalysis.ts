// Pure helpers for analysing an equirectangular HDR image (RGBA float rows, row 0 = top/zenith).
// No three.js imports so they can be unit-tested.

export interface Vec3 { x: number; y: number; z: number }

const lum = (d: ArrayLike<number>, i: number) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];

/** Direction for a pixel center, matching three.js equirect mapping: u = atan2(z, x)/2π + 0.5. */
export function pixelDirection(col: number, row: number, w: number, h: number): Vec3 {
  const u = (col + 0.5) / w;
  const elev = (0.5 - (row + 0.5) / h) * Math.PI;
  const phi = (u - 0.5) * Math.PI * 2;
  return { x: Math.cos(phi) * Math.cos(elev), y: Math.sin(elev), z: Math.sin(phi) * Math.cos(elev) };
}

/** Find the sun: luminance-weighted centroid of the brightest pixels (top 0.01% of the upper hemisphere). */
export function findSun(data: ArrayLike<number>, w: number, h: number): { dir: Vec3; color: [number, number, number]; peak: number } {
  let peak = 0, pi = 0;
  for (let row = 0; row < h / 2; row++) for (let col = 0; col < w; col++) {
    const i = (row * w + col) * 4;
    const l = lum(data, i);
    if (l > peak) { peak = l; pi = i; }
  }
  const threshold = peak * 0.5;
  let sx = 0, sy = 0, sz = 0, wsum = 0, r = 0, g = 0, b = 0;
  for (let row = 0; row < h / 2; row++) for (let col = 0; col < w; col++) {
    const i = (row * w + col) * 4;
    const l = lum(data, i);
    if (l < threshold) continue;
    const d = pixelDirection(col, row, w, h);
    sx += d.x * l; sy += d.y * l; sz += d.z * l; wsum += l;
    r += data[i] * l; g += data[i + 1] * l; b += data[i + 2] * l;
  }
  if (wsum === 0) return { dir: { x: 0.5, y: 0.7, z: 0.5 }, color: [1, 1, 1], peak: 0 };
  const len = Math.hypot(sx, sy, sz) || 1;
  const m = Math.max(r, g, b) || 1;
  void pi;
  return { dir: { x: sx / len, y: sy / len, z: sz / len }, color: [r / m, g / m, b / m], peak };
}

/** Clamp very bright pixels (the sun) so a PMREM environment doesn't double-light with the directional sun. */
export function clampHighlights(data: Float32Array, maxLum: number): Float32Array {
  const out = new Float32Array(data);
  for (let i = 0; i < out.length; i += 4) {
    const l = lum(out, i);
    if (l > maxLum) { const k = maxLum / l; out[i] *= k; out[i + 1] *= k; out[i + 2] *= k; }
  }
  return out;
}

/**
 * Saturate an RGBA float image in place around each pixel's luminance (keeps brightness), with an
 * extra push toward blue in the upper sky so a hazy photo reads as a clear tropical sky.
 */
export function saturateSky(data: Float32Array, w: number, h: number, amount: number, blueSky = 0): Float32Array {
  for (let row = 0; row < h; row++) {
    const elev = 0.5 - row / h; // +0.5 at the zenith, 0 at the horizon
    const skyK = Math.max(0, Math.min(1, elev * 4)) * blueSky;
    for (let col = 0; col < w; col++) {
      const i = (row * w + col) * 4;
      const l = lum(data, i);
      for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, l + (data[i + c] - l) * amount);
      if (skyK > 0 && l < 4) { data[i] *= 1 - 0.18 * skyK; data[i + 1] *= 1 - 0.04 * skyK; data[i + 2] *= 1 + 0.12 * skyK; }
    }
  }
  return data;
}

/** Average linear color of a horizontal band (elevation in degrees), for fog. */
export function bandAverage(data: ArrayLike<number>, w: number, h: number, elevFrom: number, elevTo: number): [number, number, number] {
  const toRow = (deg: number) => Math.round((0.5 - deg / 180) * h);
  const r0 = Math.max(0, toRow(elevTo)), r1 = Math.min(h - 1, toRow(elevFrom));
  let r = 0, g = 0, b = 0, n = 0;
  for (let row = r0; row <= r1; row++) for (let col = 0; col < w; col += 4) {
    const i = (row * w + col) * 4;
    r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
  }
  return n ? [r / n, g / n, b / n] : [0.7, 0.8, 0.9];
}
