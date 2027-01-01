// THE BAND: who plays what the score wrote (owner, 2026-12-22: "If you feel like adding some other
// instruments"; 2026-12-31: "remove percussion from the music, find ways to make music less repetitive").
//
// Until the second message one set of instruments played every section, over a bed that struck every two
// beats without end, with a drum on top. The drum, the shaker, the wood and the bamboo are gone. What makes
// the music new now:
//
//   THE CAST    every chapter has other players: who lays the bed (glass, a soft piano, bowed glass), who
//               sings (the synth, a bamboo flute, the bowed glass, the piano), who holds the chords (the
//               strings or an electric piano). Never the cast of either chapter before.
//   THE BED     walks, or plays one note a bar, or two and a silence, or stays away and leaves the air to
//               the others. The pulse that never stopped was most of the sameness.
//   THE PACE    every mood has its own tempo, and its own length of section (score.ts MOODS).
//   THE THEME   one small idea a sitting, coming back changed (theme.ts).
//   THE LOW     one soft held note under the chords, so there is a floor.
//   THE AIR     wherever no chord is held, the strings hold two of the key's notes, far back (owner, 2027-01-01: "Music
//               sometimes stops for long time": without it a bed that stays away left up to twelve seconds of nothing).
//
// NOBODY ADDS A TUNE: the players are handed notes the score already wrote, so "never busy", the prepared key
// changes and "the melody and the pluck never speak at once" all hold. (The low note is the chord's own home.)
// Without the band the score is what it was, sample for sample. Pure and deterministic, like all of src/music.
import { keyChord, keyPlaces, keySemis, reseed, rng, tonicClass } from './keys.js';
import { developed, themeOf } from './theme.js';
import type { Cue } from './place.js';
import type { Mood, Parts, Plan, Section, Tone } from './score.js';

export type Player = 'glass' | 'lead' | 'pad' | 'felt' | 'bowed' | 'flute' | 'keys';
export type Cast = { bed: 'glass' | 'felt' | 'bowed'; voice: 'lead' | 'flute' | 'bowed' | 'felt'; chords: 'pad' | 'keys' };
/** The first is the music as it always was. No cast gives one player two jobs. */
export const CASTS: readonly Cast[] = Object.freeze([
  { bed: 'glass', voice: 'lead', chords: 'pad' },
  { bed: 'felt', voice: 'flute', chords: 'pad' },
  { bed: 'glass', voice: 'bowed', chords: 'keys' },
  { bed: 'bowed', voice: 'felt', chords: 'pad' },
  { bed: 'felt', voice: 'lead', chords: 'keys' },
  { bed: 'glass', voice: 'flute', chords: 'keys' },
]);

/** How the bed behaves for one section. */
export type Form = 'walk' | 'bars' | 'pairs' | 'away';
const FORM_NAMES: readonly Form[] = ['walk', 'bars', 'pairs', 'away'];
const FORMS: Readonly<Record<Mood, readonly [walk: number, bars: number, pairs: number, away: number]>> = Object.freeze({
  drift: [0.4, 0.3, 0.3, 0],
  mist: [0.05, 0.4, 0.25, 0.3],
  rain: [0.45, 0.2, 0.35, 0],
  song: [0.2, 0.35, 0.35, 0.1],
  night: [0, 0.4, 0.25, 0.35],
});
/** The bed's form in sections 0 to `cues.length - 1`: the first walks; never the same three running; never away twice running. */
export const forms = (seed: number, cues: readonly Pick<Cue, 'mood'>[]): Form[] => {
  const rand = rng(reseed(seed, 0xf0135)), out: Form[] = [];
  cues.forEach(({ mood }, i) => {
    let x = rand();
    if (i === 0) return void out.push('walk');
    const odds = FORM_NAMES.map((f, k) => (f === out[i - 1] && (f === 'away' || f === out[i - 2]) ? 0 : FORMS[mood][k]!));
    x *= odds.reduce((a, b) => a + b, 0);
    out.push(FORM_NAMES[Math.max(0, odds.findIndex((w) => (x -= w) < 0))]!);
  });
  return out;
};
/** Does the bed play its note `i` (two to a bar)? The first names the key and the last leads out of it: they always play. */
export const bedPlays = (form: Form, i: number, notes: number): boolean =>
  i === 0 || form === 'walk' || (form === 'bars' ? i % 2 === 0 : form === 'pairs' ? i % 4 < 2 : i === notes - 2);

/** What the players hold, by instrument. */
export type Band = Record<'felt' | 'bowed' | 'flute' | 'keys' | 'low', Tone[]>;

/** The air: how long one breath is (bed notes), how long before its moment it begins (ms), and how softly it is held. */
export const AIR = Object.freeze({ notes: 6, early: 700, vel: 0.4 });
/** Its notes lie in the strings' own range (semitones from F#3). */
const airSemis = (cls: number): number => (cls < 3 ? cls + 12 : cls);

/** A home note in the low voice's own octave (semitones from F#3: about 80 to 150 Hz). */
const lowSemis = (cls: number): number => cls - (cls > 8 ? 24 : 12);

/** The band for one section: what each player takes over from `parts`, and what is left of `parts`. */
export const bandOf = (seed: number, plan: Plan, parts: Parts, line: readonly Cue[]): { band: Band; parts: Parts; form: Form; cast: Cast } => {
  const s = plan.sections[0]!, cast = CASTS[line[s.index]!.cast]!, form = forms(seed, line)[s.index]!;
  const rand = rng(reseed(s.seed, 0xba4d));
  const band: Band = { felt: [], bowed: [], flute: [], keys: [], low: [] };
  const rest: Parts = { ...parts, bed: [], lead: [], pad: [] };

  // THE BED
  const bed = parts.bed.filter((t) => bedPlays(form, Math.round(t.at / plan.noteMs), s.notes));
  if (cast.bed === 'glass') rest.bed = bed;
  else if (cast.bed === 'felt') band.felt.push(...bed.map((t) => ({ ...t, ms: plan.noteMs * 1.6, vel: t.vel * (0.72 + rand() * 0.16) })));
  // (bowed glass is drawn, not struck: one note a bar at most, each held into the next)
  else {
    const drawn = bed.filter((t) => Math.round(t.at / plan.noteMs) % 2 === 0);
    band.bowed.push(...drawn.map((t, i) => ({ ...t, ms: Math.min(plan.noteMs * 4, (drawn[i + 1]?.at ?? s.notes * plan.noteMs) - t.at) + 300, vel: t.vel * 0.7 })));
  }

  // THE VOICE
  if (cast.voice === 'lead') rest.lead = parts.lead;
  else band[cast.voice].push(...parts.lead);

  // THE CHORDS: the first names the key and the pivot prepares the next: both stay with the strings
  const chords = new Map<number, Tone[]>();
  for (const t of parts.pad) chords.set(t.at, [...(chords.get(t.at) ?? []), t]);
  [...chords.keys()].sort((x, y) => x - y).forEach((at, i) => {
    const notes = chords.get(at)!, pivot = at >= (s.notes - 3) * plan.noteMs;
    if (cast.chords !== 'keys' || i === 0 || pivot || s.scene !== 'pad') return void rest.pad.push(...notes);
    // rolled from the bottom like a hand, and once more, softer, before it has quite gone
    for (const [when, vel] of [[0, 0.6], [plan.noteMs * 2.5, 0.3]] as const) {
      if (when >= notes[0]!.ms) continue;
      [...notes].sort((x, y) => x.semis - y.semis).forEach((n, k) => band.keys.push({ at: at + when + k * (16 + rand() * 12), ms: when ? 900 : 1900, semis: n.semis, vel: vel * (0.92 + rand() * 0.16) }));
    }
  });

  // THE LOW: under the strings' own chords, where the section has any to stand on
  if (s.index > 0 && (s.scene === 'pad' || s.scene === 'still' || form === 'away')) {
    const semis = lowSemis(tonicClass(s.key)), until = (s.notes - 2) * plan.noteMs;
    for (const at of [...chords.keys()].sort((x, y) => x - y).slice(0, 2)) {
      const ms = Math.min(chords.get(at)![0]!.ms, until - at);
      if (ms >= plan.noteMs * 2) band.low.push({ at, ms, semis, vel: 0.7 });
    }
  }

  // THE AIR: the strings' own held chords leave no hole of more than a bar
  const { tonic, fifth, third } = keyChord(s.key), pairs = [[tonic, fifth], [third ?? tonic, fifth]] as const;
  const held = rest.pad.map((t) => [t.at, t.at + t.ms] as const).sort((a, b) => a[0] - b[0]), end = s.notes * plan.noteMs;
  let free = s.index > 0 ? plan.noteMs : 0, turn = s.index;
  const fill = (from: number, to: number): void => {
    const span = to - from, n = Math.max(1, Math.round(span / (AIR.notes * plan.noteMs)));
    if (span < plan.noteMs) return;
    // (each breath begins before the last one has gone: the strings take over a second to arrive and to leave)
    for (let i = 0; i < n; i++) for (const cls of pairs[turn++ % 2]!) rest.pad.push({ at: Math.max(0, from + (i * span) / n - AIR.early), ms: span / n + AIR.early, semis: airSemis(cls), vel: AIR.vel });
  };
  for (const [from, to] of held) { if (from > free) fill(free, from); free = Math.max(free, to); }
  fill(free, end);
  rest.pad.sort((a, b) => a.at - b.at);
  for (const list of Object.values(band)) list.sort((a, b) => a.at - b.at);
  return { band, parts: rest, form, cast };
};

/** THE MUSIC ANSWERS THE GAME: the theme's first notes, rising home (`lift`: something good was yours) or sinking to it (`fall`). */
export type Answer = 'lift' | 'fall';
/** How long one answer is, its echoes included, in seconds. */
export const ANSWER_SECONDS = 4.5;
export const answerOf = (seed: number, s: Section, beatMs: number, which: Answer): Tone[] => {
  const theme = themeOf(seed), { tonic } = keyPlaces(s.key), up = which === 'lift';
  const { steps } = developed({ steps: theme.steps.slice(0, 3), slots: theme.slots.slice(0, 3) }, s.key, up ? 'plain' : 'mirror', up ? 6 : 8, up ? 10 : 12);
  const line = [...new Set(steps)].filter((x) => x % 5 !== tonic).sort((a, b) => (up ? a - b : b - a));
  // it lands on the home note: the next one above for a lift, the next one below for a fall
  let home = line.at(-1) ?? 10;
  do home += up ? 1 : -1; while (home % 5 !== tonic);
  line.push(home);
  return line.map((step, i) => ({ at: i * beatMs / 2, ms: i === line.length - 1 ? 1600 : 420, semis: keySemis(s.key, step), vel: which === 'lift' ? 0.46 + i * 0.05 : 0.5 - i * 0.05 }));
};
