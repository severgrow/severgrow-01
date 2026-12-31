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
import { foldTail } from './bed.js';
import { LEAD } from './melody.js';
import { ECHO, renderVoice, tapeEcho } from './synth.js';
import type { Echo } from './synth.js';
import { roomWet, secondOrder } from './room.js';
import { bandOf } from './band.js';
import { ANSWER_SECONDS, answerOf } from './band.js';
import type { Answer, Band } from './band.js';
import { renderBowed, renderFelt, renderFlute, renderKeys, renderLow } from './band-voices.js';
import type { Cue } from './place.js';
import { MOODS, partsOf, planBand, planClip, planStream } from './score.js';
import type { PartName, Parts, Plan, Style, Tone } from './score.js';
import { colour, crackle, wobble } from './vinyl.js';
import { renderGlass, renderPad, renderPluck } from './voices.js';
import type { VoiceNote } from './voices.js';

export const MIX = Object.freeze({
  /** Each voice's gain into the mix (set so the voices sit at `LEVELS` under each other; a test measures it). */
  bed: 0.237,
  lead: 0.164,
  pad: 0.0443,
  pluck: 0.229,
  /** The arp is the pluck's voice played softly, a little under the pluck. */
  arp: 0.165,
  /** How much of the bed is heard directly; the rest of it is the room. */
  bedDry: 0.12,
  /** How much of each other voice is played into the room. */
  leadSend: 0.5,
  padSend: 0.55,
  pluckSend: 0.5,
  arpSend: 0.45,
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
export const LEVELS = Object.freeze({ bed: 0, lead: -4, pad: -7, pluck: -6, /** (while it plays: a few bars in a section) */ arp: -7.5 });

/**
 * How loud the whole score sits in a finished clip (the clip is at about -14 LUFS). The bed alone
 * has always sat at -27; with the other voices over it the whole reads half a decibel more.
 */
export const SCORE_LUFS = -26.5;

/**
 * IN THE GAME (owner, 2026-12-12: "leaving space for fx sounds ... The music shouldn't be too loud
 * too, background"): the voices that carry a tune step back from the bed and the pad, the band
 * the game's taps sound in (their notes lie between about 400 and 1200 Hz) is dipped a little, and
 * the top is rolled off lower, so a tap or a click is always the brightest and nearest thing.
 */
export const GAME = Object.freeze({ lead: 0.8, pluck: 0.75, arp: 0.85, dipHz: 900, dipDb: -3, dipQ: 0.7, lowpassHz: 5200 });

/** THE BAND (band.ts): each player's level into the mix and into the room, set by measurement: each stands where the
 *  one whose notes it plays stood (the felt and the bowed glass have two jobs, so two levels), the low well under the bed. */
export const BAND_MIX = Object.freeze({
  feltBed: 0.28, feltVoice: 0.25, feltSend: 0.6, bowedBed: 0.14, bowedVoice: 0.125, bowedSend: 0.8,
  keys: 0.075, keysSend: 0.5, flute: 0.041, fluteSend: 0.85, low: 0.066, lowSend: 0.15,
});

/** The pluck's echo: one whole beat, more repeats than the lead's, thinner, further to the sides. */
export const PLUCK_ECHO: Echo = Object.freeze({ ...ECHO, beats: 1, feedback: 0.46, wet: 0.42, lowpassHz: 2900, highpassHz: 380, cross: 0.15 });
/** The arp's echo: a dotted eighth, few repeats and quiet, so its rhythm stays clear. */
export const ARP_ECHO: Echo = Object.freeze({ ...ECHO, beats: 0.75, feedback: 0.3, wet: 0.24, lowpassHz: 2600, highpassHz: 400, cross: 0.2 });

/** The band's players, by name. */
export type BandName = keyof Band;
export type RenderOptions = {
  seed?: number;
  /** The record's finish (colour, wobble; the crackle is added by the callers). On unless switched off. */
  vinyl?: boolean;
  /** Only this voice (for measuring and for listening to one alone). */
  solo?: PartName | BandName;
  /** The band, and what it plays. */
  band?: Band | null;
  /** Does the felt or the bowed glass lay the bed (else it sings)? */
  bedOf?: string;
  /** A looping clip's length in seconds: the slow movements fit it a whole number of times. */
  loopSeconds?: number;
};

const hzOf = (semis: number): number => LEAD.rootHz * 2 ** (semis / 12);
const voiceNotes = (tones: readonly Tone[]): VoiceNote[] => tones.map((t) => ({ at: t.at / 1000, dur: t.ms / 1000, hz: hzOf(t.semis), vel: t.vel }));

/** A bell-shaped cut or lift around `hz`, `db` deep, in place. */
const bell = (x: Float32Array, hz: number, db: number, q: number, sampleRate: number): void => {
  const a = 10 ** (db / 40);
  const w = (2 * Math.PI * hz) / sampleRate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const a0 = 1 + alpha / a;
  const b0 = (1 + alpha * a) / a0;
  const b1 = (-2 * cos) / a0;
  const b2 = (1 - alpha * a) / a0;
  const a2 = (1 - alpha / a) / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    let y = b0 * v + b1 * x1 + b2 * x2 - b1 * y1 - a2 * y2;
    if (Math.abs(y) < 1e-20) y = 0;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
};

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
  const on = (name: PartName | BandName): boolean => o.solo === undefined || o.solo === name;
  const game = plan.style === 'game';
  // (the game's music is played a section at a time, so a plan has one mood; `drift` changes nothing)
  const mood = MOODS[(game && plan.sections[0]?.mood) || 'drift'];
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
    add(l, r, MIX.lead * (game ? GAME.lead * mood.lead : 1), MIX.leadSend, MIX.leadHighpassHz);
  }
  if (on('pluck') && parts.pluck.length > 0) {
    const [l, r] = tapeEcho(renderPluck(voiceNotes(parts.pluck), seconds, sampleRate, seed), sampleRate, beatMs * PLUCK_ECHO.beats, seed ^ 0x5eed, PLUCK_ECHO);
    add(l, r, MIX.pluck * (game ? GAME.pluck * mood.pluckLevel : 1), MIX.pluckSend, MIX.pluckHighpassHz);
  }
  if (on('arp') && parts.arp.length > 0) {
    const [l, r] = tapeEcho(renderPluck(voiceNotes(parts.arp), seconds, sampleRate, seed ^ 0xa49), sampleRate, beatMs * ARP_ECHO.beats, seed ^ 0xa49e, ARP_ECHO);
    add(l, r, MIX.arp * (game ? GAME.arp * mood.pluckLevel : 1), MIX.arpSend, MIX.pluckHighpassHz);
  }
  if (on('pad') && parts.pad.length > 0) {
    const [l, r] = renderPad(voiceNotes(parts.pad), seconds, sampleRate, seed);
    add(l, r, MIX.pad * mood.pad, MIX.padSend, 0);
  }
  const band = o.band;
  if (band && on('felt') && band.felt.length > 0) add(...renderFelt(voiceNotes(band.felt), seconds, sampleRate, seed), o.bedOf === 'felt' ? BAND_MIX.feltBed : BAND_MIX.feltVoice * mood.lead, BAND_MIX.feltSend, 90);
  if (band && on('bowed') && band.bowed.length > 0) add(...renderBowed(voiceNotes(band.bowed), seconds, sampleRate, seed), o.bedOf === 'bowed' ? BAND_MIX.bowedBed : BAND_MIX.bowedVoice * mood.lead, BAND_MIX.bowedSend, 120);
  if (band && on('low') && band.low.length > 0) { const low = renderLow(voiceNotes(band.low), seconds, sampleRate, seed); add(low, low, BAND_MIX.low, BAND_MIX.lowSend, 0); }
  if (band && on('keys') && band.keys.length > 0) add(...renderKeys(voiceNotes(band.keys), seconds, sampleRate, seed), BAND_MIX.keys * mood.pad, BAND_MIX.keysSend, 150);
  if (band && on('flute') && band.flute.length > 0) {
    const [l, r] = tapeEcho(renderFlute(voiceNotes(band.flute), seconds, sampleRate, seed), sampleRate, beatMs * ECHO.beats, seed ^ 0xf1, ECHO);
    add(l, r, BAND_MIX.flute * mood.lead, BAND_MIX.fluteSend, MIX.leadHighpassHz);
  }
  // one room for everything
  const [wl, wr] = roomWet(send, sampleRate, MIX.roomSeconds);
  const cl = secondOrder(wl, 'highpass', MIX.roomHighpassHz, sampleRate);
  const cr = secondOrder(wr, 'highpass', MIX.roomHighpassHz, sampleRate);
  for (let i = 0; i < n; i++) {
    left[i] = left[i]! + cl[i]! * mood.room;
    right[i] = right[i]! + cr[i]! * mood.room;
  }
  if (game) {
    bell(left, GAME.dipHz, GAME.dipDb, GAME.dipQ, sampleRate);
    bell(right, GAME.dipHz, GAME.dipDb, GAME.dipQ, sampleRate);
    const dl = secondOrder(left, 'lowpass', mood.lowpassHz, sampleRate);
    const dr = secondOrder(right, 'lowpass', mood.lowpassHz, sampleRate);
    left.set(dl);
    right.set(dr);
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
  /** When the melody's notes begin, ms from the section's start. */
  notes: number[];
  /** How long the section itself is, in seconds: the next one starts this long after this one. */
  seconds: number;
  /** One beat, in seconds: what the page waits for when the music answers the game, or turns to another place. */
  beat: number;
};

/**
 * ONE SECTION OF THE ENDLESS SCORE (the game): twelve bars and their tail. Sections are played each
 * `seconds` after the one before, so a tail rings under the start of the next: echoes, the room and
 * the pad's pivot chord carry straight across. A pure function of the seed and the section's number.
 */
export const streamSection = (seed: number, index: number, sampleRate: number, o: { vinyl?: boolean; solo?: PartName | BandName; style?: Style; /** With the band: the cue of every section so far, this one last (place.ts). */ line?: readonly Cue[] } = {}): StreamSection => {
  const line = o.line ?? null;
  const plan = line ? planBand(seed, line.map((c) => c.mood)) : planStream(seed, index, 1, o.style ?? 'full');
  const seconds = (plan.notes * plan.noteMs) / 1000;
  const vinyl = o.vinyl !== false;
  const written = partsOf(plan), played = line ? bandOf(seed, plan, written, line) : null;
  const [l, r] = renderParts(played?.parts ?? written, plan, sampleRate, { seed, vinyl, band: played?.band ?? null, ...(played ? { bedOf: played.cast.bed } : {}), ...(o.solo ? { solo: o.solo } : {}) });
  if (vinyl && o.solo === undefined) {
    // the crackle belongs to the section itself: the tail lies under the next section's own
    const own = Math.round(seconds * sampleRate);
    const [dl, dr] = crackle(own, sampleRate, { seed: (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0, ...(line ? { dust: true, amount: 0.7 } : {}) });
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
  return { channels: [l, r], seconds, beat: plan.noteMs / 2000, notes: written.lead.map((t) => t.at) };
};

/**
 * WHAT THE MUSIC SAYS TO A GOOD OR A BAD MOMENT, in this section's key and with this section's player: the lift,
 * then the fall, each `ANSWER_SECONDS` long, one channel. Short and quiet, in a small room of its own.
 */
export const streamAnswers = (seed: number, line: readonly Cue[], sampleRate: number): Float32Array => {
  const plan = planBand(seed, line.map((c) => c.mood)), s = plan.sections[0]!, beatMs = plan.noteMs / 2, n = Math.round(ANSWER_SECONDS * sampleRate);
  const out = new Float32Array(n * 2), felt = line.at(-1)!.cast % 2 === 1;
  (['lift', 'fall'] as const satisfies readonly Answer[]).forEach((which, k) => {
    const notes = voiceNotes(answerOf(seed, s, beatMs, which));
    const dry = felt ? renderFelt(notes, ANSWER_SECONDS, sampleRate, seed)[0] : renderPluck(notes, ANSWER_SECONDS, sampleRate, seed);
    const [l, r] = tapeEcho(dry, sampleRate, beatMs * PLUCK_ECHO.beats, seed ^ 0xa1, PLUCK_ECHO);
    const one = l.map((x, i) => (x + r[i]!) / 2 * (felt ? BAND_MIX.feltVoice * 1.2 : MIX.pluck * GAME.pluck));
    colour([one], sampleRate);
    const fade = Math.round(0.6 * sampleRate);
    for (let i = 0; i < n; i++) out[k * n + i] = one[i]! * Math.min(1, (n - i) / fade);
  });
  return out;
};
