// CONTENT STUDIO — the BED: a few of the game's own notes, low and far away, under every clip.
//
// Owner, 2026-12-02: "quietly in the background play the notes in roughly 90 bpm every 4 bars,
// notes from the game, but an octave lower and with big reverb. Just as white-noise background but
// musical, quiet." So: the game's glass notes (its one key, A minor pentatonic), an octave down, one
// every two beats at about 90 beats a minute, in a phrase that comes round every four bars, played
// into a long dark room and mixed far under the clip's real sounds.
//
// This file is the pure part: when each note falls, how the room's tail is folded back onto the
// start (so a looping clip's bed loops too), and how the bed is laid under the finished mix. The
// notes themselves are played by the game's own sound engine (web/src/studio/audio.ts).
import { CEILING_DB, TARGET_LUFS, integratedLufs, limit, master, peakDb } from './loudness.js';
import type { Mastered } from './loudness.js';

export const BED = Object.freeze({
  /** Beats a minute, give or take: the tempo bends a little so a clip holds a whole number of notes. */
  bpm: 90,
  /** One note every two beats; eight of them make the four-bar phrase. */
  beatsPerNote: 2,
  notesPerPhrase: 8,
  /** The game's own voice for a glass note, and how far down it is played. */
  voice: 'paint',
  semis: -12,
  /**
   * How loud the bed sits in the finished clip (the clip itself is at about -14). Measured the way a
   * loudness meter does, which reads the notes rather than the long tails between them: between two
   * notes the bed is nearer -37 dB, a good 20 dB under the clip's own sounds. One number to turn.
   */
  lufs: -27,
  /** How long the room rings, in seconds. */
  roomSeconds: 6,
});

/**
 * The four-bar phrases: steps of the game's key (0 is its root), -1 is a rest. Slow, open shapes
 * that never land twice on the same note in a row, so the bed drifts and never becomes a tune.
 */
export const BED_PHRASES: readonly (readonly number[])[] = Object.freeze([
  [0, 4, 2, -1, 3, 1, 4, -1],
  [2, -1, 4, 5, -1, 3, 0, -1],
  [0, 2, -1, 4, 2, -1, 1, 3],
  [4, -1, 3, 2, -1, 0, 2, -1],
]);

export type BedNote = { at: number; step: number; gain: number };

/** The tempo a clip's bed is played at: the nearest to 90 that fits a whole number of notes. */
export const bedTempo = (durationMs: number): { notes: number; noteMs: number; bpm: number } => {
  const ideal = (60_000 / BED.bpm) * BED.beatsPerNote;
  const notes = Math.max(1, Math.round(durationMs / ideal));
  const noteMs = durationMs / notes;
  return { notes, noteMs, bpm: (60_000 * BED.beatsPerNote) / noteMs };
};

/** Every note of a clip's bed. `pick` chooses the phrase (the clip's number), so clips differ. */
export const bedNotes = (durationMs: number, pick = 0): BedNote[] => {
  const { notes, noteMs } = bedTempo(durationMs);
  const phrase = BED_PHRASES[((pick % BED_PHRASES.length) + BED_PHRASES.length) % BED_PHRASES.length]!;
  const out: BedNote[] = [];
  for (let i = 0; i < notes; i++) {
    const step = phrase[i % BED.notesPerPhrase]!;
    if (step < 0) continue;
    // the first note of each bar leans in a little; the rest sit back
    out.push({ at: Math.round(i * noteMs), step, gain: i % 2 === 0 ? 1 : 0.78 });
  }
  return out;
};

/**
 * Fold everything after `loop` samples back onto the start: the room's tail from the end of the
 * clip rings on under its beginning, so when the clip loops the bed has no seam.
 */
export const foldTail = (channels: readonly Float32Array[], loop: number): Float32Array[] =>
  channels.map((c) => {
    const out = new Float32Array(loop);
    for (let i = 0; i < c.length; i++) out[i % loop] = out[i % loop]! + c[i]!;
    return out;
  });

/**
 * Lay the bed under a finished mix: the bed is brought to its own quiet level and added, and the
 * whole is brought to the target and under the ceiling once more.
 */
export const underlay = (mix: Mastered, bed: readonly Float32Array[], sampleRate: number, bedLufs: number = BED.lufs, targetLufs: number = TARGET_LUFS): Mastered => {
  const level = integratedLufs(bed, sampleRate);
  if (!Number.isFinite(level)) return mix;
  const g = 10 ** ((bedLufs - level) / 20);
  const channels: Float32Array[] = mix.channels.map((c, ch) => {
    const b = bed[Math.min(ch, bed.length - 1)]!;
    const out = new Float32Array(c.length);
    for (let i = 0; i < c.length; i++) out[i] = c[i]! + (b[i] ?? 0) * g;
    return out;
  });
  // The bed fills what were silences, and a loudness meter counts those quiet stretches in: the same
  // clip now reads up to a decibel lower. So the whole is brought to the target once more (the bed
  // comes up by that same hair), and the ceiling is held again.
  const again = master(channels, sampleRate, targetLufs, CEILING_DB);
  // (already at the target, the whole is left as it is: then the ceiling is still held here)
  const held = peakDb(again.channels) > CEILING_DB ? limit(again.channels, sampleRate, CEILING_DB) : again.channels;
  return { channels: held, lufs: integratedLufs(held, sampleRate), peakDb: peakDb(held), gainDb: mix.gainDb + again.gainDb };
};
