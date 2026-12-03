// Pure composition for the tropical soundtrack: chord progressions, calypso groove patterns and a
// seeded steel-drum melody (chord tones on strong beats, pentatonic steps in between). Music.ts plays it.

export const BPM = 112;
export type Inst = 'steel' | 'uke' | 'bass' | 'marimba' | 'kick' | 'shaker' | 'conga' | 'clave';
export interface NoteEvent { inst: Inst; beat: number; midi?: number; len?: number; vel?: number }
export interface Section { name: string; chords: string[]; bars: NoteEvent[][] }

/** Chord pitch classes, root first (key of C major). */
export const CHORDS: Record<string, number[]> = {
  C: [0, 4, 7], G: [7, 11, 2], Am: [9, 0, 4], F: [5, 9, 0], Em: [4, 7, 11], Dm: [2, 5, 9],
};
const PENTA = [0, 2, 4, 7, 9]; // C major pentatonic: always consonant over these chords

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** All MIDI notes in [lo, hi] whose pitch class is in `pcs`. */
const notesIn = (pcs: number[], lo: number, hi: number) => { const o: number[] = []; for (let m = lo; m <= hi; m++) if (pcs.includes(((m % 12) + 12) % 12)) o.push(m); return o; };
const nearest = (list: number[], to: number) => list.reduce((b, m) => (Math.abs(m - to) < Math.abs(b - to) ? m : b), list[0]);

const RHYTHMS = [[0, 0.75, 1.5, 2, 2.5, 3.25], [0, 0.5, 1, 1.75, 2.5, 3], [0.5, 1.5, 2, 2.75, 3.5], [0, 1.5, 2, 3]];
const CADENCE = [0, 1, 2];

/** 8-bar melody over `chords`: motif, answer, variation, cadence on the tonic. */
function melody(chords: string[], seed: number, lo: number, hi: number): NoteEvent[][] {
  const r = rng(seed);
  const pickRhythm = () => RHYTHMS[Math.floor(r() * RHYTHMS.length)];
  const motif = [pickRhythm(), pickRhythm()];
  let prev = Math.round((lo + hi) / 2);
  return chords.map((ch, bar) => {
    const last = bar === chords.length - 1;
    const rhythm = last ? CADENCE : motif[bar % 2];
    const chordNotes = notesIn(CHORDS[ch], lo, hi), scale = notesIn(PENTA, lo, hi);
    return rhythm.map((beat, k) => {
      const strong = beat === 0 || beat === 2 || (last && k === rhythm.length - 1);
      let m: number;
      if (last && k === rhythm.length - 1) m = nearest(notesIn([CHORDS[ch][0]], lo, hi), prev); // resolve on the chord root
      else if (strong) m = nearest(chordNotes, prev + (r() < 0.5 ? -2 : 2));
      else {
        const i = scale.indexOf(nearest(scale, prev));
        const step = r() < 0.5 ? -1 : 1;
        m = scale[Math.max(0, Math.min(scale.length - 1, i + step))];
      }
      prev = m;
      const len = last && k === rhythm.length - 1 ? 1.6 : 0.4;
      return { inst: 'steel' as const, beat, midi: m, len, vel: strong ? 1 : 0.8 };
    });
  });
}

/** Rhythm section for one bar of `ch`. Intensity 0 = intro/breakdown, 1 = verse, 2 = chorus. */
function groove(ch: string, bar: number, intensity: number): NoteEvent[] {
  const [root, , fifth] = CHORDS[ch];
  const bassRoot = 36 + root, ev: NoteEvent[] = [];
  const tri = notesIn(CHORDS[ch], 57, 69).slice(0, 3);
  // Ukulele: calypso off-beat strums (strings staggered a few ms for a real strum).
  for (const beat of [0.5, 1.5, 2.5, 3.5]) tri.forEach((m, i) => ev.push({ inst: 'uke', beat: beat + i * 0.018, midi: m, vel: beat === 1.5 || beat === 3.5 ? 1 : 0.75 }));
  if (intensity >= 1) {
    const b5 = 36 + (fifth < root ? fifth + 12 : fifth);
    ev.push({ inst: 'bass', beat: 0, midi: bassRoot, len: 0.6 }, { inst: 'bass', beat: 1.5, midi: b5, len: 0.35, vel: 0.85 },
      { inst: 'bass', beat: 2, midi: bassRoot, len: 0.5 }, { inst: 'bass', beat: 3, midi: b5, len: 0.3, vel: 0.8 }, { inst: 'bass', beat: 3.5, midi: bassRoot + 12, len: 0.3, vel: 0.75 });
    ev.push({ inst: 'kick', beat: 0 }, { inst: 'kick', beat: 2, vel: 0.85 });
  }
  for (let s = 0; s < 16; s++) ev.push({ inst: 'shaker', beat: s / 4, vel: [0.45, 0.6, 1, 0.6][s % 4] * (intensity === 0 ? 0.7 : 1) });
  ev.push({ inst: 'conga', beat: 1.5, midi: 62 }, { inst: 'conga', beat: 2.75, midi: 69, vel: 0.8 }, { inst: 'conga', beat: 3.5, midi: 69 }, { inst: 'conga', beat: 3.75, midi: 62, vel: 0.7 });
  // Son clave 3-2 across bar pairs.
  for (const beat of bar % 2 === 0 ? [0, 1.5, 3] : [1, 2]) ev.push({ inst: 'clave', beat });
  if (intensity !== 1) {
    // Marimba arpeggio (chorus sparkle / breakdown feature).
    const arp = notesIn(CHORDS[ch], 72, 86);
    for (let k = 0; k < 8; k++) ev.push({ inst: 'marimba', beat: k / 2, midi: arp[(k * 2 + bar) % arp.length], vel: k % 2 ? 0.6 : 0.85 });
  }
  return ev;
}

function section(name: string, chords: string[], intensity: number, seed: number | null, lo = 72, hi = 86): Section {
  const mel = seed === null ? null : melody(chords, seed, lo, hi);
  return { name, chords, bars: chords.map((ch, i) => [...groove(ch, i, intensity), ...(mel ? mel[i] : [])]) };
}

/** The full loop: intro, verse, chorus, verse, chorus, breakdown. */
export function composeSong(): Section[] {
  const verse = ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'C'];
  const chorus = ['F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C'];
  const v = section('verse', verse, 1, 7), c = section('chorus', chorus, 2, 21, 76, 91);
  return [section('intro', ['C', 'G', 'F', 'C'], 0, null), v, c, v, c, section('breakdown', ['Am', 'F', 'C', 'G'], 0, 33)];
}
