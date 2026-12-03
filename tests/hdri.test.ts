import { describe, it, expect } from 'vitest';
import { pixelDirection, findSun, clampHighlights, bandAverage } from '../src/render/hdriAnalysis';

function sky(w: number, h: number, sun?: { col: number; row: number; value: number }) {
  const d = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { d[i * 4] = 0.3; d[i * 4 + 1] = 0.5; d[i * 4 + 2] = 0.9; d[i * 4 + 3] = 1; }
  if (sun) { const i = (sun.row * w + sun.col) * 4; d[i] = sun.value; d[i + 1] = sun.value * 0.95; d[i + 2] = sun.value * 0.8; }
  return d;
}

describe('hdri analysis', () => {
  it('maps the top row to the zenith and the middle row to the horizon', () => {
    expect(pixelDirection(0, 0, 64, 32).y).toBeGreaterThan(0.99);
    expect(Math.abs(pixelDirection(10, 16, 64, 32).y)).toBeLessThan(0.1);
  });

  it('matches three.js equirect convention u = atan2(z, x)/2pi + 0.5', () => {
    const w = 64, h = 32;
    for (const col of [3, 20, 40, 60]) {
      const d = pixelDirection(col, 10, w, h);
      const u = Math.atan2(d.z, d.x) / (Math.PI * 2) + 0.5;
      expect(u).toBeCloseTo((col + 0.5) / w, 5);
    }
  });

  it('finds the sun direction, color and peak', () => {
    const w = 128, h = 64;
    const s = findSun(sky(w, h, { col: 90, row: 12, value: 5000 }), w, h);
    const want = pixelDirection(90, 12, w, h);
    expect(s.dir.x).toBeCloseTo(want.x, 3);
    expect(s.dir.y).toBeCloseTo(want.y, 3);
    expect(s.peak).toBeGreaterThan(1000);
    expect(s.color[0]).toBe(1);
  });

  it('clamps highlights without touching the sky', () => {
    const w = 32, h = 16;
    const out = clampHighlights(sky(w, h, { col: 5, row: 3, value: 900 }), 10);
    const i = (3 * w + 5) * 4;
    expect(0.2126 * out[i] + 0.7152 * out[i + 1] + 0.0722 * out[i + 2]).toBeCloseTo(10, 3);
    expect(out[0]).toBeCloseTo(0.3);
  });

  it('averages a horizon band', () => {
    const [r, g, b] = bandAverage(sky(32, 16), 32, 16, 0, 10);
    expect([r, g, b].map((v) => +v.toFixed(2))).toEqual([0.3, 0.5, 0.9]);
  });
});

describe('sky saturation', () => {
  it('keeps luminance at the horizon while spreading the colour channels, and blues the zenith', async () => {
    const { saturateSky } = await import('../src/render/hdriAnalysis');
    const w = 2, h = 8;
    const img = new Float32Array(w * h * 4);
    for (let i = 0; i < img.length; i += 4) { img[i] = 0.6; img[i + 1] = 0.7; img[i + 2] = 0.8; img[i + 3] = 1; }
    const lum = (i: number) => 0.2126 * img[i] + 0.7152 * img[i + 1] + 0.0722 * img[i + 2];
    const horizon = (h / 2) * w * 4, zenith = 0;
    const l0 = lum(horizon);
    saturateSky(img, w, h, 1.6, 1);
    expect(lum(horizon)).toBeCloseTo(l0, 5);
    expect(img[horizon + 2] - img[horizon]).toBeGreaterThan(0.2 * 1.5);
    expect(img[zenith + 2] / img[zenith]).toBeGreaterThan(img[horizon + 2] / img[horizon]);
  });
});
