// 8-ball pool vs the AI on the games-room table. Mouse aims, hold to charge, release to shoot.
// Physics/rules are pure (./physics.ts, ./rules.ts); the AI runs in a worker.
import * as THREE from 'three';
import type { MiniGame, MiniGameCtx } from '../MiniGame';
import { rack, step, strike, moving, R, TABLE, type Ball, type ShotEvents } from './physics';
import { newState, resolveShot, groupOf, type PoolState } from './rules';
import { solid } from '../../assets/Materials';

const FELT_TOP = 0.78;
const COLORS = ['#f4f1e8', '#f2c230', '#1d4fbf', '#d8322b', '#6b2fa0', '#f07a1e', '#1f8a4c', '#8a2a1c', '#151515'];

function ballTexture(id: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d')!;
  const color = COLORS[id > 8 ? id - 8 : id];
  g.fillStyle = id > 8 || id === 0 ? '#f4f1e8' : color;
  g.fillRect(0, 0, 256, 128);
  if (id > 8) { g.fillStyle = color; g.fillRect(0, 36, 256, 56); }
  if (id > 0) {
    for (const cx of [64, 192]) {
      g.fillStyle = '#f8f6ee';
      g.beginPath(); g.arc(cx, 64, 22, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#111';
      g.font = 'bold 26px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(id), cx, 65);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class PoolGame implements MiniGame {
  readonly title = '8-Ball Pool';
  readonly help = 'Move the mouse to aim · hold click / SPACE to power, release to shoot';
  private ctx!: MiniGameCtx;
  private table = new THREE.Group();
  private balls: Ball[] = rack();
  private meshes = new Map<number, THREE.Mesh>();
  private cue = new THREE.Group();
  private guide!: THREE.Line;
  private ghost!: THREE.Mesh;
  private state: PoolState = newState();
  private phase: 'aim' | 'charge' | 'rolling' | 'ai' | 'over' = 'aim';
  private angle = 0;
  private power = 0;
  private powerDir = 1;
  private ev: ShotEvents = { firstContact: null, pocketed: [], cushionsAfterContact: 0 };
  private worker: Worker | null = null;
  private ui!: HTMLElement;
  private raycaster = new THREE.Raycaster();
  private mouse = new THREE.Vector2();
  private hidden: THREE.Object3D[] = [];
  private onMove = (e: PointerEvent) => { this.mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); };

  start(ctx: MiniGameCtx) {
    this.ctx = ctx;
    const s = ctx.station;
    const anchor = s.anchor ?? s.position;
    this.table.position.copy(anchor).setY(anchor.y + FELT_TOP + R);
    this.table.rotation.y = s.facing - Math.PI;
    ctx.scene.add(this.table);
    ctx.player.root.visible = false;
    for (const b of this.balls) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 16), new THREE.MeshPhysicalMaterial({ map: ballTexture(b.id), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }));
      m.castShadow = true;
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.meshes.set(b.id, m);
      this.table.add(m);
    }
    // Cue: tapered wooden stick with a blue tip; local +x points from the cue ball back toward the player.
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.015, 1.45, 12).rotateZ(Math.PI / 2).translate(0.725 + 0.04, 0, 0), solid(0x8a5a2b, 0.4));
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0066, 0.0066, 0.012, 12).rotateZ(Math.PI / 2).translate(0.04, 0, 0), solid(0x2a6fd6, 0.6));
    this.cue.add(stick, tip);
    this.table.add(this.cue);
    this.guide = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.03, gapSize: 0.02, transparent: true, opacity: 0.8 }));
    this.ghost = new THREE.Mesh(new THREE.RingGeometry(R * 0.85, R, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
    this.table.add(this.guide, this.ghost);

    this.ui = document.createElement('div');
    this.ui.className = 'mg-panel panel pool';
    this.ui.innerHTML = `<div class="mg-status"></div><div class="pool-groups"></div><div class="mg-bar power"><div></div></div>`;
    ctx.ui.appendChild(this.ui);
    window.addEventListener('pointermove', this.onMove);
    this.status();
  }

  private status() {
    const s = this.state;
    const g = (i: 0 | 1) => s.groups[i] ?? 'open';
    (this.ui.querySelector('.mg-status') as HTMLElement).textContent = s.winner !== null ? s.message : `${s.turn === 0 ? 'Your shot' : 'AI shooting'} — ${s.message}`;
    const left = (grp: string | null) => (grp ? this.balls.filter((b) => !b.pocketed && groupOf(b.id) === grp).length : 7);
    this.ui.querySelector('.pool-groups')!.innerHTML = `You: <b>${g(0)}</b> (${left(s.groups[0])} left) · AI: <b>${g(1)}</b> (${left(s.groups[1])} left)`;
  }

  private shoot(angle: number, power: number) {
    this.ev = { firstContact: null, pocketed: [], cushionsAfterContact: 0 };
    strike(this.balls, angle, power);
    this.phase = 'rolling';
    this.cue.visible = this.guide.visible = this.ghost.visible = false;
  }

  /** Aim line from the cue ball to the first ball (ghost ball) or cushion. */
  private updateGuide(cue: Ball) {
    const dx = Math.cos(this.angle), dy = Math.sin(this.angle);
    let tHit = 3, hitBall: Ball | null = null;
    for (const b of this.balls) {
      if (b.pocketed || b.id === 0) continue;
      const px = b.x - cue.x, py = b.y - cue.y;
      const along = px * dx + py * dy;
      if (along <= 0) continue;
      const perp2 = px * px + py * py - along * along;
      if (perp2 > 4 * R * R) continue;
      const t = along - Math.sqrt(4 * R * R - perp2);
      if (t < tHit) { tHit = t; hitBall = b; }
    }
    const wx = TABLE.L / 2 - R, wy = TABLE.W / 2 - R;
    const tx = dx > 0 ? (wx - cue.x) / dx : dx < 0 ? (-wx - cue.x) / dx : Infinity;
    const ty = dy > 0 ? (wy - cue.y) / dy : dy < 0 ? (-wy - cue.y) / dy : Infinity;
    tHit = Math.min(tHit, tx, ty);
    const gx = cue.x + dx * tHit, gy = cue.y + dy * tHit;
    const pts = this.guide.geometry.attributes.position as THREE.BufferAttribute;
    pts.setXYZ(0, cue.x, 0, cue.y);
    pts.setXYZ(1, gx, 0, gy);
    if (hitBall) { const ox = hitBall.x - gx, oy = hitBall.y - gy, ol = Math.hypot(ox, oy) || 1; pts.setXYZ(2, hitBall.x + (ox / ol) * 0.25, 0, hitBall.y + (oy / ol) * 0.25); }
    else pts.setXYZ(2, gx, 0, gy);
    pts.needsUpdate = true;
    this.guide.computeLineDistances();
    this.ghost.position.set(gx, -R + 0.002, gy);
    this.ghost.visible = !!hitBall;
  }

  update(dt: number) {
    const input = this.ctx.input;
    const cueBall = this.balls[0];
    if (this.phase === 'aim' || this.phase === 'charge') {
      // Aim toward the point under the mouse on the table plane.
      this.raycaster.setFromCamera(this.mouse, this.ctx.camera);
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.table.position.y), hit)) {
        const l = this.table.worldToLocal(hit);
        if (Math.hypot(l.x - cueBall.x, l.z - cueBall.y) > 0.05) this.angle = Math.atan2(l.z - cueBall.y, l.x - cueBall.x);
      }
      if (input.isDown('KeyA', 'ArrowLeft')) this.angle -= dt * 0.4;
      if (input.isDown('KeyD', 'ArrowRight')) this.angle += dt * 0.4;
      const held = input.isDown('Space', 'Mouse0');
      if (this.phase === 'aim' && input.wasPressed('Space', 'Mouse0')) { this.phase = 'charge'; this.power = 0; this.powerDir = 1; }
      if (this.phase === 'charge') {
        this.power += this.powerDir * dt * 0.8;
        if (this.power >= 1) { this.power = 1; this.powerDir = -1; }
        if (this.power <= 0.05) { this.power = 0.05; this.powerDir = 1; }
        if (!held) this.shoot(this.angle, this.power);
      }
      this.cue.visible = this.guide.visible = true;
      this.cue.position.set(cueBall.x, 0.01, cueBall.y);
      this.cue.rotation.set(0, -this.angle + Math.PI, 0);
      this.cue.children.forEach((c) => { c.position.x = this.phase === 'charge' ? this.power * 0.25 : 0; });
      this.updateGuide(cueBall);
      (this.ui.querySelector('.power div') as HTMLElement).style.width = `${(this.phase === 'charge' ? this.power : 0) * 100}%`;
    }
    if (this.phase === 'rolling') {
      step(this.balls, dt, this.ev);
      if (!moving(this.balls)) {
        const shooter = this.state.turn;
        resolveShot(this.state, this.balls, this.ev);
        this.status();
        if (this.state.winner !== null) return this.gameOver();
        if (this.state.turn === 1) this.aiTurn();
        else this.phase = 'aim';
        void shooter;
      }
    }
    // Sync meshes: position + rolling rotation.
    for (const b of this.balls) {
      const m = this.meshes.get(b.id)!;
      m.visible = !b.pocketed;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 0) m.rotateOnWorldAxis(new THREE.Vector3(b.vy, 0, -b.vx).normalize().applyQuaternion(this.table.quaternion), (sp * dt) / R);
      m.position.set(b.x, 0, b.y);
    }
    this.updateCamera(cueBall);
  }

  private aiTurn() {
    this.phase = 'ai';
    this.cue.visible = this.guide.visible = this.ghost.visible = false;
    this.worker ??= new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<{ angle: number; power: number }>) => {
      setTimeout(() => { if (this.phase === 'ai') this.shoot(e.data.angle, e.data.power); }, 900);
    };
    this.worker.postMessage({ state: this.state, balls: this.balls, skill: 0.75 });
  }

  private updateCamera(cue: Ball) {
    const cam = this.ctx.camera;
    if (this.phase === 'aim' || this.phase === 'charge') {
      const back = new THREE.Vector3(-Math.cos(this.angle), 0, -Math.sin(this.angle));
      const local = new THREE.Vector3(cue.x, 0, cue.y).addScaledVector(back, 0.85).add(new THREE.Vector3(0, 0.42, 0));
      cam.position.lerp(this.table.localToWorld(local), 0.2);
      cam.lookAt(this.table.localToWorld(new THREE.Vector3(cue.x, 0, cue.y).addScaledVector(back, -0.7)));
    } else {
      cam.position.lerp(this.table.localToWorld(new THREE.Vector3(0, 2.1, 1.0)), 0.06);
      cam.lookAt(this.table.position);
    }
  }

  private gameOver() {
    this.phase = 'over';
    const won = this.state.winner === 0;
    if (won) this.ctx.particles.confetti(this.table.position.clone().setY(this.table.position.y + 0.4), 140);
    const m = this.ctx.money;
    const wins = (this.ctx.record('pool:wins') ?? 0) + (won ? 1 : 0);
    setTimeout(() => this.ctx.finish({
      reward: won ? 1200 * (1 + (m.baseIncome * m.multiplier) / 300) : 0,
      title: won ? '8-ball win!' : '8-ball: the AI won', score: wins, recordKey: won ? 'pool:wins' : undefined,
    }), 2500);
  }

  dispose() {
    window.removeEventListener('pointermove', this.onMove);
    this.worker?.terminate();
    this.ctx.scene.remove(this.table);
    this.hidden.forEach((o) => { o.visible = true; });
    this.ctx.player.root.visible = true;
    this.ui.remove();
  }
}
