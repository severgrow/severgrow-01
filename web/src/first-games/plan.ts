// WHAT THE HAND DOES FOR A BEAT, and what the display says: pure, so both can be tested without a page.
import type { Action, State } from '../../../src/engine/index.js';
import type { Beat, Lit } from '../lessons/lessons.js';
import { tapIsLit } from '../lessons/answer.js';
import type { Tap } from '../lessons/answer.js';
import { litTarget } from '../lessons/lesson-view.js';
import { sum } from '../logic/tap-why.js';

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

/**
 * THE HALF LIGHT: where the lit thing goes. The room is dark, the thing to touch is lit, and the place it belongs to
 * shows faintly, so the eye finds both ends of the move. For the Bloom key: its cards, and the tiles they will take.
 */
export const goesTo = (lit: Lit, move: Action | null): readonly string[] => {
  if (!move || (lit.t !== 'card' && lit.t !== 'bloom')) return [];
  switch (move.t) {
    case 'Sprout': return [hexSel(`${move.coord.q},${move.coord.r}`)];
    case 'PlayFruit': return [hexSel(`${move.target.q},${move.target.r}`)];
    case 'MegaBomb': return [...move.cards.map(cardSel), hexSel(`${move.target.q},${move.target.r}`)];
    case 'Bloom': return [...move.cards.map(cardSel), ...move.hexes.map((c) => hexSel(`${c.q},${c.r}`))];
    case 'Discard': return ['#discard'];
    default: return [];
  }
};

/**
 * LEFT TO THE PLAYER, ms: the lights stay on and nothing is shown until this has passed (or a wrong tap). A game opens
 * with the lights on, for a look at the table. In game 3 the Draw is known by now, and the last move is the player's own.
 */
export const leaveMs = (o: { level: number; id: string; opening: boolean; last: boolean }): number => {
  if (o.opening) return o.level === 1 ? 1700 : 1400;
  if (o.level !== 3) return 0;
  if (o.id === 'draw') return 1600;
  return o.last && o.id === 'bloom' ? 4500 : 0;
};

/** How long the hand waits before it shows a step, ms: at once in game 1, later as the player knows more. */
export const HAND_WAIT: Readonly<Record<number, number>> = Object.freeze({ 1: 350, 2: 1100, 3: 1900 });
/** A step nobody has ever seen is shown at once, whichever game it is in. */
export const handWait = (level: number, beat: Pick<Beat, 'id'>): number =>
  /^(bloom|blast|bomb|pile)/.test(beat.id) ? 350 : HAND_WAIT[level] ?? 350;

/** Does this tap go through? The lit thing, or the card already held (it may be dragged from where it lies). */
export const stagedTakes = (lit: Lit, tap: Tap, held: number | null): boolean =>
  tapIsLit(lit, tap) || (tap.t === 'card' && tap.id === held && (lit.t === 'hex' || lit.t === 'discard'));
