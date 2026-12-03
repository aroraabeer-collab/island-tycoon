// Procedurally painted alpha textures for vegetation cards (palm fronds, broad leaves, grass tufts).
// Painted once on a canvas at startup: no downloads, and tuned for a tropical palette.
import * as THREE from 'three';
import { mulberry32 } from '../../world/noise';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}

/**
 * Canvas -> DataTexture with "color bleeding": transparent texels get the average leaf color so
 * mipmaps don't pick up dark fringes (canvas stores premultiplied alpha, losing RGB where alpha=0).
 * Rows are flipped so canvas top maps to v=1, like CanvasTexture.
 */
function toTexture(c: HTMLCanvasElement): THREE.DataTexture {
  const { width: w, height: h } = c;
  const src = c.getContext('2d')!.getImageData(0, 0, w, h).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < src.length; i += 4) if (src[i + 3] > 128) { r += src[i]; g += src[i + 1]; b += src[i + 2]; n++; }
  const avg = n ? [r / n, g / n, b / n] : [60, 110, 40];
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const si = (y * w + x) * 4, di = ((h - 1 - y) * w + x) * 4;
    const a = src[si + 3];
    const k = a / 255;
    out[di] = src[si] * k + avg[0] * (1 - k);
    out[di + 1] = src[si + 1] * k + avg[1] * (1 - k);
    out[di + 2] = src[si + 2] * k + avg[2] * (1 - k);
    out[di + 3] = a;
  }
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const green = (rand: () => number, light = 0) => {
  const h = 95 + rand() * 25, s = 45 + rand() * 25, l = 24 + rand() * 14 + light;
  return `hsl(${h}, ${s}%, ${l}%)`;
};

/** Palm frond: rachis along +U (left->right), leaflets on both sides (V = 0..1 across). */
export function frondTexture(seed = 7): THREE.DataTexture {
  const W = 1024, H = 256;
  const { c, g } = canvas(W, H);
  const rand = mulberry32(seed);
  const mid = H / 2;
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 64; i++) {
      const t = 0.03 + (i / 64) * 0.95;
      const x = t * W;
      const len = (0.15 + Math.sin(Math.PI * Math.min(1, t * 1.15)) * 0.85) * (H * 0.48) * (0.85 + rand() * 0.2);
      const ang = side * (0.55 + t * 0.35 + (rand() - 0.5) * 0.15);
      const ex = x + Math.cos(ang) * len * 0.55 + len * 0.35;
      const ey = mid + Math.sin(ang) * len;
      const wdt = 7 + (1 - t) * 9;
      const grad = g.createLinearGradient(x, mid, ex, ey);
      grad.addColorStop(0, green(rand, -4));
      grad.addColorStop(0.7, green(rand, 6));
      grad.addColorStop(1, rand() < 0.12 ? 'hsl(48, 55%, 45%)' : green(rand, 10));
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(x - wdt, mid);
      g.quadraticCurveTo((x + ex) / 2 + side * 2, (mid + ey) / 2 - side * wdt * 1.6, ex, ey);
      g.quadraticCurveTo((x + ex) / 2 - side * 2, (mid + ey) / 2 + side * wdt * 0.6, x + wdt, mid);
      g.closePath();
      g.fill();
    }
  }
  // Rachis (central stem).
  g.strokeStyle = 'hsl(60, 35%, 38%)';
  g.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    g.lineWidth = 9 - i * 1.4;
    g.beginPath();
    g.moveTo(i * W / 6, mid);
    g.lineTo((i + 1) * W / 6, mid);
    g.stroke();
  }
  return toTexture(c);
}

/** Broad tropical leaves clump (for shrubs): several leaves radiating from the bottom-center. */
export function leafTexture(seed = 3): THREE.DataTexture {
  const S = 512;
  const { c, g } = canvas(S, S);
  const rand = mulberry32(seed);
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + (rand() - 0.5) * 2.4;
    const len = S * (0.3 + rand() * 0.18);
    const bx = S / 2, by = S * 0.98;
    const tx = bx + Math.cos(a) * len, ty = by + Math.sin(a) * len;
    const w = len * (0.22 + rand() * 0.08);
    const nx = -Math.sin(a), ny = Math.cos(a);
    const grad = g.createLinearGradient(bx, by, tx, ty);
    grad.addColorStop(0, green(rand, -6));
    grad.addColorStop(1, green(rand, 8));
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(bx, by);
    g.quadraticCurveTo((bx + tx) / 2 + nx * w, (by + ty) / 2 + ny * w, tx, ty);
    g.quadraticCurveTo((bx + tx) / 2 - nx * w, (by + ty) / 2 - ny * w, bx, by);
    g.fill();
    g.strokeStyle = 'rgba(210, 230, 150, 0.35)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
  }
  return toTexture(c);
}

/** Grass tuft: many thin blades from the bottom edge. */
export function grassTexture(seed = 11): THREE.DataTexture {
  const W = 256, H = 256;
  const { c, g } = canvas(W, H);
  const rand = mulberry32(seed);
  for (let i = 0; i < 110; i++) {
    const x = 20 + rand() * (W - 40);
    const h = H * (0.45 + rand() * 0.5);
    const lean = (rand() - 0.5) * 70;
    const w = 4 + rand() * 5;
    const grad = g.createLinearGradient(x, H, x + lean, H - h);
    grad.addColorStop(0, 'hsl(95, 45%, 18%)');
    grad.addColorStop(1, rand() < 0.15 ? 'hsl(60, 45%, 55%)' : `hsl(${90 + rand() * 20}, 55%, ${36 + rand() * 14}%)`);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x - w, H);
    g.quadraticCurveTo(x + lean * 0.4, H - h * 0.6, x + lean, H - h);
    g.quadraticCurveTo(x + lean * 0.4 + w, H - h * 0.55, x + w, H);
    g.fill();
  }
  return toTexture(c);
}
