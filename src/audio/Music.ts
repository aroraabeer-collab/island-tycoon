// Procedural upbeat tropical soundtrack (WebAudio, no files): 112 BPM calypso groove with a steel-drum
// lead, off-beat ukulele strums (Karplus-Strong), bouncing bass, marimba arpeggios and percussion
// (kick, shaker, congas, son clave). Sections cycle verse → chorus → breakdown; the melody uses a
// fixed seed so it's the same catchy tune every time. Scheduled ahead with the audio clock.
import { composeSong, BPM, type Section, type NoteEvent } from './musicScore';

const LOOKAHEAD = 0.15;

export class Music {
  private out: GainNode;
  private nextBar = 0;
  private bar = 0;
  private song: Section[];
  private timer: number | null = null;
  private plucks = new Map<number, AudioBuffer>();
  private noise: AudioBuffer;
  private volume = 0.55;
  playing = false;

  constructor(private ctx: BaseAudioContext, dest: AudioNode) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    // Gentle bus compression + a touch of "room" so the parts glue together.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
    const verb = ctx.createDelay(0.5); verb.delayTime.value = 0.13;
    const fb = ctx.createGain(); fb.gain.value = 0.22;
    const wet = ctx.createGain(); wet.gain.value = 0.18;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3500;
    this.out.connect(comp);
    this.out.connect(verb); verb.connect(lp); lp.connect(fb); fb.connect(verb); lp.connect(wet); wet.connect(comp);
    comp.connect(dest);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.song = composeSong();
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.playing) this.out.gain.setTargetAtTime(this.volume * 0.42, this.ctx.currentTime, 0.3);
    if (this.volume <= 0.001) this.stop(); else if (!this.playing) this.start();
  }

  start() {
    if (this.playing || this.volume <= 0.001) return;
    this.playing = true;
    this.nextBar = this.ctx.currentTime + 0.2;
    this.out.gain.setTargetAtTime(this.volume * 0.42, this.ctx.currentTime, 1.2);
    this.timer = window.setInterval(() => this.schedule(), 50);
  }

  stop() {
    if (!this.playing) return;
    this.playing = false;
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  /** Schedule everything up to `seconds` at once (offline rendering / level checks). */
  prerender(seconds: number, volume = 0.55) {
    this.volume = volume;
    this.out.gain.value = volume * 0.42;
    this.nextBar = 0.05;
    while (this.nextBar < seconds) this.schedule(this.nextBar + 0.01);
  }

  private schedule(until = this.ctx.currentTime + LOOKAHEAD + (60 / BPM) * 4) {
    const barLen = (60 / BPM) * 4;
    while (this.nextBar < until) {
      let i = this.bar, s = 0;
      while (i >= this.song[s].bars.length) { i -= this.song[s].bars.length; s = (s + 1) % this.song.length; }
      const total = this.song.reduce((n, x) => n + x.bars.length, 0);
      for (const e of this.song[s].bars[i]) this.play(e, this.nextBar + e.beat * (60 / BPM));
      this.bar = (this.bar + 1) % total;
      this.nextBar += barLen;
    }
  }

  private play(e: NoteEvent, t: number) {
    switch (e.inst) {
      case 'steel': return this.steel(e.midi!, t, e.vel ?? 1);
      case 'uke': return this.pluck(e.midi!, t, e.vel ?? 1);
      case 'bass': return this.bass(e.midi!, t, e.len ?? 0.4, e.vel ?? 1);
      case 'marimba': return this.marimba(e.midi!, t, e.vel ?? 1);
      case 'kick': return this.kick(t, e.vel ?? 1);
      case 'shaker': return this.shaker(t, e.vel ?? 1);
      case 'conga': return this.conga(e.midi!, t, e.vel ?? 1);
      case 'clave': return this.clave(t, e.vel ?? 1);
    }
  }

  private env(t: number, peak: number, attack: number, decay: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(this.out);
    return g;
  }

  private osc(type: OscillatorType, f: number, t: number, dur: number, to: AudioNode, bendFrom?: number) {
    const o = this.ctx.createOscillator();
    o.type = type;
    if (bendFrom) { o.frequency.setValueAtTime(bendFrom, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.03); }
    else o.frequency.setValueAtTime(f, t);
    o.connect(to);
    o.start(t);
    o.stop(t + dur);
  }

  /** Steel pan: bright fundamental + octave + a slightly inharmonic shimmer, quick decay. */
  private steel(midi: number, t: number, v: number) {
    const f = 440 * 2 ** ((midi - 69) / 12);
    this.osc('sine', f, t, 1.1, this.env(t, 0.22 * v, 0.004, 0.95), f * 1.03);
    this.osc('sine', f * 2, t, 0.6, this.env(t, 0.09 * v, 0.003, 0.45));
    this.osc('sine', f * 3.98, t, 0.3, this.env(t, 0.035 * v, 0.002, 0.18));
  }

  private marimba(midi: number, t: number, v: number) {
    const f = 440 * 2 ** ((midi - 69) / 12);
    this.osc('sine', f, t, 0.5, this.env(t, 0.1 * v, 0.003, 0.35));
    this.osc('sine', f * 4, t, 0.15, this.env(t, 0.02 * v, 0.002, 0.07));
  }

  private bass(midi: number, t: number, len: number, v: number) {
    const f = 440 * 2 ** ((midi - 69) / 12);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32 * v, t + 0.015);
    g.gain.setTargetAtTime(0.0001, t + len * 0.8, 0.06);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    lp.connect(g); g.connect(this.out);
    this.osc('triangle', f, t, len + 0.4, lp);
    this.osc('sine', f, t, len + 0.4, lp);
  }

  /** Karplus-Strong plucked string, rendered once per pitch and cached. */
  private pluck(midi: number, t: number, v: number) {
    let buf = this.plucks.get(midi);
    if (!buf) {
      const sr = this.ctx.sampleRate, f = 440 * 2 ** ((midi - 69) / 12);
      buf = this.ctx.createBuffer(1, Math.floor(sr * 0.9), sr);
      const d = buf.getChannelData(0), n = Math.max(2, Math.round(sr / f));
      const ring = new Float32Array(n);
      for (let i = 0; i < n; i++) ring[i] = Math.random() * 2 - 1;
      for (let i = 0, p = 0; i < d.length; i++) {
        const nx = (p + 1) % n;
        const s = ring[p];
        ring[p] = 0.996 * 0.5 * (ring[p] + ring[nx]);
        d[i] = s;
        p = nx;
      }
      this.plucks.set(midi, buf);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain(); g.gain.value = 0.12 * v;
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 180;
    src.connect(hp); hp.connect(g); g.connect(this.out);
    src.start(t);
  }

  private kick(t: number, v: number) {
    this.osc('sine', 48, t, 0.35, this.env(t, 0.45 * v, 0.003, 0.28), 130);
  }

  private shaker(t: number, v: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
    const g = this.env(t, 0.05 * v, 0.006, 0.05);
    src.connect(hp); hp.connect(g);
    src.start(t, Math.random() * 0.5, 0.1);
  }

  private conga(midi: number, t: number, v: number) {
    const f = 440 * 2 ** ((midi - 69) / 12);
    this.osc('sine', f, t, 0.3, this.env(t, 0.16 * v, 0.002, 0.2), f * 1.5);
  }

  private clave(t: number, v: number) {
    this.osc('triangle', 2500, t, 0.08, this.env(t, 0.05 * v, 0.001, 0.05));
  }
}
