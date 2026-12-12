// THE BED'S NOTES: when each of the game's glass notes falls under a piece of music, and how a
// room's tail is folded back onto the start so a loop has no seam.
//
// Owner, 2026-12-02: "quietly in the background play the notes in roughly 90 bpm every 4 bars,
// notes from the game, but an octave lower and with big reverb. Just as white-noise background but
// musical, quiet."
//
// This lived in src/studio/ambience.ts. It is here (2026-12-12) because the game's music uses it
// too, and the game never imports the Content Studio's files (tests/ci-scope.test.ts): the shared
// music maths is in src/music/, and the studio's own mixing stays in src/studio/ambience.ts, which
// hands these on unchanged. Pure and deterministic.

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
