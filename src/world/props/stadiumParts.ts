// Stadium pieces with their own textures/animation: the instanced crowd, LED scoreboards, the goal
// net texture and the pitch-side advertising boards.
import * as THREE from 'three';
import { clockText } from '../../minigames/football/rules';

const SHIRTS = [0x2a6fdb, 0x2a6fdb, 0x2a6fdb, 0xd33a2c, 0xd33a2c, 0xf2f2f2, 0xf2d03a, 0x2e9e5b, 0x1b1d24, 0xe8854a, 0x7b4fd6];
const SKIN = [0xf1c7a1, 0xd9a47c, 0xb07a52, 0x7a4e32];

export interface Seat { x: number; y: number; z: number; yaw: number }

/** Seated fans (torsos + heads, two instanced meshes); `cheer()` makes them jump for a few seconds. */
export class Crowd {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[];
  private base: Seat[];
  private phase: Float32Array;
  private cheering = 0;
  private time = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);
  private one = new THREE.Vector3(1, 1, 1);
  private p = new THREE.Vector3();

  constructor(seats: Seat[]) {
    const torso = new THREE.BoxGeometry(0.44, 0.56, 0.3).translate(0, 0.28, 0);
    const head = new THREE.BoxGeometry(0.21, 0.23, 0.22).translate(0, 0.7, 0.03);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    this.meshes = [torso, head].map((g) => {
      const im = new THREE.InstancedMesh(g, mat, seats.length);
      im.castShadow = false;
      im.receiveShadow = true;
      return im;
    });
    this.group.add(...this.meshes);
    this.base = seats;
    this.phase = new Float32Array(seats.length);
    let s = 12345;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const c = new THREE.Color();
    for (let i = 0; i < seats.length; i++) {
      this.phase[i] = rnd() * Math.PI * 2;
      this.place(i, 0);
      this.meshes[0].setColorAt(i, c.set(SHIRTS[Math.floor(rnd() * SHIRTS.length)]));
      this.meshes[1].setColorAt(i, c.set(SKIN[Math.floor(rnd() * SKIN.length)]));
    }
    for (const im of this.meshes) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
  }

  private place(i: number, lift: number) {
    const st = this.base[i];
    this.q.setFromAxisAngle(this.up, st.yaw);
    this.m.compose(this.p.set(st.x, st.y + lift, st.z), this.q, this.one);
    this.meshes[0].setMatrixAt(i, this.m);
    this.meshes[1].setMatrixAt(i, this.m);
  }

  cheer(seconds = 3.5) { this.cheering = Math.max(this.cheering, seconds); }

  update(dt: number) {
    if (this.cheering <= 0) return;
    this.time += dt;
    this.cheering -= dt;
    const k = Math.max(0, Math.min(1, this.cheering / 0.6));
    for (let i = 0; i < this.base.length; i++) this.place(i, Math.max(0, Math.sin(this.time * 10 + this.phase[i])) * 0.38 * k);
    for (const im of this.meshes) im.instanceMatrix.needsUpdate = true;
  }
}

/** Canvas-textured LED screen shared by the scoreboards at both ends. */
export class Scoreboard {
  readonly material: THREE.MeshBasicMaterial;
  private canvas = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private last = '';

  constructor() {
    this.canvas.width = 1024; this.canvas.height = 400;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.material = new THREE.MeshBasicMaterial({ map: this.tex });
    this.material.color.setScalar(1.6);
    this.draw([0, 0], 180, 'SPORTS ISLE STADIUM');
  }

  draw(score: [number, number], clock: number, message = '') {
    const key = `${score}|${Math.ceil(clock)}|${message}`;
    if (key === this.last) return;
    this.last = key;
    const g = this.canvas.getContext('2d')!;
    g.fillStyle = '#05070c'; g.fillRect(0, 0, 1024, 400);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 54px system-ui, sans-serif';
    g.fillStyle = '#5aa8ff'; g.fillText('ISLAND FC', 230, 70);
    g.fillStyle = '#ff6a5a'; g.fillText('AI UNITED', 794, 70);
    g.font = '800 190px system-ui, sans-serif';
    g.fillStyle = '#ffffff'; g.fillText(`${score[0]}`, 230, 215); g.fillText(`${score[1]}`, 794, 215);
    g.font = '700 96px ui-monospace, monospace';
    g.fillStyle = '#ffd34a'; g.fillText(clockText(clock), 512, 205);
    g.font = '700 44px system-ui, sans-serif';
    g.fillStyle = '#9ef0b0'; g.fillText(message, 512, 350);
    this.tex.needsUpdate = true;
  }
}

/** Transparent knotted-grid net texture (one cell per repeat). */
export function netMaterial(): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#ffffff'; g.lineWidth = 3;
  g.strokeRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.4, transparent: false, side: THREE.DoubleSide, roughness: 0.8 });
}

const ADS: [string, string, string][] = [
  ['SUNDOWN RESORT', '#0b3d91', '#ffffff'], ['TIKI COLA', '#c8102e', '#ffe9a8'], ['CORAL AIR', '#00a3a1', '#ffffff'],
  ['MONEYBAGS BANK', '#1d7a2e', '#f8e27a'], ['SUNSET VILLAS', '#f08a24', '#2a1203'], ['REEF RADIO 101.5', '#4a2a8a', '#ffffff'],
];
/** Meters of board covered by one repeat of the ad strip (6 panels). */
export const AD_REPEAT = 24;

export function adMaterial(): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 96;
  const g = c.getContext('2d')!;
  const w = c.width / ADS.length;
  ADS.forEach(([text, bg, fg], i) => {
    g.fillStyle = bg; g.fillRect(i * w, 0, w, 96);
    g.fillStyle = fg; g.font = '800 52px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, i * w + w / 2, 50, w - 24);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(1 / AD_REPEAT, 1 / 0.9);
  tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.4 });
}
