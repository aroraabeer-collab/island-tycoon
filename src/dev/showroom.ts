// Dev-only (?showroom=1): parks the PBR vehicle models on the empty Sports Isle lawn for close-up
// screenshots, e.g. ?reveal=1&quality=high&showroom=1&shot=266.5,4.6,76.4,262,3.4,75 (cart)
import * as THREE from 'three';
import type { Game } from '../core/Game';
import { golfCart } from '../vehicles/models/golfCart';
import { speedboat } from '../vehicles/models/speedboat';
import { helicopter } from '../vehicles/models/helicopter';
import { terrainHeight } from '../world/heights';

export async function showroom(game: Game) {
  const place = (o: THREE.Object3D, x: number, z: number, lift: number, yaw: number) => {
    o.position.set(x, terrainHeight(x, z) + lift, z);
    o.rotation.y = yaw;
    o.traverse((m) => { const mesh = m as THREE.Mesh; if (mesh.isMesh) mesh.castShadow = !(mesh.material as THREE.Material).transparent; });
    game.scene.add(o);
  };
  place(golfCart().root, 262, 75, 0.37, 0.7);
  const boat = speedboat();
  place(boat.root, 268, 52, 0.5, 2.3);
  boat.parts!.outboard!.rotation.y = 0.3;
  const heli = helicopter();
  place(heli.root, 252, 28, 1.25, 0.4);
  // ?showroom=2: the other six tiers in a row.
  if (new URLSearchParams(location.search).get('showroom') === '2') {
    const { buggy } = await import('../vehicles/models/cars');
    const { supercar } = await import('../vehicles/models/supercar');
    const { scooter } = await import('../vehicles/models/scooter');
    place(scooter().root, 308, 60, 0.42, 0.6);
    const { raft, yacht } = await import('../vehicles/models/boats');
    const { glider, seaplane } = await import('../vehicles/models/planes');
    place(buggy().root, 300, 60, 0.69, 0.6);
    place(supercar().root, 292, 60, 0.59, 0.6);
    place(raft().root, 284, 60, 0.3, 0.6);
    place(glider().root, 274, 60, 0.8, 0.6);
    place(seaplane().root, 260, 60, 1.1, 0.6);
    place(yacht().root, 244, 62, 0.8, 0.6);
  }
}

const key = (code: string, down: boolean) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
const frames = (n: number) => new Promise<void>((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });

/** Dev-only (?drive=cart|speedboat|heli): hop into that vehicle and drive/fly it with synthetic keys. */
export async function drive(game: Game, what: string) {
  const { vehicles, player } = game.dev;
  const map = { cart: ['car', 0], speedboat: ['boat', 1], heli: ['air', 2] } as const;
  const [kind, tier] = map[what as keyof typeof map] ?? map.cart;
  const v = vehicles.byKind(kind);
  if (v.tier !== tier) { v.tier = -1; v.setTier(tier, false); }
  v.respawn();
  await frames(30);
  player.teleport(v.position.clone().add(new THREE.Vector3(1.5, 0, 0)).setY(Math.max(v.position.y, terrainHeight(v.position.x + 1.5, v.position.z))));
  await frames(20);
  key('KeyE', true); await frames(2); key('KeyE', false);
  await frames(10);
  if (kind === 'air') { key('Space', true); await frames(240); key('Space', false); }
  key('KeyW', true);
  if (kind !== 'air') { await frames(150); key('KeyD', true); await frames(70); key('KeyD', false); }
  else { await frames(200); key('KeyD', true); await frames(40); }
  console.log(`DRIVE ${what} speed ${v.speed.toFixed(1)} y ${v.position.y.toFixed(2)}`);
}

/** Dev-only (?outfits): every wardrobe outfit in a row, slots tinted top=red, bottom=blue, accent=yellow. */
export async function outfitLineup(game: Game) {
  const { OUTFITS, tintsFor } = await import('../characters/outfits');
  const { CharacterModel } = await import('../characters/CharacterModel');
  OUTFITS.forEach((o, i) => {
    const m = new CharacterModel(o.model);
    m.setTints(tintsFor(o, { top: '#d33a2c', bottom: '#2a6fdb', accent: '#f2d03a' }));
    m.root.position.set(250 + i * 1.6, terrainHeight(250 + i * 1.6, 60), 60);
    game.scene.add(m.root);
  });
  // ?outfits=<model>: one copy per material, each with just that material magenta (find garment names).
  const probe = new URLSearchParams(location.search).get('outfits');
  if (probe) {
    const mats = ['White', 'Red_Dark', 'LightBrown', 'Skin', 'LightBlue', 'Red', 'LimeGreen', 'Gold', 'Brown', 'Grey', 'Orange', 'Hair'];
    mats.forEach((name, i) => {
      const m = new CharacterModel(probe);
      m.setTints({ [name]: '#ff00ff' });
      m.root.position.set(250 + i * 1.6, terrainHeight(250 + i * 1.6, 64), 64);
      game.scene.add(m.root);
    });
  }
}

/** Dev-only (?climb): walk up the lighthouse spiral and log where the player is every half second. */
export async function climbTest(game: Game) {
  const { player, cam } = game.dev;
  const cx = 96, cz = -70, base = terrainHeight(cx, cz);
  const start = Number(new URLSearchParams(location.search).get('climb')) || 0;
  const a0 = 0.35 + start * ((Math.PI * 2) / 20);
  player.teleport(new THREE.Vector3(cx + Math.sin(a0) * 1.2, base + 0.8 + start * 0.252, cz + Math.cos(a0) * 1.2));
  await frames(30);
  key('KeyW', true);
  const log: string[] = [];
  for (let i = 0; i < 900; i++) {
    const dx = player.position.x - cx, dz = player.position.z - cz, a = Math.atan2(dx, dz), r = Math.hypot(dx, dz);
    const k = (r - 1.2) * 0.9;
    cam.yaw = Math.atan2(-(Math.cos(a) - k * Math.sin(a)), -(-Math.sin(a) - k * Math.cos(a)));
    if (i % 30 === 0) log.push(`f${i} y${(player.position.y - base).toFixed(2)} a${a.toFixed(2)} r${r.toFixed(2)}`);
    await frames(1);
  }
  key('KeyW', false);
  console.log('CLIMB ' + log.join(' | '));
}
