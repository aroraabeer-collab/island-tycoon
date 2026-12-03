// Mini-game framework: stations in the world ("E  Play chess"), a manager that hands the camera/input
// to the active game, pays rewards scaled to income, and keeps personal records.
import * as THREE from 'three';
import type { Input } from '../core/Input';
import type { MoneyManager } from '../economy/MoneyManager';
import type { Particles } from '../render/Particles';
import type { Character } from '../player/Character';
import { bus } from '../core/EventBus';
import { formatMoney } from '../economy/MoneyManager';
import type { Decor } from '../world/buildings/decor';

export interface Station {
  kind: string;
  /** Where the player stands to start. */
  position: THREE.Vector3;
  /** Yaw the player faces while playing. */
  facing: number;
  label: string;
  /** Optional: the object the game is played on (table, counter...) in world space. */
  anchor?: THREE.Vector3;
  /** Optional: the venue object itself (e.g. the stadium, for its crowd and scoreboard). */
  ref?: THREE.Object3D;
  available: () => boolean;
}

export interface MiniGameResult { reward: number; title: string; detail?: string; score?: number; recordKey?: string; lowerIsBetter?: boolean }

export interface MiniGameCtx {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  input: Input;
  money: MoneyManager;
  particles: Particles;
  ui: HTMLElement;
  player: Character;
  station: Station;
  time: () => number;
  /** Pay out without ending (e.g. each fish caught). Returns the paid amount. */
  pay(amount: number, label: string, at?: THREE.Vector3): number;
  /** End the game (reward paid by the manager). */
  finish(result: MiniGameResult): void;
  record(key: string): number | undefined;
  collect(id: string): boolean;
  /** Avatar outfits (the mansion wardrobe). */
  wardrobe: {
    owned(): string[];
    current(): { outfit: string; colors: Record<string, string> };
    wear(a: { outfit: string; colors: Record<string, string> }): void;
  };
  /** Mansion decor (the decorating kiosk): live preview, then save. */
  decor: {
    current(): Decor;
    preview(d: Decor): void;
    save(d: Decor): void;
  };
}

export interface MiniGame {
  readonly title: string;
  /** Controls shown in the shared mini-game header. */
  readonly help: string;
  start(ctx: MiniGameCtx): void;
  update(dt: number): void;
  dispose(): void;
}

export type MiniGameFactory = () => MiniGame;

export interface MiniGameSave { records: Record<string, number>; collection: string[] }

export class MiniGameManager {
  private factories = new Map<string, MiniGameFactory>();
  private stations: Station[] = [];
  private header: HTMLElement;
  active: MiniGame | null = null;
  private activeStation: Station | null = null;
  prompt: string | null = null;
  readonly data: MiniGameSave = { records: {}, collection: [] };
  onChange: () => void = () => {};

  constructor(private base: Omit<MiniGameCtx, 'station' | 'pay' | 'finish' | 'record' | 'collect'>) {
    this.header = document.createElement('div');
    this.header.className = 'mg-header panel';
    this.header.style.display = 'none';
    base.ui.appendChild(this.header);
  }

  register(kind: string, f: MiniGameFactory) { this.factories.set(kind, f); }
  addStation(s: Station) { this.stations.push(s); }
  clearStations(source: (s: Station) => boolean) { this.stations = this.stations.filter((s) => !source(s)); }

  /** First available station of a kind (dev shortcuts / tests). */
  findStation(kind: string): Station | null {
    return this.stations.find((s) => s.kind === kind && s.available()) ?? null;
  }

  /** Nearest usable station within reach of the player (on foot). */
  nearest(p: THREE.Vector3): Station | null {
    let best: Station | null = null, bd = 2.4;
    for (const s of this.stations) {
      if (!this.factories.has(s.kind) || !s.available()) continue;
      const d = Math.hypot(s.position.x - p.x, s.position.z - p.z);
      if (d < bd && Math.abs(s.position.y - p.y) < 2.2) { bd = d; best = s; }
    }
    return best;
  }

  /** Returns true if E started a game (so vehicles etc. don't also react). */
  tryStart(input: Input, player: THREE.Vector3): boolean {
    const s = this.nearest(player);
    this.prompt = s ? `E  ${s.label}` : null;
    if (!s || !input.interact) return false;
    this.start(s);
    return true;
  }

  start(s: Station) {
    const make = this.factories.get(s.kind);
    if (!make || this.active) return;
    const game = make();
    this.active = game;
    this.activeStation = s;
    this.prompt = null;
    const ctx: MiniGameCtx = {
      ...this.base,
      station: s,
      pay: (amount, label, at) => this.pay(amount, label, at),
      finish: (r) => this.end(r),
      record: (k) => this.data.records[k],
      collect: (id) => {
        if (this.data.collection.includes(id)) return false;
        this.data.collection.push(id);
        this.onChange();
        return true;
      },
    };
    document.exitPointerLock?.();
    this.base.input.pointerLockEnabled = false;
    document.body.classList.add('in-minigame');
    this.header.style.display = '';
    this.header.innerHTML = `<b>${game.title}</b><span>${game.help}</span><button class="mg-leave">Leave (X)</button>`;
    this.header.querySelector('.mg-leave')!.addEventListener('click', () => this.end(null));
    game.start(ctx);
  }

  private pay(amount: number, label: string, at?: THREE.Vector3): number {
    const paid = this.base.money.earn(Math.max(0, Math.round(amount)));
    const p = at ?? this.base.player.position.clone().setY(this.base.player.position.y + 2);
    if (paid > 0) bus.emit('cashCollected', { amount: paid, x: p.x, y: p.y, z: p.z, source: 'minigame' });
    bus.emit('toast', { text: `${label} +${formatMoney(paid)}`, kind: 'money' });
    return paid;
  }

  /** End the active game; `null` = left early (no reward). */
  end(r: MiniGameResult | null) {
    if (!this.active) return;
    const game = this.active;
    this.active = null;
    this.header.style.display = 'none';
    document.body.classList.remove('in-minigame');
    this.base.input.pointerLockEnabled = true;
    game.dispose();
    if (r) {
      if (r.reward > 0) this.pay(r.reward, r.title);
      else bus.emit('toast', { text: r.title + (r.detail ? ` — ${r.detail}` : ''), kind: 'info' });
      if (r.recordKey !== undefined && r.score !== undefined) {
        const prev = this.data.records[r.recordKey];
        const better = prev === undefined || (r.lowerIsBetter ? r.score < prev : r.score > prev);
        if (better) {
          this.data.records[r.recordKey] = r.score;
          bus.emit('toast', { text: `New record: ${r.score}`, kind: 'unlock' });
          this.onChange();
        }
      }
    }
    const s = this.activeStation;
    this.activeStation = null;
    if (s) this.base.player.teleport(s.position);
  }

  update(dt: number) {
    if (!this.active) return;
    if (this.base.input.wasPressed('KeyX')) { this.end(null); return; }
    this.active.update(dt);
  }
}
