// Tiki-bar bartending: NPC customers queue on stools with orders; build the drink from ingredients
// (keys 1-0 or buttons), shake into the sweet spot, serve. Rules in ./rules.ts.
import * as THREE from 'three';
import type { MiniGame, MiniGameCtx } from '../MiniGame';
import { INGREDIENTS, RECIPES, ROUND_SECONDS, MAX_WAITING, arrivalInterval, patience, pickRecipe, scoreDrink, shakeQuality, type Recipe } from './rules';
import { CharacterModel } from '../../characters/CharacterModel';
import { glass as glassMat, solid } from '../../assets/Materials';
import { formatMoney } from '../../economy/MoneyManager';

const MODELS = ['char_casual', 'char_business', 'char_woman'];
const KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'];

interface Customer {
  model: CharacterModel;
  recipe: Recipe;
  seat: number;
  state: 'arriving' | 'waiting' | 'leaving';
  patience: number;
  maxPatience: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  bubble: HTMLElement;
}

export class BartendingGame implements MiniGame {
  readonly title = 'Tiki Bar';
  readonly help = 'Keys 1-0 add ingredients · hold S to shake · ENTER serve · BACKSPACE dump';
  private ctx!: MiniGameCtx;
  private group = new THREE.Group();
  private customers: Customer[] = [];
  private seats: THREE.Vector3[] = [];
  private fwd = new THREE.Vector3();
  private right = new THREE.Vector3();
  private elapsed = 0;
  private spawnIn = 1.5;
  private glass: string[] = [];
  private meter = 0;
  private shaking = false;
  private earned = 0;
  private served = 0;
  private stars = 0;
  private ui!: HTMLElement;
  private liquid = new THREE.Group();
  private over = false;
  private v = new THREE.Vector3();

  start(ctx: MiniGameCtx) {
    this.ctx = ctx;
    const s = ctx.station;
    const anchor = s.anchor ?? s.position.clone();
    this.fwd.set(Math.sin(s.facing), 0, Math.cos(s.facing));
    this.right.set(Math.cos(s.facing), 0, -Math.sin(s.facing));
    for (const off of [-1.9, -0.63, 0.63, 1.9]) this.seats.push(anchor.clone().addScaledVector(this.fwd, 1.0).addScaledVector(this.right, off));
    ctx.player.teleport(s.position);
    ctx.player.root.rotation.y = s.facing;
    ctx.player.model.play('idle', 0);
    ctx.player.root.visible = false; // first-person behind the bar

    // The glass on the counter, filled with colored layers as ingredients go in.
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.2, 18, 1, true).translate(0, 0.1, 0), glassMat());
    this.group.add(cup, this.liquid);
    this.group.position.copy(anchor).add(new THREE.Vector3(0, 0.93, 0)).addScaledVector(this.fwd, -0.15);
    ctx.scene.add(this.group);

    this.ui = document.createElement('div');
    this.ui.className = 'mg-panel panel bar';
    this.ui.innerHTML = `
      <div class="bar-top"><span class="bar-time"></span><span class="bar-earn"></span></div>
      <div class="bar-glass"></div>
      <div class="bar-ings">${INGREDIENTS.map((g, i) => `<button data-i="${g.id}"><i style="background:${g.color}"></i>${(i + 1) % 10} ${g.name}</button>`).join('')}</div>
      <div class="mg-bar shake"><div></div><span class="sweet" style="left:60%;width:25%"></span></div>
      <div class="bar-actions"><button class="shakebtn">Shake (S)</button><button class="serve">Serve (Enter)</button><button class="dump">Dump</button></div>
      <div class="bar-book"></div>`;
    ctx.ui.appendChild(this.ui);
    this.ui.querySelectorAll<HTMLButtonElement>('.bar-ings button').forEach((b) => b.addEventListener('click', () => this.add(b.dataset.i!)));
    const sb = this.ui.querySelector<HTMLButtonElement>('.shakebtn')!;
    sb.addEventListener('pointerdown', () => { this.shaking = true; });
    window.addEventListener('pointerup', this.stopShake);
    this.ui.querySelector('.serve')!.addEventListener('click', () => this.serve());
    this.ui.querySelector('.dump')!.addEventListener('click', () => this.dump());
    this.renderGlass();
  }

  private stopShake = () => { this.shaking = false; };

  private add(id: string) {
    if (this.over || this.glass.length >= 6) return;
    this.glass.push(id);
    this.meter = 0;
    this.renderGlass();
  }

  private dump() { this.glass = []; this.meter = 0; this.renderGlass(); }

  private renderGlass() {
    this.ui.querySelector('.bar-glass')!.innerHTML = this.glass.length
      ? this.glass.map((id) => { const g = INGREDIENTS.find((x) => x.id === id)!; return `<span style="background:${g.color}">${g.name}</span>`; }).join('')
      : '<em>Empty glass — add ingredients</em>';
    this.liquid.clear();
    this.glass.forEach((id, i) => {
      const g = INGREDIENTS.find((x) => x.id === id)!;
      const layer = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.063, 0.028, 16), solid(new THREE.Color(g.color).getHex(), 0.2));
      layer.position.y = 0.02 + i * 0.03;
      this.liquid.add(layer);
    });
    // Recipe book: everything that can currently be ordered.
    const maxDiff = this.elapsed / ROUND_SECONDS < 0.25 ? 1 : this.elapsed / ROUND_SECONDS < 0.6 ? 2 : 3;
    this.ui.querySelector('.bar-book')!.innerHTML = RECIPES.filter((r) => r.difficulty <= maxDiff)
      .map((r) => `<div><b>${r.name}</b> ${r.steps.map((s) => INGREDIENTS.find((x) => x.id === s)!.name).join(' → ')}</div>`).join('');
  }

  private spawn() {
    const free = [0, 1, 2, 3].filter((i) => !this.customers.some((c) => c.seat === i && c.state !== 'leaving'));
    if (!free.length || this.customers.filter((c) => c.state !== 'leaving').length >= MAX_WAITING) return;
    const seat = free[Math.floor(Math.random() * free.length)];
    const model = new CharacterModel(MODELS[Math.floor(Math.random() * MODELS.length)]);
    const to = this.seats[seat].clone();
    const from = to.clone().addScaledVector(this.fwd, 7).addScaledVector(this.right, (Math.random() - 0.5) * 6);
    model.root.position.copy(from);
    this.ctx.scene.add(model.root);
    const p = patience(this.elapsed);
    const bubble = document.createElement('div');
    bubble.className = 'bar-bubble';
    this.ctx.ui.appendChild(bubble);
    const recipe = pickRecipe(this.elapsed / ROUND_SECONDS, Math.random());
    bubble.innerHTML = `<b>${recipe.name}</b><i><u></u></i>`;
    this.customers.push({ model, recipe, seat, state: 'arriving', patience: p, maxPatience: p, from, to, t: 0, bubble });
    this.renderGlass();
  }

  private leave(c: Customer, happy: boolean) {
    c.state = 'leaving';
    c.t = 0;
    c.from = c.model.root.position.clone();
    c.to = c.from.clone().addScaledVector(this.fwd, 8).addScaledVector(this.right, (Math.random() - 0.5) * 8);
    c.bubble.classList.add(happy ? 'happy' : 'angry');
    c.bubble.innerHTML = happy ? '<b>Thanks! ★</b>' : '<b>Ugh…</b>';
    if (happy) c.model.play('wave', 0.1);
  }

  private serve() {
    if (this.over || !this.glass.length) return;
    const waiting = this.customers.filter((c) => c.state === 'waiting');
    if (!waiting.length) return;
    // Serve whoever ordered this drink (least patience first); otherwise the longest-waiting guest gets it.
    const sorted = [...waiting].sort((a, b) => a.patience - b.patience);
    const target = sorted.find((c) => scoreDrink(c.recipe, this.glass, this.meter, 1).correct) ?? sorted[0];
    const s = scoreDrink(target.recipe, this.glass, this.meter, target.patience / target.maxPatience);
    this.ctx.player.model.play('interact', 0.1);
    if (s.correct) {
      const m = this.ctx.money;
      const paid = this.ctx.pay((s.payment + s.tip) * (1 + (m.baseIncome * m.multiplier) / 600), `${target.recipe.name} ${'★'.repeat(s.stars)}`, target.model.root.position.clone().setY(target.model.root.position.y + 2.2));
      this.earned += paid;
      this.served++;
      this.stars += s.stars;
      this.ctx.particles.coins(target.model.root.position.clone().setY(target.model.root.position.y + 1.6), 14);
    }
    this.leave(target, s.correct);
    this.dump();
  }

  update(dt: number) {
    const input = this.ctx.input;
    this.ctx.player.model.update(dt);
    if (!this.over) {
      this.elapsed += dt;
      INGREDIENTS.forEach((g, i) => { if (input.wasPressed(KEYS[i])) this.add(g.id); });
      if (input.wasPressed('Enter', 'NumpadEnter')) this.serve();
      if (input.wasPressed('Backspace')) this.dump();
      const shakingNow = this.shaking || input.isDown('KeyS');
      if (shakingNow && this.glass.length) {
        this.meter = Math.min(1.05, this.meter + dt / 1.6);
        this.liquid.position.x = Math.sin(this.elapsed * 40) * 0.01;
      }
      (this.ui.querySelector('.shake div') as HTMLElement).style.width = `${Math.min(1, this.meter) * 100}%`;
      this.ui.querySelector('.shake')!.className = `mg-bar shake ${shakeQuality(this.meter)}`;
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) { this.spawn(); this.spawnIn = arrivalInterval(this.elapsed); }
      const left = Math.max(0, ROUND_SECONDS - this.elapsed);
      this.ui.querySelector('.bar-time')!.textContent = `⏱ ${Math.ceil(left)}s`;
      this.ui.querySelector('.bar-earn')!.textContent = `${this.served} served · ${formatMoney(this.earned)}`;
      if (left <= 0) this.endShift();
    }
    for (const c of [...this.customers]) {
      c.model.update(dt);
      if (c.state === 'arriving' || c.state === 'leaving') {
        const dist = c.from.distanceTo(c.to);
        c.t = Math.min(1, c.t + (dt * 1.5) / Math.max(0.1, dist));
        c.model.root.position.lerpVectors(c.from, c.to, c.t);
        this.v.copy(c.to).sub(c.from);
        c.model.root.rotation.y = Math.atan2(this.v.x, this.v.z);
        if (!c.model.busy) c.model.play('walk', 0.2);
        if (c.t >= 1) {
          if (c.state === 'leaving') { this.ctx.scene.remove(c.model.root); c.bubble.remove(); this.customers.splice(this.customers.indexOf(c), 1); continue; }
          c.state = 'waiting';
          c.model.root.rotation.y = this.ctx.station.facing + Math.PI;
          c.model.play('idle', 0.3);
        }
      } else if (!this.over) {
        c.patience -= dt;
        (c.bubble.querySelector('u') as HTMLElement).style.width = `${(c.patience / c.maxPatience) * 100}%`;
        if (c.patience <= 0) this.leave(c, false);
      }
      // Order bubble above the head.
      this.v.copy(c.model.root.position).setY(c.model.root.position.y + 2.15).project(this.ctx.camera);
      c.bubble.style.left = `${(this.v.x * 0.5 + 0.5) * window.innerWidth}px`;
      c.bubble.style.top = `${(-this.v.y * 0.5 + 0.5) * window.innerHeight}px`;
      c.bubble.style.display = this.v.z < 1 ? '' : 'none';
    }
    const s = this.ctx.station;
    const cam = this.ctx.camera;
    // First person from behind the counter: glass in the foreground, customers on the stools beyond.
    cam.position.copy(s.position).addScaledVector(this.fwd, -0.35).addScaledVector(this.right, 0.35).add(new THREE.Vector3(0, 1.75, 0));
    cam.lookAt(this.v.copy(s.position).addScaledVector(this.fwd, 2.4).addScaledVector(this.right, 0.35).add(new THREE.Vector3(0, 0.95, 0)));
  }

  private endShift() {
    this.over = true;
    this.customers.filter((c) => c.state === 'waiting').forEach((c) => this.leave(c, false));
    setTimeout(() => this.ctx.finish({
      reward: 0, title: `Shift over: ${this.served} drinks served`, detail: `${this.stars}★ · ${formatMoney(this.earned)} earned`,
      score: Math.round(this.earned), recordKey: 'bar:best',
    }), 1500);
  }

  dispose() {
    this.ctx.player.root.visible = true;
    window.removeEventListener('pointerup', this.stopShake);
    for (const c of this.customers) { this.ctx.scene.remove(c.model.root); c.bubble.remove(); }
    this.ctx.scene.remove(this.group);
    this.ui.remove();
  }
}
