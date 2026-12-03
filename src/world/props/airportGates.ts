// The terminal's airside (layout item 'gates', revealed with the terminal):
// - two nose-in gates, each with a regional airliner in a random striped livery and a jet bridge (rotunda on
//   the terminal wall, glazed telescoping corridor, cab docked at the jet's front door, wheeled leg);
// - a baggage tug with carts, traffic cones, apron floodlight masts;
// - the "ISLAND INTERNATIONAL" sign on the terminal roof.
// Gate positions come from RWY.gates (airport.ts); this prop's origin sits on the apron in front of the terminal.
import * as THREE from 'three';
import { Parts, rod, type V3 } from '../../vehicles/models/shapes';
import { vmat } from '../../vehicles/models/vmat';
import { regionalJet, REGIONAL_DOOR, REGIONAL_LEN } from '../../vehicles/models/regionalJet';
import { LAYOUT_BY_ID } from '../layout';
import { RWY } from './airport';

type Box = { center: V3; half: V3; yaw?: number };
const Y = 0.15; // apron pavement top
const FLOOR = Y + REGIONAL_DOOR[1] - 0.95; // jet-bridge floor height (≈ the airliner's door sill)

function textBoard(text: string, w: number, h: number, bg: string, fg: string): THREE.Material {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = Math.round((1024 * h) / w);
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `800 ${Math.round(c.height * 0.62)}px "Arial Narrow", Arial, sans-serif`;
  g.fillText(text, c.width / 2, c.height * 0.54, c.width * 0.94);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 });
}

/** A two-faced sign (readable from +x and -x), centred at the origin, running along z. */
function sign(text: string, len: number, h: number, bg: string, fg: string): THREE.Mesh {
  const face = textBoard(text, len, h, bg, fg), edge = vmat('plastic:202226');
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, h, len), [face, face, edge, edge, edge, edge]);
  m.castShadow = true;
  return m;
}

export function airportGates(): THREE.Group {
  const root = new THREE.Group();
  const boxes: Box[] = [];
  const me = LAYOUT_BY_ID.get('gates')!, rw = LAYOUT_BY_ID.get('runway')!, term = LAYOUT_BY_ID.get('terminal')!;
  const facade = term.x - 5.5 - me.x; // terminal airside wall (local x)
  const p = new Parts();

  RWY.gates.forEach((rz, i) => {
    const gz = rw.z + rz - me.z;
    // Regional airliner parked nose-in, each in its own randomly picked striped livery.
    const jet = regionalJet(7 + i * 31 + Math.floor(Math.random() * 1000));
    const jx = facade - 1.5 - REGIONAL_LEN.nose;
    jet.position.set(jx, Y, gz);
    jet.rotation.y = Math.PI / 2;
    root.add(jet);
    boxes.push(
      { center: [jx, Y + 1.78, gz], half: [11, 1.1, 1.05] },
      { center: [jx + 0.6, Y + 1.3, gz], half: [2.0, 0.3, REGIONAL_LEN.span] },
      { center: [jx - 8.4, Y + 4.4, gz], half: [1.8, 1.8, 0.15] },
      ...[-1, 1].map((s): Box => ({ center: [jx + 2.2, Y + 0.85, gz + s * 3.3], half: [1.5, 0.56, 0.56] })),
    );
    // Jet bridge: rotunda on the wall → telescoping corridor → cab at the front-left door.
    const door: V3 = [jx + REGIONAL_DOOR[2], Y + REGIONAL_DOOR[1], gz - REGIONAL_DOOR[0]];
    const cab: V3 = [door[0], FLOOR, door[2] - 1.45];
    const rot: V3 = [facade - 1.5, FLOOR, gz - 7.5];
    p.add('paint:d9dcdf', new THREE.CylinderGeometry(1.5, 1.5, 2.8, 24).translate(rot[0], FLOOR + 1.4, rot[2]));
    p.add('paint:9aa0a6', new THREE.CylinderGeometry(1.56, 1.56, 0.2, 24).translate(rot[0], FLOOR + 2.85, rot[2]));
    p.add('alu', new THREE.CylinderGeometry(0.35, 0.4, FLOOR, 12).translate(rot[0], FLOOR / 2, rot[2]));
    const dx = cab[0] - rot[0], dz = cab[2] - rot[2];
    const len = Math.hypot(dx, dz), yaw = Math.atan2(-dz, dx), mid: V3 = [(rot[0] + cab[0]) / 2, 0, (rot[2] + cab[2]) / 2];
    for (const [k, t0, t1, wd, ht] of [[0, 0.05, 0.55, 2.3, 2.5], [1, 0.5, 1.0, 2.1, 2.35]] as const) {
      const L = len * (t1 - t0), c = (t0 + t1) / 2 - 0.5;
      const at = { p: [mid[0] + Math.cos(yaw) * c * len, FLOOR, mid[2] - Math.sin(yaw) * c * len] as V3, r: [0, yaw, 0] as V3 };
      p.add('paint:c9ccd0', new THREE.BoxGeometry(L, ht, wd).translate(0, ht / 2, 0), at);
      p.add('tint', new THREE.BoxGeometry(L * 0.92, 0.7, wd + 0.04).translate(0, ht * 0.62, 0), at);
      if (k === 1) p.add('paint:8d939a', new THREE.BoxGeometry(0.3, ht + 0.1, wd + 0.1).translate(-L / 2, ht / 2, 0), at);
    }
    boxes.push({ center: [mid[0], FLOOR + 1.25, mid[2]], half: [len / 2, 1.25, 1.15], yaw });
    // Cab + bellows docked against the fuselage, wheeled support leg.
    p.add('paint:c9ccd0', new THREE.BoxGeometry(2.6, 2.6, 2.4).translate(cab[0], FLOOR + 1.3, cab[2]));
    p.add('tint', new THREE.BoxGeometry(2.64, 0.8, 1.6).translate(cab[0], FLOOR + 1.7, cab[2] - 0.3));
    p.add('plastic:2a2c30', new THREE.BoxGeometry(2.3, 2.4, 0.5).translate(cab[0], FLOOR + 1.25, cab[2] + 1.35));
    boxes.push({ center: [cab[0], FLOOR + 1.3, cab[2]], half: [1.3, 1.3, 1.2] });
    for (const sx of [-0.7, 0.7]) p.add('alu', rod([cab[0] + sx, 0.45, cab[2] - 2.2], [cab[0] + sx, FLOOR, cab[2] - 2.2], 0.12));
    p.add('paint:f2c230', new THREE.BoxGeometry(2.0, 0.35, 0.8).translate(cab[0], 0.45, cab[2] - 2.2));
    for (const sx of [-0.8, 0.8]) p.add('rubber', new THREE.CylinderGeometry(0.32, 0.32, 0.25, 16).rotateZ(Math.PI / 2).translate(cab[0] + sx, 0.32, cab[2] - 2.2));
    boxes.push({ center: [cab[0], 0.6, cab[2] - 2.2], half: [1.1, 0.6, 0.5] });
    // Gate number on the rotunda, cones off the nose.
    const g = sign(`GATE ${i + 1}`, 2.4, 0.7, '#123a5c', '#ffd34d');
    g.position.set(rot[0] - 1.6, FLOOR + 3.4, rot[2]);
    root.add(g);
    for (const cz of [-1.2, 1.2]) {
      p.add('paint:ff5a1f', new THREE.ConeGeometry(0.17, 0.6, 12).translate(facade - 1.9, Y + 0.3, gz + cz));
      p.add('paintW', new THREE.CylinderGeometry(0.1, 0.13, 0.1, 12).translate(facade - 1.9, Y + 0.33, gz + cz));
    }
  });

  // Baggage tug + three carts (north of gate 2), floodlight masts at both ends of the terminal.
  const tz = rw.z + RWY.gates[1] - me.z + 13, tx = facade - 4;
  p.add('paint:f2c230', new THREE.BoxGeometry(1.4, 0.9, 2.4).translate(tx, 0.75, tz));
  p.add('tint', new THREE.BoxGeometry(1.3, 0.6, 0.9).translate(tx, 1.5, tz - 0.4));
  for (let k = 0; k < 3; k++) {
    const cz = tz + 2.6 + k * 2.4;
    p.add('paint:5f6b75', new THREE.BoxGeometry(1.4, 0.12, 2.0).translate(tx, 0.55, cz));
    p.add('paint:2b6cb0', new THREE.BoxGeometry(1.2, 0.7, 1.8).translate(tx, 0.96, cz));
    for (const [sx, sz] of [[-0.6, -0.7], [0.6, -0.7], [-0.6, 0.7], [0.6, 0.7]]) p.add('rubber', new THREE.CylinderGeometry(0.2, 0.2, 0.15, 12).rotateZ(Math.PI / 2).translate(tx + sx, 0.2, cz + sz));
  }
  for (const [sx, sz] of [[-0.6, -0.8], [0.6, -0.8], [-0.6, 0.8], [0.6, 0.8]]) p.add('rubber', new THREE.CylinderGeometry(0.3, 0.3, 0.25, 14).rotateZ(Math.PI / 2).translate(tx + sx, 0.3, tz + sz));
  boxes.push({ center: [tx, 0.7, tz + 3.8], half: [0.75, 0.7, 5.2] });
  for (const mz of [rw.z + RWY.apron[0][1] - me.z + 3, rw.z + RWY.apron[0][3] - me.z - 4]) {
    p.add('alu', new THREE.CylinderGeometry(0.16, 0.24, 15, 12).translate(facade - 1.2, 7.5, mz));
    p.add('plastic:2a2c30', new THREE.BoxGeometry(0.5, 0.9, 2.2).translate(facade - 1.4, 15, mz));
    p.add('glow:ffe3a8', new THREE.BoxGeometry(0.06, 0.6, 1.9).translate(facade - 1.67, 15, mz));
    boxes.push({ center: [facade - 1.2, 7.5, mz], half: [0.24, 7.5, 0.24] });
  }
  root.add(p.build((k) => (k === 'paintW' ? vmat('paint:f4f4f0') : vmat(k))));

  // Roof sign over the terminal, readable from the apron and the landside.
  const roofSign = sign('ISLAND INTERNATIONAL', 16, 1.9, '#0e3a5c', '#ffffff');
  roofSign.position.set(term.x - me.x, 0.3 + 5.2 + 0.4 + 1.25, term.z - me.z);
  root.add(roofSign);
  for (const dz of [-6, 0, 6]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8), vmat('alu'));
    post.position.set(term.x - me.x, 0.3 + 5.2 + 0.4 + 0.3, term.z - me.z + dz);
    root.add(post);
  }
  root.userData.colliders = boxes;
  return root;
}
