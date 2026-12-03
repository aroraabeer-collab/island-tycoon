// Procedural WebAudio sound: cha-ching, pops, coins, engine hum and ocean ambience. No asset files.
import { bus, type VehicleKind } from '../core/EventBus';
import { Music } from './Music';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engine: { osc: OscillatorNode; osc2: OscillatorNode; gain: GainNode; filter: BiquadFilterNode; lfo: OscillatorNode; lfoGain: GainNode } | null = null;
  private engineTier = 0;
  private music: Music | null = null;
  private musicVolume = 0.55;
  private engineKind: VehicleKind | null = null;
  muted = false;
  private volume = 0.8;

  constructor() {
    bus.on('buttonPurchased', () => { this.chaChing(); setTimeout(() => this.pop(), 120); });
    bus.on('cashCollected', ({ amount }) => this.coins(Math.min(8, 2 + Math.floor(Math.log10(amount + 1)))));
    bus.on('purchaseDenied', () => this.buzz());
    bus.on('vehicleUnlocked', () => this.fanfare());
    bus.on('win', () => this.fanfare(true));
    bus.on('activity', ({ state }) => { if (state === 'progress') this.blip(880); if (state === 'started') this.blip(660); });
    bus.on('vehicleEntered', ({ kind, tier }) => { this.engineKind = kind; this.engineTier = tier; });
    bus.on('vehicleExited', () => { this.engineKind = null; });
    bus.on('sfx', ({ name, volume }) => this.sfx(name, volume ?? 1));
  }

  /** Must be called from a user gesture. */
  start() {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6 * this.volume;
    this.master.connect(this.ctx.destination);
    this.ambience();
    this.music = new Music(this.ctx, this.master);
    this.music.setVolume(this.musicVolume);
    // Browsers may start the context suspended (e.g. ?autostart); resume on the first gesture.
    const resume = () => { void this.ctx?.resume(); };
    window.addEventListener('pointerdown', resume, { once: true });
    window.addEventListener('keydown', resume, { once: true });
  }

  /** Soundtrack volume 0..1 (0 stops it). */
  setMusicVolume(v: number) {
    this.musicVolume = Math.min(1, Math.max(0, v));
    this.music?.setVolume(this.musicVolume);
  }

  toggleMute() {
    this.muted = !this.muted;
    this.applyGain();
  }

  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    this.applyGain();
  }

  private applyGain() {
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.6 * this.volume, this.ctx.currentTime, 0.05);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slideTo?: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noiseBuffer(seconds: number) {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  chaChing() {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.08);
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = 3000;
    const g = this.ctx.createGain(); g.gain.value = 0.25;
    src.connect(f).connect(g).connect(this.master);
    src.start();
    this.tone(1318, 0.5, 'triangle', 0.25, 0.06);
    this.tone(1760, 0.7, 'triangle', 0.22, 0.14);
    this.tone(2637, 0.6, 'sine', 0.08, 0.14);
  }

  pop() { this.tone(300, 0.15, 'sine', 0.35, 0, 900); }

  /** Filtered noise burst (crowd roar / groan) with a swell envelope. */
  private crowd(dur: number, vol: number, freq: number) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(dur);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  sfx(name: 'whistle' | 'kick' | 'cheer' | 'post' | 'groan', v: number) {
    if (name === 'whistle') { this.tone(2900, 0.12, 'sine', 0.16 * v); this.tone(3100, 0.35, 'sine', 0.16 * v, 0.16); }
    if (name === 'kick') this.tone(140, 0.12, 'sine', 0.5 * v, 0, 60);
    if (name === 'post') { this.tone(1400, 0.5, 'triangle', 0.2 * v); this.tone(2100, 0.4, 'sine', 0.08 * v); }
    if (name === 'cheer') this.crowd(3.2, 0.32 * v, 900);
    if (name === 'groan') this.crowd(1.6, 0.18 * v, 400);
  }
  blip(f: number) { this.tone(f, 0.12, 'square', 0.08); }
  buzz() { this.tone(140, 0.25, 'sawtooth', 0.12, 0, 90); }

  coins(n: number) {
    for (let i = 0; i < n; i++) this.tone(1800 + Math.random() * 900, 0.12, 'triangle', 0.12, i * 0.05);
  }

  fanfare(big = false) {
    const notes = big ? [523, 659, 784, 1046, 1318, 1568] : [523, 659, 784, 1046];
    notes.forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.18, i * 0.1));
  }

  private ambience() {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(4);
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 500;
    const g = ctx.createGain(); g.gain.value = 0.06;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.12;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.04;
    lfo.connect(lfoGain).connect(g.gain);
    src.connect(f).connect(g).connect(this.master);
    src.start(); lfo.start();
  }

  /** Engine hum follows speed/throttle of the driven vehicle. */
  update(speed: number, throttle: number) {
    if (!this.ctx) return;
    if (!this.engine) {
      const osc = this.ctx.createOscillator(); osc.type = 'sawtooth';
      const osc2 = this.ctx.createOscillator(); osc2.type = 'square';
      const filter = this.ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 600;
      const gain = this.ctx.createGain(); gain.gain.value = 0;
      // LFO on the output gain: the helicopter's rotor "whop".
      const lfo = this.ctx.createOscillator(); lfo.frequency.value = 16;
      const lfoGain = this.ctx.createGain(); lfoGain.gain.value = 0;
      lfo.connect(lfoGain).connect(gain.gain);
      osc.connect(filter); osc2.connect(filter); filter.connect(gain).connect(this.master);
      osc.start(); osc2.start(); lfo.start();
      this.engine = { osc, osc2, gain, filter, lfo, lfoGain };
    }
    const e = this.engine, t = this.ctx.currentTime;
    const on = this.engineKind !== null;
    const kind = this.engineKind, tier = this.engineTier;
    let f: number, sub = 0.501, cut: number, vol: number, whop = 0, type: OscillatorType = 'sawtooth';
    if (kind === 'car' && tier === 0) {
      // Electric golf cart: thin motor whine that rises with speed.
      type = 'triangle'; f = 180 + speed * 48; sub = 2.01; cut = 1800; vol = 0.018 + throttle * 0.03;
    } else if (kind === 'car' && tier === 1) {
      // Little single-cylinder scooter: buzzy, revs high.
      type = 'square'; f = 70 + speed * 9 + throttle * 35; sub = 0.5; cut = 900 + throttle * 1400; vol = 0.022 + throttle * 0.03;
    } else if (kind === 'boat' && tier === 1) {
      // Big outboard: growl that revs with throttle, then climbs as the hull planes.
      f = 48 + throttle * 38 + speed * 2.6; cut = 500 + throttle * 1100 + speed * 20; vol = 0.05 + throttle * 0.06;
    } else if (kind === 'air' && tier === 2) {
      // Turbine whine + rotor thump at blade-pass frequency.
      type = 'triangle'; f = 120 + throttle * 160 + speed * 1.2; sub = 0.25; cut = 1400; vol = 0.05 + throttle * 0.03;
      whop = vol * 0.8 * Math.min(1, throttle * 1.4);
      e.lfo.frequency.setTargetAtTime(9 + throttle * 9, t, 0.3);
    } else if (kind === 'plane' && tier === 0) {
      // Twin turboprop: buzzy prop drone with a slow beat between the two engines.
      f = 62 + throttle * 46 + speed * 0.35; sub = 2.01; cut = 650 + throttle * 1700; vol = 0.04 + throttle * 0.05;
      whop = vol * 0.3;
      e.lfo.frequency.setTargetAtTime(3 + throttle * 4, t, 0.4);
    } else if (kind === 'plane') {
      // Turbofan: rising whine over a low rumble.
      type = 'triangle'; f = 210 + throttle * 520 + speed * 0.5; sub = 0.25; cut = 2400 + throttle * 2600; vol = 0.028 + throttle * 0.05;
    } else {
      const base = kind === 'air' ? 70 : kind === 'boat' ? 55 : 45;
      f = base + speed * (kind === 'air' ? 2.2 : 3.2) + throttle * 25; cut = 400 + throttle * 900 + speed * 15; vol = 0.05 + throttle * 0.05;
    }
    if (e.osc.type !== type) e.osc.type = type;
    e.osc.frequency.setTargetAtTime(f, t, 0.08);
    e.osc2.frequency.setTargetAtTime(f * sub, t, 0.08);
    e.filter.frequency.setTargetAtTime(cut, t, 0.1);
    e.gain.gain.setTargetAtTime(on ? vol : 0, t, 0.15);
    e.lfoGain.gain.setTargetAtTime(on ? whop : 0, t, 0.2);
  }
}
