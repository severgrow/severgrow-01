// THE SCORE — three more voices, in plain maths (the lead's own voice is src/studio/synth.ts).
//
// Owner, 2026-12-12: "another 2 different sounding instruments inspired by different analog
// synthesisors".
//
// The lead already is the EAST-COAST voice: sawtooth oscillators into a transistor-ladder filter,
// the Minimoog's shape. The two new ones are chosen to be as unlike it, and each other, as analog
// synthesizers get:
//
//   * THE PAD is a STRING MACHINE in the manner of the Roland Juno and the Solina: one sawtooth and
//     one pulse whose width slowly moves, a soft sub an octave below, a plain four-stage low-pass
//     that opens slowly, a slow attack and a long release, and then THE CHORUS: the signal is heard
//     again through two very short delays that sweep against each other, one for each ear, which
//     is the whole of that famous wide shimmer. It holds two or three notes and marks the key.
//   * THE PLUCK is a WEST-COAST voice in the manner of Buchla's Music Easel: a sine wave, briefly
//     bent by a second one, folded back on itself (a wavefolder adds overtones by folding the wave,
//     where a Moog removes them by filtering), through a LOW-PASS GATE: one envelope that opens
//     loudness and brightness together and lets go the way a struck thing does, fast and then slow.
//     It sounds like wood or a drop of water, not like a synthesizer.
//   * THE GLASS is the bed's note, rebuilt from measurement of the game's own `glass.mp3` (each of
//     its nine notes is a pure tone with one partial 2.76 times above it, about 21 dB down, and a
//     quarter-second ring): so the whole score is plain maths and the same on every engine.
//
// Pure and deterministic: the same notes and seed give the same samples.
import { blep, lcg } from '../studio/synth.js';

/** A note for a voice: seconds from the start, seconds held, pitch, how hard (0..1). */
export type VoiceNote = { at: number; dur: number; hz: number; vel: number };

const TWO_PI = Math.PI * 2;

// ── THE GLASS (the bed) ─────────────────────────────────────────────────────────────────────────

export const GLASS = Object.freeze({
  /** The one overtone, as a multiple of the note, and its level (measured on glass.mp3: 2.76, -18 to -25 dB). */
  partial: 2.76,
  partialDb: -21,
  /** Seconds to full (the recording's few ms, slowed with the pitch an octave and three semitones down). */
  attack: 0.012,
  /** Time constants of the ring: -20 dB after 0.62 s for the note, sooner for the overtone. */
  decay: 0.27,
  partialDecay: 0.17,
});

/** The bed's notes, one channel, `seconds` long. */
export const renderGlass = (notes: readonly VoiceNote[], seconds: number, sampleRate: number, seed = 1): Float32Array => {
  const n = Math.max(0, Math.ceil(seconds * sampleRate));
  const out = new Float32Array(n);
  const rand = lcg(seed ^ 0x61a55);
  const partial = 10 ** (GLASS.partialDb / 20);
  for (const note of notes) {
    const start = Math.round(note.at * sampleRate);
    const cents = (rand() - 0.5) * 4;
    const hz = note.hz * 2 ** (cents / 1200);
    const p1 = rand() * TWO_PI;
    const p2 = rand() * TWO_PI;
    const len = Math.min(n - start, Math.ceil(GLASS.decay * 9.5 * sampleRate));
    const w1 = (TWO_PI * hz) / sampleRate;
    const w2 = w1 * GLASS.partial;
    const d1 = Math.exp(-1 / (GLASS.decay * sampleRate));
    const d2 = Math.exp(-1 / (GLASS.partialDecay * sampleRate));
    const rise = Math.max(1, Math.round(GLASS.attack * sampleRate));
    let e1 = note.vel;
    let e2 = note.vel * partial;
    for (let i = 0; i < len; i++) {
      const a = i < rise ? 0.5 - 0.5 * Math.cos((Math.PI * i) / rise) : 1;
      out[start + i] = out[start + i]! + a * (e1 * Math.sin(w1 * i + p1) + e2 * Math.sin(w2 * i + p2));
      e1 *= d1;
      e2 *= d2;
    }
  }
  return out;
};

// ── THE PAD (a string machine and its chorus) ───────────────────────────────────────────────────

export const PAD = Object.freeze({
  /** The mix into the filter: sawtooth, moving pulse, and the soft sub an octave down. */
  saw: 0.5,
  pulse: 0.34,
  sub: 0.12,
  /** The pulse's width moves between 0.5 - depth and 0.5 + depth, this many times a second. */
  pwmHz: 0.27,
  pwmDepth: 0.2,
  /** Each note sits this far off, and wanders this far, in cents. */
  slopCents: 3,
  driftCents: 2.5,
  /** The low-pass: where it rests for A3, how far a held note opens it (octaves), how much it follows the keyboard. */
  cutoffHz: 430,
  refHz: 220,
  openOctaves: 1.1,
  keyTrack: 0.5,
  /** Seconds for the loudness to arrive and to leave, and for the filter to open. */
  attack: 1.4,
  release: 2.8,
  filterAttack: 2.4,
  /** Everything under this is taken out: the bed owns the low end. */
  highpassHz: 170,
  /** THE CHORUS: two delays swept by one slow triangle, opposite ways for the two ears. */
  chorusHz: 0.513,
  chorusMs: 3.6,
  chorusDepthMs: 1.85,
  chorusWet: 0.75,
});

/** The pad's notes: left and right, `seconds` long. */
export const renderPad = (notes: readonly VoiceNote[], seconds: number, sampleRate: number, seed = 1): [Float32Array, Float32Array] => {
  const n = Math.max(0, Math.ceil(seconds * sampleRate));
  const dry = new Float32Array(n);
  const rand = lcg(seed ^ 0x9ad5);
  const aC = 1 - Math.exp(-1 / ((PAD.attack / 2.6) * sampleRate));
  const rC = 1 - Math.exp(-1 / ((PAD.release / 3.2) * sampleRate));
  const fC = 1 - Math.exp(-1 / ((PAD.filterAttack / 2.6) * sampleRate));
  const CTRL = 32;
  for (const note of notes) {
    const start = Math.round(note.at * sampleRate);
    const hold = Math.round(note.dur * sampleRate);
    const len = Math.min(n - start, hold + Math.ceil(PAD.release * 2.4 * sampleRate));
    if (len <= 0) continue;
    const slop = (rand() - 0.5) * 2 * PAD.slopCents;
    const dRate = 0.08 + rand() * 0.09;
    const dPhase = rand() * TWO_PI;
    const pwPhase = rand() * TWO_PI;
    let ph = rand();
    let sub = rand();
    let env = 0;
    let fenv = 0;
    let inc = note.hz / sampleRate;
    let width = 0.5;
    let g = 0.05;
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let s4 = 0;
    const track = (note.hz / PAD.refHz) ** PAD.keyTrack;
    for (let i = 0; i < len; i++) {
      if (i % CTRL === 0) {
        const t = (start + i) / sampleRate;
        inc = (note.hz * 2 ** ((slop + PAD.driftCents * Math.sin(TWO_PI * dRate * t + dPhase)) / 1200)) / sampleRate;
        width = 0.5 + PAD.pwmDepth * Math.sin(TWO_PI * PAD.pwmHz * t + pwPhase);
        const hz = PAD.cutoffHz * track * 2 ** (PAD.openOctaves * fenv * (0.5 + 0.5 * note.vel));
        g = 1 - Math.exp((-TWO_PI * Math.min(hz, sampleRate * 0.4)) / sampleRate);
      }
      const held = i < hold;
      env += held ? (1 - env) * aC : -env * rC;
      fenv += held ? (1 - fenv) * fC : -fenv * rC;
      ph += inc;
      if (ph >= 1) ph -= 1;
      sub += inc * 0.5;
      if (sub >= 1) sub -= 1;
      const saw = 2 * ph - 1 - blep(ph, inc);
      // a pulse is one sawtooth minus the same one a little later
      let p2 = ph + width;
      if (p2 >= 1) p2 -= 1;
      const pulse = saw - (2 * p2 - 1 - blep(p2, inc));
      const x = PAD.saw * saw + PAD.pulse * pulse + PAD.sub * Math.sin(TWO_PI * sub);
      s1 += g * (x - s1);
      s2 += g * (s1 - s2);
      s3 += g * (s2 - s3);
      s4 += g * (s3 - s4);
      dry[start + i] = dry[start + i]! + s4 * env * (0.45 + 0.55 * note.vel);
    }
  }
  // the low end out (two one-pole high-passes), then the chorus
  const hp = 1 - Math.exp((-TWO_PI * PAD.highpassHz) / sampleRate);
  let l1 = 0;
  let l2 = 0;
  for (let i = 0; i < n; i++) {
    l1 += (dry[i]! - l1) * hp;
    const a = dry[i]! - l1;
    l2 += (a - l2) * hp;
    dry[i] = a - l2;
  }
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const base = (PAD.chorusMs / 1000) * sampleRate;
  const depth = (PAD.chorusDepthMs / 1000) * sampleRate;
  const step = PAD.chorusHz / sampleRate;
  let lfo = 0.25;
  const read = (pos: number): number => {
    if (pos < 1) return 0;
    const i0 = Math.floor(pos);
    const f = pos - i0;
    return dry[i0]! + f * ((dry[i0 + 1] ?? 0) - dry[i0]!);
  };
  for (let i = 0; i < n; i++) {
    lfo += step;
    if (lfo >= 1) lfo -= 1;
    const tri = 4 * Math.abs(lfo - 0.5) - 1;
    left[i] = dry[i]! + PAD.chorusWet * read(i - base - depth * tri);
    right[i] = dry[i]! + PAD.chorusWet * read(i - base + depth * tri);
  }
  return [left, right];
};

// ── THE PLUCK (a folded sine through a low-pass gate) ───────────────────────────────────────────

export const PLUCK = Object.freeze({
  /** How far the sine is folded back on itself when struck hardest (0 is a plain sine). */
  fold: 1.25,
  /** The bend at the strike: a second sine at this multiple, this deep, gone in this many seconds. */
  bendRatio: 2,
  bendIndex: 1.1,
  bendDecay: 0.03,
  /** The gate: seconds to open, then it lets go fast, then slowly (their time constants, and the slow part's share). */
  attack: 0.0016,
  fast: 0.055,
  slow: 0.36,
  slowShare: 0.26,
  /** The gate's low-pass: closed, and how far it opens when struck hardest. */
  cutoffLow: 240,
  cutoffOpen: 5200,
  /** The pitch starts this many cents sharp and settles in this many seconds (the knock of wood). */
  knockCents: 16,
  knockDecay: 0.012,
  slopCents: 2,
});

/** The pluck's notes, one channel, `seconds` long. */
export const renderPluck = (notes: readonly VoiceNote[], seconds: number, sampleRate: number, seed = 1): Float32Array => {
  const n = Math.max(0, Math.ceil(seconds * sampleRate));
  const out = new Float32Array(n);
  const rand = lcg(seed ^ 0xb0c1a);
  const rise = Math.max(1, Math.round(PLUCK.attack * sampleRate));
  const dFast = Math.exp(-1 / (PLUCK.fast * sampleRate));
  const dSlow = Math.exp(-1 / (PLUCK.slow * sampleRate));
  const dFold = Math.exp(-1 / (0.09 * sampleRate));
  const dBend = Math.exp(-1 / (PLUCK.bendDecay * sampleRate));
  const dKnock = Math.exp(-1 / (PLUCK.knockDecay * sampleRate));
  const CTRL = 8;
  for (const note of notes) {
    const start = Math.round(note.at * sampleRate);
    const len = Math.min(n - start, Math.ceil(PLUCK.slow * 8 * sampleRate));
    if (len <= 0) continue;
    const vel = Math.max(0, Math.min(1, note.vel));
    const hz = note.hz * 2 ** (((rand() - 0.5) * 2 * PLUCK.slopCents) / 1200);
    const w = (TWO_PI * hz) / sampleRate;
    let phase = rand() * TWO_PI;
    let eFast = 1 - PLUCK.slowShare;
    let eSlow = PLUCK.slowShare;
    let fold = PLUCK.fold * vel * vel;
    let bend = PLUCK.bendIndex * vel;
    let knock = PLUCK.knockCents;
    let g = 0.5;
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < len; i++) {
      const e = (eFast + eSlow) * (i < rise ? i / rise : 1);
      if (i % CTRL === 0) {
        const fc = PLUCK.cutoffLow + PLUCK.cutoffOpen * e * Math.sqrt(e) * (0.2 + 0.8 * vel);
        g = 1 - Math.exp((-TWO_PI * Math.min(fc, sampleRate * 0.4)) / sampleRate);
      }
      phase += w * (1 + knock * 0.0005776);
      if (phase > TWO_PI) phase -= TWO_PI;
      const x = Math.sin(phase + bend * Math.sin(PLUCK.bendRatio * phase));
      // the folder: past its edge the wave turns back instead of going on
      const y = Math.sin((Math.PI / 2) * (1 + fold) * x);
      s1 += g * (y - s1);
      s2 += g * (s1 - s2);
      out[start + i] = out[start + i]! + s2 * e * (0.35 + 0.65 * vel);
      eFast *= dFast;
      eSlow *= dSlow;
      fold *= dFold;
      bend *= dBend;
      knock *= dKnock;
    }
  }
  return out;
};
