// WHAT THE HAND DOES FOR A BEAT, and what the display says: pure, so both can be tested without a page.
import type { Action, State } from '../../../src/engine/index.js';
import type { Beat, Lit } from '../lessons/lessons.js';
import { tapIsLit } from '../lessons/answer.js';
import type { Tap } from '../lessons/answer.js';
import { litTarget } from '../lessons/lesson-view.js';

/** A move of the hand: one press, a run of presses, or a card carried from one place to another. */
export type Gesture =
  | { t: 'press'; at: readonly string[] }
  | { t: 'carry'; from: string; to: string; card: { suit: number | null; rank: number } };

const hexSel = (key: string): string => `#board .hex-cell[data-key="${key}"]`;
const cardSel = (id: number): string => `#hand .card[data-card="${id}"]`;
const NO_HOMES = ['', ''] as const;

/**
 * The gesture for what is lit. A card not picked yet is CARRIED to where it goes: that is the whole idea of the
 * game, seen once. A picked card's tile, a pile, a run of tiles or cards is pressed.
 */
export const gestureFor = (lit: Lit, move: Action | null, s: State): Gesture | null => {
  if (lit.t === 'card' && move) {
    const c = s.hands[0].find((x) => x.id === lit.id);
    const to = move.t === 'Sprout' ? hexSel(`${move.coord.q},${move.coord.r}`)
      : move.t === 'PlayFruit' ? hexSel(`${move.target.q},${move.target.r}`)
      : move.t === 'Discard' ? '#discard' : null;
    if (c && to) return { t: 'carry', from: cardSel(lit.id), to, card: { suit: c.suit, rank: c.rank } };
  }
  const at = litTarget(lit, NO_HOMES).selectors;
  return at.length ? { t: 'press', at } : null;
};

/**
 * THE DISPLAY DOES SUMS. A card about to take one of their tiles: `8>3`. A card too weak for it: `3<6`.
 * A number is the same in every country.
 */
export const sumFor = (move: Action | null, s: State): string | null => {
  if (!move || move.t !== 'Sprout' || s.phase !== 'ACT') return null;
  const tile = s.board[`${move.coord.q},${move.coord.r}`];
  const card = s.hands[0].find((c) => c.id === move.card);
  return card && tile && tile.owner === 1 ? sum(card.rank, tile.strength) : null;
};
export const sum = (card: number, tile: number): string => `${card} ${card > tile ? '>' : card < tile ? '<' : '='} ${tile}`;

/** How long the hand waits before it shows a step, ms: at once in game 1, later as the player knows more. */
export const HAND_WAIT: Readonly<Record<number, number>> = Object.freeze({ 1: 350, 2: 1100, 3: 1900 });
/** A step nobody has ever seen is shown at once, whichever game it is in. */
export const handWait = (level: number, beat: Pick<Beat, 'id'>): number =>
  /^(bloom|blast|bomb|pile)/.test(beat.id) ? 350 : HAND_WAIT[level] ?? 350;

/** Does this tap go through? The lit thing, or the card already held (it may be dragged from where it lies). */
export const stagedTakes = (lit: Lit, tap: Tap, held: number | null): boolean =>
  tapIsLit(lit, tap) || (tap.t === 'card' && tap.id === held && (lit.t === 'hex' || lit.t === 'discard'));
