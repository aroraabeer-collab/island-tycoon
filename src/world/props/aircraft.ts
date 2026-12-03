// Flat-panel helpers for the light aircraft (glider sail, seaplane wing and tail). The airport's
// jet and twin-prop use real airfoils instead (vehicles/models/wingKit.ts).
import * as THREE from 'three';

/** Flat planform (in x/z) extruded to a thickness, e.g. wings and stabilisers. */
export function planform(pts: [number, number][], thick: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  pts.forEach(([x, z], i) => (i ? s.lineTo(x, z) : s.moveTo(x, z)));
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: thick * 0.4, bevelThickness: thick * 0.4, bevelSegments: 2 })
    .rotateX(Math.PI / 2).translate(0, thick / 2, 0);
}

/** Vertical fin profile (in z/y), extruded sideways. */
export function fin(pts: [number, number][], thick: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  pts.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 })
    .rotateY(-Math.PI / 2).translate(thick / 2, 0, 0);
}
