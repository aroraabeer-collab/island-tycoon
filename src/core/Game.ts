// Wires every system together and runs the frame loop.
import * as THREE from 'three';
import { bus } from './EventBus';
import { Input } from './Input';
import { SettingsStore, type Settings, type GraphicsMode } from './Settings';
import { CHEATS, type CheatId } from './Cheats';
import { runCheat } from './cheatActions';
import { Meta } from './Meta';
import { bindKeys } from './keys';
import { Multiplayer, localPose } from '../net/Multiplayer';
import { mapMarkers, gameHint } from '../ui/hints';
import { Physics, cameraCaster } from './Physics';
import { Renderer } from '../render/Renderer';
import { Environment } from '../render/Environment';
import { Particles } from '../render/Particles';
import { waveHeight } from '../render/waves';
import { globalUniforms } from '../world/models/kit';
import { Island } from '../world/Island';
import { SPOTS } from '../world/layout';
import { terrainHeight } from '../world/heights';
import { MoneyManager, offlineEarnings, formatMoney } from '../economy/MoneyManager';
import { Dropper } from '../economy/Dropper';
import { Collector } from '../economy/Collector';
import { TycoonManager } from '../tycoon/TycoonManager';
import { BUTTONS, START_MONEY } from '../tycoon/progression';
import { Character } from '../player/Character';
import { CameraRig, type PRESETS } from '../player/CameraRig';
import { VehicleManager } from '../vehicles/VehicleManager';
import { SupplyCrates } from '../activities/SupplyCrates';
import { Treasure } from '../activities/Treasure';
import { Rings } from '../activities/Rings';
import { TimeTrial } from '../activities/TimeTrial';
import { Race } from '../activities/Race';
import type { Marker } from '../activities/types';
import { HUD } from '../ui/HUD';
import { Interiors } from '../world/buildings/Interiors';
import { Portals } from '../world/buildings/Portals';
import { buildLandscape } from './world';
import { MiniGameManager } from '../minigames/MiniGame';
import { registerMiniGames, syncBuildingStations } from '../minigames/registry';
import { SettingsMenu } from '../ui/SettingsMenu';
import { AudioManager } from '../audio/AudioManager';
import { SaveSystem } from '../save/SaveSystem';
import { preloadScene } from './preload';

export class Game {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 12000);
  readonly renderer: Renderer;
  readonly save = new SaveSystem();
  readonly audio = new AudioManager();
  readonly env: Environment;
  private input: Input;
  private particles: Particles;
  private island: Island;
  private interiors: Interiors;
  private portals: Portals;
  private minigames: MiniGameManager;
  private stationBuildings = new Set<string>();
  private stationSync = 0;

  /**
   * Compile shaders for everything currently in the scene without blocking frames (uses
   * KHR_parallel_shader_compile where available). Call after big reveals to avoid hitches.
   */
  warmShaders() {
    this.renderer.settle(6); // compile spikes must not trigger quality drops
    void this.renderer.renderer.compileAsync(this.scene, this.camera).catch(() => {});
  }
  private money = new MoneyManager();
  private tycoon: TycoonManager;
  private dropper: Dropper;
  private collector: Collector;
  private player: Character;
  private cam: CameraRig;
  private vehicles: VehicleManager;
  private crates: SupplyCrates;
  private treasure: Treasure;
  private rings: Rings;
  private trial: TimeTrial;
  private race: Race;
  private hud!: HUD;
  private timer = new THREE.Timer();
  private time = 0;
  private playing = false;
  private playTime = 0;
  private autosave = 10;
  private frame = 0;
  private fpsAcc = 0;
  private fpsFrames = 0;
  private showFps = false;
  private settingsStore = new SettingsStore();
  private settings: Settings = this.settingsStore.load();
  private menu: SettingsMenu | null = null;
  private paused = false;
  private cheatsOn = new Set<CheatId>();
  /** Daily playtime gifts, rebirth, income boosts, avatar choice. */
  readonly meta: Meta;
  /** Live island visits (multiplayer). */
  mp!: Multiplayer;

  private constructor(container: HTMLElement, private ui: HTMLElement, private physics: Physics) {
    this.renderer = new Renderer(container, this.scene, this.camera);
    this.env = new Environment(this.scene, this.renderer.renderer);
    buildLandscape(this.scene, physics);

    this.particles = new Particles(this.scene);
    this.island = new Island(this.scene, physics);
    this.interiors = new Interiors(this.scene, this.env.sun);
    this.island.buildings.forEach((b) => this.interiors.add(b));
    this.tycoon = new TycoonManager(this.scene, this.money, this.island, this.particles);
    this.dropper = new Dropper(this.scene, this.island);
    this.collector = new Collector(this.scene, this.money, this.particles);
    const spawn = new THREE.Vector3(SPOTS.spawn.x, terrainHeight(SPOTS.spawn.x, SPOTS.spawn.z), SPOTS.spawn.z);
    this.player = new Character(this.scene, physics, spawn);
    this.cam = new CameraRig(this.camera);
    this.portals = new Portals(this.island, this.interiors, this.scene, this.player, this.cam, this.ui);
    // A small sphere swept from the look point against WORLD geometry only (props are ignored, so the
    // camera doesn't flicker on palms or furniture); indoors it also stays inside the room.
    const cast = cameraCaster(physics);
    this.cam.collide = (from, dir, max) => {
      const d = cast(from, dir, max);
      return this.cam.indoor ? Math.min(d, this.interiors.interiorLimit(from, dir, max)) : d;
    };
    this.vehicles = new VehicleManager(this.scene, physics);
    this.crates = new SupplyCrates(this.scene);
    this.treasure = new Treasure(this.scene);
    this.rings = new Rings(this.scene);
    this.trial = new TimeTrial(this.scene);
    this.race = new Race(this.scene, () => this.island.get('circuit')?.userData.startLights ?? null);
    this.input = new Input(this.renderer.canvas);
    this.meta = new Meta(this.money, {
      purchased: () => this.tycoon.state.purchased,
      modal: (open) => this.setModal(open),
      rebirth: (level, startMoney, outfits) => this.rebirth(level, startMoney, outfits),
      persist: () => this.persist(),
      dress: (model, tints) => this.player.setOutfit(model, tints),
      decorate: (d) => this.island.applyDecor(d),
  confetti: () => { for (let i = 0; i < 4; i++) setTimeout(() => this.particles.confetti(this.player.position.clone().setY(this.player.position.y + 4), 160, 1.3), i * 300); },
    });
    this.minigames = new MiniGameManager({
      scene: this.scene, camera: this.camera, input: this.input, money: this.money, particles: this.particles,
      ui: this.ui, player: this.player, time: () => this.time,
      wardrobe: { owned: () => this.meta.outfits, current: () => this.meta.avatar, wear: (a) => this.meta.wear(a) },
      decor: { current: () => this.meta.decor, preview: (d) => this.island.applyDecor(d), save: (d) => this.meta.setDecor(d) },
    });
    this.minigames.onChange = () => this.persist();
    registerMiniGames(this.minigames, this.island);

    bus.on('splash', ({ x, z }) => this.particles.splash(new THREE.Vector3(x, waveHeight(x, z, this.time), z), 3));
    bus.on('buttonPurchased', () => { this.persist(); this.renderer.settle(3); });
    bus.on('win', () => {
      bus.emit('toast', { text: 'PARADISE COMPLETE! You built the ultimate island!', kind: 'win' });
      for (let i = 0; i < 6; i++) setTimeout(() => this.particles.confetti(this.island.topOf('statue'), 160, 1.4), i * 350);
    });
    window.addEventListener('beforeunload', () => this.persist());
    bindKeys({
      playing: () => this.playing, paused: () => this.paused, inMiniGame: () => !!this.minigames.active, menuOpen: () => !!this.menu?.open,
      escape: () => { if (!this.meta.closeModal() && !this.mp.ui.close()) this.menu?.handleEscape(); },
      chat: () => this.mp.ui.openChat(), gifts: () => this.meta.toggleRewards(), mute: () => this.audio.toggleMute(),
      cycleGraphics: () => {
        const order: GraphicsMode[] = ['auto', 'high', 'low'];
        const next = order[(order.indexOf(this.settings.graphics) + 1) % order.length];
        this.applySettings({ ...this.settings, graphics: next });
        bus.emit('toast', { text: `Graphics: ${next.toUpperCase()}`, kind: 'info' });
      },
      judge: () => this.toggleJudge(), fps: () => this.applySettings({ ...this.settings, showFps: !this.settings.showFps }),
    });
    if (new URLSearchParams(location.search).get('judge') === '1') this.money.judgeMultiplier = 10;
  }

  static async create(container: HTMLElement, ui: HTMLElement): Promise<Game> {
    const physics = await Physics.create();
    const game = new Game(container, ui, physics);
    // Lighting look; dev-only URL overrides (?exp= &sun= &env= &bg=) help tune it.
    const q = new URLSearchParams(location.search);
    const num = (k: string, d: number) => {
      const v = Number(q.get(k));
      return (import.meta as any).env?.DEV && q.has(k) && Number.isFinite(v) ? v : d;
    };
    game.renderer.setExposure(num('exp', 0.9));
    try {
      await game.env.useHdri('kloofendal_43d_clear_puresky', { sun: num('sun', 3.2), env: num('env', 1), background: num('bg', 1) });
    } catch (e) {
      console.warn('HDRI failed to load; keeping the procedural sky', e);
    }
    return game;
  }

  private toggleJudge() {
    this.money.judgeMultiplier = this.money.judgeMultiplier > 1 ? 1 : 10;
    bus.emit('toast', { text: `Judge mode ${this.money.judgeMultiplier > 1 ? 'ON (x10 income)' : 'OFF'}`, kind: 'info' });
  }

  /** Load (or reset) progress and hand control to the player. */
  start(reset: boolean) {
    this.audio.start();
    if (reset) this.save.reset();
    // Visiting a friend: don't load or touch this player's own island/save.
    const visit = !!Multiplayer.pendingVisit();
    if (visit) { this.debug = true; this.tycoon.readOnly = true; }
    const data = visit ? null : this.save.load();
    if (data) {
      data.purchased.forEach((id) => this.tycoon.restore(id));
      this.money.money = data.money;
      this.money.pending = data.pending;
      this.money.totalEarned = data.totalEarned;
      this.playTime = data.playTime;
      this.trial.best = data.bestTrial;
      this.race.load(data.race);
      Object.assign(this.minigames.data.records, data.records);
      this.minigames.data.collection.push(...data.collection);
      const away = offlineEarnings((Date.now() - data.savedAt) / 1000, this.money.incomePerSec / this.money.judgeMultiplier);
      if (away >= 1) {
        if (this.money.autoDeposit) this.money.money += away; else this.money.pending += away;
        setTimeout(() => bus.emit('toast', { text: `While you were away: +${formatMoney(away)}`, kind: 'money' }), 800);
      }
    } else {
      this.money.money = START_MONEY;
    }
    this.meta.load(data);
    this.tycoon.syncPads();
    this.hud = new HUD(this.ui, this.money, this.tycoon.state, this.camera);
    this.warmShaders();
    this.menu = new SettingsMenu(this.ui, {
      getSettings: () => this.settings,
      apply: (next) => this.applySettings(next),
      cheat: (code) => this.applyCheat(code),
      activeCheats: () => CHEATS.filter((c) => this.cheatsOn.has(c.id)).map((c) => c.code),
      resetIsland: () => { this.save.reset(); this.debug = true; location.reload(); },
      onOpenChange: (open) => { this.paused = open; this.input.clear(); },
    });
    // Releasing pointer lock (Esc while mouse-looking) pauses the game.
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && this.playing && !this.paused && !this.minigames.active) this.menu?.toggle(true);
    });
    this.meta.mount(this.ui);
    this.mp = new Multiplayer(this.scene, this.ui, {
      local: () => localPose(this.player, this.vehicles.active),
      avatar: () => this.meta.avatar,
      island: () => ({ purchased: [...this.tycoon.state.purchased], rebirths: this.meta.rebirths }),
      applyIsland: (ids) => { for (const id of ids) this.tycoon.restore(id); this.tycoon.syncPads(); this.hud.updateZones(); this.warmShaders(); },
      modal: (open) => this.setModal(open),
    });
    if (visit) this.mp.startVisit();
    this.applySettings(this.settings);
    this.cam.snap(this.player.position, Math.PI);
    this.cam.pitch = 0.32;
    this.playing = true;
  }

  /** First-time GPU work behind the loading screen (see core/preload.ts). */
  preload(progress: (text: string, p: number) => void) {
    return preloadScene({ island: this.island, scene: this.scene, camera: this.camera, renderer: this.renderer, env: this.env }, progress);
  }

  /** Internals for the dev smoke test (src/dev/smoke.ts). */
  get dev() {
    this.debug = true; // never persist a scripted session
    return { player: this.player, vehicles: this.vehicles, tycoon: this.tycoon, money: this.money, menu: this.menu, cam: this.cam, interiors: this.interiors, portals: this.portals, race: this.race, minigames: this.minigames, meta: this.meta, isPaused: () => this.paused };
  }

  /** Debug (?reveal=1): show the finished island without touching the save. */
  private debug = false;
  revealAll() {
    this.debug = true;
    for (const b of BUTTONS) this.tycoon.restore(b.id);
    this.tycoon.syncPads();
    this.hud.updateZones();
    this.warmShaders();
  }

  /** Debug: place the camera for screenshots. */
  shot(px: number, py: number, pz: number, tx: number, ty: number, tz: number) {
    this.shotCam = { p: new THREE.Vector3(px, py, pz), t: new THREE.Vector3(tx, ty, tz) };
  }
  private shotCam: { p: THREE.Vector3; t: THREE.Vector3 } | null = null;

  /** Apply + persist settings to every system that uses them. */
  applySettings(next: Settings) {
    const prevGraphics = this.settings.graphics;
    this.settings = next;
    this.settingsStore.save(next);
    this.audio.setVolume(next.volume);
    this.renderer.setVivid(next.vivid);
    this.audio.setMusicVolume(next.music);
    this.cam.sensitivity = next.sensitivity;
    this.cam.invertY = next.invertY;
    this.showFps = next.showFps;
    if (!next.showFps) this.hud?.setFps(null);
    if (next.graphics !== prevGraphics || !this.graphicsApplied) {
      this.renderer.setMode(next.graphics);
      this.graphicsApplied = true;
    }
    this.menu?.refresh();
  }
  private graphicsApplied = false;

  /** Cheat codes typed into the settings menu (see core/cheatActions.ts). */
  applyCheat(input: string): { ok: boolean; message: string } {
    return runCheat(input, this.cheatsOn, {
      money: this.money, tycoon: this.tycoon, vehicles: this.vehicles,
      rebuilt: () => { this.hud.updateZones(); this.warmShaders(); this.particles.confetti(this.player.position.clone().setY(this.player.position.y + 3), 220, 1.3); this.persist(); },
    });
  }

  private snapshot() {
    return {
      money: this.money.money, pending: this.money.pending, totalEarned: this.money.totalEarned,
      purchased: [...this.tycoon.state.purchased], playTime: this.playTime, bestTrial: this.trial.best, race: this.race.save,
      records: this.minigames.data.records, collection: this.minigames.data.collection,
      ...this.meta.saveData(),
    };
  }

  persist() {
    if (!this.playing || this.debug) return;
    this.save.save(this.snapshot());
  }

  /** Rebirth: write a fresh island (keeping records, collection, outfits, gifts) and restart. */
  private rebirth(level: number, startMoney: number, outfits: string[]) {
    this.save.save({ ...this.snapshot(), money: startMoney, pending: 0, purchased: [], rebirths: level, outfits });
    this.debug = true; // don't let beforeunload overwrite it
    location.reload();
  }


  run() {
    this.renderer.renderer.setAnimationLoop(() => this.tick());
  }

  /** A panel (gifts, friends) opened/closed: pause gameplay and free the mouse. */
  private setModal(open: boolean) { this.paused = open; this.input.clear(); this.input.pointerLockEnabled = !open; if (open) document.exitPointerLock?.(); }

  private markers(): Marker[] {
    return mapMarkers(this.tycoon, this.money, this.vehicles, [this.crates, this.treasure, this.rings, this.trial, this.race]);
  }

  private hint(focus: THREE.Vector3): string {
    if (this.mp.visiting) return `Visiting <b>${this.mp.hostName || 'a friend'}</b>'s island — explore, drive and chat (<b>Enter</b>).`;
    return gameHint(this.tycoon, this.money, this.vehicles, focus);
  }

  private lastTickEnd = 0;
  private lastSnap = '';
  /** Dev perf probe (?perf=1): CPU vs GPU (gl.finish) time per frame. */
  perf: { cpu: number; gpu: number; n: number; on: boolean } = { cpu: 0, gpu: 0, n: 0, on: false };

  private tick() {
    const t0 = performance.now();
    this.timer.update();
    const rawDt = this.timer.getDelta();
    this.renderer.adapt(rawDt);
    const dt = Math.min(rawDt, 0.05);
    this.fpsAcc += rawDt; this.fpsFrames++;
    if (this.fpsAcc >= 0.5) {
      if (this.showFps && this.hud) {
        const r = this.renderer;
        this.hud.setFps(`${Math.round(this.fpsFrames / this.fpsAcc)} FPS · res ${r.currentPixelRatio.toFixed(2)}x${r.aoOn ? '' : ' · no AO'}${r.bloomOn ? '' : ' · no bloom'}${r.shadowsOn ? '' : ' · no shadows'}`);
      }
      this.fpsAcc = 0; this.fpsFrames = 0;
    }
    this.time += dt;
    this.frame++;
    globalUniforms.uTime.value = this.time;
    const input = this.input;
    input.poll();

    let focus = this.player.position;
    let heading: number | undefined;
    let speed = 0;

    if (this.playing && this.paused) {
      // Menu open: world keeps rendering, gameplay is frozen.
      focus = this.vehicles.active?.position ?? this.player.position;
      this.cam.update(dt, input, focus, this.vehicles.active?.heading, 0);
      this.hud.update(dt);
      this.meta.update(dt, false);
      this.mp?.update(dt);
      if (this.frame % 30 === 0) this.hud.drawMinimap(focus, this.vehicles.active?.heading ?? this.player.root.rotation.y, this.markers());
    } else if (this.playing && this.minigames.active) {
      // A mini-game owns camera and input; the island keeps earning in the background.
      this.playTime += dt;
      this.minigames.update(dt);
      this.interiors.update(this.player.position, dt); // keep roofs cut away when the game is indoors
      this.env.setIndoor(!!this.interiors.inside, dt);
      this.money.tick(dt);
      this.hud.update(dt);
      this.meta.update(dt, true);
      this.mp?.update(dt);
      focus = this.player.position;
    } else if (this.playing) {
      this.playTime += dt;
      this.stationSync -= dt;
      if (this.stationSync <= 0) { this.stationSync = 0.5; syncBuildingStations(this.minigames, this.island, this.stationBuildings); }
      const startedGame = !this.vehicles.active && (this.minigames.tryStart(input, this.player.position) || this.portals.tryUse(input));
      const change = startedGame ? {} : this.vehicles.handleInteract(input, this.player.position);
      if (change.entered) {
        this.player.setEnabled(false);
        const v = change.entered;
        this.cam.setPreset(v.camPreset as keyof typeof PRESETS);
      } else if (change.exited) {
        const p = change.exited.exitPoint();
        p.y = Math.max(p.y, terrainHeight(p.x, p.z));
        this.player.teleport(p);
        this.player.setEnabled(true);
        this.cam.setPreset('foot');
      }
      this.physics.update(dt, (h) => {
        this.player.step(h, input, this.cam.yaw);
        this.vehicles.step(h, input, this.time);
      });
      this.player.syncVisual(dt);
      this.vehicles.sync(dt);

      const v = this.vehicles.active;
      if (v) { focus = v.position; heading = v.heading; speed = v.speed; }
      this.tycoon.update(focus, this.time, dt);
      this.collector.update(focus, this.time, dt);
      this.money.tick(dt);

      const ctx = { dt, time: this.time, player: focus, vehicle: v, input, money: this.money, tycoon: this.tycoon.state, particles: this.particles };
      for (const a of [this.crates, this.treasure, this.rings, this.trial, this.race]) a.update(ctx);

      this.hud.setPrompt(this.minigames.prompt ?? (this.vehicles.active ? null : this.portals.prompt) ?? this.treasure.prompt ?? this.vehicles.prompt);
      this.hud.setStatus(this.rings.status ?? this.trial.status ?? this.race.status ?? this.vehicles.status);
      if (this.frame % 15 === 0) this.hud.setHint(this.hint(focus));
      if (this.frame % 4 === 0) this.hud.drawMinimap(this.portals.mapFocus(focus), heading ?? this.player.root.rotation.y, this.markers());
      this.hud.update(dt);
      this.meta.update(dt, true);
      this.mp?.update(dt);
      this.audio.update(speed, v?.throttle ?? 0);

      this.autosave -= dt;
      if (this.autosave <= 0) { this.autosave = 10; this.persist(); }
      this.interiors.update(focus, dt);
      this.portals.update();
      const indoor = !this.vehicles.active && !!this.interiors.inside;
      this.env.setIndoor(!!this.interiors.inside, dt);
      if (indoor !== this.cam.indoor) {
        this.cam.indoor = indoor;
        this.cam.setPreset(indoor ? 'indoor' : 'foot');
        if (indoor) this.cam.pitch = Math.min(this.cam.pitch, 0.12);
      }
      this.cam.update(dt, input, focus, heading, speed);
      // Hide the player's body when the camera is pushed into it (tight rooms) — reads as first person.
      if (!this.vehicles.active) {
        // Hysteresis: hide under 1.25 m, show again over 1.8 m (no flicker around one threshold).
        const d = this.camera.position.distanceTo(this.player.position);
        if (d < 1.25 && this.camera.position.y > this.player.position.y + 0.3) this.player.root.visible = false;
        else if (d > 1.8) this.player.root.visible = true;
      }
      if (this.shotCam) { this.camera.position.copy(this.shotCam.p); this.camera.lookAt(this.shotCam.t); focus = this.shotCam.t; }
    } else {
      // Title screen flyover.
      const a = this.time * 0.05;
      this.camera.position.set(Math.cos(a) * 240, 75, Math.sin(a) * 240);
      this.camera.lookAt(0, 5, 0);
      focus = new THREE.Vector3(0, 0, 0);
    }

    this.env.update(focus);
    this.island.update(this.time);
    this.dropper.update(dt, this.money.incomePerSec);
    this.particles.update(dt);
    const t1 = performance.now();
    if (this.perf.on) { this.renderer.renderer.info.autoReset = false; this.renderer.renderer.info.reset(); }
    const progBefore = (import.meta as any).env?.DEV ? this.renderer.renderer.info.programs?.length ?? 0 : 0;
    this.renderer.render();
    if ((import.meta as any).env?.DEV) {
      const t2 = performance.now();
      const info = this.renderer.renderer.info;
      const snap = `${info.programs?.length ?? 0}p/${info.memory.textures}t/${info.memory.geometries}g`;
      if (this.lastTickEnd && t0 - this.lastTickEnd > 1000) console.log(`FRAME GAP ${(t0 - this.lastTickEnd).toFixed(0)}ms before this frame; resources before gap ${this.lastSnap}, now ${snap}; player ${this.player.position.toArray().map((v) => v.toFixed(0)).join(',')}`);
      this.lastTickEnd = performance.now();
      this.lastSnap = snap;
      if (t2 - t0 > 500) console.log(`SLOW FRAME ${(t2 - t0).toFixed(0)}ms: update ${(t1 - t0).toFixed(0)}ms, render ${(t2 - t1).toFixed(0)}ms, new programs ${(this.renderer.renderer.info.programs?.length ?? 0) - progBefore}, playing ${this.playing}`);
    }
    input.endFrame();
    if (this.perf.on) {
      const gl = this.renderer.renderer.getContext();
      gl.finish();
      const p = this.perf;
      p.cpu += t1 - t0; p.gpu += performance.now() - t1; p.n++;
      if (p.n === 120) {
        const info = this.renderer.renderer.info.render;
        console.log(`PERF cpu ${(p.cpu / p.n).toFixed(2)}ms gpu ${(p.gpu / p.n).toFixed(2)}ms calls ${info.calls} tris ${info.triangles}`);
        p.cpu = p.gpu = p.n = 0;
      }
    }
  }
}
