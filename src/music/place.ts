// WHERE THE PLAYER IS, for the music (owner, 2026-12-31: "less repetitive and more alligned with the game").
// The menu, a match, a Blitz and the Planet each lean the music another way, and arriving somewhere turns
// to a new chapter: another mood and another set of players (band.ts). The page keeps the line of what was
// played and sends it along, so a section is still a pure function of what it is told.
//
// Small on purpose: the page itself loads this file (the composer and the instruments stay in the worker).
import { CHAPTER_SECTIONS, TAPS, areas, keyClasses, reseed, rng } from './keys.js';
import type { Mood } from './score.js';

export type Place = 'menu' | 'match' | 'blitz' | 'planet';
/** What one section is played as: its mood, and which of the band's casts plays it. */
export type Cue = { mood: Mood; cast: number };
/** How many casts there are (band.ts CASTS; a test holds the two together). */
export const CAST_COUNT = 6;

/** How likely each mood is in each place. A match leaves room to think; the menu may sing; the Planet is far and wide; Blitz has rhythm. */
export const PLACES: Readonly<Record<Place, Readonly<Record<Mood, number>>>> = Object.freeze({
  menu: { drift: 1, mist: 0.6, rain: 0.8, song: 1.6, night: 0.4 },
  match: { drift: 1.2, mist: 1.2, rain: 0.9, song: 0.3, night: 0.9 },
  blitz: { drift: 0.7, mist: 0, rain: 2, song: 0.5, night: 0 },
  planet: { drift: 0.2, mist: 1.6, rain: 0.1, song: 0.7, night: 1.4 },
});

/** The cue of section `index`, after `line` (what sections 0 to index - 1 were). `arrived`: the player has just come to this place. */
export const nextCue = (seed: number, line: readonly Cue[], place: Place, arrived: boolean): Cue => {
  const index = line.length, last = line[index - 1], rand = rng(reseed(seed, 0x91ace + index));
  if (!last) return { mood: 'drift', cast: 0 };
  if (!arrived && index % CHAPTER_SECTIONS !== 0) return last;
  // another mood than the last one, and another cast than the last two
  const odds = Object.entries(PLACES[place]).map(([m, w]) => [m as Mood, m === last.mood ? 0 : w] as const);
  let x = rand() * odds.reduce((sum, [, w]) => sum + w, 0), mood = odds.at(-1)![0];
  for (const [m, w] of odds) { x -= w; if (x < 0) { mood = m; break; } }
  const before = line.filter((c) => c.cast !== last.cast).at(-1)?.cast;
  const casts = Array.from({ length: CAST_COUNT }, (_, i) => i).filter((c) => c !== last.cast && c !== before);
  return { mood, cast: casts[Math.floor(rand() * casts.length)]! };
};

/** The key area of section `index`, in fifths from home (keys.ts). */
export const areaOf = (seed: number, index: number): number => areas(seed, Math.floor(index / CHAPTER_SECTIONS) + 1).at(-1)!;

/**
 * THE TAPS FOLLOW THE KEY. The game's wood and glass play five notes (F# A B C# E). In another key area one
 * or two of those have moved up a semitone (C# to D; then F# to G): there the tap moves with them, so a tile
 * landing is a note of the very chord that is ringing. How far, in semitones, for step `n` of the taps' notes.
 */
export const followSemis = (n: number, fifths: number): number =>
  keyClasses({ fifths, mode: 'minor' }).includes(TAPS[((Math.round(n) % 5) + 5) % 5]!) ? 0 : 1;
