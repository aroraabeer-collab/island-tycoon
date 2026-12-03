// 1v1 football in the Sports Isle stadium: you vs an AI striker, each side with an auto goalkeeper.
// Simulation/AI/rules are pure (./sim.ts); this file renders them, maps input and runs the cameras.
import * as THREE from 'three';
import type { MiniGame, MiniGameCtx } from '../MiniGame';
import { FootballSim, P0, AI, K1, type PlayerInput, type SimEvent } from './sim';
import { PITCH, BALL_R } from './physics';
import { clockText } from './rules';
import { SPEED } from './agents';
import { CharacterModel } from '../../characters/CharacterModel';
import { assets } from '../../assets/AssetLoader';
import { bus } from '../../core/EventBus';
import type { Crowd, Scoreboard } from '../../world/props/stadiumParts';

const MODELS = ['char_beach', 'char_casual', 'char_business', 'char_woman'];
const RING = [0x3d8bff, 0xff4b3a, 0x9be15d, 0xffc93a];
const RESTART_TEXT: Record<string, [string, string]> = {
  kickoff: ['Kick-off — your ball', 'Kick-off — AI ball'],
  throw: ['Throw-in to you', 'Throw-in to the AI'],
  goalkick: ['Goal kick', 'Goal kick'],
  corner: ['Corner to you!', 'Corner to the AI'],
};

export class FootballGame implements MiniGame {
  readonly title = '1v1 Football';
  readonly help = 'WASD move · Shift sprint · hold Space to shoot · F slide tackle · C camera · first to 3';
  private ctx!: MiniGameCtx;
  private sim!: FootballSim;
  private root = new THREE.Group();
  private chars: CharacterModel[] = [];
  private rings: THREE.Mesh[] = [];
  private ball = new THREE.Group();
  private ballShadow!: THREE.Mesh;
  private crowd: Crowd | null = null;
  private board: Scoreboard | null = null;
  private charge = 0;
  private charging = false;
  private chase = false;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camInit = false;
  private ui!: HTMLElement;
  private status = '';
  private statusT = 0;
  private done = false;
  private skill = 0.5;
  private fov0 = 60;

  start(ctx: MiniGameCtx) {
    this.ctx = ctx;
    const venue = ctx.station.ref;
    const at = ctx.station.anchor ?? ctx.station.position;
    this.root.position.copy(venue?.position ?? at);
    this.root.rotation.y = venue?.rotation.y ?? 0;
    ctx.scene.add(this.root);
    this.crowd = (venue?.userData.crowd as Crowd) ?? null;
    this.board = (venue?.userData.scoreboard as Scoreboard) ?? null;
    ctx.player.root.visible = false;
    this.fov0 = ctx.camera.fov;
    const wins = ctx.record('football:wins') ?? 0;
    this.skill = Math.min(0.9, 0.45 + wins * 0.08);
    this.sim = new FootballSim({ skill: this.skill, goalsToWin: 3, duration: 180, autoPlayer: new URLSearchParams(location.search).has('aivsai') });

    for (let i = 0; i < 4; i++) {
      const c = new CharacterModel(MODELS[i], i >= 2 ? 1.86 : 1.8);
      this.chars.push(c);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: RING[i], transparent: true, opacity: 0.85, depthWrite: false }));
      ring.position.y = 0.05;
      this.rings.push(ring);
      this.root.add(c.root, ring);
    }
    // Drawn 1.5x real size so it reads from the broadcast camera (lifted so it still sits on the grass).
    assets.fitted('football', BALL_R * 3).then((m) => {
      m.traverse((o) => { o.castShadow = true; });
      m.position.sub(new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3())); // spin about its center
      this.ball.add(m);
    }).catch(() => {
      this.ball.add(new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 1.5, 20, 14), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })));
    });
    this.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 1.8, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    this.root.add(this.ball, this.ballShadow);

    this.ui = document.createElement('div');
    this.ui.className = 'mg-panel panel fb';
    this.ui.innerHTML = `<div class="fb-score"></div><div class="mg-status"></div><div class="fb-power"><div class="fb-fill"></div></div>`;
    ctx.ui.appendChild(this.ui);
    this.say('Kick-off! Attack the goal on the right →', 3);
    bus.emit('sfx', { name: 'whistle' });
  }

  private say(text: string, seconds = 2.2) { this.status = text; this.statusT = seconds; }

  private input(): PlayerInput {
    const inp = this.ctx.input;
    if (inp.wasPressed('KeyC')) this.chase = !this.chase;
    // Movement relative to the camera, in pitch space.
    const cam = this.ctx.camera;
    const inv = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -this.root.rotation.y, 0));
    const fwd = cam.getWorldDirection(new THREE.Vector3()).applyQuaternion(inv).setY(0).normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const ax = (inp.isDown('KeyD') || inp.isDown('ArrowRight') ? 1 : 0) - (inp.isDown('KeyA') || inp.isDown('ArrowLeft') ? 1 : 0);
    const az = (inp.isDown('KeyW') || inp.isDown('ArrowUp') ? 1 : 0) - (inp.isDown('KeyS') || inp.isDown('ArrowDown') ? 1 : 0);
    const m = right.multiplyScalar(ax).add(fwd.multiplyScalar(az));
    if (m.lengthSq() > 1) m.normalize();
    let shoot: number | null = null;
    const held = inp.isDown('Space') || inp.isDown('Mouse0');
    if (held) { this.charging = true; this.charge = Math.min(1, this.charge + this.dt / 0.85); }
    else if (this.charging) { shoot = Math.max(0.15, this.charge); this.charging = false; this.charge = 0; }
    return { mx: m.x, mz: m.z, sprint: inp.isDown('ShiftLeft') || inp.isDown('ShiftRight'), shoot, tackle: inp.wasPressed('KeyF') };
  }

  private dt = 0;

  update(dt: number) {
    this.dt = dt;
    if (this.done) { this.syncVisuals(dt); this.crowd?.update(dt); return; }
    const events = this.sim.step(dt, this.input());
    for (const e of events) this.onEvent(e);
    this.syncVisuals(dt);
    this.crowd?.update(dt);
  }

  private onEvent(e: SimEvent) {
    const c = this.chars;
    switch (e.type) {
      case 'kick':
        c[e.who].play('kickR', 0.08, 1.4);
        bus.emit('sfx', { name: 'kick', volume: 0.5 + e.power * 0.7 });
        break;
      case 'lunge': c[e.who].play('kickL', 0.06, 1.3); break;
      case 'tackle': if (e.won && e.who === P0) this.say('Won it back!'); else if (e.won) this.say('Tackled!'); break;
      case 'dive': c[e.who].play('roll', 0.05, 1.5); break;
      case 'save':
        if (e.kind === 'catch') c[e.who].play('interact', 0.1);
        this.say(e.who === K1 ? 'Saved by the AI keeper!' : 'Great save by your keeper!');
        bus.emit('sfx', { name: e.who === K1 ? 'groan' : 'cheer', volume: 0.5 });
        break;
      case 'post': this.say('Off the woodwork!'); bus.emit('sfx', { name: 'post' }); break;
      case 'goal': {
        const mine = e.scorer === 0;
        this.say(mine ? 'GOOOAL! You score!' : 'AI scores…', 3.2);
        bus.emit('sfx', { name: mine ? 'cheer' : 'groan', volume: mine ? 1 : 0.7 });
        this.crowd?.cheer(mine ? 4 : 2);
        const scorer = c[mine ? P0 : AI];
        scorer.play('wave', 0.2);
        if (mine) this.ctx.particles.confetti(this.root.localToWorld(new THREE.Vector3(PITCH.L / 2, 2, 0)), 160, 1.2);
        break;
      }
      case 'whistle': {
        bus.emit('sfx', { name: 'whistle', volume: 0.7 });
        const r = e.restart;
        if (r.kind !== 'kickoff' || this.sim.match.score[0] + this.sim.match.score[1] > 0) this.say(RESTART_TEXT[r.kind][r.side], 2);
        break;
      }
      case 'end': this.finish(); break;
    }
  }

  private syncVisuals(dt: number) {
    const s = this.sim;
    s.agents.forEach((a, i) => {
      const c = this.chars[i];
      c.root.position.set(a.x, 0.03, a.z);
      c.root.rotation.y = a.facing;
      this.rings[i].position.set(a.x, 0.05, a.z);
      const v = Math.hypot(a.vx, a.vz);
      if (!c.busy) {
        if (v > SPEED.jog * 0.9) c.play('run', 0.15, v / 6.5);
        else if (v > 0.5) c.play('walk', 0.2, Math.max(0.7, v / 1.6));
        else c.play('idle', 0.25);
      }
      c.update(dt);
    });
    const b = s.ball;
    const prev = this.ball.position.clone();
    this.ball.position.set(b.x, b.y + BALL_R * 0.5, b.z);
    // Roll the ball with its ground motion.
    const d = new THREE.Vector3().subVectors(this.ball.position, prev).setY(0);
    const len = d.length();
    if (len > 1e-4 && len < 3) this.ball.rotateOnWorldAxis(new THREE.Vector3(d.z, 0, -d.x).normalize(), len / BALL_R);
    this.ballShadow.position.set(b.x, 0.045, b.z);
    (this.ballShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.42 - b.y * 0.08);
    this.updateCamera(dt);
    this.updateUi(dt);
  }

  private updateCamera(dt: number) {
    const s = this.sim, b = s.ball, me = s.agents[P0];
    let pos: THREE.Vector3, look: THREE.Vector3;
    if (this.chase) {
      pos = new THREE.Vector3(me.x - 11, 6.5, me.z * 0.85);
      look = new THREE.Vector3(me.x + 9, 0.5, (me.z + b.z) / 2);
    } else {
      // Broadcast camera under the front of the north stand roof, tracking the ball.
      const x = THREE.MathUtils.clamp(b.x * 0.92, -PITCH.L / 2 + 6, PITCH.L / 2 - 6);
      pos = new THREE.Vector3(x * 0.85, 17, 42);
      look = new THREE.Vector3(x, 0, THREE.MathUtils.clamp(b.z * 0.55, -18, 18) - 3);
    }
    const k = this.camInit ? 1 - Math.exp(-dt * 3.2) : 1;
    this.camInit = true;
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    const cam = this.ctx.camera;
    cam.position.copy(this.root.localToWorld(this.camPos.clone()));
    cam.lookAt(this.root.localToWorld(this.camLook.clone()));
    const fov = this.chase ? 58 : 38;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); }
  }

  private updateUi(dt: number) {
    const m = this.sim.match;
    this.statusT -= dt;
    const live = m.phase === 'play' ? (this.sim.owner === P0 ? 'You have the ball — hold Space to shoot' : this.sim.owner === AI ? 'Win it back — F to slide tackle' : '') : '';
    (this.ui.querySelector('.mg-status') as HTMLElement).textContent = this.statusT > 0 ? this.status : live;
    this.ui.querySelector('.fb-score')!.innerHTML = `<span class="fb-you">YOU</span> <b>${m.score[0]}</b> – <b>${m.score[1]}</b> <span class="fb-ai">AI</span> <span class="fb-clock">${clockText(m.clock)}</span>`;
    (this.ui.querySelector('.fb-fill') as HTMLElement).style.width = `${Math.round(this.charge * 100)}%`;
    this.board?.draw(m.score, m.clock, this.statusT > 0 ? this.status.toUpperCase() : '');
  }

  private finish() {
    if (this.done) return;
    this.done = true;
    const [me, ai] = this.sim.match.score;
    const won = me > ai, draw = me === ai;
    const money = this.ctx.money;
    const scale = 1 + (money.baseIncome * money.multiplier) / 300;
    const wins = (this.ctx.record('football:wins') ?? 0) + (won ? 1 : 0);
    this.say(won ? `Full time — you win ${me}–${ai}!` : draw ? `Full time — draw ${me}–${ai}` : `Full time — lost ${me}–${ai}`, 9);
    bus.emit('sfx', { name: 'whistle' });
    if (won) { this.crowd?.cheer(5); bus.emit('sfx', { name: 'cheer' }); }
    setTimeout(() => this.ctx.finish({
      reward: Math.round((won ? 2400 : draw ? 700 : 150) * scale + me * 250 * scale),
      title: won ? `Football win ${me}–${ai}` : draw ? `Football draw ${me}–${ai}` : `Football loss ${me}–${ai}`,
      score: wins, recordKey: won ? 'football:wins' : undefined,
    }), 2600);
  }

  dispose() {
    this.ctx.scene.remove(this.root);
    this.ctx.player.root.visible = true;
    this.ui.remove();
    const cam = this.ctx.camera;
    cam.fov = this.fov0; cam.updateProjectionMatrix();
  }
}
