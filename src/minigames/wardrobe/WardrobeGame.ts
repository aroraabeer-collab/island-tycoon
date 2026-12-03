// Mansion wardrobe: try outfits (casual → professional, plus earned specials) on a turntable preview,
// recolour the clothing slots, and wear the look. Data: characters/outfits.ts. Saved via ctx.wardrobe.
import * as THREE from 'three';
import type { MiniGame, MiniGameCtx } from '../MiniGame';
import { CharacterModel } from '../../characters/CharacterModel';
import { OUTFITS, OUTFIT_BY_ID, STYLES, PALETTE, isOwned, tintsFor, resolveAvatar, type Outfit, type Slot, type Style } from '../../characters/outfits';

const SLOT_LABEL: Record<Slot, string> = { top: 'Top / dress', bottom: 'Trousers / shorts', accent: 'Accent (shoes, tie, hair)' };

export class WardrobeGame implements MiniGame {
  readonly title = 'Wardrobe';
  readonly help = 'Pick an outfit and colours · drag or A/D to turn · Wear it to keep the look';
  private ctx!: MiniGameCtx;
  private preview: CharacterModel | null = null;
  private turn = new THREE.Group();
  private outfit!: Outfit;
  private colors: Record<string, string> = {};
  private style: Style = 'Casual';
  private ui!: HTMLElement;
  private spin = 0;
  private dragging = false;
  private idle = 0;
  private lastX = 0;
  private onDown = (e: PointerEvent) => { if ((e.target as HTMLElement).closest('.wardrobe')) return; this.dragging = true; this.lastX = e.clientX; };
  private onUp = () => { this.dragging = false; };
  private onMove = (e: PointerEvent) => { if (!this.dragging) return; this.spin += (e.clientX - this.lastX) * 0.012; this.lastX = e.clientX; this.idle = 0; };

  start(ctx: MiniGameCtx) {
    this.ctx = ctx;
    const owned = ctx.wardrobe.owned();
    const cur = resolveAvatar(ctx.wardrobe.current(), owned);
    this.outfit = cur.outfit;
    this.colors = { ...cur.colors };
    this.style = this.outfit.style;
    ctx.player.root.visible = false;
    const s = ctx.station;
    this.turn.position.copy(s.position);
    ctx.scene.add(this.turn);
    // Camera in front of the model (away from the wardrobe), at chest height.
    const f = new THREE.Vector3(Math.sin(s.facing), 0, Math.cos(s.facing));
    ctx.camera.position.copy(s.position).addScaledVector(f, -2.5).setY(s.position.y + 1.25);
    ctx.camera.lookAt(s.position.x, s.position.y + 0.95, s.position.z);
    this.ui = document.createElement('div');
    this.ui.className = 'mg-panel panel wardrobe';
    ctx.ui.appendChild(this.ui);
    window.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointermove', this.onMove);
    this.showModel();
    this.render();
  }

  private showModel(wave = false) {
    if (this.preview) { this.turn.remove(this.preview.root); this.preview.dispose(); }
    const m = new CharacterModel(this.outfit.model);
    m.setTints(tintsFor(this.outfit, this.colors));
    if (wave) m.ready.then(() => m.play('wave', 0.15)).catch(() => {});
    this.preview = m;
    this.turn.add(m.root);
  }

  private render() {
    const owned = this.ctx.wardrobe.owned();
    const cards = OUTFITS.filter((o) => o.style === this.style).map((o) => {
      const have = isOwned(o, owned), on = o.id === this.outfit.id;
      return `<button class="wr-card ${on ? 'on' : ''} ${have ? '' : 'locked'}" data-o="${o.id}" ${have ? '' : 'disabled'}>
        <b>${o.label}</b><small>${have ? o.style : `🔒 ${o.unlock!.text}`}</small></button>`;
    }).join('');
    const slots = (Object.keys(this.outfit.slots) as Slot[]).map((slot) => `<div class="wr-slot"><span>${SLOT_LABEL[slot]}</span><div class="wr-sw">${
      PALETTE.map((hex) => `<button style="background:${hex}" class="${this.colors[slot] === hex ? 'on' : ''}" data-slot="${slot}" data-hex="${hex}" aria-label="${slot} ${hex}"></button>`).join('')
    }</div></div>`).join('');
    this.ui.innerHTML = `
      <div class="wr-tabs">${STYLES.map((st) => `<button class="${st === this.style ? 'on' : ''}" data-st="${st}">${st}</button>`).join('')}</div>
      <div class="wr-cards">${cards}</div>
      ${slots || `<p class="muted">${this.outfit.preset ? 'A signature look — colours are fixed.' : 'This outfit has a fixed design.'}</p>`}
      <div class="wr-actions"><button data-reset>Reset colours</button><button class="primary" data-wear>Wear it</button></div>`;
    this.ui.querySelectorAll<HTMLButtonElement>('[data-st]').forEach((b) => b.addEventListener('click', () => { this.style = b.dataset.st as Style; this.render(); }));
    this.ui.querySelectorAll<HTMLButtonElement>('[data-o]').forEach((b) => b.addEventListener('click', () => {
      const o = OUTFIT_BY_ID.get(b.dataset.o!);
      if (!o || !isOwned(o, this.ctx.wardrobe.owned()) || o.id === this.outfit.id) return;
      this.outfit = o;
      this.colors = {};
      this.showModel(true);
      this.render();
    }));
    this.ui.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((b) => b.addEventListener('click', () => {
      this.colors[b.dataset.slot!] = b.dataset.hex!;
      this.preview?.setTints(tintsFor(this.outfit, this.colors));
      this.render();
    }));
    this.ui.querySelector('[data-reset]')!.addEventListener('click', () => { this.colors = {}; this.showModel(); this.render(); });
    this.ui.querySelector('[data-wear]')!.addEventListener('click', () => {
      this.ctx.wardrobe.wear({ outfit: this.outfit.id, colors: this.colors });
      this.ctx.finish({ reward: 0, title: 'New look!', detail: this.outfit.label });
    });
  }

  update(dt: number) {
    const inp = this.ctx.input;
    const a = (inp.isDown('KeyD') || inp.isDown('ArrowRight') ? 1 : 0) - (inp.isDown('KeyA') || inp.isDown('ArrowLeft') ? 1 : 0);
    if (a) { this.spin += a * dt * 2.4; this.idle = 0; }
    this.idle += dt;
    if (this.idle > 2.5 && !this.dragging) this.spin += dt * 0.5; // slow showroom turntable
    // Face the camera (station faces the wardrobe) plus the user's spin.
    this.turn.rotation.y = this.ctx.station.facing + Math.PI + this.spin;
    if (this.preview && !this.preview.busy) this.preview.play('idle', 0.3);
    this.preview?.update(dt);
  }

  dispose() {
    window.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointermove', this.onMove);
    if (this.preview) this.preview.dispose();
    this.ctx.scene.remove(this.turn);
    this.ctx.player.root.visible = true;
    this.ui.remove();
  }
}
