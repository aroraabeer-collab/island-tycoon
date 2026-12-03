// Pure dynamic-quality controller. Decides when to shed or restore quality from frame times, with
// warm-up grace, sustained-window checks, cheapest-first ordering and a ceiling that prevents
// ping-ponging (every resolution change re-allocates render targets, which itself hitches).

export interface QualityLevel { ao: boolean; bloom: boolean; pixelRatio: number; shadows: boolean }

export type Decision = { kind: 'none' } | { kind: 'set'; level: QualityLevel; reason: string };

const WINDOW = 2;          // seconds per measurement window
const SLOW_MS = 21;        // a window slower than this counts as slow (below ~48 fps)
const FAST_MS = 11.5;      // faster than this counts as headroom (high-refresh displays)
const SLOW_WINDOWS = 2;    // consecutive slow windows before shedding
const FAST_WINDOWS = 3;    // consecutive fast windows before restoring
const RATIO_STEP = 0.15;

export class AdaptiveQuality {
  private acc = 0;
  private frames = 0;
  private slow = 0;
  private fast = 0;
  private grace: number;
  /** Highest pixel ratio known to be sustainable (lowered whenever a ratio proved too slow). */
  private ceiling: number;

  constructor(public level: QualityLevel, readonly maxRatio: number, readonly minRatio: number, readonly allowed: { ao: boolean; bloom: boolean; shadows: boolean }, warmup = 6) {
    this.grace = warmup;
    this.ceiling = maxRatio;
  }

  /** Ignore frame times for a while (after loading, reveals, mode changes). */
  warmup(seconds = 5) { this.grace = Math.max(this.grace, seconds); this.slow = this.fast = 0; this.acc = this.frames = 0; }

  /** Feed one frame's real duration (seconds). */
  tick(dt: number): Decision {
    if (dt <= 0 || dt > 0.5) return { kind: 'none' };
    if (this.grace > 0) { this.grace -= dt; return { kind: 'none' }; }
    this.acc += dt; this.frames++;
    if (this.acc < WINDOW) return { kind: 'none' };
    const avg = (this.acc / this.frames) * 1000;
    this.acc = 0; this.frames = 0;
    if (avg > SLOW_MS) { this.slow++; this.fast = 0; } else if (avg < FAST_MS) { this.fast++; this.slow = 0; } else { this.slow = 0; this.fast = 0; }

    const L = { ...this.level };
    if (this.slow >= SLOW_WINDOWS) {
      this.slow = 0;
      if (L.ao) { L.ao = false; return this.apply(L, `slow (${avg.toFixed(1)} ms): AO off`); }
      if (L.bloom) { L.bloom = false; return this.apply(L, `slow (${avg.toFixed(1)} ms): bloom off`); }
      if (L.pixelRatio > this.minRatio + 0.01) {
        this.ceiling = Math.max(this.minRatio, L.pixelRatio - RATIO_STEP);
        L.pixelRatio = Math.max(this.minRatio, +(L.pixelRatio - RATIO_STEP).toFixed(2));
        return this.apply(L, `slow (${avg.toFixed(1)} ms): resolution ${L.pixelRatio}x`);
      }
      if (L.shadows) { L.shadows = false; return this.apply(L, `slow (${avg.toFixed(1)} ms): shadows off`); }
      return { kind: 'none' };
    }
    if (this.fast >= FAST_WINDOWS) {
      this.fast = 0;
      if (!L.shadows && this.allowed.shadows) { L.shadows = true; return this.apply(L, 'headroom: shadows on'); }
      if (L.pixelRatio < this.ceiling - 0.01) { L.pixelRatio = Math.min(this.ceiling, +(L.pixelRatio + RATIO_STEP).toFixed(2)); return this.apply(L, `headroom: resolution ${L.pixelRatio}x`); }
      if (!L.bloom && this.allowed.bloom) { L.bloom = true; return this.apply(L, 'headroom: bloom on'); }
      if (!L.ao && this.allowed.ao) { L.ao = true; return this.apply(L, 'headroom: AO on'); }
    }
    return { kind: 'none' };
  }

  private apply(level: QualityLevel, reason: string): Decision {
    this.level = level;
    this.warmup(3); // let the change settle before judging again
    return { kind: 'set', level, reason };
  }
}
