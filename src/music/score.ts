// THE SCORE — the conductor: what every voice plays, and when it stays silent.
//
// Owner, 2026-12-12: "Add more variations to the generative music engine we have. Never too busy,
// but once in 30s or so the key changes, there is another 2 different sounding instruments ...
// musical but lowkey, intruiguing but relaxing, creating signature unique FUTASAKU sound."
//
// The music is written in SECTIONS of twelve bars (about 32 seconds at the bed's 90 a minute). Each
// section has one key (src/music/keys.ts: a fifth from the last, home again every few sections)
// and one SCENE, which says who speaks over the bed:
//
//   lead    the melody (the ladder-filter voice) alone
//   duet    the melody and the pluck take turns, about ten seconds each: a call and an answer
//   pluck   the pluck alone: small groups of three to five notes, then silence
//   pad     the pad holds slow chords; a few plucks far apart
//   still   the bed and one pad chord: a breath
//
// So the melody and the pluck never speak at once, the pad never does more than hold, and no scene
// follows itself. Never busy is a rule here, not a hope: tests count the notes.
//
// A KEY CHANGE is prepared: for the last bar of a section and the first of the next, the pad holds
// two notes that both keys share (a pivot), the bed's last note is one the new key has too, and
// then the pad names the new key (its home note and fifth). The ear is led, not jolted.
//
// THE SIGNATURE: four notes on the pluck (home, up a fourth, back to the third, up to the fifth:
// FU-TA-SA-KU). It opens the music and comes back, in the key of the moment, when the music
// returns home.
//
// Pure and deterministic. This file writes notes; src/music/render.ts plays them.
import { BED, bedTempo } from '../studio/ambience.js';
import { LEAD, leadNotes } from '../studio/melody.js';
import { HOME_KEY, journey, keyClasses, keyPlaces, keyScale, keySemis, reseed, rng, sameKey, sharedClasses, tonicClass } from './keys.js';
import type { Key } from './keys.js';

export const SCORE = Object.freeze({
  /** One bed note, in ms, when nothing bends the tempo: two beats at 90 a minute. */
  noteMs: (60_000 / BED.bpm) * BED.beatsPerNote,
  /** Bed notes in a section of the endless score: twelve bars, 32 seconds. */
  sectionNotes: 24,
  /** A clip with at least this many bed notes (about 19 seconds) changes key once, half-way. */
  splitNotes: 14,
  /** The pluck's home range, in scale steps (10 is two octaves above the bed's lowest note). */
  pluckLow: 9,
  pluckHigh: 14,
  /** The pad's range, in semitones above F#3: A3 to G#4. */
  padLow: 3,
  padHigh: 14,
});

export type Scene = 'lead' | 'duet' | 'pluck' | 'pad' | 'still';
export const SCENES: readonly Scene[] = ['lead', 'duet', 'pluck', 'pad', 'still'];

export type Section = {
  /** Its number in the score (the endless score counts from 0). */
  index: number;
  key: Key;
  /** The key that follows it, when one does: the change is prepared at this section's end. */
  next: Key | null;
  /** The key it came from, when it came from one: its first bar keeps to the notes both have. */
  prev: Key | null;
  /** The first bed note of the section, counted from the start of the plan; and how many it has. */
  from: number;
  notes: number;
  scene: Scene;
  seed: number;
  /** Does the pluck open this section with the signature? */
  signature: boolean;
};

export type Plan = {
  noteMs: number;
  /** All the bed notes of the plan. */
  notes: number;
  sections: Section[];
  /** A clip that loops: the last section leads back into the first. */
  loop: boolean;
  /** Seconds of music before this plan on the endless score's clock (0 for a clip). */
  origin: number;
};

/** A written note: ms from the start of the plan, ms held, semitones above F#3, how hard. */
export type Tone = { at: number; ms: number; semis: number; vel: number; slide?: boolean };
export type Parts = { bed: Tone[]; lead: Tone[]; pad: Tone[]; pluck: Tone[] };
export type PartName = keyof Parts;

const pick = <T>(rand: () => number, items: readonly T[], weights: readonly number[]): T => {
  let sum = 0;
  for (const w of weights) sum += w;
  let x = rand() * sum;
  for (let i = 0; i < items.length; i++) {
    x -= weights[i]!;
    if (x < 0) return items[i]!;
  }
  return items[items.length - 1]!;
};

/** The scene of every section, `count` of them. No scene follows itself; a breath is followed by a voice. */
export const scenes = (seed: number, count: number, clip: boolean): Scene[] => {
  const rand = rng(reseed(seed, 0x5343454e));
  const base: Record<Scene, number> = clip ? { lead: 0.4, duet: 0.3, pluck: 0.25, pad: 0.05, still: 0 } : { lead: 0.3, duet: 0.26, pluck: 0.2, pad: 0.16, still: 0.08 };
  const out: Scene[] = [];
  for (let i = 0; i < count; i++) {
    // the endless score opens quietly: the pad, and the signature on the pluck
    if (!clip && i === 0) {
      out.push('pad');
      continue;
    }
    const prev = out[i - 1];
    const weights = SCENES.map((s) => {
      if (s === prev) return 0;
      if ((prev === 'pad' || prev === 'still') && (s === 'pad' || s === 'still')) return 0;
      return base[s];
    });
    out.push(pick(rand, SCENES, weights));
  }
  return out;
};

/** THE PLAN OF A CLIP: one section, or two (a key change half-way) when it is long enough. */
export const planClip = (durationMs: number, seed: number, loop: boolean): Plan => {
  const { notes, noteMs } = bedTempo(durationMs);
  const two = notes >= SCORE.splitNotes;
  const keys = journey(seed, 2);
  const kinds = scenes(seed, 2, true);
  // one clip in four that has the pluck opens with the signature
  const signature = (reseed(seed, 0x5167) & 3) === 0;
  const first = two ? Math.round(notes / 4) * 2 : notes;
  const sections: Section[] = [{ index: 0, key: keys[0]!, next: two ? keys[1]! : null, prev: two && loop ? keys[1]! : null, from: 0, notes: first, scene: kinds[0]!, seed: reseed(seed, 1), signature }];
  if (two) sections.push({ index: 1, key: keys[1]!, next: loop ? keys[0]! : null, prev: keys[0]!, from: first, notes: notes - first, scene: kinds[1]!, seed: reseed(seed, 2), signature: false });
  return { noteMs, notes, sections, loop, origin: 0 };
};

/** THE PLAN OF THE ENDLESS SCORE: sections `from` to `from + count - 1`, each of twelve bars. */
export const planStream = (seed: number, from: number, count = 1): Plan => {
  const keys = journey(seed, from + count + 1);
  const kinds = scenes(seed, from + count, false);
  const sections: Section[] = [];
  for (let i = from; i < from + count; i++) {
    const home = sameKey(keys[i]!, HOME_KEY);
    sections.push({ index: i, key: keys[i]!, next: keys[i + 1]!, prev: i > 0 ? keys[i - 1]! : null, from: (i - from) * SCORE.sectionNotes, notes: SCORE.sectionNotes, scene: kinds[i]!, seed: reseed(seed, i + 1), signature: i === 0 || (home && kinds[i] !== 'lead' && kinds[i] !== 'still') });
  }
  return { noteMs: SCORE.noteMs, notes: count * SCORE.sectionNotes, sections, loop: false, origin: (from * SCORE.sectionNotes * SCORE.noteMs) / 1000 };
};

// ── the bed ─────────────────────────────────────────────────────────────────────────────────────

/**
 * The bed's steps for a section (0..5 of its key, -1 a rest): slow, open, never the same note twice
 * running, never two rests running. It opens on the key's home note and, before a key change,
 * ends on a note the next key shares.
 */
export const bedSteps = (s: Section): number[] => {
  const rand = rng(reseed(s.seed, 0xbed));
  const places = keyPlaces(s.key);
  const chord = new Set([places.tonic, places.third, places.fifth]);
  const shared = s.next ? new Set(sharedClasses(s.key, s.next)) : null;
  const out: number[] = [];
  let prev = -9;
  let lastSounding = -1;
  for (let i = 0; i < s.notes; i++) {
    if (i === 0) {
      out.push(places.tonic);
      prev = places.tonic;
      lastSounding = 0;
      continue;
    }
    const inPhrase = i % BED.notesPerPhrase;
    const rested = out[i - 1] === -1;
    const rest = !rested && i !== s.notes - 1 && rand() < (inPhrase === 3 || inPhrase === 7 ? 0.7 : 0.1);
    if (rest) {
      out.push(-1);
      continue;
    }
    const steps: number[] = [];
    const weights: number[] = [];
    for (let c = 0; c <= 5; c++) {
      const d = Math.abs(c - prev);
      let w = d === 0 ? 0 : d === 1 ? 1 : d === 2 ? 0.9 : d === 3 ? 0.5 : d === 4 ? 0.22 : 0.08;
      if (chord.has(c % 5)) w *= 1.5;
      // each four-bar phrase starts from the home note or its fifth
      if (inPhrase === 0 && c % 5 !== places.tonic && c % 5 !== places.fifth) w *= 0.15;
      steps.push(c);
      weights.push(w);
    }
    const step = pick(rand, steps, weights);
    out.push(step);
    prev = step;
    lastSounding = i;
  }
  void lastSounding;
  // AROUND A KEY CHANGE the bed keeps to the notes both keys have: its last three notes before one,
  // its first two after one. The one note that turns is never left ringing against its neighbour.
  const scale = keyScale(s.key);
  const settle = (i: number, common: Set<number>): void => {
    const step = out[i];
    if (step === undefined || step < 0 || common.has(scale[step % 5]! % 12)) return;
    const beside = [out[i - 1], out[i + 1]];
    const options = [0, 1, 2, 3, 4, 5].filter((c) => common.has(scale[c % 5]! % 12) && !beside.includes(c));
    if (options.length > 0) out[i] = options.reduce((best, c) => (Math.abs(c - step) < Math.abs(best - step) ? c : best), options[0]!);
  };
  if (s.prev && !sameKey(s.prev, s.key)) {
    const common = new Set(sharedClasses(s.key, s.prev));
    for (let i = 0; i < Math.min(2, s.notes); i++) settle(i, common);
  }
  if (shared && s.next && !sameKey(s.next, s.key)) for (let i = Math.max(0, s.notes - 3); i < s.notes; i++) settle(i, shared);
  return out;
};

// ── the pluck ───────────────────────────────────────────────────────────────────────────────────

/** Where a group's notes fall, in eighth-notes of a two-bar window; the end is left free for the echoes. */
const GROUPS: readonly (readonly number[])[] = Object.freeze([
  [1, 3, 6],
  [2, 5, 7, 10],
  [0, 3, 6, 9],
  [1, 2, 5, 9],
  [3, 6, 7, 11],
  [2, 4, 9],
  [5, 6, 9],
  [0, 2, 5, 8, 11],
  [3, 5, 10],
  [1, 4, 6, 9],
  [2, 3, 7],
  [4, 7, 9, 12],
]);
/** The signature's rhythm, and its notes as scale steps above the key's home note. */
export const SIGNATURE = Object.freeze({ slots: [1, 3, 6, 9] as readonly number[], steps: [0, 2, 1, 3] as readonly number[] });

type Group = { slots: readonly number[]; steps: number[] };

const pluckGroup = (rand: () => number, key: Key, before: Group | null): Group => {
  const places = keyPlaces(key);
  const chord = [places.tonic, places.third, places.fifth];
  // the group before, again: moved a step, or backwards, with its last note free to change
  if (before && rand() < 0.6) {
    const back = rand() < 0.33;
    const shift = back ? 0 : pick(rand, [-1, 1, 0], [1, 1, 0.6]);
    const steps = (back ? [...before.steps].reverse() : before.steps).map((x) => Math.max(SCORE.pluckLow, Math.min(SCORE.pluckHigh, x + shift)));
    for (let i = 2; i < steps.length; i++) if (steps[i] === steps[i - 1] && steps[i] === steps[i - 2]) steps[i] = steps[i]! + (steps[i]! < SCORE.pluckHigh ? 1 : -1);
    return { slots: before.slots, steps };
  }
  const slots = GROUPS[Math.floor(rand() * GROUPS.length) % GROUPS.length]!;
  const steps: number[] = [];
  const rising = rand() < 0.5;
  let prev: number | null = null;
  for (let i = 0; i < slots.length; i++) {
    const last = i === slots.length - 1;
    const options: number[] = [];
    const weights: number[] = [];
    for (let c = SCORE.pluckLow; c <= SCORE.pluckHigh; c++) {
      let w = 1;
      if (prev === null) w = chord.includes(c % 5) ? 1 : 0.15;
      else {
        const d = c - prev;
        const size = Math.abs(d);
        w = size === 0 ? 0.08 : size === 1 ? 1 : size === 2 ? 0.7 : size === 3 ? 0.25 : 0.05;
        // an arc: up then down, or down then up
        const want = (i < slots.length / 2) === rising ? 1 : -1;
        if (Math.sign(d) === want) w *= 1.8;
      }
      if (last && !chord.includes(c % 5)) w *= 0.12;
      options.push(c);
      weights.push(w);
    }
    prev = pick(rand, options, weights);
    steps.push(prev);
  }
  return { slots, steps };
};

// ── the pad ─────────────────────────────────────────────────────────────────────────────────────

/** A pitch class set in the pad's range: semitones above F#3. */
const padVoice = (cls: number): number => {
  let s = ((cls % 12) + 12) % 12;
  while (s < SCORE.padLow) s += 12;
  while (s > SCORE.padHigh) s -= 12;
  return s;
};

/** The two notes held across a key change: both keys have them; the new key's home and fifth if they can be. */
export const pivot = (from: Key, to: Key): number[] => {
  const shared = sharedClasses(from, to);
  const tonic = tonicClass(to);
  const fifth = (tonic + 7) % 12;
  const has = (c: number): boolean => shared.includes(c);
  if (has(tonic) && has(fifth)) return [tonic, fifth];
  // else a fifth or a fourth among what they share, the new home note in it if possible
  const pairs: [number, number][] = [];
  for (const a of shared) for (const b of shared) if ((b - a + 12) % 12 === 7) pairs.push([a, b]);
  const best = pairs.find(([a, b]) => a === tonic || b === tonic) ?? pairs[0];
  return best ? [best[0], best[1]] : shared.slice(0, 2);
};

// ── all the parts ───────────────────────────────────────────────────────────────────────────────

/** Every note of a plan, voice by voice. */
export const partsOf = (plan: Plan): Parts => {
  const { noteMs } = plan;
  const slotMs = noteMs / LEAD.slots;
  const totalMs = plan.notes * noteMs;
  const parts: Parts = { bed: [], lead: [], pad: [], pluck: [] };
  const many = plan.sections.length > 1 || plan.origin > 0 || plan.sections[0]?.next !== null;

  for (const s of plan.sections) {
    const t0 = s.from * noteMs;
    const rand = rng(reseed(s.seed, 0xc0de));
    const places = keyPlaces(s.key);

    // THE BED
    const steps = bedSteps(s);
    steps.forEach((step, i) => {
      if (step < 0) return;
      parts.bed.push({ at: t0 + i * noteMs, ms: noteMs, semis: keySemis(s.key, step), vel: i % 2 === 0 ? 1 : 0.78 });
    });

    // THE LEAD: written against this section's bed, in this section's key
    const leadSpeaks = (phrase: number): boolean => s.scene === 'lead' || (s.scene === 'duet' && Math.floor(phrase / 2) % 2 === 0);
    if (s.scene === 'lead' || s.scene === 'duet') {
      const written = leadNotes(s.notes * noteMs, { seed: reseed(s.seed, 0x1ead), scale: keyScale(s.key), home: places.home, open: places.open, bed: steps, grid: { notes: s.notes, noteMs } });
      // a note still sounding in the last bar before a key change is one the next key has too
      const common = s.next && !sameKey(s.next, s.key) ? new Set(sharedClasses(s.key, s.next)) : null;
      const lastBar = (s.notes - 2) * noteMs;
      for (const n of written) {
        if (!leadSpeaks(n.phrase)) continue;
        let step = n.step;
        if (common && n.at + n.ms > lastBar && !common.has(keySemis(s.key, step) % 12)) step += common.has(keySemis(s.key, step - 1) % 12) ? -1 : 1;
        parts.lead.push({ at: t0 + n.at, ms: n.ms, semis: keySemis(s.key, step), vel: n.vel, slide: n.slide });
      }
    }

    // THE PLUCK: groups in two-bar windows, only where the lead is silent
    const windows = Math.floor((s.notes * LEAD.slots) / 16);
    let memory: Group | null = null;
    let silent = false;
    for (let w = 0; w < windows; w++) {
      let plays = false;
      const sign = s.signature && w === (s.scene === 'pad' ? 1 : 0) && s.scene !== 'lead' && s.scene !== 'still';
      if (s.scene === 'pluck') plays = w === 0 || silent || rand() < 0.74;
      else if (s.scene === 'duet') plays = !leadSpeaks(w);
      else if (s.scene === 'pad') plays = sign || (w % 2 === 1 && w > 1 && rand() < 0.5);
      // the last window before a key change is left to the pad
      if (s.next && !sameKey(s.next, s.key) && w === windows - 1 && windows > 2) plays = false;
      silent = !plays;
      if (!plays) continue;
      let group: Group;
      if (sign) {
        const home = 10 + places.tonic;
        group = { slots: SIGNATURE.slots, steps: SIGNATURE.steps.map((x) => home + x) };
      } else {
        group = pluckGroup(rand, s.key, memory);
        memory ??= group;
        if (rand() < 0.4) memory = group;
      }
      group.slots.forEach((slot, i) => {
        // (a few ms loose, like a hand; never before its own window)
        const at = Math.max(t0 + w * 16 * slotMs, t0 + (w * 16 + slot) * slotMs + (rand() - 0.4) * 12);
        if (at + 400 > totalMs && !plan.loop && plan.origin === 0) return;
        const vel = Math.max(0.3, Math.min(0.95, 0.62 + (i === 0 ? 0.1 : 0) - i * 0.04 + (rand() - 0.5) * 0.12));
        parts.pluck.push({ at: Math.max(0, at), ms: 240, semis: keySemis(s.key, group.steps[i]!), vel });
      });
    }

    // THE PAD
    const chordAt = (note: number, length: number, classes: readonly number[], vel: number): void => {
      if (length < 2) return;
      for (const c of classes) parts.pad.push({ at: t0 + note * noteMs, ms: length * noteMs, semis: padVoice(c), vel: vel + (rand() - 0.5) * 0.08 });
    };
    const tonic = tonicClass(s.key);
    const fifth = (tonic + 7) % 12;
    const third = keyClasses(s.key).find((c) => c === (tonic + (s.key.mode === 'major' ? 4 : 3)) % 12);
    const changing = s.next !== null && !sameKey(s.next, s.key);
    // (the pivot from the section before holds for this section's first bar)
    const arrived = many && (s.index > 0 || plan.loop);
    const end = changing ? s.notes - 2 : s.notes;
    if (s.scene === 'pad' || s.scene === 'still') {
      // slow chords: the key's home and fifth, then with its third, and so on, each held four bars
      const starts = s.scene === 'still' ? [arrived ? 2 : 1] : [arrived ? 2 : 0, 10, 18];
      starts.forEach((at, i) => {
        const classes = i % 2 === 0 || third === undefined ? [tonic, fifth] : [tonic, third, fifth];
        chordAt(at, Math.min(s.scene === 'still' ? 8 : 6, end - at), classes, 0.6);
      });
    } else if (arrived && rand() < 0.6) chordAt(2, Math.min(4, end - 2), [tonic, fifth], 0.55);
    else if (!many && rand() < 0.3) chordAt(2, Math.min(4, end - 3), [tonic, fifth], 0.5);
    // the pivot into the next key: the last bar of this section and the first of the next
    if (changing) chordAt(s.notes - 2, 4, pivot(s.key, s.next!), 0.62);
  }
  for (const list of Object.values(parts)) list.sort((a, b) => a.at - b.at);
  return parts;
};
