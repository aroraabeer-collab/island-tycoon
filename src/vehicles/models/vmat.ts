// Vehicle material palette (cached): clear-coated paint, gelcoat, chrome, tinted glass, vinyl, rubber,
// teak, lights. Keys are shared by all vehicle models so they compile only a handful of programs.
import * as THREE from 'three';
import { solid, pbr } from '../../assets/Materials';

const cache = new Map<string, THREE.Material>();

function make(key: string): THREE.Material {
  const [kind, arg] = key.split(':');
  const color = arg ? parseInt(arg, 16) : 0xffffff;
  switch (kind) {
    case 'paint': return solid(color, 0.3, 0.35, { clearcoat: 1, clearcoatRoughness: 0.05 });
    case 'oldpaint': return solid(color, 0.5, 0.05, { clearcoat: 0.35, clearcoatRoughness: 0.35 });
    case 'gelcoat': return solid(color, 0.18, 0, { clearcoat: 0.9, clearcoatRoughness: 0.08 });
    case 'chrome': return solid(0xf2f3f5, 0.06, 1);
    case 'alu': return solid(0xc4c8cd, 0.32, 1);
    case 'rubber': return solid(0x17181a, 0.9);
    case 'plastic': return solid(color === 0xffffff ? 0x1d1f22 : color, 0.55);
    case 'vinyl': return solid(color, 0.5);
    case 'fabric': return pbr('rough_linen', { tile: 0.5, tint: color });
    case 'teak': return pbr('wood_floor_deck', { tile: 1.1 });
    case 'mat': return pbr('rough_linen', { tile: 0.35, tint: 0x3a3c40 });
    case 'glass': return solid(0xd8ecf5, 0.03, 0, { transparent: true, opacity: 0.25, envMapIntensity: 1.6, depthWrite: false });
    case 'tint': return solid(0x24323c, 0.03, 0.2, { transparent: true, opacity: 0.62, envMapIntensity: 1.8, depthWrite: false });
    case 'lamp': { const m = solid(color, 0.2).clone(); m.emissive.setHex(color); m.emissiveIntensity = 1.4; return m; }
    case 'glow': { const m = new THREE.MeshBasicMaterial({ color }); m.color.multiplyScalar(14); return m; }
    case 'blur': return new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide });
    default: return solid(color, 0.6);
  }
}

/** Material by key, e.g. 'paint:1b3a6b', 'chrome', 'tint', 'glow:ff2020'. */
export function vmat(key: string): THREE.Material {
  let m = cache.get(key);
  if (!m) { m = make(key); cache.set(key, m); }
  return m;
}
