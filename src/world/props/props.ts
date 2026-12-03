// PBR rebuilds of the v1 props: collector, cash dropper, solar panel, pier, dock, helipad,
// infinity pool, cliff gate, race arch, carport, palm path, concierge desk, golden statue, garden, buoy. Origin = ground center, front = +Z (same contract as the v1 models they replace).
import * as THREE from 'three';
import { MeshBucket, finish, cyl, torus, propMat } from './propKit';
import { assets } from '../../assets/AssetLoader';

type V3 = [number, number, number];
const B = () => new MeshBucket();

/** Explicit local colliders (min/max boxes) read by Island instead of the bounding box. */
function colliders<T extends THREE.Object3D>(g: T, boxes: [V3, V3][]): T {
  g.userData.colliders = boxes.map(([min, max]) => ({
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    half: [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2],
  }));
  return g;
}

/** Attach a Poly Haven model asynchronously (placeholder-free; it pops in when loaded). */
function attach(g: THREE.Object3D, id: Parameters<typeof assets.model>[0], pos: V3, rot = 0, scale = 1) {
  assets.model(id).then((m) => { m.position.set(...pos); m.rotation.y = rot; m.scale.setScalar(scale); g.add(m); }).catch(() => {});
}

export function collector(): THREE.Group {
  const b = B();
  b.box([-2.6, 0, -2.6], [2.6, 0.35, 2.6], { all: 'stone' });
  const g = finish(b, [
    cyl(1.9, 2.1, 1.9, 'metal', 0.35, 32),
    torus(1.95, 0.08, 'gold', 2.25),
    cyl(1.75, 1.75, 0.1, 'black', 2.25, 32),
    cyl(1.7, 1.7, 1.2, 'glass', 2.35, 32),
    cyl(1.25, 1.25, 0.55, 'cash', 2.35, 20),
    cyl(1.0, 1.0, 0.3, 'glowCash', 2.9, 20),
    torus(1.72, 0.05, 'gold', 3.55),
  ]);
  // Display screen on the front.
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.6), propMat('glowGreen'));
  scr.position.set(0, 1.3, 2.02);
  g.add(scr);
  return g;
}

export function cashDropper(): THREE.Group {
  const b = B();
  b.box([-1.5, 0, -1.5], [1.5, 0.3, 1.5], { all: 'concrete' });
  b.box([-1.1, 0.3, -1.1], [1.1, 2.9, 1.1], { all: 'metal' });
  b.box([-1.2, 2.9, -1.2], [1.2, 3.1, 1.2], { all: 'steel' });
  b.box([-0.5, 3.1, -0.5], [0.5, 3.9, 0.5], { all: 'metal' });
  b.box([1.1, 0.75, -0.45], [1.3, 1.35, 0.45], { all: 'black' }); // chute
  // Conveyor toward +X.
  b.box([1.2, 0.25, -0.75], [7.2, 0.55, -0.6], { all: 'steel' });
  b.box([1.2, 0.25, 0.6], [7.2, 0.55, 0.75], { all: 'steel' });
  b.box([1.2, 0.52, -0.6], [7.2, 0.58, 0.6], { all: 'rubber' });
  for (let x = 1.6; x < 7.2; x += 1.4) for (const z of [-0.67, 0.67]) b.box([x - 0.05, 0, z - 0.05], [x + 0.05, 0.3, z + 0.05], { all: 'steel' });
  const g = finish(b);
  const lamp = cyl(0.16, 0.16, 0.25, 'glowWarm', 3.9, 12);
  g.add(lamp);
  return g;
}

export function solarPanel(): THREE.Group {
  const b = B();
  b.box([-0.08, 0, -0.08], [0.08, 1.3, 0.08], { all: 'alu' });
  const g = finish(b);
  const panel = new THREE.Group();
  const pb = B();
  pb.box([-1.35, -0.04, -0.85], [1.35, 0.04, 0.85], { all: 'alu' });
  pb.box([-1.3, 0.04, -0.8], [1.3, 0.06, 0.8], { all: 'solar' });
  for (let i = -2; i <= 2; i++) pb.box([i * 0.52 - 0.01, 0.06, -0.8], [i * 0.52 + 0.01, 0.065, 0.8], { all: 'alu' });
  panel.add(finish(pb));
  panel.position.y = 1.45;
  panel.rotation.x = -0.5;
  g.add(panel);
  return g;
}

export function pier(length = 24): THREE.Group {
  const b = B();
  b.box([-1.6, 0.85, 0], [1.6, 1.05, length], { all: 'deck' });
  for (let z = 1; z < length; z += 3.5) for (const x of [-1.45, 1.45]) {
    b.box([x - 0.15, -3.5, z - 0.15], [x + 0.15, 1.0, z + 0.15], { all: 'planks' });
    b.box([x - 0.06, 1.05, z - 0.06], [x + 0.06, 2.0, z + 0.06], { all: 'planks' });
  }
  for (const x of [-1.45, 1.45]) b.box([x - 0.06, 1.9, 0], [x + 0.06, 2.0, length], { all: 'planks' });
  const g = finish(b);
  attach(g, 'Lantern_01', [1.45, 2.0, length - 1], 0, 1.5);
  return colliders(g, [[[-1.6, 0.85, 0], [1.6, 1.05, length]], [[-1.6, 1.05, 0], [-1.4, 2.0, length]], [[1.4, 1.05, 0], [1.6, 2.0, length]]]);
}

export function dock(): THREE.Group {
  const b = B();
  b.box([-5, 0.8, -4], [5, 1.05, 4], { all: 'deck' });
  for (let x = -4.5; x <= 4.5; x += 3) for (const z of [-3.5, 0, 3.5]) b.box([x - 0.18, -3.5, z - 0.18], [x + 0.18, 0.9, z + 0.18], { all: 'planks' });
  for (const z of [3.6, -3.6]) b.box([4.4, 1.05, z - 0.15], [4.75, 1.45, z + 0.15], { all: 'black' }); // bollards
  const g = finish(b);
  attach(g, 'wooden_crate_01', [-3.5, 1.05, -2.5], 0.3);
  attach(g, 'Barrel_01', [-2.3, 1.05, -2.9]);
  return colliders(g, [[[-5, 0.8, -4], [5, 1.05, 4]]]);
}

export function helipad(): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(7.2, 7.5, 0.55, 'concrete', 0, 40), cyl(6.6, 6.6, 0.04, 'asphalt', 0.55, 40), torus(5.7, 0.12, 'yellow', 0.6));
  const b = B();
  b.box([-1.6, 0.59, -2], [-0.9, 0.6, 2], { all: 'paintWhite' });
  b.box([0.9, 0.59, -2], [1.6, 0.6, 2], { all: 'paintWhite' });
  b.box([-0.9, 0.59, -0.35], [0.9, 0.6, 0.35], { all: 'paintWhite' });
  g.add(finish(b));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const l = cyl(0.1, 0.12, 0.2, 'glowGreen', 0.55, 8);
    l.position.set(Math.cos(a) * 7.0, 0, Math.sin(a) * 7.0);
    g.add(l);
  }
  return g;
}

export function infinityPool(): THREE.Group {
  const b = B();
  b.box([-7, 0, -4], [7, 0.85, 4], { py: null, all: 'stone' });
  b.box([-6.6, 0, -3.6], [6.6, 0.15, 3.6], { all: 'tiles' });
  b.box([-7, 0.85, -4], [7, 0.95, -3.6], { all: 'marble' });
  b.box([-7, 0.85, 3.6], [7, 0.95, 4], { all: 'marble' });
  b.box([-7, 0.85, -3.6], [-6.6, 0.95, 3.6], { all: 'marble' });
  b.box([6.6, 0.85, -3.6], [7, 0.95, 3.6], { all: 'marble' });
  b.box([-6.6, 0.15, -3.6], [6.6, 0.8, 3.6], { pz: 'tiles', nz: 'tiles', px: 'tiles', nx: 'tiles', py: 'water', ny: null });
  // Deck with loungers.
  b.box([-7, 0, 4], [7, 0.3, 7], { all: 'deck' });
  for (let i = 0; i < 4; i++) {
    const x = -4.5 + i * 3;
    b.box([x - 0.35, 0.3, 4.6], [x + 0.35, 0.62, 6.4], { all: 'white' });
    b.box([x - 0.35, 0.62, 5.9], [x + 0.35, 1.05, 6.4], { all: 'white' });
  }
  return colliders(finish(b), [
    [[-7, 0, -4], [7, 0.95, -3.6]], [[-7, 0, 3.6], [7, 0.95, 4]], [[-7, 0, -3.6], [-6.6, 0.95, 3.6]], [[6.6, 0, -3.6], [7, 0.95, 3.6]],
    [[-6.6, 0, -3.6], [6.6, 0.15, 3.6]], [[-7, 0, 4], [7, 0.3, 7]],
  ]);
}

export function cliffGate(): THREE.Group {
  const b = B();
  for (const x of [-4.6, 4.6]) {
    b.box([x - 0.6, 0, -0.6], [x + 0.6, 5, 0.6], { all: 'stucco' });
    b.box([x - 0.7, 5, -0.7], [x + 0.7, 5.25, 0.7], { all: 'marble' });
  }
  b.box([-5.3, 5.25, -0.4], [5.3, 6.0, 0.4], { all: 'stucco' });
  b.box([-2.4, 5.35, 0.42], [2.4, 5.9, 0.46], { all: 'gold' });
  const g = finish(b);
  attach(g, 'planter_pot_clay', [-4.6, 5.25, 0], 0, 3);
  attach(g, 'planter_pot_clay', [4.6, 5.25, 0], 0, 3);
  return g;
}

export function raceArch(): THREE.Group {
  const b = B();
  for (const x of [-5.8, 5.8]) b.box([x - 0.4, 0, -0.4], [x + 0.4, 6.4, 0.4], { all: 'black' });
  for (let i = 0; i < 12; i++) b.box([-5.4 + i * 0.98 - 0.49, 6.0, -0.25], [-5.4 + i * 0.98 + 0.49, 7.1, 0.25], { all: i % 2 ? 'paintWhite' : 'black' });
  b.box([-5.8, 5.6, -0.2], [5.8, 5.85, 0.2], { all: 'glowRed' });
  return finish(b);
}

export function carport(): THREE.Group {
  const b = B();
  b.box([-2.6, 0, -3.1], [2.6, 0.08, 3.1], { all: 'concrete' });
  for (const x of [-2.3, 2.3]) for (const z of [-2.8, 2.8]) b.box([x - 0.08, 0, z - 0.08], [x + 0.08, 2.8, z + 0.08], { all: 'alu' });
  b.box([-2.8, 2.8, -3.3], [2.8, 2.95, 3.3], { all: 'alu' });
  return finish(b);
}

export function palmPath(): THREE.Group {
  const b = B();
  for (let i = 0; i < 8; i++) {
    const z = -10 + i * 2.6, x = Math.sin(i * 0.7) * 0.6;
    b.box([x - 0.75, 0, z - 0.75], [x + 0.75, 0.08, z + 0.75], { all: 'sandstone' });
  }
  const g = finish(b);
  for (let i = 0; i < 3; i++) attach(g, 'street_lamp_01', [i % 2 ? 2.2 : -2.2, 0, -8 + i * 7], i % 2 ? -Math.PI / 2 : Math.PI / 2);
  return g;
}

export function concierge(): THREE.Group {
  const b = B();
  b.box([-1.6, 0, -0.7], [1.6, 1.1, 0.7], { all: 'marble' });
  b.box([-1.7, 1.1, -0.8], [1.7, 1.18, 0.8], { all: 'gold' });
  const g = finish(b);
  attach(g, 'ceramic_vase_01', [-1.1, 1.18, 0]);
  const bell = cyl(0.05, 0.22, 0.2, 'gold', 1.18, 16);
  g.add(bell);
  return g;
}

export function goldenStatue(): THREE.Group {
  const b = B();
  b.box([-3, 0, -3], [3, 1.2, 3], { all: 'marble' });
  b.box([-2.2, 1.2, -2.2], [2.2, 3.4, 2.2], { all: 'stone' });
  const g = finish(b);
  attach(g, 'bronze_whale_statue', [0, 3.4, 0], 0.6, 3.2);
  g.add(torus(2.6, 0.12, 'gold', 3.45));
  return g;
}

export function garden(): THREE.Group {
  const b = B();
  b.box([-5, 0, -5], [5, 0.12, 5], { all: 'sandstone' });
  const g = finish(b, [cyl(1.4, 1.6, 0.7, 'stone', 0.12, 24), cyl(1.15, 1.15, 0.05, 'water', 0.75, 24), cyl(0.2, 0.3, 1.4, 'stone', 0.12, 12)]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    attach(g, i % 2 ? 'potted_plant_01' : 'planter_pot_clay', [Math.cos(a) * 3.8, 0.12, Math.sin(a) * 3.8], a, i % 2 ? 1 : 2.5);
  }
  return g;
}

export function buoy(): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(0.45, 0.65, 1.0, 'red', -0.3, 16), cyl(0.08, 0.08, 1.1, 'white', 0.7, 8), cyl(0.18, 0.18, 0.25, 'glowWarm', 1.8, 10));
  return g;
}
