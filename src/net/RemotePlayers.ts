// Other players in the room: their avatar (outfit + colours), a floating name tag, smooth interpolated
// movement, and the vehicle they're driving (rendered from the same PBR vehicle models).
import * as THREE from 'three';
import { CharacterModel } from '../characters/CharacterModel';
import { OUTFIT_BY_ID, tintsFor } from '../characters/outfits';
import { VEHICLE_MODELS } from '../world/models/vehicles';
import type { VehicleKind } from '../core/EventBus';
import { Interp, type Pose } from './interp';

export interface PeerInfo { id: string; name: string; avatar: { outfit: string; colors: Record<string, string> } }
type Kind = VehicleKind;

function nameTag(text: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d')!;
  g.font = '800 34px system-ui, sans-serif';
  const w = Math.min(248, g.measureText(text).width + 28);
  g.fillStyle = 'rgba(8, 24, 36, 0.72)';
  g.beginPath(); g.roundRect((256 - w) / 2, 8, w, 48, 24); g.fill();
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  s.scale.set(2.4, 0.6, 1);
  s.renderOrder = 5;
  return s;
}

class Remote {
  readonly root = new THREE.Group();
  private model: CharacterModel | null = null;
  private tag: THREE.Sprite;
  private vehicles = new Map<string, THREE.Group>();
  private showing: string | null = null;
  readonly interp = new Interp();
  vehicle: { kind: Kind; tier: number } | null = null;

  constructor(public info: PeerInfo, scene: THREE.Scene) {
    this.tag = nameTag(info.name);
    this.root.add(this.tag);
    this.dress(info.avatar);
    scene.add(this.root);
  }

  dress(a: PeerInfo['avatar']) {
    this.info.avatar = a;
    const o = OUTFIT_BY_ID.get(a.outfit) ?? OUTFIT_BY_ID.get('beach')!;
    const m = new CharacterModel(o.model);
    m.setTints(tintsFor(o, a.colors));
    m.ready.then(() => {
      if (this.model) { this.root.remove(this.model.root); this.model.dispose(); }
      this.model = m;
      this.root.add(m.root);
    }).catch(() => {});
  }

  update(now: number, dt: number) {
    const s: Pose | null = this.interp.sample(now);
    if (!s) return;
    this.root.position.set(s.p[0], s.p[1], s.p[2]);
    const key = this.vehicle ? `${this.vehicle.kind}:${this.vehicle.tier}` : null;
    if (key !== this.showing) {
      if (this.showing) this.vehicles.get(this.showing)!.visible = false;
      if (key) {
        let v = this.vehicles.get(key);
        if (!v) {
          v = new THREE.Group();
          const make = VEHICLE_MODELS[this.vehicle!.kind][this.vehicle!.tier] as (() => { root: THREE.Object3D }) | undefined;
          if (make) v.add(make().root);
          this.vehicles.set(key, v);
          this.root.add(v);
        }
        v.visible = true;
      }
      this.showing = key;
    }
    if (this.model) this.model.root.visible = !key;
    if (key && s.q) {
      this.vehicles.get(key)!.quaternion.set(s.q[0], s.q[1], s.q[2], s.q[3]).normalize();
    } else if (this.model) {
      this.model.root.rotation.y = s.yaw;
      if (s.spd > 4.2) this.model.play('run', 0.2, Math.max(0.7, s.spd / 6));
      else if (s.spd > 0.4) this.model.play('walk', 0.2, Math.max(0.7, s.spd / 2.2));
      else this.model.play('idle', 0.25);
      this.model.update(dt);
    }
    this.tag.position.y = !key ? 2.25 : this.vehicle?.kind === 'plane' ? 6.2 : 3.2;
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.root);
    this.model?.dispose();
    (this.tag.material as THREE.SpriteMaterial).map?.dispose();
  }
}

export class RemotePlayers {
  private peers = new Map<string, Remote>();
  private clock = 0;
  constructor(private scene: THREE.Scene) {}

  get count() { return this.peers.size; }
  list() { return [...this.peers.values()].map((r) => r.info); }

  add(info: PeerInfo) {
    if (this.peers.has(info.id)) return;
    this.peers.set(info.id, new Remote(info, this.scene));
  }

  remove(id: string) {
    this.peers.get(id)?.dispose(this.scene);
    this.peers.delete(id);
  }

  clear() { for (const id of [...this.peers.keys()]) this.remove(id); }

  state(id: string, s: { p: [number, number, number]; yaw: number; spd: number; v?: { kind: Kind; tier: number; q: [number, number, number, number] } }) {
    const r = this.peers.get(id);
    if (!r) return;
    r.vehicle = s.v ? { kind: s.v.kind, tier: s.v.tier } : null;
    r.interp.push(this.clock, { p: s.p, yaw: s.yaw, spd: s.spd, q: s.v?.q });
  }

  avatar(id: string, a: PeerInfo['avatar']) { this.peers.get(id)?.dress(a); }

  update(dt: number) {
    this.clock += dt;
    for (const r of this.peers.values()) r.update(this.clock, dt);
  }
}
