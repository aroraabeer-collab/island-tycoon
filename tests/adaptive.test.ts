import { describe, it, expect } from 'vitest';
import { AdaptiveQuality, type Decision } from '../src/render/AdaptiveQuality';

const high = () => ({ ao: true, bloom: true, pixelRatio: 1.5, shadows: true });
const all = { ao: true, bloom: true, shadows: true };

/** Feed `seconds` of frames at `ms` each; return all non-trivial decisions. */
function run(q: AdaptiveQuality, ms: number, seconds: number): Extract<Decision, { kind: 'set' }>[] {
  const out: Extract<Decision, { kind: 'set' }>[] = [];
  for (let t = 0; t < seconds; t += ms / 1000) { const d = q.tick(ms / 1000); if (d.kind === 'set') out.push(d); }
  return out;
}

describe('adaptive quality', () => {
  it('ignores the warm-up period (shader compile spikes)', () => {
    const q = new AdaptiveQuality(high(), 1.5, 0.75, all, 6);
    expect(run(q, 60, 5.5)).toEqual([]);
  });

  it('needs sustained slowness and sheds the cheapest things first', () => {
    const q = new AdaptiveQuality(high(), 1.5, 0.75, all, 0);
    const d = run(q, 30, 5);
    expect(d[0].reason).toContain('AO off');
    const more = run(q, 30, 30).map((x) => x.reason);
    expect(more[0]).toContain('bloom off');
    expect(more.some((r) => r.includes('resolution'))).toBe(true);
  });

  it('a single slow spike does nothing', () => {
    const q = new AdaptiveQuality(high(), 1.5, 0.75, all, 0);
    expect(run(q, 30, 2.1)).toEqual([]);
    expect(run(q, 16, 10)).toEqual([]);
  });

  it('never ping-pongs back to a resolution that proved too slow', () => {
    const q = new AdaptiveQuality({ ao: false, bloom: false, pixelRatio: 1.5, shadows: true }, 1.5, 0.75, all, 0);
    run(q, 30, 8); // drops to 1.35
    expect(q.level.pixelRatio).toBeCloseTo(1.35);
    run(q, 8, 60); // lots of headroom
    expect(q.level.pixelRatio).toBeLessThanOrEqual(1.35);
  });

  it('is stable at a comfortable 60 fps', () => {
    const q = new AdaptiveQuality(high(), 1.5, 0.75, all, 0);
    expect(run(q, 16.7, 60)).toEqual([]);
  });
});
