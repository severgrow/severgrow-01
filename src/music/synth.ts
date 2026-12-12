// CONTENT STUDIO — the LEAD's instrument: one analog-style voice and its tape echo, in plain maths.
// (In src/music/ since 2026-12-12: the game's music uses it too, and the game never imports the
// Content Studio's files. src/studio/synth.ts hands it on unchanged.)
//
// Owner, 2026-12-11: "moog quality synths, but organic sounding ... consider some sound effects ...
// so it sounds really finished designed composed but lowkey and not distracting".
//
// What makes that kind of instrument sound the way it does, and what is modelled here:
//
//   * TWO SAWTOOTH OSCILLATORS a few cents apart and a triangle under them. Each drifts in pitch
//     on its own, slowly, by a cent or three; every struck note lands a hair off. Edges are
//     band-limited (polyBLEP) and the whole voice runs at twice the sample rate, so nothing folds
//     back as the glassy fizz of a cheap digital saw.
//   * THE LADDER FILTER: four one-pole stages in a row, each one saturating (tanh), with a little
//     of the output fed back for resonance: the transistor-ladder shape (after Huovilainen's
//     non-linear model). It opens a little on every note and closes again, more when the note is
//     played harder, and follows the keyboard so high notes are not duller than low ones.
//   * A PLAYER: a soft attack, a long release, vibrato that only arrives once a note has been held,
//     and a glide between slurred notes.
//   * A TAPE ECHO in time with the bed (a dotted eighth-note), each repeat darker and thinner than
//     the one before, wandering slightly in pitch like tape, left then right.
//
// Pure and deterministic: the same notes and seed give the same samples. No Web Audio here, so it
// is tested in Node and could run in the game later. The room is src/studio/room.ts; the mix is in
// src/studio/ambience.ts (`underscore`) and web/src/studio/audio.ts.
import { BED, bedTempo, foldTail } from './bed.js';
import { leadHz, leadNotes } from './melody.js';
import type { LeadNote, LeadOptions } from './melody.js';
import { setInRoom } from './room.js';

export type SynthNote = {
  /** Seconds from the start. */
  at: number;
  /** Seconds the key is held. */
  dur: number;
  hz: number;
  /** 0..1 */
  vel: number;
  /** Slurred from the note before: the pitch glides and the envelopes carry on. */
  slide: boolean;
};

export const VOICE = Object.freeze({
  /** The second sawtooth sits this many cents above the first. */
  detuneCents: 5,
  /** How far each oscillator wanders on its own, and how far off a struck note may land. */
  driftCents: 2.6,
  slopCents: 1.8,
  /**
   * The mix into the filter. The second sawtooth is kept well under the first: two equal ones a few
   * cents apart throb (the whole note swells and fades twice a second); this much only shimmers.
   */
  saw: 0.55,
  saw2: 0.16,
  triangle: 0.4,
  /** A breath of noise through the filter: the air an analog voice has when its amplifier is open. */
  noise: 0.004,
  /** How hard the mix leans into the ladder (more is warmer, then dirtier). */
  drive: 0.85,
  /** The filter's resting cutoff for F#4, and how much it follows the keyboard (1 = fully). */
  cutoffHz: 700,
  refHz: 370,
  keyTrack: 0.7,
  /** How far a note opens the filter, in octaves, at full velocity; and the feedback (0..1; 1 would sing by itself). */
  envOctaves: 1.55,
  resonance: 0.19,
  /** The filter's own envelope: seconds to open, seconds (time constant) to fall, where it rests. */
  filterAttack: 0.025,
  filterDecay: 0.42,
  filterSustain: 0.3,
  /** The amplifier: seconds to full, time constant of the fall, the held level, time constant of the release. */
  attack: 0.034,
  decay: 0.7,
  sustain: 0.7,
  release: 0.26,
  /** Vibrato: its rate, its depth in cents, the seconds before it starts and the seconds it takes to arrive. */
  vibratoHz: 5.1,
  vibratoCents: 6.5,
  vibratoAfter: 0.32,
  vibratoIn: 0.55,
  /** Seconds a slurred note takes to reach its pitch. */
  glide: 0.04,
});
export type Voice = typeof VOICE;

export const ECHO = Object.freeze({
  /** The repeat, in beats of the bed: a dotted eighth-note. */
  beats: 0.75,
  /** How much of each repeat goes round again, and how loud the repeats are beside the note itself. */
  feedback: 0.4,
  wet: 0.34,
  /** Every pass loses its top and its bottom, like tape. */
  lowpassHz: 2300,
  highpassHz: 260,
  /** Tape wander: a slow wow and a faster flutter, as fractions of the delay time. */
  wow: 0.0011,
  flutter: 0.00011,
  /** How much of the left repeat is heard on the right and the other way: 0 is hard left and right. */
  cross: 0.3,
});
export type Echo = { readonly [K in keyof typeof ECHO]: number };

/** A cheap, exactly repeatable tanh: the same bits in every engine (Math.tanh is not promised to be). */
export const soft = (x: number): number => {
  if (x >= 3) return 1;
  if (x <= -3) return -1;
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
};

export const lcg = (seed: number): (() => number) => {
  let s = (seed ^ 0x2545f491) >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

/** The low-pass that halves the sample rate: 31 taps, Blackman window, cut at a quarter of the fast rate. */
const HALF: Float64Array = (() => {
  const n = 31;
  const taps = new Float64Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const k = i - (n - 1) / 2;
    const sinc = k === 0 ? 0.5 : Math.sin(Math.PI * 0.5 * k) / (Math.PI * k);
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (n - 1));
    taps[i] = sinc * w;
    sum += taps[i]!;
  }
  for (let i = 0; i < n; i++) taps[i] = taps[i]! / sum;
  return taps;
})();

/** Its taps that are not zero (in a half-band filter every second one is). */
const LIVE: number[] = Array.from(HALF, (t, i) => (Math.abs(t) > 1e-12 ? i : -1)).filter((i) => i >= 0);

/** The step a sawtooth takes at its wrap, smoothed over one sample either side (polyBLEP). */
export const blep = (t: number, dt: number): number => {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
};

/**
 * Play `notes` on the voice. Returns one channel, `seconds` long, at `sampleRate`.
 * `options.steady` switches off drift, vibrato and noise (for measuring the instrument).
 */
export const renderVoice = (notes: readonly SynthNote[], seconds: number, sampleRate: number, seed = 1, v: Voice = VOICE, options: { steady?: boolean } = {}): Float32Array => {
  const fs = sampleRate * 2;
  const n = Math.max(0, Math.ceil(seconds * sampleRate));
  const out = new Float32Array(n);
  const list = [...notes].filter((x) => x.dur > 0 && x.hz > 0).sort((a, b) => a.at - b.at);
  if (list.length === 0 || n === 0) return out;
  const rand = lcg(seed);
  const steady = options.steady === true;
  const CTRL = 16;
  const TAPS = HALF.length;
  const ring = new Float64Array(32);
  const TWO_PI = Math.PI * 2;

  // the player
  let next = 0;
  let gateOff = -1;
  let stage = 0; // 0 silent, 1 attack, 2 decay and hold, 3 release
  let fStage = 0;
  let env = 0;
  let fenv = 0;
  let vel = 0.7;
  let velNow = 0.7;
  let age = 0;
  let l2 = Math.log2(list[0]!.hz);
  let target = l2;
  let glide = 0.004;
  let slop1 = 0;
  let slop2 = 0;
  let vibScale = 1;
  // the oscillators
  let ph1 = rand();
  let ph2 = rand();
  let inc1 = 0;
  let inc2 = 0;
  let inc1To = 0;
  let inc2To = 0;
  // slow movement: two sines per oscillator, and the vibrato
  const dRate = [0.11 + rand() * 0.08, 0.23 + rand() * 0.1, 0.09 + rand() * 0.07, 0.27 + rand() * 0.1];
  const dPhase = [rand() * TWO_PI, rand() * TWO_PI, rand() * TWO_PI, rand() * TWO_PI];
  let vibPhase = rand() * TWO_PI;
  const cutPhase = rand() * TWO_PI;
  // the ladder
  let g = 0;
  let gTo = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  let s4 = 0;
  let t1 = 0;
  let t2 = 0;
  let t3 = 0;
  let t4 = 0;
  const k = 4 * v.resonance;
  const makeUp = 1 + k * 0.6;
  // envelope coefficients (per fast sample)
  const aC = 1 - Math.exp(-1.609 / (v.attack * fs));
  const dC = 1 - Math.exp(-1 / (v.decay * fs));
  const rC = 1 - Math.exp(-1 / (v.release * fs));
  const faC = 1 - Math.exp(-1.609 / (v.filterAttack * fs));
  const fdC = 1 - Math.exp(-1 / (v.filterDecay * fs));
  const frC = 1 - Math.exp(-1 / (v.release * 1.3 * fs));
  const velC = 1 - Math.exp(-1 / (0.006 * fs));
  const refL2 = Math.log2(v.refHz);
  // the output's DC blocker
  let dcIn = 0;
  let dcOut = 0;
  let noise = 0x9e3779b9 ^ seed;

  const total = n * 2 + TAPS;
  for (let i = 0; i < total; i++) {
    // ── the player's hands ──
    while (next < list.length && i >= list[next]!.at * fs) {
      const note = list[next++]!;
      const sounding = stage === 1 || stage === 2;
      target = Math.log2(note.hz);
      if (note.slide && sounding) {
        glide = v.glide;
      } else {
        // a new strike: the pitch is simply there if the voice was silent, else it moves at once
        if (env < 0.02) l2 = target;
        glide = 0.005;
        stage = 1;
        fStage = 1;
        age = 0;
        slop1 = steady ? 0 : (rand() - 0.5) * 2 * v.slopCents;
        slop2 = steady ? 0 : (rand() - 0.5) * 2 * v.slopCents;
        vibScale = 0.65 + rand() * 0.35;
      }
      vel = Math.max(0, Math.min(1, note.vel));
      gateOff = Math.round((note.at + note.dur) * fs);
    }
    if (gateOff >= 0 && i >= gateOff && (stage === 1 || stage === 2)) {
      stage = 3;
      fStage = 3;
    }
    if (stage === 0) {
      // silence: nothing to compute until the next note (the ring still takes its zero)
      ring[i & 31] = 0;
    } else {
      // ── control rate: pitch, drift, vibrato, cutoff ──
      if (i % CTRL === 0) {
        const t = i / fs;
        l2 += (target - l2) * (1 - Math.exp(-CTRL / (glide * fs)));
        let cents1 = slop1;
        let cents2 = v.detuneCents + slop2;
        if (!steady) {
          cents1 += v.driftCents * (0.6 * Math.sin(TWO_PI * dRate[0]! * t + dPhase[0]!) + 0.4 * Math.sin(TWO_PI * dRate[1]! * t + dPhase[1]!));
          cents2 += v.driftCents * (0.6 * Math.sin(TWO_PI * dRate[2]! * t + dPhase[2]!) + 0.4 * Math.sin(TWO_PI * dRate[3]! * t + dPhase[3]!));
          const depth = Math.max(0, Math.min(1, (age / fs - v.vibratoAfter) / v.vibratoIn));
          const rate = v.vibratoHz + 0.3 * Math.sin(TWO_PI * 0.13 * t + dPhase[1]!);
          vibPhase += (TWO_PI * rate * CTRL) / fs;
          const vib = v.vibratoCents * vibScale * depth * depth * Math.sin(vibPhase);
          cents1 += vib;
          cents2 += vib;
        }
        inc1To = 2 ** (l2 + cents1 / 1200) / fs;
        inc2To = 2 ** (l2 + cents2 / 1200) / fs;
        if (inc1 === 0) {
          inc1 = inc1To;
          inc2 = inc2To;
        }
        const move = steady ? 0 : 0.1 * Math.sin(TWO_PI * 0.07 * t + cutPhase);
        const hz = v.cutoffHz * 2 ** (v.keyTrack * (l2 - refL2) + v.envOctaves * fenv * (0.3 + 0.7 * velNow) + move);
        gTo = 1 - Math.exp((-TWO_PI * Math.max(60, Math.min(12_000, hz))) / fs);
        if (g === 0) g = gTo;
      }
      inc1 += (inc1To - inc1) / CTRL;
      inc2 += (inc2To - inc2) / CTRL;
      g += (gTo - g) / CTRL;
      velNow += (vel - velNow) * velC;
      age++;

      // ── envelopes ──
      if (stage === 1) {
        env += (1.25 - env) * aC;
        if (env >= 1) {
          env = 1;
          stage = 2;
        }
      } else if (stage === 2) env += (v.sustain - env) * dC;
      else {
        env -= env * rC;
        // the amplifier has closed: the voice rests (the oscillators and filter start clean on the next note)
        if (env < 1e-5) {
          env = 0;
          stage = 0;
          s1 = s2 = s3 = s4 = t1 = t2 = t3 = t4 = 0;
        }
      }
      if (fStage === 1) {
        fenv += (1.25 - fenv) * faC;
        if (fenv >= 1) {
          fenv = 1;
          fStage = 2;
        }
      } else if (fStage === 2) fenv += (v.filterSustain - fenv) * fdC;
      else fenv -= fenv * frC;

      // ── oscillators ──
      ph1 += inc1;
      if (ph1 >= 1) ph1 -= 1;
      ph2 += inc2;
      if (ph2 >= 1) ph2 -= 1;
      const saw1 = 2 * ph1 - 1 - blep(ph1, inc1);
      const saw2 = 2 * ph2 - 1 - blep(ph2, inc2);
      const tri = 4 * Math.abs(ph1 - 0.5) - 1;
      let mix = v.saw * saw1 + v.saw2 * saw2 + v.triangle * tri;
      if (!steady) {
        noise = (Math.imul(noise, 1103515245) + 12345) >>> 0;
        mix += v.noise * (noise / 2147483648 - 1);
      }

      // ── the ladder: four saturating stages, the last fed back to the first ──
      const u = soft(v.drive * mix - k * s4);
      s1 += g * (u - t1);
      t1 = soft(s1);
      s2 += g * (t1 - t2);
      t2 = soft(s2);
      s3 += g * (t2 - t3);
      t3 = soft(s3);
      s4 += g * (t3 - t4);
      t4 = soft(s4);

      ring[i & 31] = s4 * makeUp * env * (0.4 + 0.6 * velNow);
    }

    // ── halve the rate: every second fast sample, once the filter has what it needs ──
    const j = (i - (TAPS - 1)) / 2;
    if (j >= 0 && Number.isInteger(j) && j < n) {
      let acc = 0;
      for (let t = 0; t < LIVE.length; t++) acc += HALF[LIVE[t]!]! * ring[(i - LIVE[t]!) & 31]!;
      // remove any standing offset
      dcOut = acc - dcIn + 0.9995 * dcOut;
      dcIn = acc;
      // (and let it reach true silence rather than creep toward it for ever)
      if (stage === 0 && Math.abs(dcOut) < 1e-12) dcOut = 0;
      out[j] = dcOut;
    }
  }
  return out;
};

/**
 * The tape echo: `dry` in, left and right out (the note itself in the middle, its repeats to either
 * side in turn). `dry` must already be as long as the tail should ring.
 */
export const tapeEcho = (dry: Float32Array, sampleRate: number, delayMs: number, seed = 1, e: Echo = ECHO): [Float32Array, Float32Array] => {
  const n = dry.length;
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const delay = (delayMs / 1000) * sampleRate;
  if (!(delay > 8)) {
    left.set(dry);
    right.set(dry);
    return [left, right];
  }
  const size = 1 << Math.ceil(Math.log2(delay * 1.01 + 16));
  const mask = size - 1;
  const lineL = new Float32Array(size);
  const lineR = new Float32Array(size);
  const rand = lcg(seed ^ 0x7f4a7c15);
  const wowPhase = rand() * Math.PI * 2;
  const flutterPhase = rand() * Math.PI * 2;
  const wowStep = (2 * Math.PI * 0.31) / sampleRate;
  const flutterStep = (2 * Math.PI * 5.3) / sampleRate;
  const lp = 1 - Math.exp((-2 * Math.PI * e.lowpassHz) / sampleRate);
  const hp = 1 - Math.exp((-2 * Math.PI * e.highpassHz) / sampleRate);
  let lowL = 0;
  let lowR = 0;
  let floorL = 0;
  let floorR = 0;
  /** Read a line `d` samples back, between samples (cubic). */
  const read = (line: Float32Array, at: number, d: number): number => {
    const pos = at - d;
    const i0 = Math.floor(pos);
    const f = pos - i0;
    const a = line[(i0 - 1) & mask]!;
    const b = line[i0 & mask]!;
    const c = line[(i0 + 1) & mask]!;
    const dd = line[(i0 + 2) & mask]!;
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - dd + f * (3 * (b - c) + dd - a)));
  };
  for (let i = 0; i < n; i++) {
    const d = delay * (1 + e.wow * Math.sin(wowPhase + wowStep * i) + e.flutter * Math.sin(flutterPhase + flutterStep * i));
    // what comes off the tape: darker (low-pass) and thinner (the low end taken away) every pass
    const rawL = read(lineL, i, d);
    const rawR = read(lineR, i, d);
    lowL += (rawL - lowL) * lp;
    lowR += (rawR - lowR) * lp;
    floorL += (lowL - floorL) * hp;
    floorR += (lowR - floorR) * hp;
    const backL = lowL - floorL;
    const backR = lowR - floorR;
    // the note goes to the left line; each line's repeat feeds the other: left, right, left ...
    lineL[i & mask] = dry[i]! + e.feedback * soft(backR * 1.5) / 1.5;
    lineR[i & mask] = e.feedback * soft(backL * 1.5) / 1.5;
    left[i] = dry[i]! + e.wet * (backL + e.cross * backR);
    right[i] = dry[i]! + e.wet * (backR + e.cross * backL);
  }
  return [left, right];
};

/**
 * A clip's lead, played and echoed: left and right, `durationMs` plus `tailSeconds` long (the tail
 * is where the last echoes ring; the caller folds it back onto the start for a loop).
 */
export const renderLead = (notes: readonly LeadNote[], durationMs: number, tailSeconds: number, sampleRate: number, seed = 1): [Float32Array, Float32Array] => {
  const seconds = durationMs / 1000 + tailSeconds;
  const played = notes.map((n) => ({ at: n.at / 1000, dur: n.ms / 1000, hz: leadHz(n.step), vel: n.vel, slide: n.slide }));
  const dry = renderVoice(played, seconds, sampleRate, seed);
  // the echo keeps the bed's time: a dotted eighth of its beat (the bed plays one note every two beats)
  const beatMs = bedTempo(durationMs).noteMs / 2;
  return tapeEcho(dry, sampleRate, beatMs * ECHO.beats, seed);
};

/** How long after the clip the lead rings on before it is folded back: the room's six seconds and a little more. */
export const LEAD_TAIL = BED.roomSeconds + 1.5;

/**
 * A CLIP'S WHOLE LEAD LAYER: composed for the clip (src/studio/melody.ts), played and echoed, set
 * in the bed's long room (src/studio/room.ts), and its tail folded back onto the start so a loop
 * has no seam. Left and right, exactly as long as the clip. Null when the clip is too short to hold
 * a phrase. Nothing here touches the browser: the same clip gives the same samples everywhere.
 */
export const leadLayer = (durationMs: number, o: LeadOptions, sampleRate: number): Float32Array[] | null => {
  const notes = leadNotes(durationMs, o);
  if (notes.length === 0) return null;
  const [left, right] = renderLead(notes, durationMs, LEAD_TAIL, sampleRate, o.seed ?? 1);
  return foldTail(setInRoom(left, right, sampleRate), Math.ceil((durationMs / 1000) * sampleRate));
};
