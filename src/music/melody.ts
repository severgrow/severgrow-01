// CONTENT STUDIO — the LEAD: one quiet melody over the bed, composed afresh for every clip.
// (In src/music/ since 2026-12-12: the game's music uses it too, and the game never imports the
// Content Studio's files. src/studio/melody.ts hands it on unchanged.)
//
// Owner, 2026-12-11: "see if we can have some melody on top of that, with a different sound ...
// same scale ... just 1 extra layer quietly going well with the dropped down by octave sounds we
// have now - counter melody or lead typa thing - not too busy - always different notes and rhythm".
//
// The bed (ambience.ts) is the game's glass note an octave down: one note every two beats at about
// 90 a minute. Measured, those notes sound as F sharp minor pentatonic from F#3 (185 Hz) to F#4.
// The lead is written on that same grid and in that same key, one octave above it (F#4 to F#5):
//
//   * THE GRID is the bed's: four eighth-notes to every bed note, eight to the bar. The bed strikes
//     on the first and fifth; the lead mostly answers in between, and holds across the strikes.
//   * A PHRASE is two bars: a short figure, then one long note and a rest. Never more than four
//     notes in a bar. The way generative sequencers are built (a looping pattern that is copied
//     with small changes rather than rolled again), the second phrase is the first with a new
//     ending, the third is new, the fourth is the first again with a note taken out.
//   * THE NOTES move by step, turn back after a leap, and their long notes are chosen against the
//     bed note sounding under them: thirds, sixths and fifths, hardly ever a second. The last
//     note of a clip lands on F sharp or A (home); phrases in the middle stop on the open notes.
//   * EVERY CLIP has its own seed, so its own figure, rhythm and notes; the same clip always gets
//     the same melody (the preview and the exported file are the same sound).
//
// Pure and deterministic: no clock, no Math.random. The instrument that plays these notes is
// synth.ts; the room and the mix are in web/src/studio/audio.ts.
import { BED, BED_PHRASES, bedTempo } from './bed.js';

export const LEAD = Object.freeze({
  /**
   * The pitch of the bed's lowest note (its step 0), in Hz: the game's A4 glass note, played three
   * semitones down (the game's tuning) and an octave more (the bed). A test pins it to those numbers.
   */
  rootHz: 440 * 2 ** (-15 / 12),
  /** The key: semitones of each scale step above the root (the game's one key). */
  key: Object.freeze([0, 3, 5, 7, 10]) as readonly number[],
  /** The lead's home range in scale steps (5 is the octave above the bed's root): F#4 to F#5. */
  low: 5,
  high: 10,
  /** The furthest it may reach at the top of a phrase (B5), and only rarely. */
  reach: 12,
  /** Eighth-notes to one bed note, and to one phrase (two bars). */
  slots: 4,
  phraseSlots: 16,
  /** A clip shorter than this has no room for a phrase: it gets the bed alone. */
  minMs: 3200,
  /**
   * How loud the lead sits in the finished clip (the clip is at about -14, the bed at -27). It is
   * set 4 dB under the bed on the meter because the ear is not a meter: the lead lives an octave
   * higher, where hearing (and a phone's speaker) is far keener than at the bed's 200 Hz, and it is
   * a clear line where the bed is a wash. One number to turn.
   */
  lufs: -31,
});

export type LeadNote = {
  /** When it starts, in ms, a few ms off the grid the way a hand plays. */
  at: number;
  /** How long the key is held, in ms. */
  ms: number;
  /** The scale step (0 is the bed's root, 5 the octave above). */
  step: number;
  /** How hard it is played, 0..1. */
  vel: number;
  /** Played legato from the note before: the pitch slides, the note is not struck again. */
  slide: boolean;
  /** Its place on the grid: the eighth-note it starts on, and how many it lasts. */
  slot: number;
  len: number;
  /** Which phrase of the clip it belongs to. */
  phrase: number;
};

/** Semitones of scale step `n` above the root; steps past the fifth climb the next octave. */
export const leadSemis = (n: number): number => {
  const len = LEAD.key.length;
  const i = Math.round(n);
  return 12 * Math.floor(i / len) + LEAD.key[((i % len) + len) % len]!;
};

/** The pitch of scale step `n`, in Hz. */
export const leadHz = (n: number): number => LEAD.rootHz * 2 ** (leadSemis(n) / 12);

type Cell = readonly (readonly [slot: number, len: number])[];

/** One-bar figures (eighth-note slot, length). Most leave the bed's strikes (0 and 4) alone. */
const CELLS: readonly Cell[] = Object.freeze([
  [[2, 2], [5, 3]],
  [[1, 1], [2, 2], [6, 2]],
  [[2, 1], [3, 3], [6, 2]],
  [[2, 3], [6, 2]],
  [[1, 3], [5, 1], [6, 2]],
  [[3, 3], [6, 2]],
  [[2, 2], [4, 1], [5, 3]],
  [[0, 3], [3, 1], [6, 2]],
  [[1, 2], [3, 2], [6, 1], [7, 1]],
  [[2, 2], [5, 1], [6, 2]],
  [[3, 1], [4, 3]],
  [[5, 1], [6, 1], [7, 1]],
  [[1, 3], [6, 2]],
  [[2, 4], [6, 2]],
  [[3, 2], [5, 1], [6, 2]],
  [[2, 1], [3, 1], [5, 3]],
]);

/** How a phrase comes to rest in its second bar: a long note (sometimes a short one into it), then silence. */
const TAILS: readonly Cell[] = Object.freeze([
  [[0, 5]],
  [[1, 4]],
  [[0, 2], [3, 3]],
  [[0, 4]],
  [[2, 4]],
  [[0, 6]],
  [[0, 3], [4, 2]],
  [[1, 5]],
]);

/** A whole phrase in one bar, for the odd bar a clip's length leaves over. */
const SHORTS: readonly Cell[] = Object.freeze([
  [[2, 1], [3, 3]],
  [[2, 4]],
  [[2, 2], [4, 2]],
  [[3, 3]],
  [[1, 2], [3, 3]],
  [[1, 1], [2, 4]],
  [[0, 2], [3, 3]],
  [[1, 5]],
]);

/** How well a held lead note sits on a bed note, by the semitones between them (mod 12). */
const BLEND: Readonly<Record<number, number>> = Object.freeze({ 0: 0.7, 2: 0.1, 3: 1.35, 4: 1.35, 5: 0.85, 7: 1.1, 8: 1.25, 9: 1.25, 10: 0.14 });

/** Where a phrase may stop: home (F sharp, A) or open (B, C sharp, E), as places in the five-note scale. */
const HOME_PLACES: readonly number[] = [0, 1];
const OPEN_PLACES: readonly number[] = [3, 4, 2];

const rng = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const pickIndex = (weights: readonly number[], r: number): number => {
  let sum = 0;
  for (const w of weights) sum += w;
  if (!(sum > 0)) return -1;
  let x = r * sum;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i]!;
    if (x < 0) return i;
  }
  return weights.length - 1;
};

const place = (step: number): number => ((step % 5) + 5) % 5;

/**
 * A clip's own seed: its number and the sounds it plays (which, and how many), never their times,
 * so the same clip keeps its melody at every playing speed.
 */
export const leadSeed = (clip: { number: number; sounds: readonly { name: string; step?: number }[] }): number => {
  let h = (0x811c9dc5 ^ Math.imul(clip.number | 0, 0x9e3779b1)) >>> 0;
  const eat = (n: number): void => {
    h = Math.imul(h ^ (n & 0xff), 0x01000193) >>> 0;
  };
  for (const cue of clip.sounds) {
    for (let i = 0; i < cue.name.length; i++) eat(cue.name.charCodeAt(i));
    eat((cue.step ?? 0) + 17);
  }
  eat(clip.sounds.length);
  eat(clip.sounds.length >>> 8);
  return h >>> 0;
};

type Slot = { slot: number; len: number };
type Phrase = { notes: (Slot & { step: number })[]; cell: number; tail: number };

export type LeadOptions = {
  /** The clip's own seed (see `leadSeed`). */
  seed?: number;
  /** Which of the bed's phrases plays under it (the clip's number, as `bedNotes` takes it). */
  pick?: number;
  /**
   * FOR THE SCORE (src/music/): another key and another bed. `scale` is the key's five notes as
   * semitones above the root, rising; `home` and `open` are the places in it a phrase may stop on;
   * `bed` is the bed's own steps under this stretch (-1 a rest), one per bed note; `grid` fixes the
   * number of bed notes and their length instead of working them out from the duration. Left out,
   * everything is the game's one key and the clip's own bed, exactly as before.
   */
  scale?: readonly number[];
  home?: readonly number[];
  open?: readonly number[];
  bed?: readonly number[];
  grid?: { notes: number; noteMs: number };
};

/**
 * Every note of a clip's lead. `durationMs` sets the grid exactly as it does for the bed, so the
 * two always fall together.
 */
export const leadNotes = (durationMs: number, o: LeadOptions = {}): LeadNote[] => {
  const { notes: bedCount, noteMs } = o.grid ?? bedTempo(durationMs);
  const total = bedCount * LEAD.slots;
  const scale = o.scale ?? LEAD.key;
  const HOME: readonly number[] = o.home ?? HOME_PLACES;
  const OPEN: readonly number[] = o.open ?? OPEN_PLACES;
  /** Semitones of scale step `n` above the root, in this stretch's key. */
  const leadSemis = (n: number): number => {
    const i = Math.round(n);
    return 12 * Math.floor(i / 5) + scale[((i % 5) + 5) % 5]!;
  };
  if (durationMs < LEAD.minMs || bedCount < 3) return [];
  const rand = rng((o.seed ?? 1) ^ 0x51ed270b);
  const slotMs = noteMs / LEAD.slots;
  const pick = o.pick ?? 0;
  const bedPhrase = BED_PHRASES[((pick % BED_PHRASES.length) + BED_PHRASES.length) % BED_PHRASES.length]!;

  /** The bed note sounding at a slot: the last one struck (its room rings on through the rests). */
  const bedAt = (slot: number): number => {
    const i = Math.floor(slot / LEAD.slots);
    for (let back = 0; back < BED.notesPerPhrase * 2; back++) {
      const k = (((i - back) % bedCount) + bedCount) % bedCount;
      const step = o.bed ? (o.bed[k % o.bed.length] ?? -1) : bedPhrase[k % BED.notesPerPhrase]!;
      if (step >= 0) return step;
    }
    return 0;
  };
  /** How well `step`, held over [slot, slot+len), sits on the bed under it. */
  const blendAt = (step: number, slot: number, len: number): number => {
    const against = (bed: number): number => BLEND[(((leadSemis(step) - leadSemis(bed)) % 12) + 12) % 12] ?? 0.5;
    // each bed note under this one counts for as much of it as lies over that bed note
    const next = (Math.floor(slot / LEAD.slots) + 1) * LEAD.slots;
    const share = Math.min(1, (next - slot) / len);
    const w = against(bedAt(slot)) ** share * (share < 1 ? against(bedAt(next)) ** (1 - share) : 1);
    const held = len >= 3 || slot % LEAD.slots === 0;
    // a held note is chosen firmly by how it sits; a passing one hardly at all
    return held ? w * w : w ** 0.3;
  };

  /** Choose the notes for a rhythm, one after another, each weighed against the last and the bed. */
  const voice = (base: number, rhythm: readonly Slot[], from: { prev: number | null; before: number | null }, centre: number, shape: readonly number[], ending: readonly number[], top: number): (Slot & { step: number })[] => {
    const out: (Slot & { step: number })[] = [];
    let prev = from.prev;
    let before = from.before;
    rhythm.forEach((r, i) => {
      const last = i === rhythm.length - 1;
      const weights: number[] = [];
      const steps: number[] = [];
      for (let c = LEAD.low; c <= top; c++) {
        let w = Math.exp(-(((c - centre) / 2.6) ** 2));
        if (c > LEAD.high) w *= c === LEAD.high + 1 ? 0.3 : 0.12;
        if (prev !== null) {
          const d = c - prev;
          const size = Math.abs(d);
          w *= size === 0 ? 0.22 : size === 1 ? 1 : size === 2 ? 0.42 : size === 3 ? 0.13 : size === 4 ? 0.03 : 0;
          if (size === 0 && before === prev) w = 0;
          if (before !== null) {
            const was = prev - before;
            // after a leap, turn back by step
            if (Math.abs(was) >= 2) w *= Math.sign(d) === -Math.sign(was) ? (size === 1 ? 2.2 : 1) : 0.3;
          }
          const want = shape[Math.min(i, shape.length - 1)] ?? 0;
          if (want !== 0 && Math.sign(d) === want) w *= 1.9;
        }
        w *= blendAt(c, base + r.slot, r.len);
        if (last && !ending.includes(place(c))) w = 0;
        steps.push(c);
        weights.push(w);
      }
      let k = pickIndex(weights, rand());
      if (k < 0) {
        // nothing allowed (a leap rule met an ending rule): the nearest allowed ending
        const allowed = steps.filter((c) => !last || ending.includes(place(c)));
        const near = prev ?? centre;
        k = steps.indexOf(allowed.reduce((best, c) => (Math.abs(c - near) < Math.abs(best - near) ? c : best), allowed[0]!));
      }
      const step = steps[k]!;
      out.push({ ...r, step });
      before = prev;
      prev = step;
    });
    return out;
  };

  const SHAPES: readonly (readonly number[])[] = [
    [0, 1, 1, -1, -1],
    [0, -1, -1, 1, -1],
    [0, 1, -1, -1, -1],
    [0, -1, 1, 1, -1],
    [0, 1, -1, 1, -1],
    [0, 0, 0, 0, 0],
  ];
  const choose = <T>(list: readonly T[]): number => Math.floor(rand() * list.length) % list.length;

  // ── the plan: full two-bar phrases, then one short phrase if a whole bar is left over ──
  const full = Math.floor(total / LEAD.phraseSlots);
  const left = total - full * LEAD.phraseSlots;
  const short = left >= 8;
  const count = full + (short ? 1 : 0);
  const phrases: Phrase[] = [];
  let memory: Phrase | null = null;
  let lastCell = -1;
  let line: { prev: number | null; before: number | null } = { prev: null, before: null };

  const rhythmOf = (cell: number, tail: number): Slot[] => [...CELLS[cell]!.map(([slot, len]) => ({ slot, len })), ...TAILS[tail]!.map(([slot, len]) => ({ slot: slot + 8, len }))];

  for (let p = 0; p < count; p++) {
    const isShort = short && p === count - 1;
    const base = p * LEAD.phraseSlots;
    const blend = (step: number, slot: number, len: number): number => blendAt(step, base + slot, len);
    const role = p % 4; // 0: a new figure, 1: it again with a new ending, 2: a contrast, 3: the first, thinner
    const period = Math.floor(p / 4);
    const ending = p === count - 1 || role === 1 || role === 3 ? HOME : OPEN;
    let made: Phrase;
    if (isShort) {
      const first = p === 0;
      const options = SHORTS.map((c, i) => ({ c, i })).filter(({ c }) => !first || c[0]![0] >= 2);
      const chosen = options[choose(options)]!;
      const rhythm = chosen.c.map(([slot, len]) => ({ slot, len }));
      made = { notes: voice(base, rhythm, line, 7.2, SHAPES[choose(SHAPES)]!, ending, LEAD.high), cell: -1, tail: -1 };
    } else if ((role === 1 || role === 3) && memory) {
      // THE FIGURE AGAIN, changed a little: moved up or down the scale, its rhythm nudged, its ending new
      const SHIFTS = [0, 0, 0, -1, -1, 1, 1, -2, 2];
      const shiftBy = role === 3 ? 0 : SHIFTS[choose(SHIFTS)]!;
      let tail = memory.tail;
      // the return always comes to rest differently from the first time; the repeat sometimes does
      if (role === 3 || rand() < 0.35) for (let tries = 0; tries < 8 && (tail === memory.tail || tries === 0); tries++) tail = choose(TAILS);
      let rhythm = rhythmOf(memory.cell, tail);
      const figure = CELLS[memory.cell]!.length;
      let kept = memory.notes.slice(0, figure).map((n) => n.step);
      // take a note out (always on the return, sometimes on the first repeat)
      if (figure >= 3 && rand() < (role === 3 ? 0.7 : 0.2)) {
        const drop = 1 + (Math.floor(rand() * (figure - 1)) % (figure - 1));
        const gone = rhythm[drop]!;
        const prior = rhythm[drop - 1]!;
        // the note before it holds on through the gap when they touched
        if (prior.slot + prior.len === gone.slot && prior.len + gone.len <= 4) rhythm[drop - 1] = { slot: prior.slot, len: prior.len + gone.len };
        rhythm = rhythm.filter((_, i) => i !== drop);
        kept = kept.filter((_, i) => i !== drop);
      } else if (rand() < 0.3) {
        // or push one note an eighth later, where there is room for it
        const i = choose(kept);
        const r = rhythm[i]!;
        const nextSlot = rhythm[i + 1]?.slot ?? 16;
        if (r.len >= 2 && r.slot + r.len <= nextSlot) rhythm[i] = { slot: r.slot + 1, len: r.len - 1 };
      }
      const moved = kept.map((s) => Math.max(LEAD.low, Math.min(LEAD.high, s + shiftBy)));
      const head = rhythm.slice(0, moved.length).map((r, i) => ({ ...r, step: moved[i]! }));
      // a long note of the figure that now leans on the bed is moved a step to one that sits, and
      // a note the move has made the third of the same in a row steps aside
      head.forEach((n, i) => {
        const stuck = i >= 2 && head[i - 1]!.step === n.step && head[i - 2]!.step === n.step;
        if (!stuck && (n.len < 3 || blend(n.step, n.slot, n.len) >= 0.3)) return;
        const around = [n.step - 1, n.step + 1].filter((c) => c >= LEAD.low && c <= LEAD.high);
        const better = around.sort((x, y) => blend(y, n.slot, n.len) - blend(x, n.slot, n.len))[0];
        if (better !== undefined && (stuck || blend(better, n.slot, n.len) > blend(n.step, n.slot, n.len))) n.step = better;
      });
      const lastHead = head[head.length - 1];
      const rest = voice(base, rhythm.slice(head.length), { prev: lastHead?.step ?? line.prev, before: head[head.length - 2]?.step ?? null }, 7.2, [-1, -1, -1], ending, LEAD.high);
      made = { notes: [...head, ...rest], cell: memory.cell, tail };
    } else {
      const breath = role === 2 && period % 2 === 1;
      const first = p === 0;
      let cell = choose(CELLS);
      for (let tries = 0; tries < 12 && (cell === lastCell || (first && CELLS[cell]![0]![0] < 2)); tries++) cell = choose(CELLS);
      const tail = choose(TAILS);
      let rhythm = rhythmOf(cell, tail);
      // every other contrast is a breath: one long note and nothing else
      if (breath) {
        const at = 1 + Math.floor(rand() * 4);
        rhythm = rand() < 0.5 ? [{ slot: at, len: 4 + Math.floor(rand() * 3) }] : [{ slot: at, len: 2 }, { slot: at + 2 + Math.floor(rand() * 2), len: 4 }];
      }
      // the contrast sits a little higher (or lower, when the figure was already high) and may reach up
      const high = memory ? memory.notes.reduce((m, n) => Math.max(m, n.step), 0) : 0;
      const centre = role === 2 ? (high >= 9 ? 6.4 : 8.6) : 7 + rand() * 1.2;
      const top = role === 2 && !breath && rand() < 0.4 ? LEAD.reach : LEAD.high;
      made = { notes: voice(base, rhythm, line, centre, SHAPES[choose(SHAPES)]!, ending, top), cell, tail };
      if (role === 0 || !memory) memory = made;
      lastCell = cell;
    }
    phrases.push(made);
    const n = made.notes;
    line = { prev: n[n.length - 1]?.step ?? line.prev, before: n[n.length - 2]?.step ?? null };
  }

  // ── played by a hand: a few ms loose, louder toward the top of each phrase, some notes slurred ──
  const out: LeadNote[] = [];
  phrases.forEach((phrase, p) => {
    const base = p * LEAD.phraseSlots;
    const peak = phrase.notes.reduce((m, n) => Math.max(m, n.step), 0);
    const role = p % 4;
    phrase.notes.forEach((n, i) => {
      const slot = base + n.slot;
      // two eighths of rest before the clip's end, so a loop never runs note into note
      const len = Math.min(n.len, total - 2 - slot);
      if (len < 1) return;
      const prior = out[out.length - 1];
      const touching = prior !== undefined && prior.phrase === p && prior.slot + prior.len === slot;
      const slide = touching && Math.abs(n.step - prior.step) <= 2 && n.step !== prior.step && rand() < 0.55;
      const lastOfPhrase = i === phrase.notes.length - 1;
      let vel = 0.66 + (n.step === peak ? 0.12 : 0) + (i === 0 ? 0.05 : 0) - (lastOfPhrase ? 0.05 : 0) + (n.len === 1 ? -0.07 : 0) + (role === 2 ? 0.05 : role === 3 ? -0.06 : 0) + (rand() - 0.5) * 0.1;
      vel = Math.max(0.4, Math.min(1, vel));
      const loose = slot === 0 ? rand() * 8 : (rand() - 0.4) * 16 + (n.len >= 3 ? 5 : 0);
      const at = Math.max(0, slot * slotMs + loose);
      // a slurred note is held into the next; the rest let go a little early
      const ms = len * slotMs * (lastOfPhrase ? 0.97 : 0.9);
      if (slide && prior) prior.ms = Math.max(prior.ms, at - prior.at + 30);
      out.push({ at: Math.round(at * 10) / 10, ms: Math.round(ms * 10) / 10, step: n.step, vel: Math.round(vel * 1000) / 1000, slide, slot, len, phrase: p });
    });
  });
  return out;
};
