// HUD widgets for meta-progression: daily playtime gift button + rewards panel, rebirth button +
// confirm dialog, and status chips (rebirth level, active income boost).
import { PLAYTIME_REWARDS, claimable, isUnlocked, nextLocked, type DailyState } from '../economy/playtime';
import { nextRebirth } from '../economy/rebirth';
import { formatMoney } from '../economy/MoneyManager';

const el = (tag: string, cls: string, parent: HTMLElement, html = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  parent.appendChild(e);
  return e;
};
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export interface MetaUiHooks {
  claim(i: number): void;
  rebirth(): void;
  /** A modal opened/closed (pause the game, free the mouse). */
  modal(open: boolean): void;
}

export class MetaUi {
  private bar: HTMLElement;
  private gift: HTMLButtonElement;
  private reb: HTMLButtonElement;
  private chips: HTMLElement;
  private modalEl: HTMLElement | null = null;
  private modalKind: 'rewards' | 'rebirth' | null = null;
  private lastGift = '';
  private lastChips = '';

  constructor(private root: HTMLElement, private hooks: MetaUiHooks) {
    this.bar = el('div', 'meta-bar', root);
    this.gift = el('button', 'meta-btn gift panel', this.bar) as HTMLButtonElement;
    this.gift.title = 'Daily playtime gifts (G)';
    this.gift.addEventListener('click', () => this.toggleRewards());
    this.reb = el('button', 'meta-btn rebirth panel', this.bar, '★ Rebirth') as HTMLButtonElement;
    this.reb.title = 'Rebirth: start over with a permanent income multiplier';
    this.reb.style.display = 'none';
    this.reb.addEventListener('click', () => this.openRebirth());
    this.chips = el('div', 'meta-chips', this.bar);
  }

  get open() { return this.modalKind !== null; }

  /** Refresh the always-visible bits (cheap; text only changes once a second). */
  update(s: DailyState, rebirths: number, eligible: boolean, boost: { mult: number; seconds: number }, rebirthMult: number) {
    const ready = claimable(s).length;
    const next = nextLocked(s);
    const gift = ready ? `🎁 <b>Claim gift!</b><i>${ready}</i>` : next ? `🎁 Next gift <b>${mmss(next.inSeconds)}</b>` : '🎁 All gifts claimed';
    if (gift !== this.lastGift) { this.gift.innerHTML = gift; this.gift.classList.toggle('ready', ready > 0); this.lastGift = gift; }
    this.reb.style.display = eligible ? '' : 'none';
    const chips = `${rebirths > 0 ? `<span class="chip star">★${rebirths} · ×${rebirthMult.toFixed(1)}</span>` : ''}${boost.seconds > 0 ? `<span class="chip boost">⚡${boost.mult}× ${mmss(boost.seconds)}</span>` : ''}`;
    if (chips !== this.lastChips) { this.chips.innerHTML = chips; this.lastChips = chips; }
    if (this.modalKind === 'rewards') this.renderRewards(s);
  }

  toggleRewards(s?: DailyState) {
    if (this.modalKind === 'rewards') return this.close();
    this.openModal('rewards');
    if (s) this.renderRewards(s);
  }

  private openModal(kind: 'rewards' | 'rebirth') {
    this.close();
    this.modalKind = kind;
    this.modalEl = el('div', 'meta-modal', this.root);
    this.modalEl.addEventListener('click', (e) => { if (e.target === this.modalEl) this.close(); });
    this.hooks.modal(true);
  }

  close(): boolean {
    if (!this.modalEl) return false;
    this.modalEl.remove();
    this.modalEl = null;
    this.modalKind = null;
    this.hooks.modal(false);
    return true;
  }

  private rewardsKey = '';
  private renderRewards(s: DailyState) {
    if (!this.modalEl) return;
    const key = `${Math.floor(s.seconds)}|${s.claimed.join(',')}`;
    if (key === this.rewardsKey && this.modalEl.childElementCount) return;
    this.rewardsKey = key;
    const rows = PLAYTIME_REWARDS.map((r, i) => {
      const done = s.claimed.includes(i), ready = isUnlocked(s, i) && !done;
      const left = Math.max(0, r.at * 60 - s.seconds);
      const p = Math.min(1, s.seconds / (r.at * 60));
      const state = done ? '<span class="ok">✓ Claimed</span>' : ready ? `<button data-claim="${i}">Claim</button>` : `<span class="wait">${mmss(left)}</span>`;
      return `<div class="gift-row ${done ? 'done' : ready ? 'ready' : ''}"><div class="gi">${r.icon}</div><div class="gt"><b>${r.label}</b><small>${r.at} min</small><div class="gbar"><div style="width:${p * 100}%"></div></div></div>${state}</div>`;
    }).join('');
    this.modalEl.innerHTML = `<div class="meta-card panel"><h2>🎁 Daily playtime gifts</h2><p class="muted">Played today: <b>${mmss(s.seconds)}</b> · gifts reset at midnight</p><div class="gift-list">${rows}</div><div class="menu-actions"><button class="primary" data-close>Close (G)</button></div></div>`;
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-claim]').forEach((b) => b.addEventListener('click', () => { this.rewardsKey = ''; this.hooks.claim(Number(b.dataset.claim)); }));
    this.modalEl.querySelector('[data-close]')!.addEventListener('click', () => this.close());
  }

  private openRebirth() {
    this.openModal('rebirth');
    this.renderRebirth();
  }

  /** Filled by Meta right before showing (current level). */
  rebirths = 0;
  private renderRebirth() {
    const n = nextRebirth(this.rebirths);
    this.modalEl!.innerHTML = `<div class="meta-card panel rebirth-card">
      <h2>★ Rebirth ${n.level}</h2>
      <p>Start your island again from the beach — but richer, forever.</p>
      <ul class="perks">
        <li>Permanent income <b>×${n.multiplier.toFixed(1)}</b> (cash drops, crates and treasure too)</li>
        <li>Start with <b>${formatMoney(n.startMoney)}</b></li>
        ${n.unlock ? `<li>Unlock the <b>${n.unlock.label}</b> in the mansion wardrobe</li>` : ''}
      </ul>
      <p class="muted">You keep: mini-game records, fish log, outfits and today's gifts. Your buildings and cash reset.</p>
      <div class="menu-actions"><button data-close>Not yet</button><button class="primary gold" data-go>Rebirth now</button></div></div>`;
    this.modalEl!.querySelector('[data-close]')!.addEventListener('click', () => this.close());
    this.modalEl!.querySelector('[data-go]')!.addEventListener('click', () => { this.close(); this.hooks.rebirth(); });
  }
}
