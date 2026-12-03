// Mansion decorating kiosk (in the Lounge). Pick wall paint, flooring, lighting mood, outside wall
// colour and roof: every click previews live on the mansion. "Save design" keeps it (saved with
// the island); leaving without saving puts the old look back. Data: world/buildings/decor.ts.
import * as THREE from 'three';
import type { MiniGame, MiniGameCtx } from '../MiniGame';
import { DECOR_GROUPS, DEFAULT_DECOR, type Decor } from '../../world/buildings/decor';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export class DecorGame implements MiniGame {
  readonly title = 'Decorate the Mansion';
  readonly help = 'Pick colours and floors — changes show live · Save design to keep them';
  private ctx!: MiniGameCtx;
  private ui!: HTMLElement;
  private original!: Decor;
  private d!: Decor;
  private saved = false;
  private t = 0;
  private look = new THREE.Vector3();

  start(ctx: MiniGameCtx) {
    this.ctx = ctx;
    this.original = { ...ctx.decor.current() };
    this.d = { ...this.original };
    // Camera behind the kiosk, looking back across the lounge.
    const s = ctx.station, f = new THREE.Vector3(Math.sin(s.facing), 0, Math.cos(s.facing));
    ctx.camera.position.copy(s.position).addScaledVector(f, 1.6).setY(s.position.y + 2.5);
    this.look.copy(s.position).addScaledVector(f, -4).setY(s.position.y + 0.9);
    ctx.camera.lookAt(this.look);
    this.ui = document.createElement('div');
    this.ui.className = 'mg-panel panel decor';
    ctx.ui.appendChild(this.ui);
    this.render();
  }

  private render() {
    const groups = DECOR_GROUPS.map((g) => {
      const cur = g.options.find((o) => o.id === this.d[g.key]);
      return `<div class="dc-group"><div class="dc-head"><span>${g.label}</span><b>${cur?.label ?? ''}</b></div><div class="dc-sw">${
        g.options.map((o) => `<button class="${o.id === this.d[g.key] ? 'on' : ''}" style="background:${hex(o.color)}" data-k="${g.key}" data-v="${o.id}" title="${o.label}" aria-label="${g.label}: ${o.label}"></button>`).join('')
      }</div>${g.key === 'exterior' ? '<small class="muted">Outside walls and roof show when you step outside.</small>' : ''}</div>`;
    }).join('');
    this.ui.innerHTML = `${groups}<div class="wr-actions"><button data-default>Default look</button><button class="primary" data-save>Save design</button></div>`;
    this.ui.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((b) => b.addEventListener('click', () => {
      this.d = { ...this.d, [b.dataset.k as keyof Decor]: b.dataset.v! };
      this.ctx.decor.preview(this.d);
      this.render();
    }));
    this.ui.querySelector('[data-default]')!.addEventListener('click', () => {
      this.d = { ...DEFAULT_DECOR };
      this.ctx.decor.preview(this.d);
      this.render();
    });
    this.ui.querySelector('[data-save]')!.addEventListener('click', () => {
      this.saved = true;
      this.ctx.decor.save(this.d);
      this.ctx.finish({ reward: 0, title: 'Mansion redecorated!', detail: 'Your design is saved.' });
    });
  }

  update(dt: number) {
    // A gentle drift so the room feels alive while you choose.
    this.t += dt;
    const s = this.ctx.station, f = new THREE.Vector3(Math.sin(s.facing), 0, Math.cos(s.facing));
    const side = new THREE.Vector3(f.z, 0, -f.x).multiplyScalar(Math.sin(this.t * 0.25) * 0.8);
    this.ctx.camera.position.copy(s.position).addScaledVector(f, 1.6).add(side).setY(s.position.y + 2.5);
    this.ctx.camera.lookAt(this.look);
  }

  dispose() {
    if (!this.saved) this.ctx.decor.preview(this.original);
    this.ui.remove();
  }
}
