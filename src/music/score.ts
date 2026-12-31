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
// THE ARP (owner, 2026-12-12: "very occasional arp very tasteful all rhythmical in jazzy way
// almost"): about one section in five, never two running, a figure of two bars (now and then
// four) on the pluck's quiet side: the key's notes stacked in fourths, walked up and down, on a
// syncopated rhythm with the off-beats late (swing) and louder than the beats, a ghost note here
// and there, ending on a note of the key's chord and left to ring. While it plays, the melody and
// the pluck are silent: it takes their place, it is never added on top.
//
// IN THE GAME (style 'game'; owner, 2026-12-12: "slightly different mode for music in game,
// leaving space for fx sounds and going very well with it") the music keeps to keys the game's
// taps belong to and moves between their homes (keys.ts), and it is sparser: the melody
// rests for a third of its section, the pluck plays fewer groups, and there are more sections of
// held chords and of breath.
//
// MOODS (owner, 2026-12-13: "find ways how to always keep it fresh ... changing moods a bit more
// than now"). In the game the music is written in CHAPTERS of four sections (keys.ts: each chapter
// is another key area). Every chapter also has a MOOD, never the same twice running, which leans
// the whole chapter one way: who speaks, how often the bed rests, how often the arp comes, and how
// it is played (render.ts: how near, how bright, who is forward). The first chapter is `drift`,
// which is the music as it was. A mood costs nothing to work out: it changes numbers, not the work.
//
// Pure and deterministic. This file writes notes; src/music/render.ts plays them.
import { BED, bedTempo } from './bed.js';
import { LEAD, leadNotes } from './melody.js';
import { CHAPTER_SECTIONS, HOME_KEY, journey, keyChord, keyClasses, keyPlaces, keyScale, keySemis, reseed, rng, sameKey, sharedClasses, tonicClass } from './keys.js';
import type { Key } from './keys.js';
import { TURNS, developed, themeOf } from './theme.js';
import type { Theme } from './theme.js';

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
  /** THE ARP. How often a section of the endless score has one (never two sections running); a clip with room for one. */
  arpChance: 0.22,
  arpClipChance: 0.2,
  /** How late its off-beat notes fall, as a share of an eighth-note (a third would be full swing). */
  arpSwing: 0.24,
  /** Its lowest note is this many scale steps above the bed's lowest, give or take the key's home. */
  arpBase: 5,
  /** The endless score brings the signature back this often when the music is home. */
  signatureChance: 0.5,
});

/** 'full': clips and the score as written. 'game': keys the taps belong to, chapters and moods, and sparser. */
export type Style = 'full' | 'game';

export type Scene = 'lead' | 'duet' | 'pluck' | 'pad' | 'still';
export const SCENES: readonly Scene[] = ['lead', 'duet', 'pluck', 'pad', 'still'];

/** THE MOODS of the game's music: one for each chapter. */
export type Mood = 'drift' | 'mist' | 'rain' | 'song' | 'night';
export const MOOD_NAMES: readonly Mood[] = ['drift', 'mist', 'rain', 'song', 'night'];
export type MoodSpec = {
  /** How much likelier each scene is in this mood (1: as written). */
  scenes: Record<Scene, number>;
  /** The arp's chance, times this. */
  arp: number;
  /** How often the bed rests on an ordinary note (0.1 as written). */
  bedRest: number;
  /** Of every three phrases of a melody section, how many the melody rests. */
  leadRests: 1 | 2;
  /** In a section the pluck has to itself, how often a pair of bars is played. */
  pluck: number;
  /** PLAYED (render.ts): each voice's level against the written balance, how much room, where the top ends. */
  lead: number;
  pluckLevel: number;
  pad: number;
  room: number;
  lowpassHz: number;
  /** WITH THE BAND (band.ts): the mood's own tempo (beats a minute) and how many bed notes its sections have. Without it: 90 and 24. */
  bpm: number;
  notes: number;
};
/**
 *   drift   the music as it was: every voice in turn
 *   mist    held chords and air: the pad forward, far away, the top soft
 *   rain    the pluck and the arp: nearer, brighter, more rhythm
 *   song    the melody leads and the pluck answers
 *   night   the least of everything: breath, long rests, the darkest
 */
export const MOODS: Readonly<Record<Mood, MoodSpec>> = Object.freeze({
  drift: { scenes: { lead: 1, duet: 1, pluck: 1, pad: 1, still: 1 }, arp: 1, bedRest: 0.1, leadRests: 1, pluck: 0.55, lead: 1, pluckLevel: 1, pad: 1, room: 1, lowpassHz: 5200, bpm: 90, notes: 24 },
  mist: { scenes: { lead: 0.5, duet: 0.6, pluck: 0.6, pad: 2.2, still: 1.6 }, arp: 0.4, bedRest: 0.2, leadRests: 2, pluck: 0.45, lead: 0.9, pluckLevel: 0.9, pad: 1.3, room: 1.25, lowpassHz: 4200, bpm: 78, notes: 20 },
  rain: { scenes: { lead: 0.6, duet: 1.3, pluck: 2.2, pad: 0.6, still: 0.4 }, arp: 2.2, bedRest: 0.08, leadRests: 1, pluck: 0.68, lead: 0.95, pluckLevel: 1.1, pad: 0.9, room: 0.85, lowpassHz: 6000, bpm: 94, notes: 28 },
  song: { scenes: { lead: 2.2, duet: 1.5, pluck: 0.5, pad: 0.6, still: 0.5 }, arp: 0.7, bedRest: 0.1, leadRests: 1, pluck: 0.5, lead: 1.1, pluckLevel: 0.95, pad: 0.85, room: 1, lowpassHz: 5600, bpm: 86, notes: 24 },
  night: { scenes: { lead: 0.5, duet: 0.4, pluck: 0.7, pad: 1.6, still: 2.4 }, arp: 0.5, bedRest: 0.3, leadRests: 2, pluck: 0.4, lead: 0.85, pluckLevel: 0.85, pad: 1.1, room: 1.15, lowpassHz: 3600, bpm: 74, notes: 20 },
});

/** The mood of every chapter, `count` of them: `drift` first, then never the same twice running. */
export const moods = (seed: number, count: number): Mood[] => {
  const rand = rng(reseed(seed, 0x4d4f4f44));
  const out: Mood[] = [];
  for (let i = 0; i < count; i++) {
    const x = rand();
    if (i === 0) {
      out.push('drift');
      continue;
    }
    const prev = out[i - 1]!;
    const before = out[i - 2];
    // (not back to the one before last either, while there are others to go to)
    const options = MOOD_NAMES.filter((m) => m !== prev && m !== before);
    out.push(options[Math.floor(x * options.length) % options.length]!);
  }
  return out;
};
/** The mood of each section of the game's music. */
const sectionMoods = (seed: number, count: number): Mood[] => {
  const chapters = moods(seed, Math.ceil(count / CHAPTER_SECTIONS) + 1);
  return Array.from({ length: count }, (_, i) => chapters[Math.floor(i / CHAPTER_SECTIONS)]!);
};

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
  /** The arp, when this section has one: its first two-bar window and how many windows it lasts. */
  arp: { window: number; windows: number } | null;
  /** The mood of its chapter (the game's music; everything else is `drift`, the music as written). */
  mood: Mood;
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
  style: Style;
  /** The sitting's small idea, when the band plays (theme.ts). */
  theme?: Theme;
};

/** A written note: ms from the start of the plan, ms held, semitones above F#3, how hard. */
export type Tone = { at: number; ms: number; semis: number; vel: number; slide?: boolean };
export type Parts = { bed: Tone[]; lead: Tone[]; pad: Tone[]; pluck: Tone[]; arp: Tone[] };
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
export const scenes = (seed: number, count: number, clip: boolean, style: Style = 'full', line: readonly Mood[] | null = null): Scene[] => {
  const rand = rng(reseed(seed, 0x5343454e));
  const base: Record<Scene, number> = clip
    ? { lead: 0.4, duet: 0.3, pluck: 0.25, pad: 0.05, still: 0 }
    : style === 'game'
      ? { lead: 0.24, duet: 0.2, pluck: 0.18, pad: 0.24, still: 0.14 }
      : { lead: 0.3, duet: 0.26, pluck: 0.2, pad: 0.16, still: 0.08 };
  const mood = line ?? (!clip && style === 'game' ? sectionMoods(seed, count) : null);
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
      return base[s] * (mood ? MOODS[mood[i]!].scenes[s] : 1);
    });
    out.push(pick(rand, SCENES, weights));
  }
  return out;
};

/**
 * Which sections of the endless score have an arp, and where: never the first section, never a
 * breath, never two sections running; in the middle of the section (not its first two bars, where
 * the music arrives, nor its last two, which lead to the next key).
 */
export const arps = (seed: number, kinds: readonly Scene[], mood: readonly Mood[] | null = null): Section['arp'][] => {
  const rand = rng(reseed(seed, 0x415250));
  const out: Section['arp'][] = [];
  for (let i = 0; i < kinds.length; i++) {
    const chance = rand();
    const where = rand();
    const long = rand();
    if (i === 0 || kinds[i] === 'still' || out[i - 1] || chance >= SCORE.arpChance * (mood ? MOODS[mood[i]!].arp : 1)) {
      out.push(null);
      continue;
    }
    const window = 2 + Math.floor(where * 3);
    out.push({ window, windows: window <= 3 && long < 0.3 ? 2 : 1 });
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
  // a clip with at least three two-bar windows in one key has room for an arp in the middle one
  const windows = Math.floor(first / 4);
  const arp = !two && windows >= 3 && rng(reseed(seed, 0x415250))() < SCORE.arpClipChance ? { window: 1, windows: 1 } : null;
  const sections: Section[] = [{ index: 0, key: keys[0]!, next: two ? keys[1]! : null, prev: two && loop ? keys[1]! : null, from: 0, notes: first, scene: kinds[0]!, seed: reseed(seed, 1), signature, arp, mood: 'drift' }];
  if (two) sections.push({ index: 1, key: keys[1]!, next: loop ? keys[0]! : null, prev: keys[0]!, from: first, notes: notes - first, scene: kinds[1]!, seed: reseed(seed, 2), signature: false, arp: null, mood: 'drift' });
  return { noteMs, notes, sections, loop, origin: 0, style: 'full' };
};

/** THE PLAN OF THE ENDLESS SCORE: sections `from` to `from + count - 1`, each of twelve bars. */
export const planStream = (seed: number, from: number, count = 1, style: Style = 'full', line: readonly Mood[] | null = null): Plan => {
  const keys = journey(seed, from + count + 1, { stay: style === 'game' });
  const mood = line ?? (style === 'game' ? sectionMoods(seed, from + count) : null);
  const kinds = scenes(seed, from + count, false, style, line);
  const figures = arps(seed, kinds, mood);
  const sections: Section[] = [];
  for (let i = from; i < from + count; i++) {
    const home = sameKey(keys[i]!, HOME_KEY);
    // the signature opens the music, and comes back about every other time the music is home
    const returns = home && kinds[i] !== 'lead' && kinds[i] !== 'still' && rng(reseed(seed, 0x5167 + i))() < SCORE.signatureChance;
    sections.push({ index: i, key: keys[i]!, next: keys[i + 1]!, prev: i > 0 ? keys[i - 1]! : null, from: (i - from) * SCORE.sectionNotes, notes: SCORE.sectionNotes, scene: kinds[i]!, seed: reseed(seed, i + 1), signature: i === 0 || returns, arp: figures[i]!, mood: mood ? mood[i]! : 'drift' });
  }
  return { noteMs: SCORE.noteMs, notes: count * SCORE.sectionNotes, sections, loop: false, origin: (from * SCORE.sectionNotes * SCORE.noteMs) / 1000, style };
};

/**
 * ONE SECTION FOR THE BAND: `line` is the mood of every section so far, this one last (place.ts keeps it: where
 * the player is decides the moods). Its tempo and its length are its mood's own, and it carries the theme.
 */
export const planBand = (seed: number, line: readonly Mood[]): Plan => {
  const index = line.length - 1, mood = line[index]!, { bpm, notes } = MOODS[mood], noteMs = 60_000 / bpm * BED.beatsPerNote;
  const plan = planStream(seed, index, 1, 'game', line), s = plan.sections[0]!;
  // (a shorter section: the arp still leaves the last two bars to the change of key)
  const fits = s.arp && s.arp.window + s.arp.windows < notes / 4;
  return { ...plan, noteMs, notes, sections: [{ ...s, notes, arp: fits ? s.arp : null }], theme: themeOf(seed) };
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
    const rest = !rested && i !== s.notes - 1 && rand() < (inPhrase === 3 || inPhrase === 7 ? 0.7 : MOODS[s.mood].bedRest);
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

// ── the arp ─────────────────────────────────────────────────────────────────────────────────────

/** One bar of the arp's rhythm, in eighth-notes (0..7): off the beat more often than on it, with air. */
export const ARP_CELLS: readonly (readonly number[])[] = Object.freeze([
  [0, 3, 4, 6],
  [1, 3, 6],
  [0, 2, 3, 5, 7],
  [0, 3, 6, 7],
  [2, 3, 5],
  [1, 2, 4, 7],
  [0, 1, 3, 6],
  [3, 4, 6, 7],
  [0, 2, 5, 6],
  [1, 4, 5, 7],
  [0, 3, 5],
  [1, 3, 4, 7],
]);

/**
 * An arp figure of `bars` bars: for each note its eighth-note (from the start of the figure), its
 * scale step and how hard it is played. The chord is the key's notes taken every other one (fourths
 * and thirds stacked from the home note or its fifth); the line walks it by step, turning at the
 * ends; no bar repeats the rhythm of the bar before; the last beat is left empty.
 */
export const arpFigure = (seed: number, key: Key, bars: number): { slot: number; step: number; vel: number; last: boolean }[] => {
  const rand = rng(reseed(seed, 0xa49e));
  const places = keyPlaces(key);
  const chordSteps = new Set([places.tonic, places.third, places.fifth]);
  const root = rand() < 0.6 ? places.tonic : places.fifth;
  // (its lowest note: the home note or the fifth nearest to `arpBase` steps up)
  const base = SCORE.arpBase + root - (root > 2 ? 5 : 0);
  const tones = [0, 2, 4, 6, 8].map((d) => base + d);
  const out: { slot: number; step: number; vel: number; last: boolean }[] = [];
  let at = rand() < 0.7 ? 0 : 1;
  let dir = 1;
  let cell = -1;
  for (let bar = 0; bar < bars; bar++) {
    let next = Math.floor(rand() * ARP_CELLS.length) % ARP_CELLS.length;
    if (next === cell) next = (next + 1 + Math.floor(rand() * (ARP_CELLS.length - 1))) % ARP_CELLS.length;
    cell = next;
    // (the figure's last bar stops before its last beat: the echo has that)
    const slots = ARP_CELLS[cell]!.filter((x) => bar < bars - 1 || x < 6);
    for (const slot of slots) {
      const first = out.length === 0;
      if (!first) {
        const r = rand();
        const move = r < 0.62 ? dir : r < 0.8 ? -dir : r < 0.92 ? 2 * dir : -2 * dir;
        let to = at + move;
        if (to < 0 || to > 4) {
          dir = -dir;
          to = at - move;
        }
        at = Math.max(0, Math.min(4, to === at ? at + dir : to));
      }
      const off = slot % 2 === 1;
      const ghost = !first && rand() < 0.2;
      const vel = ghost ? 0.24 : (first ? 0.56 : off ? 0.5 : 0.38) + (rand() - 0.5) * 0.08;
      out.push({ slot: bar * 8 + slot, step: tones[at]!, vel, last: false });
    }
  }
  // it ends on a note of the key's chord, the nearest one that is not the note before it
  const end = out[out.length - 1]!;
  const before = out[out.length - 2]?.step;
  const resting = tones.filter((t) => chordSteps.has(((t % 5) + 5) % 5) && t !== before);
  if (resting.length > 0) end.step = resting.reduce((best, t) => (Math.abs(t - end.step) < Math.abs(best - end.step) ? t : best), resting[0]!);
  end.vel = Math.max(end.vel, 0.44);
  end.last = true;
  return out;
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
  const parts: Parts = { bed: [], lead: [], pad: [], pluck: [], arp: [] };
  const game = plan.style === 'game';
  const many = plan.sections.length > 1 || plan.origin > 0 || plan.sections[0]?.next !== null;

  for (const s of plan.sections) {
    const t0 = s.from * noteMs;
    const rand = rng(reseed(s.seed, 0xc0de));
    const places = keyPlaces(s.key);
    const ideas = rng(reseed(s.seed, 0x1dea));

    // THE BED
    const steps = bedSteps(s);
    steps.forEach((step, i) => {
      if (step < 0) return;
      parts.bed.push({ at: t0 + i * noteMs, ms: noteMs, semis: keySemis(s.key, step), vel: i % 2 === 0 ? 1 : 0.78 });
    });

    // THE ARP takes these two-bar windows for itself
    const arpIn = (w: number): boolean => s.arp !== null && w >= s.arp.window && w < s.arp.window + s.arp.windows;
    const mood = MOODS[s.mood];
    // (in the game the melody rests for one phrase in three, to leave the taps room; two in a quiet mood)
    const rests = game ? 1 + (reseed(s.seed, 0x4e57) & 1) : -1;
    const sings = (phrase: number): boolean => (game && mood.leadRests === 2 ? phrase % 3 === 0 : phrase % 3 !== rests);
    // THE LEAD: written against this section's bed, in this section's key
    const leadSpeaks = (phrase: number): boolean =>
      !arpIn(phrase) && (s.scene === 'lead' ? sings(phrase) : s.scene === 'duet' && Math.floor(phrase / 2) % 2 === 0);
    if (s.scene === 'lead' || s.scene === 'duet') {
      const written = leadNotes(s.notes * noteMs, { seed: reseed(s.seed, 0x1ead), scale: keyScale(s.key), home: places.home, open: places.open, bed: steps, grid: { notes: s.notes, noteMs } });
      // a note still sounding in the last bar before a key change is one the next key has too
      const common = s.next && !sameKey(s.next, s.key) ? new Set(sharedClasses(s.key, s.next)) : null;
      const lastBar = (s.notes - 2) * noteMs;
      // THE THEME, sung: the section's first phrase, about every other time (never one that runs into the change of key)
      const opening = [0, 1, 2].find(leadSpeaks);
      const sung = plan.theme && opening !== undefined && ideas() < 0.55 ? developed(plan.theme, s.key, TURNS[Math.floor(ideas() * TURNS.length)]!, LEAD.low, LEAD.high) : null;
      sung?.slots.forEach((slot, i) => {
        const held = (sung.slots[i + 1] ?? Math.min(16, slot + 5)) - slot;
        parts.lead.push({ at: t0 + (opening! * 16 + slot) * slotMs + ideas() * 14, ms: held * slotMs * 0.92, semis: keySemis(s.key, sung.steps[i]!), vel: 0.62 + (i === 0 ? 0.08 : 0) - i * 0.03, slide: false });
      });
      for (const n of written) {
        if (!leadSpeaks(n.phrase) || (sung && n.phrase === opening)) continue;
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
      if (s.scene === 'pluck') plays = w === 0 || silent || rand() < (game ? mood.pluck : 0.74);
      else if (s.scene === 'duet') plays = Math.floor(w / 2) % 2 === 1;
      else if (s.scene === 'pad') plays = sign || (w % 2 === 1 && w > 1 && rand() < 0.5);
      // the last window before a key change is left to the pad
      if (s.next && !sameKey(s.next, s.key) && w === windows - 1 && windows > 2) plays = false;
      // (the signature keeps its window; otherwise the arp has it to itself)
      if (arpIn(w) && !sign) plays = false;
      silent = !plays;
      if (!plays) continue;
      let group: Group;
      if (sign) {
        const home = 10 + places.tonic;
        group = { slots: SIGNATURE.slots, steps: SIGNATURE.steps.map((x) => home + x) };
      } else {
        const idea = plan.theme && ideas() < 0.62 ? developed(plan.theme, s.key, TURNS[Math.floor(ideas() * TURNS.length)]!, SCORE.pluckLow, SCORE.pluckHigh) : null;
        group = idea ?? pluckGroup(rand, s.key, memory);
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

    // THE ARP
    if (s.arp && !(s.signature && arpIn(s.scene === 'pad' ? 1 : 0))) {
      const loose = rng(reseed(s.seed, 0xa49f));
      // (a window is two bars)
      const figure = arpFigure(s.seed, s.key, s.arp.windows * 2);
      for (const n of figure) {
        const swing = n.slot % 2 === 1 ? SCORE.arpSwing * slotMs : 0;
        const at = t0 + (s.arp.window * 16 + n.slot) * slotMs + swing + (loose() - 0.5) * 10;
        parts.arp.push({ at, ms: n.last ? 900 : 200, semis: keySemis(s.key, n.step), vel: n.vel });
      }
    }

    // THE PAD
    const chordAt = (note: number, length: number, classes: readonly number[], vel: number): void => {
      if (length < 2) return;
      for (const c of classes) parts.pad.push({ at: t0 + note * noteMs, ms: length * noteMs, semis: padVoice(c), vel: vel + (rand() - 0.5) * 0.08 });
    };
    const { tonic, fifth, third } = keyChord(s.key);
    // (a colour for a chord with no third in it: the note of the key just above the home note)
    const second = keyClasses(s.key).find((c) => c === (tonic + 2) % 12) ?? null;
    const look = rng(reseed(s.seed, 0x9ad));
    const changing = s.next !== null && !sameKey(s.next, s.key);
    // (the pivot from the section before holds for this section's first bar)
    const arrived = many && (s.index > 0 || plan.loop);
    const end = changing ? s.notes - 2 : s.notes;
    if (s.scene === 'pad' || s.scene === 'still') {
      // slow chords: first the key's home and fifth (it names the key), then fuller ones; where
      // they fall, how long they are held and what is added differ from section to section
      const first = arrived ? 2 : s.scene === 'still' ? 1 : 0;
      const layout = pick(look, [[10, 18], [8, 16], [12], [9, 17]], [1, 1, 0.6, 0.8]);
      const starts = s.scene === 'still' ? [first] : [first, ...layout];
      starts.forEach((at, i) => {
        const fuller: number[][] = [[tonic, fifth]];
        if (third !== null) fuller.push([tonic, third, fifth], [tonic, third, fifth]);
        if (second !== null) fuller.push([tonic, second, fifth]);
        const classes = i === 0 ? [tonic, fifth] : fuller[Math.floor(look() * fuller.length) % fuller.length]!;
        const until = starts[i + 1] ?? end;
        const hold = s.scene === 'still' ? 8 : Math.min(until - at - 1, layout.length === 1 ? 8 : 6 + Math.floor(look() * 2));
        chordAt(at, Math.min(hold, end - at), classes, 0.6);
      });
    } else if (arrived && rand() < 0.6) chordAt(2, Math.min(4, end - 2), [tonic, fifth], 0.55);
    else if (!many && rand() < 0.3) chordAt(2, Math.min(4, end - 3), [tonic, fifth], 0.5);
    // the pivot into the next key: the last bar of this section and the first of the next
    if (changing) chordAt(s.notes - 2, 4, pivot(s.key, s.next!), 0.62);
  }
  for (const list of Object.values(parts)) list.sort((a, b) => a.at - b.at);
  return parts;
};
