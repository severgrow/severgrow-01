// THE BAND's instruments, in plain maths (band.ts says who they are and what they play).
//
//   the keys        a tine struck by a hammer (a sine bent by a sine), leaning from ear to ear
//   the flute       breath across bamboo: air first, then the note scooped up into place, a slow shake
//   the felt        a small piano with felt before its strings: two strings a hair apart to every note, the
//                   overtones a little sharp as real strings are, and gone long before the note is
//   the bowed glass a wet finger round the rim: no beginning to hear, it only arrives; it shimmers and leaves slowly
//   the low         a soft round note at the bottom, nearly a sine
//
// (The clay drum, the shaker, the wooden block, the bamboo and the bronze bowl of 2026-12-22 are gone: owner,
// 2026-12-31, "remove percussion from the music".) Pure and deterministic: the same notes give the same samples.
import { lcg } from './synth.js';
import type { VoiceNote } from './voices.js';

const TWO_PI = Math.PI * 2;

/** A decaying sine added to `out` from `start`: two multiplications a sample, no call to Math.sin. */
const ring = (out: Float32Array, start: number, len: number, w: number, phase: number, amp: number, decay: number, rise: number, off: number, gone: number): void => {
  const k = 2 * Math.cos(w);
  let a = Math.sin(phase - w), b = Math.sin(phase - 2 * w), e = amp;
  for (let i = 0; i < len; i++) {
    const v = k * a - b; b = a; a = v;
    out[start + i] = out[start + i]! + v * e * (i < rise ? 0.5 - 0.5 * Math.cos(Math.PI * i / rise) : 1);
    e *= i > off ? gone : decay;
  }
};

/** The felt piano: left and right (low notes a little to the left, as at the keyboard). */
export const renderFelt = (notes: readonly VoiceNote[], seconds: number, sampleRate: number, seed = 1): [Float32Array, Float32Array] => {
  const n = Math.max(0, Math.ceil(seconds * sampleRate)), left = new Float32Array(n), right = new Float32Array(n), rand = lcg(seed ^ 0xfe17);
  const gone = Math.exp(-1 / (0.22 * sampleRate)), one = new Float32Array(Math.ceil(7 * sampleRate));
  for (const note of notes) {
    const start = Math.round(note.at * sampleRate), len = Math.min(n - start, one.length, Math.ceil((note.dur + 1.1) * sampleRate));
    if (len <= 0) continue;
    one.fill(0, 0, len);
    const soft = 0.35 + 0.65 * note.vel, off = note.dur * sampleRate, rise = (0.011 - 0.005 * note.vel) * sampleRate, low = (185 / note.hz) ** 0.45;
    for (let k = 1; k <= 7; k++) {
      const hz = note.hz * k * Math.sqrt(1 + 0.00042 * k * k);
      if (hz > sampleRate * 0.42) break;
      // (felt: every overtone well under the one before, less so the harder it is played)
      const amp = 0.5 * note.vel * soft ** (k - 1) / k ** 1.75 * (0.85 + rand() * 0.3), life = 1.9 * low / k ** 0.85;
      for (const cents of [-0.7, 0.9]) ring(one, 0, len, TWO_PI * hz * 2 ** (cents / 1200) / sampleRate, rand() * 0.5, amp / 2, Math.exp(-1 / (life * sampleRate)), rise, off, gone);
    }
    const pan = Math.max(-0.3, Math.min(0.3, Math.log2(note.hz / 330) * 0.22)), gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) { left[start + i] = left[start + i]! + one[i]! * gl; right[start + i] = right[start + i]! + one[i]! * gr; }
  }
  return [left, right];
};

/** The bowed glass: left and right (its two tones lean apart). */
export const renderBowed = (notes: readonly VoiceNote[], seconds: number, sampleRate: number, seed = 1): [Float32Array, Float32Array] => {
  const n = Math.max(0, Math.ceil(seconds * sampleRate)), left = new Float32Array(n), right = new Float32Array(n), rand = lcg(seed ^ 0xb0ed);
  for (const note of notes) {
    const start = Math.round(note.at * sampleRate), len = Math.min(n - start, Math.ceil((note.dur + 1.6) * sampleRate)), hold = note.dur * sampleRate;
    const arrive = 1 - Math.exp(-1 / (Math.min(0.34, note.dur * 0.3) * sampleRate)), leave = Math.exp(-1 / (0.42 * sampleRate));
    const beat = 2 ** (1.6 / 1200), shimmer = 0.9 + rand() * 0.8, slow = rand() * TWO_PI;
    let a = rand() * TWO_PI, b = rand() * TWO_PI, env = 0, wa = 0, wb = 0, sway = 1;
    for (let i = 0; i < len; i++) {
      if (i % 32 === 0) {
        const t = i / sampleRate, w = TWO_PI * note.hz * 2 ** (3.5 * Math.sin(TWO_PI * 0.7 * t + slow) / 1200) / sampleRate;
        wa = w; wb = w * beat; sway = 0.86 + 0.14 * Math.sin(TWO_PI * shimmer * t + slow);
      }
      a += wa; b += wb;
      env = i < hold ? env + (1 - env) * arrive : env * leave;
      const g = env * sway * (0.3 + 0.7 * note.vel) * 0.34, over = 0.09 * env * Math.sin(2 * a) + 0.035 * env * Math.sin(3 * b);
      const x = Math.sin(a), y = Math.sin(b);
      left[start + i] = left[start + i]! + g * (x + 0.45 * y + over); right[start + i] = right[start + i]! + g * (y + 0.45 * x + over);
    }
  }
  return [left, right];
};

/** The low note, one channel. */
export const renderLow = (notes: readonly VoiceNote[], seconds: number, sampleRate: number, seed = 1): Float32Array => {
  const n = Math.max(0, Math.ceil(seconds * sampleRate)), out = new Float32Array(n), rand = lcg(seed ^ 0x10e);
  const arrive = 1 - Math.exp(-1 / (0.3 * sampleRate)), leave = Math.exp(-1 / (0.55 * sampleRate));
  for (const note of notes) {
    const start = Math.round(note.at * sampleRate), len = Math.min(n - start, Math.ceil((note.dur + 2.6) * sampleRate)), hold = note.dur * sampleRate;
    const w = TWO_PI * note.hz / sampleRate;
    let phase = rand() * TWO_PI, env = 0;
    for (let i = 0; i < len; i++) {
      phase += w; env = i < hold ? env + (1 - env) * arrive : env * leave;
      // (its octave and twelfth are what a small speaker can play of it)
      out[start + i] = out[start + i]! + env * note.vel * (0.6 * Math.sin(phase) + 0.2 * Math.sin(2 * phase) + 0.07 * Math.sin(3 * phase));
    }
  }
  return out;
};

/** The electric piano: left and right (it leans slowly from ear to ear). */
export const renderKeys = (notes: readonly VoiceNote[], seconds: number, sampleRate: number, seed = 1): [Float32Array, Float32Array] => {
  const n = Math.max(0, Math.ceil(seconds * sampleRate)), left = new Float32Array(n), right = new Float32Array(n), rand = lcg(seed ^ 0x71e5);
  for (const note of notes) {
    const start = Math.round(note.at * sampleRate), hold = note.dur * sampleRate, len = Math.min(n - start, Math.ceil((note.dur + 0.9) * sampleRate));
    const w = TWO_PI * note.hz * 2 ** ((rand() - 0.5) * 5 / 1200) / sampleRate;
    const body = Math.exp(-1 / (1.15 * sampleRate)), bark = Math.exp(-1 / (0.22 * sampleRate)), ting = Math.exp(-1 / (0.045 * sampleRate)), off = Math.exp(-1 / (0.16 * sampleRate));
    let e = 1, index = 0.35 + 1.1 * note.vel * note.vel, t = 0.16 * note.vel, phase = rand();
    for (let i = 0; i < len; i++) {
      phase += w;
      const s = (Math.sin(phase + index * Math.sin(phase)) + t * Math.sin(phase * 7.03)) * e * note.vel * Math.min(1, i / (0.003 * sampleRate));
      const lean = 0.2 * Math.sin(TWO_PI * 3.4 * (start + i) / sampleRate);
      left[start + i] = left[start + i]! + s * (0.5 + lean); right[start + i] = right[start + i]! + s * (0.5 - lean);
      e *= i > hold ? off : body; index = 0.12 + (index - 0.12) * bark; t *= ting;
    }
  }
  return [left, right];
};

/** The bamboo flute, one channel: one player, so a note slides out of the one before it. */
export const renderFlute = (notes: readonly VoiceNote[], seconds: number, sampleRate: number, seed = 1): Float32Array => {
  const n = Math.max(0, Math.ceil(seconds * sampleRate)), out = new Float32Array(n), rand = lcg(seed ^ 0xf107);
  notes.forEach((note, k) => {
    const start = Math.round(note.at * sampleRate), next = notes[k + 1];
    const held = Math.max(0.16, Math.min(note.dur, next ? next.at - note.at : note.dur)), len = Math.min(n - start, Math.ceil((held + 0.4) * sampleRate));
    const before = notes[k - 1], near = !!before && note.at - (before.at + before.dur) < 0.12;
    const from = near ? Math.max(-300, Math.min(300, 1200 * Math.log2(before.hz / note.hz))) : -70 - rand() * 40;
    const rate = 4.3 + rand() * 0.7, depth = 9 + rand() * 9, rise = near ? 0.03 : 0.085, wander = rand() * TWO_PI;
    let phase = rand() * TWO_PI, r1 = 0, r2 = 0, slow = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate, shake = depth * Math.min(1, Math.max(0, t - 0.28) / 0.6) * Math.sin(TWO_PI * rate * t);
      const hz = note.hz * 2 ** ((from * Math.exp(-t / 0.05) + shake + 4 * Math.sin(1.7 * t + wander)) / 1200);
      phase += TWO_PI * hz / sampleRate;
      const env = Math.min(1, t / rise) ** 1.5 * (t < held ? 0.86 + 0.14 * Math.sin(Math.PI * Math.min(1, t / held)) : Math.exp(-(t - held) / 0.09));
      // breath: noise through the tube's own resonance, strongest as the note begins
      const x = rand() * 2 - 1, r = 0.985, c = 2 * r * Math.cos(TWO_PI * hz * 2 / sampleRate);
      const y = x * 0.03 + c * r1 - r * r * r2; r2 = r1; r1 = y;
      slow += (x - slow) * 0.25;
      const breath = (y * 0.55 + slow * 0.05) * (0.4 + 1.1 * Math.exp(-t / 0.07));
      const tone = Math.sin(phase) + 0.2 * Math.sin(2 * phase + 0.4) + 0.13 * Math.sin(3 * phase) + 0.03 * Math.sin(4 * phase);
      out[start + i] = out[start + i]! + (tone * 0.8 + breath) * env * (0.45 + 0.55 * note.vel);
    }
  });
  return out;
};
