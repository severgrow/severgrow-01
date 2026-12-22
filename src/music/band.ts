// THE BAND — three more players for the game's music (owner, 2026-12-22: "If you feel like adding some
// other instruments, live sounding percussions - go for it").
//
//   THE HANDS   a clay drum, a shaker, a wooden block: played, not programmed. Every stroke is struck a
//               little differently, in its own place, a hair early or late, and the player breathes: they
//               come in under the music, answer a phrase at its end, thin out before they stop. They
//               never play the first section, nor all the time.
//   THE KEYS    an electric piano takes some of the pad's chords and gives them a pulse.
//   THE FLUTE   a bamboo flute takes a phrase from the melody now and then.
//
// And two sounds of a garden: the bamboo that fills with water and knocks, and a small bowl that is
// struck when the music turns to another key.
//
// THE KEYS AND THE FLUTE ADD NOTHING: they are handed notes the score already wrote (score.ts), so
// "never busy", the prepared key changes and "the melody and the pluck never speak at once" all hold.
// The hands have no tune and sit far under the bed. Without the band the score is what it was, sample
// for sample. Pure and deterministic, like all of src/music.
import { keyPlaces, keySemis, reseed, rng } from './keys.js';
import { LEAD } from './melody.js';
import { planStream } from './score.js';
import type { Mood, Parts, Plan, Section, Tone } from './score.js';

/** How much of the hands a section has: nothing, the shaker's air, the drum too, or all three. */
export type Groove = 'none' | 'air' | 'hands' | 'full';
export type Stroke = 'low' | 'open' | 'slap' | 'shake' | 'block' | 'bamboo' | 'bowl';
/** A stroke: ms from the start of the plan, how hard, the note it is tuned to (semitones above F#3), where it stands (-1 left to 1 right). */
export type Hit = { at: number; kind: Stroke; vel: number; semis: number; pan: number };
export type Band = { hits: Hit[]; flute: Tone[]; keys: Tone[] };

export const BAND = Object.freeze({
  /** Steps in a bar: sixteenth-notes. */
  steps: 16,
  /** How late the second eighth of a beat falls, as a share of an eighth (the arp's own lilt, a little straighter). */
  swing: 0.17,
  /** The player's own time: the drum lies this far behind the beat, the shaker this far ahead (ms); each stroke is this loose. */
  behindMs: 9, aheadMs: 4, looseMs: 6,
  /** Over a few bars the whole player leans forward and back by this much. */
  driftMs: 7,
  fluteChance: 0.5, keysChance: 0.7, bambooChance: 0.45,
});

/** How likely each groove is in each mood. */
const GROOVES: Readonly<Record<Mood, readonly [none: number, air: number, hands: number, full: number]>> = Object.freeze({
  drift: [0.34, 0.24, 0.3, 0.12],
  mist: [0.6, 0.34, 0.06, 0],
  rain: [0.12, 0.2, 0.36, 0.32],
  song: [0.2, 0.22, 0.38, 0.2],
  night: [0.7, 0.24, 0.06, 0],
});
const NAMES: readonly Groove[] = ['none', 'air', 'hands', 'full'];

/** The groove of sections 0 to `sections.length - 1` of a piece. Never in the first; never more than three running. */
export const grooves = (seed: number, sections: readonly Pick<Section, 'scene' | 'mood'>[]): Groove[] => {
  const rand = rng(reseed(seed, 0x6a0d5));
  const out: Groove[] = [];
  sections.forEach((s, i) => {
    let x = rand();
    if (i === 0 || (out[i - 1] !== 'none' && out[i - 2] !== undefined && out[i - 2] !== 'none' && out[i - 3] !== undefined && out[i - 3] !== 'none')) return void out.push('none');
    const odds = GROOVES[s.mood];
    let g = 0;
    while (g < 3 && x >= odds[g]!) x -= odds[g++]!;
    // a breath stays a breath
    out.push(s.scene === 'still' ? (g > 1 ? 'air' : 'none') : NAMES[g]!);
  });
  return out;
};

/** The drum's bars, a stroke a letter: L low, O open, s a soft slap, . nothing. */
const BARS: readonly string[] = Object.freeze([
  'L.....s...L...s.', 'L..s....O.....L.', 'L.....L...s..O..', '..s...L..s..O...',
  'L....s..L.....s.', 'L..O......L..s..', 'L.....O.s.L.....', '...sL.....O...s.',
]);
/** What it plays to close a phrase, in the last half of a bar. */
const FILLS: readonly string[] = Object.freeze(['s.OO.sL.', '.sO.sO.L', 'O.s.OsO.', '..OsO.s.']);

/** When a step falls, in ms from the start of its bar. */
export const stepMs = (step: number, beatMs: number): number => {
  const eighth = beatMs / 2, at = step / 2, whole = Math.floor(at), late = BAND.swing * eighth;
  const place = (n: number): number => n * eighth + (n % 2 === 1 ? late : 0);
  return place(whole) + (at - whole) * (place(whole + 1) - place(whole));
};

/** The hands' part for one section. `before` and `after`: does the player already play, and will they go on. */
export const strokes = (s: Section, groove: Groove, before: boolean, after: boolean, noteMs: number): Hit[] => {
  const hits: Hit[] = [];
  const rand = rng(reseed(s.seed, 0x4a4d5));
  const beatMs = noteMs / 2, barMs = beatMs * 4, bars = Math.floor(s.notes / 2), t0 = s.from * noteMs;
  const places = keyPlaces(s.key), home = keySemis(s.key, places.tonic) % 12, fifth = keySemis(s.key, places.fifth) % 12;
  const lean = rand() * Math.PI * 2;
  const put = (bar: number, step: number, kind: Stroke, vel: number, semis: number, pan: number, offset: number): void => {
    const drift = BAND.driftMs * Math.sin(lean + (bar + step / 16) * 0.9);
    const at = t0 + bar * barMs + stepMs(step, beatMs) + offset + drift + (rand() - 0.5) * 2 * BAND.looseMs;
    hits.push({ at: Math.max(0, at), kind, vel: Math.max(0.08, Math.min(1, vel * (0.9 + rand() * 0.2))), semis, pan });
  };
  if (groove !== 'none') {
    const from = before ? 0 : 2, to = after ? bars : bars - 1;
    const drum = groove === 'hands' || groove === 'full';
    // two bars that answer each other, kept for the section: a player has an idea and stays with it
    const a = Math.floor(rand() * BARS.length), b = (a + 1 + Math.floor(rand() * (BARS.length - 1))) % BARS.length;
    const block = Math.floor(rand() * 3), fill = Math.floor(rand() * FILLS.length);
    for (let bar = from; bar < to; bar++) {
      // louder toward the middle of each four bars; the first bar in and the last bar out are nearly nothing
      const arc = 0.82 + 0.18 * Math.sin(((bar % 4) + 0.5) / 4 * Math.PI);
      const edge = (!before && bar === from ? 0.5 : 1) * (!after && bar === to - 1 ? 0.55 : 1), loud = arc * edge;
      for (let step = 0; step < 16; step++) {
        const off = step % 4 === 2, on = step % 4 === 0;
        if (off || rand() < (on ? 0.62 : groove === 'air' ? 0.34 : 0.5)) put(bar, step, 'shake', (off ? 0.8 : on ? 0.46 : 0.26) * loud, 0, 0.34, -BAND.aheadMs);
      }
      if (drum) {
        const closing = bar % 4 === 3 && bar < bars - 1 && rand() < 0.7;
        const line = closing ? BARS[a]!.slice(0, 8) + FILLS[(fill + (bar >> 2)) % FILLS.length]! : BARS[bar % 2 ? b : a]!;
        for (let step = 0; step < 16; step++) {
          const c = line[step];
          if (c === '.' || (c === 's' && rand() < 0.25)) { if (rand() < 0.045) put(bar, step, 'slap', 0.16 * loud, home, -0.08, BAND.behindMs); continue; }
          if (c === 'L') put(bar, step, 'low', (step === 0 ? 0.92 : 0.7) * loud, home, -0.06, BAND.behindMs);
          else if (c === 'O') put(bar, step, 'open', 0.56 * loud, rand() < 0.6 ? fifth : home, 0.08, BAND.behindMs);
          else put(bar, step, 'slap', 0.34 * loud, home, -0.12, BAND.behindMs);
        }
      }
      if (groove === 'full' && bar % 2 === 1) {
        put(bar, [6, 11, 14][block]!, 'block', 0.5 * loud, fifth, -0.42, 0);
        if (rand() < 0.4) put(bar, [9, 14, 15][block]!, 'block', 0.3 * loud, home, -0.42, 0);
      }
    }
  }
  // THE BAMBOO: it fills, tips, knocks once and settles. Only where nobody is playing the drum.
  if (s.index > 0 && (groove === 'none' || groove === 'air') && rand() < BAND.bambooChance) {
    const at = t0 + (3 + Math.floor(rand() * Math.max(1, bars - 5))) * barMs + rand() * beatMs;
    hits.push({ at, kind: 'bamboo', vel: 0.8, semis: home, pan: -0.55 }, { at: at + 168, kind: 'bamboo', vel: 0.26, semis: home, pan: -0.55 });
  }
  // THE BOWL: once, when a chapter begins in its new key.
  if (s.index > 0 && s.index % 4 === 0) hits.push({ at: t0 + barMs, kind: 'bowl', vel: 0.7, semis: home + 24, pan: 0.5 });
  return hits.sort((x, y) => x.at - y.at);
};

/** The band for a plan: its hands, and what the flute and the keys take over from `parts` (which loses those notes). */
export const bandOf = (seed: number, plan: Plan, parts: Parts): { band: Band; parts: Parts } => {
  const last = plan.sections.at(-1)!;
  const line = grooves(seed, planStream(seed, 0, last.index + 2, plan.style).sections);
  const band: Band = { hits: [], flute: [], keys: [] };
  const rest: Parts = { ...parts, lead: [], pad: [] };
  const phraseMs = plan.noteMs / LEAD.slots * 16;
  for (const s of plan.sections) {
    const rand = rng(reseed(s.seed, 0xba4d));
    const t0 = s.from * plan.noteMs, t1 = t0 + s.notes * plan.noteMs;
    const mine = (t: Tone): boolean => t.at >= t0 && t.at < t1;
    band.hits.push(...strokes(s, line[s.index]!, s.index > 0 && line[s.index - 1] !== 'none', line[s.index + 1] !== 'none', plan.noteMs));
    // THE FLUTE takes one phrase the melody was going to sing, if it is a phrase at all
    const phrases = new Map<number, Tone[]>();
    for (const t of parts.lead.filter(mine)) { const p = Math.floor((t.at - t0) / phraseMs + 0.02); phrases.set(p, [...(phrases.get(p) ?? []), t]); }
    const sung = [...phrases].filter(([, notes]) => notes.length >= 2).map(([p]) => p);
    const takes = rand() < BAND.fluteChance && sung.length > 1 ? sung[Math.floor(rand() * sung.length)]! : -1;
    for (const [p, notes] of phrases) (p === takes ? band.flute : rest.lead).push(...notes);
    // THE KEYS take the pad's later chords (never the first, which names the key, nor the pivot, which prepares the next)
    const chords = new Map<number, Tone[]>();
    for (const t of parts.pad.filter(mine)) chords.set(t.at, [...(chords.get(t.at) ?? []), t]);
    const starts = [...chords.keys()].sort((x, y) => x - y);
    const plays = rand() < BAND.keysChance;
    starts.forEach((at, i) => {
      const notes = chords.get(at)!, pivot = at - t0 >= (s.notes - 3) * plan.noteMs;
      if (!plays || i === 0 || pivot || s.scene !== 'pad') return void rest.pad.push(...notes);
      // rolled from the bottom like a hand, then twice more off the beat, each softer
      const bar = plan.noteMs * 2, half = plan.noteMs / 4;
      for (const [when, vel] of [[0, 0.62], [half * 3 + BAND.swing * half, 0.36], [bar + half, 0.3]] as const) {
        if (when >= notes[0]!.ms) continue;
        [...notes].sort((x, y) => x.semis - y.semis).forEach((n, k) => band.keys.push({ at: at + when + k * (14 + rand() * 9), ms: when ? 420 : 1500, semis: n.semis, vel: vel * (0.92 + rand() * 0.16) }));
      }
    });
  }
  for (const list of [band.flute, band.keys, band.hits, rest.lead, rest.pad]) (list as { at: number }[]).sort((x, y) => x.at - y.at);
  return { band, parts: rest };
};
