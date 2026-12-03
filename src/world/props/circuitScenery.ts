// Scenery that makes the street circuit belong to the isle:
// - the seafront tunnel (concrete walls, lit ceiling) under the terraced "Sundown Grand Hotel";
// - the harbour grandstand along the start straight and a hillside stand above the hairpins;
// - the swimming pool beside the pool S-bends;
// - superyachts moored in the harbour.
import * as THREE from 'three';
import { Parts, type V3 } from '../../vehicles/models/shapes';
import { vmat } from '../../vehicles/models/vmat';
import { yacht } from '../../vehicles/models/boats';
import { CIRCUIT, CIRCUIT_HALF as HALF, TUNNEL } from '../circuit';
import { SPORTS } from '../heights';

type Box = { center: V3; half: V3; yaw?: number };

function hotelSign(text: string): THREE.Material {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f7f1e3'; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#b8862b'; g.font = '700 78px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 512, 68, 990);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
}

/** Stepped grandstand (rows of seats) facing direction `face` (unit x/z), centre at (x, y, z). */
function grandstand(p: Parts, boxes: Box[], x: number, y: number, z: number, len: number, rows: number, yaw: number, seat: string) {
  const at = { p: [x, y, z] as V3, r: [0, yaw, 0] as V3 };
  for (let r = 0; r < rows; r++) {
    p.add('paint:c9cdd2', new THREE.BoxGeometry(len, 0.45 * (r + 1), 0.9).translate(0, 0.225 * (r + 1), r * 0.9), at);
    p.add(seat, new THREE.BoxGeometry(len - 0.4, 0.12, 0.42).translate(0, 0.45 * (r + 1) + 0.06, r * 0.9 + 0.12), at);
  }
  p.add('paint:2b6cb0', new THREE.BoxGeometry(len + 0.6, 0.15, rows * 0.9 + 1.2).translate(0, 0.45 * rows + 3.2, rows * 0.45 - 0.2), at);
  for (const sx of [-1, 1]) p.add('alu', new THREE.BoxGeometry(0.2, 0.45 * rows + 3.2, 0.2).translate(sx * len / 2, (0.45 * rows + 3.2) / 2, rows * 0.9 - 0.2), at);
  const c = Math.cos(yaw), s = Math.sin(yaw), d = rows * 0.45;
  boxes.push({ center: [x + s * d, y + 0.225 * rows, z + c * d], half: [len / 2, 0.225 * rows + 0.1, rows * 0.45], yaw });
}

export function circuitScenery(origin: { x: number; z: number }): { group: THREE.Group; boxes: Box[] } {
  const group = new THREE.Group();
  const boxes: Box[] = [];
  const Y0 = SPORTS.height;
  const p = new Parts();
  const local = (x: number, z: number): [number, number] => [x - origin.x, z - origin.z];

  // Tunnel: walls + roof over the seafront section, warm light strips along the ceiling.
  const T = 5.4, WT = 0.5;
  for (let i = TUNNEL.from; i < TUNNEL.to; i += 2) {
    const a = CIRCUIT[i], b = CIRCUIT[Math.min(i + 2, TUNNEL.to)];
    const [ax, az] = local(a.x, a.z), [bx, bz] = local(b.x, b.z);
    const len = Math.hypot(bx - ax, bz - az) + 0.08, yaw = Math.atan2(-(bz - az), bx - ax);
    const mid: V3 = [(ax + bx) / 2, Y0 + a.h, (az + bz) / 2];
    const nx = -a.dirZ, nz = a.dirX;
    for (const s of [-1, 1]) {
      const off = s * (HALF + 1.3);
      const c: V3 = [mid[0] + nx * off, mid[1], mid[2] + nz * off];
      p.add('paint:d9d4c7', new THREE.BoxGeometry(len, T, WT).translate(0, T / 2, 0), { p: c, r: [0, yaw, 0] });
      p.add('paint:2a2c30', new THREE.BoxGeometry(len, 0.6, WT + 0.02).translate(0, 0.3, 0), { p: c, r: [0, yaw, 0] });
      boxes.push({ center: [c[0], c[1] + T / 2, c[2]], half: [len / 2, T / 2, WT / 2], yaw });
    }
    p.add('paint:bdb7a8', new THREE.BoxGeometry(len, 0.7, 2 * (HALF + 1.3) + WT).translate(0, T + 0.35, 0), { p: mid, r: [0, yaw, 0] });
    boxes.push({ center: [mid[0], mid[1] + T + 0.35, mid[2]], half: [len / 2, 0.35, HALF + 1.55], yaw });
    if (i % 4 === 0) p.add('glow:ffd59a', new THREE.BoxGeometry(len * 0.5, 0.06, 0.35).translate(0, T - 0.05, 0), { p: mid, r: [0, yaw, 0] });
  }
  // The hotel on top: three terraced floors with glass bands and balconies, and its name.
  const t0 = CIRCUIT[TUNNEL.from], t1 = CIRCUIT[TUNNEL.to];
  const [hx0, hz] = local(Math.min(t0.x, t1.x) + 6, -79), hx1 = Math.max(t0.x, t1.x) - origin.x - 6;
  const hcx = (hx0 + hx1) / 2, hlen = hx1 - hx0, hy = Y0 + T + 0.7;
  for (let f = 0; f < 3; f++) {
    const depth = 13 - f * 3, y = hy + f * 3.4, cz = hz + (f * 1.5);
    p.add('paint:f3eee2', new THREE.BoxGeometry(hlen - f * 6, 3.4, depth).translate(hcx, y + 1.7, cz));
    p.add('tint', new THREE.BoxGeometry(hlen - f * 6 - 1, 1.6, depth + 0.06).translate(hcx, y + 1.9, cz));
    p.add('paint:c9a35a', new THREE.BoxGeometry(hlen - f * 6 + 0.2, 0.12, depth + 0.8).translate(hcx, y + 0.06, cz));
  }
  p.add('paint:9fb7c9', new THREE.BoxGeometry(hlen - 16, 0.4, 5).translate(hcx, hy + 10.4, hz + 3));
  boxes.push({ center: [hcx, hy + 5, hz + 1.5], half: [hlen / 2, 5, 6.5] });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(24, 3), hotelSign('SUNDOWN GRAND HOTEL'));
  sign.position.set(hcx, hy + 11.3, hz + 5.6);
  group.add(sign);

  // Harbour grandstand (seaward of the start straight) and a hillside stand above the hairpins.
  grandstand(p, boxes, 370 - origin.x, Y0, 118 - origin.z, 80, 7, 0, 'paint:e63946');
  grandstand(p, boxes, 385 - origin.x, Y0 + 5.6, -26 - origin.z, 34, 5, Math.PI, 'paint:2a9d8f');

  // Swimming pool beside the S-bends: stone deck, water, loungers and parasols.
  const [px, pz] = local(254, 46);
  p.add('paint:efe7d6', new THREE.BoxGeometry(18, 0.35, 28).translate(px, Y0 + 0.17, pz));
  p.add('paint:3ec6d8', new THREE.BoxGeometry(12, 0.06, 22).translate(px, Y0 + 0.37, pz));
  for (let k = 0; k < 4; k++) {
    p.add('paint:f6f1e4', new THREE.BoxGeometry(0.7, 0.25, 1.9).translate(px - 7.6, Y0 + 0.5, pz - 8 + k * 5));
    p.add('alu', new THREE.CylinderGeometry(0.03, 0.03, 2.2, 6).translate(px - 8.4, Y0 + 1.4, pz - 6 + k * 5));
    p.add(k % 2 ? 'paint:ff6b6b' : 'paint:ffd166', new THREE.ConeGeometry(1.2, 0.5, 10).translate(px - 8.4, Y0 + 2.6, pz - 6 + k * 5));
  }
  boxes.push({ center: [px, Y0 + 0.17, pz], half: [9, 0.18, 14] });

  group.add(p.build((k) => vmat(k)));
  // Superyachts moored in the harbour off the start straight.
  ([[322, 156, 0.3], [360, 162, -0.2], [398, 155, 0.15], [434, 160, -0.35]] as const).forEach(([x, z, yaw]) => {
    const y = yacht().root;
    y.position.set(x - origin.x, 0.25, z - origin.z);
    y.rotation.y = Math.PI / 2 + yaw;
    y.scale.setScalar(1.6);
    group.add(y);
  });
  return { group, boxes };
}
