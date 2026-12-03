// Meta-progression glue: daily playtime gifts, rebirth (prestige) and timed income boosts. Rules are
// pure (economy/playtime.ts, economy/rebirth.ts); this owns the state, payouts, saving and the HUD bits.
import { bus } from './EventBus';
import type { MoneyManager } from '../economy/MoneyManager';
import { formatMoney } from '../economy/MoneyManager';
import type { SaveData } from '../save/SaveSystem';
import { dayKey, rollDay, tickDaily, claimable, claimReward, newDaily, PLAYTIME_REWARDS, type DailyState } from '../economy/playtime';
import { canRebirth, nextRebirth, rebirthMultiplier, rebirthCosmetics } from '../economy/rebirth';
import { MetaUi } from '../ui/MetaUi';
import { resolveAvatar, tintsFor } from '../characters/outfits';
import { DEFAULT_DECOR, type Decor } from '../world/buildings/decor';

export interface MetaHooks {
  purchased(): ReadonlySet<string>;
  /** Pause gameplay while a meta panel is open. */
  modal(open: boolean): void;
  /** Write a fresh save for rebirth level `level` and restart. */
  rebirth(level: number, startMoney: number, outfits: string[]): void;
  persist(): void;
  confetti(): void;
  /** Put the player in an outfit model with material tints. */
  dress(model: string, tints: Record<string, string>): void;
  /** Paint the mansion with a decor choice. */
  decorate(d: Decor): void;
}

export class Meta {
  rebirths = 0;
  daily: DailyState = newDaily(dayKey());
  avatar: SaveData['avatar'] = { outfit: 'beach', colors: {} };
  outfits: string[] = [];
  decor: Decor = { ...DEFAULT_DECOR };
  private ui: MetaUi | null = null;
  private announced = new Set<number>();
  private dayCheck = 0;
  private uiTick = 0;

  constructor(private money: MoneyManager, private hooks: MetaHooks) {}

  load(data: SaveData | null) {
    if (data) {
      this.rebirths = data.rebirths;
      this.daily = rollDay(data.daily, dayKey());
      this.avatar = data.avatar;
      this.outfits = data.outfits;
      this.decor = data.decor;
    }
    this.hooks.decorate(this.decor);
    this.outfits = [...new Set([...this.outfits, ...rebirthCosmetics(this.rebirths)])];
    this.money.rebirthMultiplier = rebirthMultiplier(this.rebirths);
    this.dress();
    // Gifts that were already waiting when the game loaded don't need a fresh toast.
    claimable(this.daily).forEach((i) => this.announced.add(i));
  }

  saveData(): Pick<SaveData, 'rebirths' | 'daily' | 'avatar' | 'outfits' | 'decor'> {
    return { rebirths: this.rebirths, daily: this.daily, avatar: this.avatar, outfits: this.outfits, decor: this.decor };
  }

  /** Save a new mansion design (from the decorating kiosk) and paint it. */
  setDecor(d: Decor) {
    this.decor = { ...d };
    this.hooks.decorate(this.decor);
    this.hooks.persist();
  }

  mount(root: HTMLElement) {
    this.ui = new MetaUi(root, {
      claim: (i) => this.claim(i),
      rebirth: () => this.doRebirth(),
      modal: (open) => this.hooks.modal(open),
    });
    this.ui.rebirths = this.rebirths;
    // Celebrate a rebirth that just happened (the page reloaded into the fresh island).
    const just = Number(sessionStorage.getItem('island-tycoon-rebirth') ?? 0);
    if (just > 0) {
      sessionStorage.removeItem('island-tycoon-rebirth');
      setTimeout(() => {
        bus.emit('toast', { text: `★ REBIRTH ${just}! Income is now ×${rebirthMultiplier(just).toFixed(1)} forever`, kind: 'win' });
        bus.emit('win', {});
        this.hooks.confetti();
      }, 900);
    }
  }

  /** Esc: close an open panel. Returns true if it did. */
  closeModal() { return this.ui?.close() ?? false; }
  toggleRewards() { this.ui?.toggleRewards(this.daily); }

  /** `playing` = time counts toward today's gifts (not while paused in menus). */
  update(dt: number, playing: boolean) {
    if (playing) tickDaily(this.daily, dt);
    this.dayCheck -= dt;
    if (this.dayCheck <= 0) {
      this.dayCheck = 30;
      const today = dayKey();
      if (today !== this.daily.day) { this.daily = rollDay(this.daily, today); this.announced.clear(); }
    }
    for (const i of claimable(this.daily)) {
      if (this.announced.has(i)) continue;
      this.announced.add(i);
      bus.emit('toast', { text: `🎁 Gift ready: ${PLAYTIME_REWARDS[i].label} — press G`, kind: 'unlock' });
    }
    this.uiTick -= dt;
    if (this.ui && (this.uiTick <= 0 || this.ui.open)) {
      this.uiTick = 0.25;
      this.ui.update(this.daily, this.rebirths, canRebirth(this.hooks.purchased(), this.rebirths),
        { mult: this.money.boostMult, seconds: this.money.boostSeconds }, this.money.rebirthMultiplier);
    }
  }

  /** Change outfit (from the wardrobe) and save. */
  wear(a: SaveData['avatar']) {
    this.avatar = { outfit: a.outfit, colors: { ...a.colors } };
    this.dress();
    this.hooks.persist();
  }

  private dress() {
    const r = resolveAvatar(this.avatar, this.outfits);
    if (r.outfit.id === 'beach' && !Object.keys(r.colors).length) return; // the default model is already on
    this.hooks.dress(r.outfit.model, tintsFor(r.outfit, r.colors));
  }

  claim(i: number) {
    const p = claimReward(this.daily, i, this.money.incomePerSec / Math.max(1, this.money.boostMult));
    if (!p) return;
    if (p.kind === 'cash') {
      this.money.money += p.amount;
      this.money.totalEarned += p.amount;
      bus.emit('cashCollected', { amount: p.amount, x: 0, y: 0, z: 0, source: 'gift' });
      bus.emit('toast', { text: `${PLAYTIME_REWARDS[i].label} +${formatMoney(p.amount)}`, kind: 'money' });
    } else {
      this.money.addBoost(p.mult, p.seconds);
      bus.emit('toast', { text: `⚡ ${p.mult}× income for ${Math.round(p.seconds / 60)} minutes!`, kind: 'unlock' });
    }
    const unlock = PLAYTIME_REWARDS[i].unlock;
    if (unlock && !this.outfits.includes(unlock)) {
      this.outfits.push(unlock);
      bus.emit('toast', { text: '👕 New outfit unlocked — try it in the mansion wardrobe!', kind: 'unlock' });
    }
    this.hooks.persist();
  }

  private doRebirth() {
    if (!canRebirth(this.hooks.purchased(), this.rebirths)) return;
    const n = nextRebirth(this.rebirths);
    const outfits = [...new Set([...this.outfits, ...rebirthCosmetics(n.level)])];
    sessionStorage.setItem('island-tycoon-rebirth', String(n.level));
    this.hooks.rebirth(n.level, n.startMoney, outfits);
  }
}
