import { describe, it, expect } from 'vitest';
import { composeSong, CHORDS } from '../src/audio/musicScore';

describe('tropical soundtrack score', () => {
  const song = composeSong();
  it('is a deterministic loop of sections with 4-beat bars', () => {
    expect(JSON.stringify(composeSong())).toBe(JSON.stringify(song));
    expect(song.map((s) => s.name)).toEqual(['intro', 'verse', 'chorus', 'verse', 'chorus', 'breakdown']);
    for (const s of song) for (const bar of s.bars) for (const e of bar) {
      expect(e.beat).toBeGreaterThanOrEqual(0);
      expect(e.beat).toBeLessThan(4);
      if (e.midi !== undefined) { expect(e.midi).toBeGreaterThanOrEqual(36); expect(e.midi).toBeLessThanOrEqual(91); }
    }
  });

  it('the steel-drum melody is consonant: chord tones on strong beats, and phrases end on C', () => {
    for (const s of song) {
      s.bars.forEach((bar, i) => {
        const steel = bar.filter((e) => e.inst === 'steel');
        for (const e of steel) if (e.beat === 0 || e.beat === 2) expect(CHORDS[s.chords[i]]).toContain(e.midi! % 12);
        for (const e of steel) if (e.beat !== 0 && e.beat !== 2) expect([0, 2, 4, 7, 9, ...CHORDS[s.chords[i]]]).toContain(e.midi! % 12);
      });
      const lastSteel = s.bars[s.bars.length - 1].filter((e) => e.inst === 'steel');
      if (lastSteel.length) expect(lastSteel[lastSteel.length - 1].midi! % 12).toBe(CHORDS[s.chords[s.chords.length - 1]][0]);
    }
  });

  it('the intro has no melody or bass; verses and choruses do', () => {
    const has = (s: (typeof song)[number], inst: string) => s.bars.some((b) => b.some((e) => e.inst === inst));
    expect(has(song[0], 'steel') || has(song[0], 'bass')).toBe(false);
    expect(has(song[1], 'steel') && has(song[1], 'bass')).toBe(true);
    expect(has(song[2], 'marimba')).toBe(true);
  });
});
