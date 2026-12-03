// Fishing mini-game view: charge & cast, bobber on the real waves, hook the bite, reel against line
// tension, then show the catch (real fish model). Rules live in ./rules.ts.
import * as THREE from 'three';
import type { MiniGame, MiniGameCtx } from '../MiniGame';
import { castDistance, pickSpecies, biteDelay, newReel, stepReel, catchValue, type Species, type ReelState } from './rules';
import { waveHeight } from '../../render/waves';
import { solid } from '../../assets/Materials';
import { assets } from '../../assets/AssetLoader';
import { formatMoney } from '../../economy/MoneyManager';

type Phase = 'ready' | 'charging' | 'flying' | 'waiting' | 'bite' | 'reeling' | 'result';

const HOLD = ['Space', 'Mouse0'];

export class FishingGame implements MiniGame {
  readonly title = 'Fishing';
  readonly help = 'Hold SPACE / click to charge, release to cast · SPACE when it bites · hold to reel';
  private ctx!: MiniGameCtx;
  private group = new THREE.Group();
  private rodTip = new THREE.Object3D();
  private bobber!: THREE.Group;
  private line!: THREE.Line;
  private ui!: HTMLElement;
  private phase: Phase = 'ready';
  private power = 0;
  private powerDir = 1;
  private target = new THREE.Vector3();
  private distance = 0;
  private timer = 0;
  private species: Species | null = null;
  private reel: ReelState = newReel();
  private catchModel: THREE.Object3D | null = null;
  private caught = 0;
  private dir = new THREE.Vector3();

  start(ctx: MiniGameCtx) {
    this.ctx = ctx;
    const s = ctx.station;
    this.dir.set(Math.sin(s.facing), 0, Math.cos(s.facing));
    const p = ctx.player;
    p.teleport(s.position);
    p.root.rotation.y = s.facing;
    p.model.play('idle', 0);

    // Rod: carbon blank + cork handle + reel, held out over the water.
    const rod = new THREE.Group();
    const blank = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.02, 2.4, 8).translate(0, 1.2, 0), solid(0x222428, 0.3, 0.4));
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.35, 10).translate(0, 0.1, 0), solid(0xb08a5a, 0.8));
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 14).rotateZ(Math.PI / 2).translate(0.04, 0.32, 0), solid(0xb9bec4, 0.3, 0.9));
    rod.add(blank, handle, reel);
    this.rodTip.position.set(0, 2.4, 0);
    rod.add(this.rodTip);
    rod.position.copy(s.position).add(new THREE.Vector3(0, 1.1, 0)).addScaledVector(this.dir, 0.35).add(new THREE.Vector3(this.dir.z * -0.3, 0, -this.dir.x * -0.3));
    rod.rotation.set(0, s.facing, 0, 'YXZ');
    rod.rotateX(0.85);
    this.group.add(rod);

    this.bobber = new THREE.Group();
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), solid(0xd8322b, 0.4));
    const bot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), solid(0xf4f4f4, 0.4));
    this.bobber.add(top, bot);
    this.bobber.visible = false;
    this.group.add(this.bobber);

    this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xf0f0f0, transparent: true, opacity: 0.8 }));
    this.line.frustumCulled = false;
    this.line.visible = false;
    this.group.add(this.line);
    ctx.scene.add(this.group);

    this.ui = document.createElement('div');
    this.ui.className = 'mg-panel panel fishing';
    this.ui.innerHTML = `
      <div class="mg-status"></div>
      <div class="mg-bar power"><div></div><span class="sweet"></span></div>
      <div class="mg-reel"><div class="mg-vbar tension"><div></div></div><div class="mg-vbar progress"><div></div></div></div>
      <div class="mg-card"></div>`;
    ctx.ui.appendChild(this.ui);
    this.setPhase('ready');
  }

  private $(sel: string) { return this.ui.querySelector(sel) as HTMLElement; }

  private setPhase(p: Phase) {
    this.phase = p;
    const status: Record<Phase, string> = {
      ready: 'Hold SPACE to charge your cast',
      charging: 'Release at the top for a long cast!',
      flying: 'Casting…',
      waiting: 'Waiting for a bite…',
      bite: 'BITE! Press SPACE!',
      reeling: 'Hold to reel — let go before the line snaps!',
      result: '',
    };
    this.$('.mg-status').textContent = status[p];
    this.$('.mg-bar.power').style.display = p === 'charging' ? '' : 'none';
    this.$('.mg-reel').style.display = p === 'reeling' ? '' : 'none';
    this.$('.mg-card').style.display = p === 'result' ? '' : 'none';
    this.ui.classList.toggle('alert', p === 'bite');
  }

  private updateCamera() {
    const s = this.ctx.station;
    const cam = this.ctx.camera;
    const look = this.phase === 'waiting' || this.phase === 'bite' || this.phase === 'reeling'
      ? this.bobber.position.clone().lerp(s.position, 0.45)
      : s.position.clone().addScaledVector(this.dir, 8);
    cam.position.copy(s.position).addScaledVector(this.dir, -4.2).add(new THREE.Vector3(this.dir.z * 1.4, 2.6, -this.dir.x * 1.4));
    cam.lookAt(look.setY(Math.max(look.y, 0.5)));
  }

  update(dt: number) {
    const input = this.ctx.input;
    const t = this.ctx.time();
    const held = input.isDown(...HOLD);
    const pressed = input.wasPressed(...HOLD);
    this.ctx.player.model.update(dt);
    const tip = this.rodTip.getWorldPosition(new THREE.Vector3());

    switch (this.phase) {
      case 'ready':
        if (pressed) { this.power = 0; this.powerDir = 1; this.setPhase('charging'); }
        break;
      case 'charging': {
        this.power += this.powerDir * dt * 0.9;
        if (this.power >= 1) { this.power = 1; this.powerDir = -1; }
        if (this.power <= 0) { this.power = 0; this.powerDir = 1; }
        (this.$('.mg-bar.power div')).style.width = `${this.power * 100}%`;
        if (!held) {
          this.distance = castDistance(this.power);
          this.target.copy(this.ctx.station.position).addScaledVector(this.dir, this.distance);
          this.timer = 0;
          this.bobber.visible = true;
          this.line.visible = true;
          this.ctx.player.model.play('interact', 0.1);
          this.setPhase('flying');
        }
        break;
      }
      case 'flying': {
        this.timer += dt / 0.8;
        const k = Math.min(1, this.timer);
        this.bobber.position.lerpVectors(tip, this.target, k);
        this.bobber.position.y += Math.sin(k * Math.PI) * (2 + this.distance * 0.25) - k * (tip.y - waveHeight(this.target.x, this.target.z, t));
        if (k >= 1) {
          this.timer = biteDelay(this.distance, Math.random());
          this.species = pickSpecies(this.distance, Math.random());
          this.ctx.particles.splash(this.bobber.position.clone(), 8);
          this.setPhase('waiting');
        }
        break;
      }
      case 'waiting':
      case 'bite': {
        const wy = waveHeight(this.target.x, this.target.z, t);
        this.timer -= dt;
        const dip = this.phase === 'bite' ? 0.12 + Math.sin(t * 25) * 0.06 : 0;
        this.bobber.position.set(this.target.x, wy + 0.02 - dip, this.target.z);
        if (this.phase === 'waiting' && this.timer <= 0) { this.setPhase('bite'); this.timer = 1.2; this.ctx.particles.splash(this.bobber.position.clone(), 5); }
        else if (this.phase === 'bite') {
          if (pressed) { this.reel = newReel(); this.setPhase('reeling'); }
          else if (this.timer <= 0) { this.$('.mg-status').textContent = 'It got away… cast again'; this.resetCast(1.2); }
        } else if (pressed) this.resetCast(0); // reel in early
        break;
      }
      case 'reeling': {
        this.reel = stepReel(this.reel, dt, held, this.species!.fight);
        (this.$('.tension div')).style.height = `${this.reel.tension * 100}%`;
        (this.$('.progress div')).style.height = `${this.reel.progress * 100}%`;
        this.$('.tension').classList.toggle('danger', this.reel.tension > 0.8);
        // Bobber gets pulled toward the rod as progress grows; fish thrashes.
        const pos = this.target.clone().lerp(this.ctx.station.position, this.reel.progress * 0.85);
        this.bobber.position.set(pos.x + Math.sin(t * 9) * 0.15, waveHeight(pos.x, pos.z, t) - 0.08, pos.z);
        if (this.reel.outcome === 'caught') this.landFish();
        else if (this.reel.outcome !== 'playing') {
          this.$('.mg-status').textContent = this.reel.outcome === 'snapped' ? 'SNAP! The line broke.' : 'The fish slipped away.';
          this.setPhase('ready');
          this.resetCast(1.4);
        }
        break;
      }
      case 'result':
        this.timer -= dt;
        if (this.catchModel) this.catchModel.rotation.y += dt * 1.6;
        if (this.timer <= 0 || (this.timer < 2.2 && pressed)) { this.clearCatch(); this.setPhase('ready'); }
        break;
    }
    // Fishing line follows tip -> bobber.
    if (this.line.visible) {
      const pts = this.line.geometry.attributes.position as THREE.BufferAttribute;
      pts.setXYZ(0, tip.x, tip.y, tip.z);
      pts.setXYZ(1, this.bobber.position.x, this.bobber.position.y + 0.06, this.bobber.position.z);
      pts.needsUpdate = true;
    }
    this.updateCamera();
  }

  private resetCast(delay: number) {
    this.bobber.visible = false;
    this.line.visible = false;
    setTimeout(() => { if (this.phase !== 'result') this.setPhase('ready'); }, delay * 1000);
    this.phase = 'ready';
  }

  private landFish() {
    const sp = this.species!;
    const kg = sp.kg[0] + Math.random() * (sp.kg[1] - sp.kg[0]);
    const isNew = this.ctx.collect(`fish:${sp.id}`);
    const money = this.ctx.money;
    const base = catchValue(sp, kg) * (isNew ? 2 : 1);
    const paid = this.ctx.pay(base * (1 + (money.baseIncome * money.multiplier) / 400), `${sp.name}${isNew ? ' (new!)' : ''}`);
    this.caught++;
    this.bobber.visible = false;
    this.line.visible = false;
    this.ctx.player.model.play('wave', 0.1);
    this.$('.mg-card').innerHTML = `<div class="mg-fish">${sp.name}${isNew ? ' <em>NEW!</em>' : ''}</div>
      <div>${kg < 1 ? (kg * 1000).toFixed(0) + ' g' : kg.toFixed(1) + ' kg'} · ${formatMoney(paid)}</div><small>Catches this trip: ${this.caught}</small>`;
    this.timer = 3.2;
    this.setPhase('result');
    // Show the real fish model in front of the camera.
    const cam = this.ctx.camera;
    assets.model(sp.model).then((m) => {
      if (this.phase !== 'result') return;
      const box = new THREE.Box3().setFromObject(m);
      const len = Math.max(...box.getSize(new THREE.Vector3()).toArray()) || 1;
      m.scale.setScalar(Math.min(1.6, Math.max(0.5, 0.4 + Math.log10(1 + kg) * 0.6)) / len);
      const holder = new THREE.Group();
      holder.add(m);
      holder.position.copy(cam.position).add(cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(2.2)).add(new THREE.Vector3(0, -0.15, 0));
      this.ctx.scene.add(holder);
      this.catchModel = holder;
      this.ctx.particles.confetti(holder.position.clone(), 50, 0.5);
    }).catch(() => {});
  }

  private clearCatch() {
    if (this.catchModel) this.ctx.scene.remove(this.catchModel);
    this.catchModel = null;
  }

  dispose() {
    this.clearCatch();
    this.ctx.scene.remove(this.group);
    this.ui.remove();
  }
}
