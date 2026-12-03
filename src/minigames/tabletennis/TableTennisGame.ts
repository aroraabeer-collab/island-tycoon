// Table tennis vs an NPC: the mouse moves your paddle across your end of the table; touching the ball
// returns it on an arc that clears the net. Physics/rules: ./physics.ts. First to 11, win by 2.
import * as THREE from 'three';
import type { MiniGame, MiniGameCtx } from '../MiniGame';
import { TABLE, BALL_R, stepBall, aimVelocity, newRally, onHit, onEvent, newMatch, award, type BallState, type Rally, type Match, type Side } from './physics';
import { solid } from '../../assets/Materials';
import { CharacterModel } from '../../characters/CharacterModel';

const SURFACE = 0.76;
const PX = -TABLE.L / 2 - 0.25, AX = TABLE.L / 2 + 0.25;
const REACH = 0.22;

function paddle(color: number): THREE.Group {
  const g = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 24).rotateZ(Math.PI / 2), solid(color, 0.7));
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.028).translate(0, -0.11, 0), solid(0x8a5a2b, 0.5));
  g.add(blade, handle);
  g.traverse((o) => { o.castShadow = true; });
  return g;
}

export class TableTennisGame implements MiniGame {
  readonly title = 'Table Tennis';
  readonly help = 'Move the mouse to place your paddle · click to serve · first to 11';
  private ctx!: MiniGameCtx;
  private group = new THREE.Group();
  private ball: BallState = { x: 0, y: 0.3, z: 0, vx: 0, vy: 0, vz: 0 };
  private ballMesh!: THREE.Mesh;
  private shadow!: THREE.Mesh;
  private myPaddle = paddle(0xc8302b);
  private aiPaddle = paddle(0x1d1d1d);
  private opponent = new CharacterModel('char_casual');
  private mouse = new THREE.Vector2();
  private prevPaddle = new THREE.Vector3();
  private paddleVel = new THREE.Vector3();
  private rally: Rally = newRally(0);
  private match: Match = newMatch();
  private live = false;
  private pause = 0.8;
  private aiTarget = new THREE.Vector3(AX, 0.25, 0);
  private aiError = 0;
  private ui!: HTMLElement;
  private onMove = (e: PointerEvent) => { this.mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); };

  start(ctx: MiniGameCtx) {
    this.ctx = ctx;
    const s = ctx.station;
    const anchor = s.anchor ?? s.position;
    this.group.position.copy(anchor).setY(anchor.y + SURFACE);
    this.group.rotation.y = s.facing - Math.PI / 2;
    ctx.scene.add(this.group);
    ctx.player.root.visible = false;
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 12), solid(0xfff4e0, 0.4));
    this.ballMesh.castShadow = true;
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 1.4, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    this.group.add(this.ballMesh, this.shadow, this.myPaddle, this.aiPaddle, this.opponent.root);
    this.myPaddle.position.set(PX, 0.25, 0);
    this.aiPaddle.position.set(AX, 0.25, 0);
    this.opponent.root.position.set(AX + 0.45, -SURFACE, 0);
    this.opponent.root.rotation.y = -Math.PI / 2;
    this.ui = document.createElement('div');
    this.ui.className = 'mg-panel panel tt';
    this.ui.innerHTML = `<div class="mg-status"></div><div class="tt-score"></div>`;
    ctx.ui.appendChild(this.ui);
    window.addEventListener('pointermove', this.onMove);
    this.newPoint();
  }

  private say(text: string) { (this.ui.querySelector('.mg-status') as HTMLElement).textContent = text; }
  private score() { this.ui.querySelector('.tt-score')!.innerHTML = `You <b>${this.match.score[0]}</b> – <b>${this.match.score[1]}</b> AI`; }

  private newPoint() {
    this.rally = newRally(this.match.server);
    this.live = false;
    this.pause = this.match.server === 1 ? 1.2 : 0;
    this.aiError = (Math.random() - 0.5) * 0.25;
    this.say(this.match.server === 0 ? 'Your serve — click to serve' : 'AI serves…');
    this.score();
  }

  private hit(by: Side, from: THREE.Vector3, swing: THREE.Vector3) {
    const fault = onHit(this.rally, by);
    if (fault !== null) return this.point(fault, by === 0 ? 'Volley — you must let it bounce!' : 'AI volleyed — point!');
    const dir = by === 0 ? 1 : -1;
    const speed = Math.min(1, swing.length() / 6);
    let tx = dir * (0.45 + Math.random() * 0.75), tz: number;
    if (by === 0) tz = THREE.MathUtils.clamp(from.z * 0.4 + swing.z * 0.08, -0.65, 0.65);
    else {
      tz = (Math.random() - 0.5) * 1.2;
      if (Math.random() < 0.07) tx = dir * (TABLE.L / 2 + 0.3); // AI mistake: long
    }
    const v = aimVelocity(from, tx, tz, 0.78 - speed * 0.28);
    Object.assign(this.ball, { x: from.x, y: from.y, z: from.z }, v);
    this.live = true;
    if (by === 1) this.opponent.play('interact', 0.05);
  }

  private point(to: Side, why: string) {
    this.live = false;
    award(this.match, to);
    this.say(`${why} ${to === 0 ? '— your point' : '— AI point'}`);
    this.score();
    if (to === 0) this.ctx.particles.confetti(this.group.localToWorld(this.ball.x < 0 ? new THREE.Vector3(0.6, 0.3, 0) : new THREE.Vector3(-0.6, 0.3, 0)), 25, 0.3);
    if (this.match.winner !== null) return this.finish();
    setTimeout(() => this.newPoint(), 1300);
    this.pause = 99;
  }

  update(dt: number) {
    this.opponent.update(dt);
    // Player paddle follows the mouse across a vertical plane behind your end of the table.
    const target = new THREE.Vector3(PX, 0.06 + (this.mouse.y + 1) * 0.32, THREE.MathUtils.clamp(this.mouse.x * 0.95, -0.95, 0.95));
    this.prevPaddle.copy(this.myPaddle.position);
    this.myPaddle.position.lerp(target, Math.min(1, dt * 18));
    this.paddleVel.copy(this.myPaddle.position).sub(this.prevPaddle).divideScalar(Math.max(dt, 1e-3));
    this.myPaddle.rotation.set(0, 0, THREE.MathUtils.clamp(-this.paddleVel.z * 0.1, -0.6, 0.6));

    if (!this.live) {
      // Server holds the ball beside their paddle.
      const holder = this.match.server === 0 ? this.myPaddle : this.aiPaddle;
      Object.assign(this.ball, { x: holder.position.x + (this.match.server === 0 ? 0.12 : -0.12), y: holder.position.y + 0.12, z: holder.position.z, vx: 0, vy: 0, vz: 0 });
      this.pause -= dt;
      if (this.match.server === 0 && this.pause < 50 && this.ctx.input.wasPressed('Mouse0', 'Space')) this.hit(0, new THREE.Vector3(this.ball.x, this.ball.y, this.ball.z), new THREE.Vector3(3, 0, this.paddleVel.z));
      if (this.match.server === 1 && this.pause <= 0) this.hit(1, new THREE.Vector3(this.ball.x, this.ball.y, this.ball.z), new THREE.Vector3(-3, 0, 0));
    } else {
      const prevX = this.ball.x;
      for (const e of stepBall(this.ball, dt)) {
        const winner = onEvent(this.rally, e);
        if (winner !== null) {
          this.point(winner, e.type === 'net' ? 'Net!' : e.type === 'floor' ? (this.rally.bounces[(1 - (this.rally.lastHitter ?? 0)) as Side] ? 'Missed it!' : 'Out!') : 'Double bounce!');
          break;
        }
      }
      // Paddle contact: ball crossing the paddle plane within reach.
      if (this.live && prevX > PX && this.ball.x <= PX && this.ball.vx < 0) {
        const d = Math.hypot(this.ball.y - this.myPaddle.position.y, this.ball.z - this.myPaddle.position.z);
        if (d < REACH) this.hit(0, new THREE.Vector3(PX + 0.01, this.ball.y, this.ball.z), this.paddleVel.clone().setX(4));
      }
      if (this.live && prevX < AX && this.ball.x >= AX && this.ball.vx > 0) {
        const d = Math.hypot(this.ball.y - this.aiPaddle.position.y, this.ball.z - this.aiPaddle.position.z);
        if (d < REACH) this.hit(1, new THREE.Vector3(AX - 0.01, this.ball.y, this.ball.z), new THREE.Vector3(-4, 0, 0));
      }
    }
    this.moveAi(dt);
    this.ballMesh.position.set(this.ball.x, this.ball.y, this.ball.z);
    const over = Math.abs(this.ball.x) < TABLE.L / 2 && Math.abs(this.ball.z) < TABLE.W / 2;
    this.shadow.visible = over;
    this.shadow.position.set(this.ball.x, 0.002, this.ball.z);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(0.45 - this.ball.y * 0.6, 0.08, 0.45);
    // Camera behind the player's end.
    const cam = this.ctx.camera;
    // Just behind your paddle (rooms are tight: there's only ~1.3 m behind each end of the table).
    cam.position.copy(this.group.localToWorld(new THREE.Vector3(-TABLE.L / 2 - 0.95, 0.95, 0)));
    cam.lookAt(this.group.localToWorld(new THREE.Vector3(0.55, -0.12, 0)));
  }

  /** AI predicts where the ball crosses its plane and moves there (speed-limited, with an error). */
  private moveAi(dt: number) {
    if (this.live && this.ball.vx > 0) {
      const sim = { ...this.ball };
      for (let i = 0; i < 240 && sim.x < AX; i++) { if (stepBall(sim, 1 / 120).some((e) => e.type === 'floor')) break; }
      this.aiTarget.set(AX, THREE.MathUtils.clamp(sim.y, 0.05, 0.7), THREE.MathUtils.clamp(sim.z + this.aiError, -0.95, 0.95));
    } else if (!this.live) this.aiTarget.set(AX, 0.25, 0);
    const p = this.aiPaddle.position;
    const step = 2.6 * dt;
    const d = this.aiTarget.clone().sub(p);
    if (d.length() > step) d.setLength(step);
    p.add(d);
    this.opponent.root.position.z += (p.z - this.opponent.root.position.z) * Math.min(1, dt * 6);
    if (!this.opponent.busy) this.opponent.play(d.length() > 0.01 ? 'walk' : 'idle', 0.2);
  }

  private finish() {
    const won = this.match.winner === 0;
    const m = this.ctx.money;
    const wins = (this.ctx.record('tt:wins') ?? 0) + (won ? 1 : 0);
    setTimeout(() => this.ctx.finish({
      reward: won ? 900 * (1 + (m.baseIncome * m.multiplier) / 300) : 0,
      title: won ? `Table tennis win ${this.match.score[0]}–${this.match.score[1]}` : `Lost ${this.match.score[0]}–${this.match.score[1]}`,
      score: wins, recordKey: won ? 'tt:wins' : undefined,
    }), 2200);
  }

  dispose() {
    window.removeEventListener('pointermove', this.onMove);
    this.ctx.scene.remove(this.group);
    this.ctx.player.root.visible = true;
    this.ui.remove();
  }
}
