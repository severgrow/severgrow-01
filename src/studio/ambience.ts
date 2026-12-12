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
import { BED } from '../music/bed.js';

// The bed's own notes are shared with the game's music (src/music/bed.ts); handed on unchanged.
export { BED, BED_PHRASES, bedNotes, bedTempo, foldTail } from '../music/bed.js';
export type { BedNote } from '../music/bed.js';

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
  return settle(channels, mix.gainDb, sampleRate, targetLufs);
};

/**
 * The bed fills what were silences, and a loudness meter counts those quiet stretches in: the same
 * clip now reads up to a decibel lower. So the whole is brought to the target once more (the bed
 * comes up by that same hair), and the ceiling is held again.
 */
const settle = (channels: Float32Array[], gainDb: number, sampleRate: number, targetLufs: number): Mastered => {
  const again = master(channels, sampleRate, targetLufs, CEILING_DB);
  // (already at the target, the whole is left as it is: then the ceiling is still held here)
  const held = peakDb(again.channels) > CEILING_DB ? limit(again.channels, sampleRate, CEILING_DB) : again.channels;
  return { channels: held, lufs: integratedLufs(held, sampleRate), peakDb: peakDb(held), gainDb: gainDb + again.gainDb };
};

// ── THE SCORE: the bed and the lead together, stepping back under the clip's own sounds ──────────
//
// Owner, 2026-12-11: "consider some sound effects on both sounds etc so it sounds really finished
// designed composed but lowkey and not distracting". With the melody on, the two music layers are
// treated as one quiet score: each at its own level, both in the same room (audio.ts), and both
// leaning back a few decibels whenever the game's own sounds play, then coming forward again in
// the gaps: what a mixing desk calls ducking. With the melody off nothing here runs, and the bed
// is laid exactly as before.

export const SCORE = Object.freeze({
  /** How far the music steps back under the clip's sounds, in dB. */
  duckDb: 3,
  /** It starts to step back when those sounds pass the first level (dBFS) and is fully back at the second. */
  duckFrom: -40,
  duckFull: -20,
  /** How fast it goes back, and how slowly it returns (ms). */
  attackMs: 30,
  releaseMs: 550,
});

/**
 * A gain for every sample of the music, from the clip's own sounds: 1 in the gaps, down to
 * `duckDb` under them. For a looping clip the curve at the start already knows how the clip ends.
 */
export const duckCurve = (mix: readonly Float32Array[], sampleRate: number, loop = false, duckDb: number = SCORE.duckDb): Float32Array => {
  const n = mix[0]?.length ?? 0;
  const out = new Float32Array(n).fill(1);
  if (n === 0 || !(duckDb > 0)) return out;
  const BLOCK = 64;
  const blocks = Math.ceil(n / BLOCK);
  const hold = Math.exp(-BLOCK / (sampleRate * 0.12));
  const aC = 1 - Math.exp(-BLOCK / ((sampleRate * SCORE.attackMs) / 1000));
  const rC = 1 - Math.exp(-BLOCK / ((sampleRate * SCORE.releaseMs) / 1000));
  let env = 0;
  let back = 0;
  const gains = new Float32Array(blocks + 1);
  // a looping clip is walked twice: the first walk only brings the follower to where the clip ends
  for (let pass = loop ? 0 : 1; pass < 2; pass++) {
    for (let b = 0; b < blocks; b++) {
      let top = 0;
      const end = Math.min(n, (b + 1) * BLOCK);
      for (const c of mix) for (let i = b * BLOCK; i < end; i++) top = Math.max(top, Math.abs(c[i]!));
      env = top > env ? top : env * hold;
      const level = 20 * Math.log10(env + 1e-9);
      const want = duckDb * Math.max(0, Math.min(1, (level - SCORE.duckFrom) / (SCORE.duckFull - SCORE.duckFrom)));
      back += (want - back) * (want > back ? aC : rC);
      gains[b + 1] = 10 ** (-back / 20);
    }
    gains[0] = loop ? gains[blocks]! : 1;
  }
  if (!loop) gains[0] = gains[1]!;
  for (let b = 0; b < blocks; b++) {
    const from = gains[b]!;
    const step = (gains[b + 1]! - from) / BLOCK;
    const end = Math.min(n, (b + 1) * BLOCK);
    for (let i = b * BLOCK, k = 0; i < end; i++, k++) out[i] = from + step * k;
  }
  return out;
};

export type ScoreLayer = { channels: readonly Float32Array[]; /** How loud this layer sits in the finished clip. */ lufs: number };

/**
 * Lay the score under a finished mix: every layer is brought to its own level, together they step
 * back under the clip's sounds, and the whole is brought to the target and under the ceiling.
 */
export const underscore = (mix: Mastered, layers: readonly ScoreLayer[], sampleRate: number, o: { loop?: boolean; duckDb?: number; targetLufs?: number } = {}): Mastered => {
  const n = mix.channels[0]?.length ?? 0;
  const music: Float32Array[] = mix.channels.map(() => new Float32Array(n));
  let any = false;
  for (const layer of layers) {
    const level = integratedLufs(layer.channels, sampleRate);
    if (!Number.isFinite(level)) continue;
    any = true;
    const g = 10 ** ((layer.lufs - level) / 20);
    music.forEach((m, ch) => {
      const src = layer.channels[Math.min(ch, layer.channels.length - 1)]!;
      for (let i = 0; i < n; i++) m[i] = m[i]! + (src[i] ?? 0) * g;
    });
  }
  if (!any) return mix;
  const duck = duckCurve(mix.channels, sampleRate, o.loop === true, o.duckDb ?? SCORE.duckDb);
  const channels = mix.channels.map((c, ch) => {
    const m = music[ch]!;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = c[i]! + m[i]! * duck[i]!;
    return out;
  });
  return settle(channels, mix.gainDb, sampleRate, o.targetLufs ?? TARGET_LUFS);
};
