// Animated character (Quaternius rig, CC0): loads a skinned GLB, scales it to a real height, and
// crossfades between named clips. Used for the player and NPCs.
import * as THREE from 'three';
import { assets } from '../assets/AssetLoader';

export type Anim = 'idle' | 'walk' | 'run' | 'wave' | 'interact' | 'kickL' | 'kickR' | 'roll' | 'punch';

// Clip names differ between the Quaternius packs ("Idle", "Man_Idle", "Walking"...).
const CLIP_NAMES: Record<Anim, string[]> = {
  idle: ['Idle', 'Idle_Neutral', 'Man_Idle'],
  walk: ['Walk', 'Walking', 'Man_Walk'],
  run: ['Run', 'Running', 'Man_Run'],
  wave: ['Wave', 'Man_Clapping', 'Yes'],
  interact: ['Interact', 'PickUp', 'Man_Punch'],
  kickL: ['Kick_Left'],
  kickR: ['Kick_Right', 'Punch'],
  roll: ['Roll', 'Duck'],
  punch: ['Punch_Right', 'Punch', 'Man_Punch'],
};

const ONE_SHOT: Anim[] = ['wave', 'interact', 'kickL', 'kickR', 'roll', 'punch'];

export class CharacterModel {
  readonly root = new THREE.Group();
  readonly ready: Promise<void>;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<Anim, THREE.AnimationAction>();
  private current: Anim | null = null;
  private oneShot = false;

  constructor(model: string, height = 1.78) {
    this.ready = assets.model(model).then((obj) => {
      // Quaternius rigs carry x100 armature scales: measure the *skinned* vertices after the skeleton
      // has real world matrices, otherwise the bounds (and our scale) are wildly wrong.
      obj.updateMatrixWorld(true);
      obj.traverse((o) => { const sm = o as THREE.SkinnedMesh; if (sm.isSkinnedMesh) sm.skeleton.update(); });
      const box = new THREE.Box3().setFromObject(obj, true);
      const h = box.max.y - box.min.y || 1;
      obj.scale.setScalar(height / h);
      obj.position.y = -box.min.y * (height / h);
      obj.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; (m as THREE.SkinnedMesh).frustumCulled = false; }
      });
      this.root.add(obj);
      const clips = (obj.userData.animations ?? []) as THREE.AnimationClip[];
      this.mixer = new THREE.AnimationMixer(obj);
      for (const [anim, names] of Object.entries(CLIP_NAMES) as [Anim, string[]][]) {
        const clip = clips.find((c) => names.includes(c.name.replace(/^.*\|/, '')));
        if (!clip) continue;
        const action = this.mixer.clipAction(clip);
        if (ONE_SHOT.includes(anim)) { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
        this.actions.set(anim, action);
      }
      this.mixer.addEventListener('finished', () => { this.oneShot = false; });
      this.play('idle', 0);
    });
  }

  get loaded() { return !!this.mixer; }

  /** Recolour materials by name (e.g. { Shirt: '#2a6fdb' }) on this instance only. */
  setTints(tints: Record<string, string>) {
    const apply = () => this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const next = mats.map((m) => {
        const hex = tints[m.name];
        if (!hex) return m;
        const own = (m.userData.tinted ? m : m.clone()) as THREE.MeshStandardMaterial;
        own.userData.tinted = true;
        own.color.set(hex);
        return own;
      });
      mesh.material = Array.isArray(mesh.material) ? next : next[0];
    });
    if (this.mixer) apply(); else this.ready.then(apply).catch(() => {});
  }

  /** Release this instance's cloned materials. */
  dispose() {
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (m.userData.tinted) m.dispose();
    });
    this.mixer?.stopAllAction();
  }
  get busy() { return this.oneShot; }

  /** Loop or one-shot a clip; loops ignore requests while a one-shot is still playing. */
  play(anim: Anim, fade = 0.2, timeScale = 1) {
    const next = this.actions.get(anim);
    if (!next) return;
    const isOneShot = ONE_SHOT.includes(anim);
    if (this.oneShot && !isOneShot) return;
    next.timeScale = timeScale;
    if (this.current === anim && !isOneShot) return;
    const prev = this.current ? this.actions.get(this.current) : null;
    next.reset().setEffectiveWeight(1).play();
    if (prev && prev !== next) prev.crossFadeTo(next, fade, false);
    this.current = anim;
    this.oneShot = isOneShot;
  }

  setTimeScale(s: number) { const a = this.current && this.actions.get(this.current); if (a) a.timeScale = s; }

  update(dt: number) { this.mixer?.update(dt); }
}
