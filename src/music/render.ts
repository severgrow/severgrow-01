// THE SCORE — played: every voice, its echo, one room for all of them, the record's finish.
//
//   the bed (glass)  ─ soft low-pass that breathes ──────────────┐
//   the lead (ladder voice) ─ tape echo, a dotted eighth ────────┤   one six-second room
//   the pluck (low-pass gate) ─ echo, one whole beat, wide ──────┼──▶ (the bed's own:   ──▶ THE RECORD ──▶ out
//   the pad (string machine) ─ its chorus ───────────────────────┘    src/studio/room.ts)   colour, wobble, crackle
//
// The levels between the voices are fixed numbers (`MIX`), set by measurement and pinned by a test,
// so the endless score in the game keeps one balance from section to section. Everything here is
// plain maths: the same seed gives the same samples in Node, in Chromium and on the iPhone's engine.
import { foldTail } from '../studio/ambience.js';
import { LEAD } from '../studio/melody.js';
import { ECHO, renderVoice, tapeEcho } from '../studio/synth.js';
import type { Echo } from '../studio/synth.js';
import { roomWet, secondOrder } from '../studio/room.js';
import { partsOf, planClip, planStream } from './score.js';
import type { PartName, Parts, Plan, Tone } from './score.js';
import { colour, crackle, wobble } from './vinyl.js';
import { renderGlass, renderPad, renderPluck } from './voices.js';
import type { VoiceNote } from './voices.js';

export const MIX = Object.freeze({
  /** Each voice's gain into the mix (set so the voices sit at `LEVELS` under each other; a test measures it). */
  bed: 0.237,
  lead: 0.164,
  pad: 0.0443,
  pluck: 0.229,
  /** How much of the bed is heard directly; the rest of it is the room. */
  bedDry: 0.12,
  /** How much of each other voice is played into the room. */
  leadSend: 0.5,
  padSend: 0.55,
  pluckSend: 0.5,
  /** The bed's soft low-pass, and how far it breathes (octaves, once every four bars). */
  bedLowpassHz: 1500,
  bedBreath: 0.3,
  /** What goes into the room holds nothing above this; what comes out nothing below that. */
  sendLowpassHz: 3200,
  roomHighpassHz: 110,
  roomSeconds: 6,
  /** The lead and the pluck are cleared of anything below these. */
  leadHighpassHz: 150,
  pluckHighpassHz: 280,
  /** How long the music rings on after its last note is written, in seconds. */
  tail: 9,
});

/** How loud each voice sits beside the bed, in dB (LUFS, measured over a long stretch of each alone). */
export const LEVELS = Object.freeze({ bed: 0, lead: -4, pad: -7, pluck: -6 });

/**
 * How loud the whole score sits in a finished clip (the clip is at about -14 LUFS). The bed alone
 * has always sat at -27; with the other voices over it the whole reads half a decibel more.
 */
export const SCORE_LUFS = -26.5;

/** The pluck's echo: one whole beat, more repeats than the lead's, thinner, further to the sides. */
export const PLUCK_ECHO: Echo = Object.freeze({ ...ECHO, beats: 1, feedback: 0.46, wet: 0.42, lowpassHz: 2900, highpassHz: 380, cross: 0.15 });

export type RenderOptions = {
  seed?: number;
  /** The record's finish (colour, wobble; the crackle is added by the callers). On unless switched off. */
  vinyl?: boolean;
  /** Only this voice (for measuring and for listening to one alone). */
  solo?: PartName;
  /** A looping clip's length in seconds: the slow movements fit it a whole number of times. */
  loopSeconds?: number;
};

const hzOf = (semis: number): number => LEAD.rootHz * 2 ** (semis / 12);
const voiceNotes = (tones: readonly Tone[]): VoiceNote[] => tones.map((t) => ({ at: t.at / 1000, dur: t.ms / 1000, hz: hzOf(t.semis), vel: t.vel }));

/** Two one-pole low-passes in a row whose corner moves slowly (the bed's breath). */
const breathe = (x: Float32Array, sampleRate: number, restHz: number, octaves: number, periodSeconds: number, startSeconds: number): Float32Array => {
  const out = new Float32Array(x.length);
  let a = 0;
  let b = 0;
  let g = 0;
  for (let i = 0; i < x.length; i++) {
    if (i % 64 === 0) {
      const t = startSeconds + i / sampleRate;
      const hz = restHz * 2 ** (-octaves * Math.cos((2 * Math.PI * t) / periodSeconds));
      g = 1 - Math.exp((-2 * Math.PI * hz * 1.55) / sampleRate);
    }
    a += (x[i]! - a) * g;
    b += (a - b) * g;
    out[i] = b;
  }
  return out;
};

/**
 * Play a plan's parts: left and right, as long as the plan and `MIX.tail` seconds more (the echoes
 * and the room ring on there; a clip folds that back onto its start, the endless score lets it
 * ring under the next section).
 */
export const renderParts = (parts: Parts, plan: Plan, sampleRate: number, o: RenderOptions = {}): [Float32Array, Float32Array] => {
  const seed = o.seed ?? 1;
  const seconds = (plan.notes * plan.noteMs) / 1000 + MIX.tail;
  const n = Math.ceil(seconds * sampleRate);
  const beatMs = plan.noteMs / 2;
  const on = (name: PartName): boolean => o.solo === undefined || o.solo === name;
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const send = new Float32Array(n);

  if (on('bed') && parts.bed.length > 0) {
    const glass = renderGlass(voiceNotes(parts.bed), seconds, sampleRate, seed);
    // the bed breathes once every four bars (eight of its notes), darkest on the downbeat
    const soft = breathe(glass, sampleRate, MIX.bedLowpassHz, MIX.bedBreath, (8 * plan.noteMs) / 1000, plan.origin);
    for (let i = 0; i < n; i++) {
      const v = soft[i]! * MIX.bed;
      left[i] = v * MIX.bedDry;
      right[i] = v * MIX.bedDry;
      send[i] = v;
    }
  }
  /** Add a voice (left and right as played): cleared of its low end, heard directly and sent to the room. */
  const add = (l: Float32Array, r: Float32Array, gain: number, toRoom: number, highpassHz: number): void => {
    const a = highpassHz > 0 ? secondOrder(l, 'highpass', highpassHz, sampleRate) : l;
    const b = highpassHz > 0 ? secondOrder(r, 'highpass', highpassHz, sampleRate) : r;
    const mid = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      left[i] = left[i]! + a[i]! * gain;
      right[i] = right[i]! + b[i]! * gain;
      mid[i] = ((a[i]! + b[i]!) / 2) * gain * toRoom;
    }
    const dark = secondOrder(mid, 'lowpass', MIX.sendLowpassHz, sampleRate);
    for (let i = 0; i < n; i++) send[i] = send[i]! + dark[i]!;
  };
  if (on('lead') && parts.lead.length > 0) {
    const played = parts.lead.map((t) => ({ at: t.at / 1000, dur: t.ms / 1000, hz: hzOf(t.semis), vel: t.vel, slide: t.slide === true }));
    const [l, r] = tapeEcho(renderVoice(played, seconds, sampleRate, seed), sampleRate, beatMs * ECHO.beats, seed);
    add(l, r, MIX.lead, MIX.leadSend, MIX.leadHighpassHz);
  }
  if (on('pluck') && parts.pluck.length > 0) {
    const [l, r] = tapeEcho(renderPluck(voiceNotes(parts.pluck), seconds, sampleRate, seed), sampleRate, beatMs * PLUCK_ECHO.beats, seed ^ 0x5eed, PLUCK_ECHO);
    add(l, r, MIX.pluck, MIX.pluckSend, MIX.pluckHighpassHz);
  }
  if (on('pad') && parts.pad.length > 0) {
    const [l, r] = renderPad(voiceNotes(parts.pad), seconds, sampleRate, seed);
    add(l, r, MIX.pad, MIX.padSend, 0);
  }
  // one room for everything
  const [wl, wr] = roomWet(send, sampleRate, MIX.roomSeconds);
  const cl = secondOrder(wl, 'highpass', MIX.roomHighpassHz, sampleRate);
  const cr = secondOrder(wr, 'highpass', MIX.roomHighpassHz, sampleRate);
  for (let i = 0; i < n; i++) {
    left[i] = left[i]! + cl[i]!;
    right[i] = right[i]! + cr[i]!;
  }
  if (o.vinyl === false) return [left, right];
  colour([left, right], sampleRate);
  const moved = wobble([left, right], sampleRate, { seed, startSeconds: plan.origin, ...(o.loopSeconds ? { loopSeconds: o.loopSeconds } : {}) });
  return [moved[0]!, moved[1]!];
};

export type ClipScoreOptions = { loop?: boolean; vinyl?: boolean; solo?: PartName };

/**
 * A CLIP'S WHOLE SCORE: planned for its length (one key, or two when it is long enough), played,
 * its tail folded back onto its start so a loop has no seam, the crackle laid over it. Left and
 * right, exactly as long as the clip.
 */
export const clipScore = (durationMs: number, seed: number, sampleRate: number, o: ClipScoreOptions = {}): Float32Array[] => {
  const plan = planClip(durationMs, seed, o.loop !== false);
  const loop = Math.ceil((durationMs / 1000) * sampleRate);
  const vinyl = o.vinyl !== false;
  const played = renderParts(partsOf(plan), plan, sampleRate, { seed, vinyl, loopSeconds: durationMs / 1000, ...(o.solo ? { solo: o.solo } : {}) });
  const folded = foldTail(played, loop);
  if (vinyl && o.solo === undefined) {
    const [dl, dr] = crackle(loop, sampleRate, { seed, loop: true });
    for (let i = 0; i < loop; i++) {
      folded[0]![i] = folded[0]![i]! + dl[i]!;
      folded[1]![i] = folded[1]![i]! + dr[i]!;
    }
  }
  return folded;
};

export type StreamSection = {
  /** Left and right: the section, and its tail ringing on after it. */
  channels: [Float32Array, Float32Array];
  /** How long the section itself is, in seconds: the next one starts this long after this one. */
  seconds: number;
};

/**
 * ONE SECTION OF THE ENDLESS SCORE (the game): twelve bars and their tail. Sections are played each
 * `seconds` after the one before, so a tail rings under the start of the next: echoes, the room and
 * the pad's pivot chord carry straight across. A pure function of the seed and the section's number.
 */
export const streamSection = (seed: number, index: number, sampleRate: number, o: { vinyl?: boolean; solo?: PartName } = {}): StreamSection => {
  const plan = planStream(seed, index, 1);
  const seconds = (plan.notes * plan.noteMs) / 1000;
  const vinyl = o.vinyl !== false;
  const [l, r] = renderParts(partsOf(plan), plan, sampleRate, { seed, vinyl, ...(o.solo ? { solo: o.solo } : {}) });
  if (vinyl && o.solo === undefined) {
    // the crackle belongs to the section itself: the tail lies under the next section's own
    const own = Math.round(seconds * sampleRate);
    const [dl, dr] = crackle(own, sampleRate, { seed: (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0 });
    for (let i = 0; i < own; i++) {
      l[i] = l[i]! + dl[i]!;
      r[i] = r[i]! + dr[i]!;
    }
  }
  // the very end of the tail goes to nothing
  const fade = Math.min(l.length, Math.round(0.4 * sampleRate));
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    l[l.length - 1 - i] = l[l.length - 1 - i]! * g;
    r[r.length - 1 - i] = r[r.length - 1 - i]! * g;
  }
  return { channels: [l, r], seconds };
};
