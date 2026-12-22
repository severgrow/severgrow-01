// THE BAND's instruments, in plain maths (band.ts says who they are and what they play).
//
//   the clay drum   a skin has overtones that are not in tune with it (1, 1.59, 2.14, 2.65); struck in the
//                   middle it is a round low note that falls a little as it lets go, near the edge a
//                   higher open one, with the fingers a dry slap
//   the shaker      seeds in a gourd: many small grains of noise that swing one way and stop
//   the block       a hollow piece of wood: two close resonances and nothing else
//   the bamboo      a wide tube that knocks on a stone: hollow, lower, with the tube's own fifth
//   the bowl        a small bronze bowl: three pure tones, each a pair a fraction apart, so it breathes
//   the keys        a tine struck by a hammer (a sine bent by a sine), leaning from ear to ear
//   the flute       breath across bamboo: air first, then the note scooped up into place, a slow shake
//
// NO TWO STROKES ARE THE SAME: every hit has its own pitch (a few cents), its own place on the skin (how
// loud each overtone is) and its own noise. Pure and deterministic: the same hits give the same samples.
import { lcg } from './synth.js';
import type { Hit } from './band.js';
import type { VoiceNote } from './voices.js';

const TWO_PI = Math.PI * 2;
const HOME_HZ = 440 * 2 ** (-15 / 12); // F#3, the score's own root

type Mode = readonly [ratio: number, level: number, seconds: number];
const LOW: readonly Mode[] = [[1, 1, 0.2], [1.59, 0.34, 0.1], [2.14, 0.2, 0.07], [2.65, 0.1, 0.05]];
const OPEN: readonly Mode[] = [[1, 0.9, 0.13], [1.59, 0.5, 0.085], [2.14, 0.3, 0.06], [2.92, 0.14, 0.04]];
const SLAP: readonly Mode[] = [[1.59, 0.34, 0.04], [2.65, 0.3, 0.03], [3.5, 0.22, 0.022]];
const BLOCK: readonly Mode[] = [[1, 1, 0.05], [1.47, 0.6, 0.034], [2.9, 0.12, 0.014]];
const BAMBOO: readonly Mode[] = [[1, 1, 0.085], [1.52, 0.55, 0.06], [2.76, 0.26, 0.026]];
const BOWL: readonly Mode[] = [[1, 1, 1.9], [2.71, 0.32, 1.1], [5.1, 0.08, 0.5]];

export const renderHits = (hits: readonly Hit[], seconds: number, sampleRate: number, seed = 1): [Float32Array, Float32Array] => {
  const n = Math.max(0, Math.ceil(seconds * sampleRate)), left = new Float32Array(n), right = new Float32Array(n);
  hits.forEach((hit, index) => {
    const rand = lcg((seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.round(hit.at)) >>> 0);
    for (let i = 0; i < 3; i++) rand();
    const start = Math.round(hit.at / 1000 * sampleRate);
    const v = hit.vel, bend = 2 ** ((rand() - 0.5) * 26 / 1200), hz = HOME_HZ * 2 ** (hit.semis / 12) * bend;
    const gl = Math.cos((hit.pan + 1) * Math.PI / 4), gr = Math.sin((hit.pan + 1) * Math.PI / 4);
    const put = (i: number, s: number): void => { const at = start + i; if (at >= 0 && at < n) { left[at] = left[at]! + s * gl; right[at] = right[at]! + s * gr; } };
    /** A struck body: its modes, each decaying in its own time. Struck harder, its overtones come up more. */
    const body = (f0: number, modes: readonly Mode[], level: number, fall: number, attack: number): void => {
      const top = Math.max(...modes.map((m) => m[2])), len = Math.ceil(top * 7 * sampleRate), rise = Math.max(1, attack * sampleRate);
      for (const [ratio, amount, decay] of modes) {
        const d = Math.exp(-1 / (decay * sampleRate)), w = TWO_PI * f0 * ratio / sampleRate, slide = Math.exp(-1 / (0.022 * sampleRate));
        // where on the skin it is struck: each overtone a little more or less
        let env = level * amount * (ratio === 1 ? 1 : (0.45 + 0.55 * v) * (0.7 + rand() * 0.6)), phase = rand() * 0.6, extra = fall;
        for (let i = 0; i < len; i++) { phase += w * (1 + extra); extra *= slide; put(i, env * Math.sin(phase) * (i < rise ? i / rise : 1)); env *= d; }
      }
    };
    /** Noise between two corners, shaped by `shape(seconds)`. */
    const air = (lowHz: number, highHz: number, length: number, level: number, shape: (t: number) => number): void => {
      const a = 1 - Math.exp(-TWO_PI * highHz / sampleRate), b = 1 - Math.exp(-TWO_PI * lowHz / sampleRate);
      let x1 = 0, x2 = 0, y = 0;
      for (let i = 0, len = Math.ceil(length * sampleRate); i < len; i++) {
        x1 += (rand() * 2 - 1 - x1) * a; x2 += (x1 - x2) * a; y += (x2 - y) * b;
        put(i, (x2 - y) * level * shape(i / sampleRate));
      }
    };
    switch (hit.kind) {
      case 'low': { // (an octave below the key's home note, kept between 85 and 150 Hz)
        let f = hz; while (f > 150) f /= 2;
        body(f, LOW, 0.62 * v, 0.34 * v, 0.003); air(160, 1100, 0.05, 0.5 * v * v, (t) => Math.exp(-t / 0.009)); break;
      }
      case 'open': { let f = hz; while (f > 260) f /= 2; body(f, OPEN, 0.44 * v, 0.1 * v, 0.002); air(300, 1500, 0.04, 0.4 * v * v, (t) => Math.exp(-t / 0.006)); break; }
      case 'slap': body(210 * bend, SLAP, 0.5 * v, 0, 0.001); air(700, 2600, 0.09, 2.3 * v, (t) => Math.min(1, t / 0.001) * Math.exp(-t / 0.016)); break;
      case 'shake': { // the seeds swing across (a soft rise) and land together
        const swing = 0.018 + rand() * 0.016, grain = 26 + rand() * 20, at = rand() * TWO_PI;
        air(2300, 5200, 0.16, 2.9 * v, (t) => (t < swing ? (t / swing) ** 2 : Math.exp(-(t - swing) / (0.02 + 0.016 * v))) * (0.72 + 0.28 * Math.sin(TWO_PI * grain * t + at)));
        break;
      }
      case 'block': { let f = hz; while (f < 560) f *= 2; while (f > 1120) f /= 2; body(f, BLOCK, 0.4 * v, 0.02, 0.0012); break; }
      case 'bamboo': { let f = hz; while (f < 300) f *= 2; while (f > 600) f /= 2; body(f, BAMBOO, 0.62 * v, 0.03, 0.0016); air(500, 2200, 0.03, 0.7 * v, (t) => Math.exp(-t / 0.004)); break; }
      case 'bowl': body(hz, BOWL, 0.16 * v, 0, 0.012); body(hz * 1.0021, BOWL, 0.13 * v, 0, 0.012); break;
    }
  });
  return [left, right];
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
