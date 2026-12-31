// A THEME FOR EVERY SITTING (owner, 2026-12-31: "find ways to make music less repetitive"). Notes that are
// always new are a sameness of their own: nothing is remembered, so nothing develops. Each sitting now has
// one small idea of four or five notes. The pluck and the melody bring it back changed: from another note,
// upside down, backwards, slower, only its beginning. You half recognise it; it is never the same twice.
//
// Written as places above the key's home note, so it is the same idea in every key. Pure and deterministic.
import { keyPlaces, reseed, rng } from './keys.js';
import type { Key } from './keys.js';

/** Eighth-notes of a two-bar window, and steps of the key above its home note. */
export type Theme = { slots: readonly number[]; steps: readonly number[] };
export type Turn = 'plain' | 'above' | 'mirror' | 'back' | 'slow' | 'short';
export const TURNS: readonly Turn[] = ['plain', 'above', 'mirror', 'back', 'slow', 'short'];

const SHAPES: readonly (readonly number[])[] = Object.freeze([
  [0, 3, 2, 1], [0, 1, 3, 2], [3, 2, 0, 1], [0, 2, 4, 3], [1, 0, 3, 1], [3, 4, 2, 0], [0, 2, 1, 3, 2], [3, 1, 2, 0, 1], [0, 0, 3, 2], [1, 3, 4, 3, 1], [3, 0, 1, 3], [2, 3, 1, 0],
]);
const RHYTHMS: readonly (readonly number[])[] = Object.freeze([
  [0, 3, 6, 8, 11], [1, 2, 5, 8, 10], [0, 2, 3, 7, 10], [2, 5, 6, 9, 12], [0, 4, 5, 8, 11], [1, 4, 7, 8, 11], [0, 1, 5, 9, 11], [2, 3, 6, 10, 12],
]);

/** The sitting's theme. */
export const themeOf = (seed: number): Theme => {
  const rand = rng(reseed(seed, 0x7e3e));
  const steps = SHAPES[Math.floor(rand() * SHAPES.length)]!, slots = RHYTHMS[Math.floor(rand() * RHYTHMS.length)]!;
  return { steps, slots: slots.slice(0, steps.length) };
};

/** The theme, turned: scale steps in `key`, kept between `low` and `high` by whole octaves (five steps). */
export const developed = (theme: Theme, key: Key, turn: Turn, low: number, high: number): { slots: number[]; steps: number[] } => {
  const places = keyPlaces(key), n = theme.steps.length;
  let steps = [...theme.steps], slots = [...theme.slots], from = places.tonic;
  if (turn === 'above') from = places.fifth;
  else if (turn === 'mirror') { const top = Math.max(...steps); steps = steps.map((s) => top - s); }
  else if (turn === 'back') steps.reverse();
  else if (turn === 'slow') { const last = slots[n - 1]!, by = Math.min(1.5, 14 / last); slots = slots.map((s) => Math.round(s * by)); }
  else if (turn === 'short') { steps = steps.slice(0, 3); slots = slots.slice(0, 3); }
  const inside = (s: number): number => { let x = s; while (x < low) x += 5; while (x > high) x -= 5; return x; };
  steps = steps.map((s) => inside(from + s));
  // it comes to rest on a note of the key's chord
  const chord = [places.tonic, places.third, places.fifth], end = steps.at(-1)!;
  for (const d of [0, -1, 1, -2, 2]) if (chord.includes((((end + d) % 5) + 5) % 5) && end + d >= low && end + d <= high) { steps[steps.length - 1] = end + d; break; }
  return { slots, steps };
};
