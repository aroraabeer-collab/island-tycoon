// Private helicopter (original light-utility design): navy clear-coated fuselage with a gold stripe,
// tinted bubble canopy over a two-seat cockpit, engine cowl + exhaust, 4-blade main rotor with a
// motion-blur disc, tapered boom, swept fin, stabilizer with nav lights, tail rotor, skids, beacon.
// Origin = cabin center (skids at y = -1.25), forward = +Z, left = +X.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { VehicleModel } from '../../world/models/vehicles';
import { loft, superRing, tube, rod, Parts, type Station } from './shapes';
import { vmat } from './vmat';

const PAINT = 'paint:15294a';
const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, r);
export const MAIN_ROTOR_Y = 1.62;
export const ROTOR_R = 4.95;

function label(text: string): THREE.Material {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d')!;
  g.font = '800 58px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#e2b84a'; g.fillText(text, 256, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.3, metalness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
}

function mainRotor(): { rotor: THREE.Group; blur: THREE.Mesh } {
  const p = new Parts();
  p.add('alu', new THREE.CylinderGeometry(0.2, 0.2, 0.14, 16));
  p.add('plastic', new THREE.CylinderGeometry(0.09, 0.12, 0.2, 12), { p: [0, 0.16, 0] });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const blade = new THREE.BoxGeometry(ROTOR_R - 0.35, 0.035, 0.27).translate((ROTOR_R + 0.35) / 2, 0, 0);
    p.add('plastic:2b2e33', blade, { r: [0, a, 0.0] });
    const tip = new THREE.BoxGeometry(0.35, 0.037, 0.272).translate(ROTOR_R - 0.18, 0, 0);
    p.add('paint:f2c230', tip, { r: [0, a, 0] });
    p.add('alu', new THREE.BoxGeometry(0.4, 0.06, 0.12).translate(0.35, 0, 0), { r: [0, a, 0] });
  }
  const rotor = p.build(vmat);
  const blur = new THREE.Mesh(new THREE.RingGeometry(0.4, ROTOR_R, 64, 1).rotateX(-Math.PI / 2), vmat('blur'));
  blur.renderOrder = 2;
  return { rotor, blur };
}

function tailRotor(): THREE.Group {
  const p = new Parts();
  p.add('alu', new THREE.CylinderGeometry(0.07, 0.07, 0.1, 12).rotateZ(Math.PI / 2));
  for (const s of [-1, 1]) {
    p.add('plastic:2b2e33', new THREE.BoxGeometry(0.03, 0.62, 0.12).translate(0, s * 0.34, 0));
    p.add('paint:f2c230', new THREE.BoxGeometry(0.032, 0.1, 0.122).translate(0, s * 0.62, 0));
  }
  return p.build(vmat);
}

export function helicopter(): VehicleModel {
  const p = new Parts();
  // Rear cabin (full height) blending into a low nose whose top is the cockpit sill under the bubble.
  const body: Station[] = [
    { z: -1.55, ring: superRing(32, 0.42, 0.38, 0.42, 2.6, 0.4) },
    { z: -1.2, ring: superRing(32, 0.7, 0.66, 0.62, 3.2, 0.18) },
    { z: -0.9, ring: superRing(32, 0.78, 0.7, 0.72, 3.4, 0.16) },
    { z: 0.0, ring: superRing(32, 0.78, 0.7, 0.72, 3.4, 0.16) },
    { z: 0.25, ring: superRing(32, 0.77, 0.66, 0.7, 3.3, 0.14) },
    { z: 0.45, ring: superRing(32, 0.76, 0.15, 0.62, 3.2, -0.05) },
    { z: 1.2, ring: superRing(32, 0.7, 0.13, 0.55, 3, -0.08) },
    { z: 1.8, ring: superRing(32, 0.52, 0.12, 0.42, 2.8, -0.12) },
    { z: 2.15, ring: superRing(32, 0.28, 0.1, 0.25, 2.4, -0.15) },
    { z: 2.3, ring: superRing(32, 0.06, 0.03, 0.05, 2, -0.15) },
  ];
  p.add(PAINT, loft(body, { closed: true, capStart: true, capEnd: true }));
  // Bubble canopy (tinted), interior: floor, two seats, instrument panel, cyclic sticks.
  const bubble = new THREE.SphereGeometry(1, 40, 20, 0.2, Math.PI - 0.4, 0.12, 1.5).scale(0.79, 0.8, 1.5);
  p.add('tint', bubble, { p: [0, 0.08, 0.78] });
  p.add('plastic:0d0e10', new THREE.BoxGeometry(1.3, 0.02, 1.6), { p: [0, 0.07, 1.0] });
  for (const x of [-0.34, 0.34]) {
    p.add('vinyl:2d2a26', rbox(0.46, 0.12, 0.46, 0.04), { p: [x, 0.16, 0.62] });
    p.add('vinyl:2d2a26', rbox(0.46, 0.62, 0.1, 0.04), { p: [x, 0.47, 0.38], r: [-0.12, 0, 0] });
    p.add('plastic', rod([x, 0.08, 1.0], [x, 0.42, 0.92], 0.015));
  }
  p.add('plastic:111214', rbox(1.1, 0.24, 0.3, 0.05), { p: [0, 0.22, 1.5], r: [0.5, 0, 0] });
  for (let i = 0; i < 4; i++) p.add('lamp:7fd4ff', new THREE.CircleGeometry(0.05, 14), { p: [-0.36 + i * 0.24, 0.295, 1.355], r: [Math.PI + 0.5, 0, 0] }); // facing the pilots
  // Rear windows, door seams, gold stripe, name.
  for (const s of [-1, 1]) {
    p.add('tint', rbox(0.02, 0.42, 0.72, 0.08), { p: [s * 0.775, 0.42, -0.55] });
    p.add('plastic:0d0e10', new THREE.BoxGeometry(0.01, 0.95, 0.012), { p: [s * 0.782, 0.2, 0.18] });
    p.add('plastic:0d0e10', new THREE.BoxGeometry(0.01, 0.95, 0.012), { p: [s * 0.782, 0.2, -1.05] });
    p.add('chrome', new THREE.BoxGeometry(0.02, 0.025, 0.14), { p: [s * 0.79, 0.12, -0.15] });
    p.add('paint:d9a83a', new THREE.BoxGeometry(0.012, 0.07, 1.25), { p: [s * 0.785, -0.02, -0.45] });
  }
  // Engine cowl, intakes, exhaust, mast.
  p.add(PAINT, rbox(0.86, 0.42, 1.7, 0.16), { p: [0, 1.0, -0.65] });
  for (const s of [-1, 1]) p.add('plastic:0d0e10', rbox(0.02, 0.2, 0.42, 0.05), { p: [s * 0.43, 1.02, -0.05] });
  p.add('alu', rod([0, 1.0, -1.45], [0, 1.18, -1.85], 0.1, 14));
  p.add('plastic', rod([0, 1.0, -1.85], [0, 1.24, -1.95], 0.11, 14));
  p.add('alu', rod([0, 1.2, -0.25], [0, MAIN_ROTOR_Y - 0.05, -0.25], 0.075, 12));
  // Tail boom, stabilizer with endplates and nav lights, swept fin, tail skid.
  const boom: Station[] = [
    { z: -5.3, ring: superRing(20, 0.1, 0.1, 0.1, 2, 0.62) },
    { z: -3.2, ring: superRing(20, 0.18, 0.18, 0.18, 2, 0.52) },
    { z: -1.45, ring: superRing(20, 0.28, 0.28, 0.28, 2, 0.42) },
  ];
  p.add(PAINT, loft(boom, { closed: true, capStart: true }));
  p.add(PAINT, rbox(2.0, 0.05, 0.45, 0.02), { p: [0, 0.52, -4.0] });
  for (const s of [-1, 1]) {
    p.add(PAINT, rbox(0.04, 0.34, 0.36, 0.02), { p: [s * 1.0, 0.56, -4.02] });
    p.add(s > 0 ? 'glow:ff2020' : 'glow:20ff60', new THREE.SphereGeometry(0.035, 8, 6), { p: [s * 1.03, 0.62, -3.86] });
  }
  const fin = new THREE.Shape();
  fin.moveTo(-4.95, 0.6); fin.lineTo(-5.55, 1.55); fin.lineTo(-5.82, 1.55); fin.lineTo(-5.55, 0.62);
  fin.lineTo(-5.62, 0.1); fin.lineTo(-5.45, 0.08); fin.lineTo(-5.15, 0.55); fin.closePath();
  const finGeo = new THREE.ExtrudeGeometry(fin, { depth: 0.07, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }).rotateY(-Math.PI / 2);
  p.add(PAINT, finGeo, { p: [-0.035, 0, 0] });
  p.add('glow:ffffff', new THREE.SphereGeometry(0.03, 8, 6), { p: [0, 1.56, -5.8] });
  // Skids with arched cross tubes.
  for (const s of [-1, 1]) p.add('alu', tube([[s * 0.98, -1.22, -1.35], [s * 0.98, -1.22, 0.9], [s * 0.98, -1.17, 1.45], [s * 0.98, -1.0, 1.75]], 0.045, 24, 8));
  for (const z of [-0.75, 0.75]) p.add('alu', tube([[0.98, -1.22, z], [0.88, -0.86, z], [0.5, -0.62, z], [-0.5, -0.62, z], [-0.88, -0.86, z], [-0.98, -1.22, z]], 0.04, 24, 8));
  p.add('lamp:ffffff', new THREE.CircleGeometry(0.07, 16), { p: [0, -0.615, 1.45], r: [Math.PI / 2 - 0.3, 0, 0] }); // landing light, down + forward
  const root = p.build(vmat);

  const name = label('ISLAND AIR');
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.12), name);
    m.position.set(s * 0.2, 0.5, -2.8); // flat on the boom side
    m.rotation.y = s * Math.PI / 2;
    root.add(m);
  }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), vmat('glow:ff2020'));
  beacon.position.set(0, 1.24, -1.25);
  root.add(beacon);
  const { rotor, blur } = mainRotor();
  rotor.position.set(0, MAIN_ROTOR_Y, -0.25);
  blur.position.set(0, MAIN_ROTOR_Y, -0.25);
  const tail = tailRotor();
  tail.position.set(0.12, 1.2, -5.62);
  root.add(rotor, blur, tail);
  return { root, wheels: [], spinners: [rotor, tail], parts: { rotorBlur: blur, beacon } };
}

