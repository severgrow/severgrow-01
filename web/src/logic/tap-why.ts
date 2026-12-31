// WHY A TAP DID NOTHING — in the player's words, read from the engine's own state.
//
// A beginner experiments: they tap a stone, a far hex, the board before drawing. Silence is what
// makes Futasaku feel broken, so every dead tap answers at the hex. The answer is DERIVED, never
// guessed: the terrain says "rock", the phase says "draw first", and the legal move list says
// whether any move could use the hex at all. This module holds no rule of its own — it only reads
// (View, legal actions, selection) and picks the sentence that is true.
import { allNeighbors, coordKey, parseKey } from '../../../src/engine/index.js';
import type { Action, View } from '../../../src/engine/index.js';
import { TAP_WHY } from '../../../src/strings.js';
import type { Sel } from './interaction.js';

/** Every hex a legal action would touch (the engine's own action shape; no rule restated). */
export const actionHexKeys = (a: Action): string[] => {
  switch (a.t) {
    case 'Sprout': return [coordKey(a.coord)];
    case 'PlayFruit':
    case 'MegaBomb': return [coordKey(a.target)];
    case 'RotPick': return [coordKey(a.coord)];
    case 'Bloom': return a.hexes.map(coordKey);
    default: return [];
  }
};

/**
 * The hexes an action would put MY tile on. Not the same as `actionHexKeys`: a Bomb touches a hex to
 * REMOVE a tile from it, and a rotation pick touches one without placing anything — neither can ever
 * surround a home, so anything reasoning about the strangle must use this.
 */
export const placedHexKeys = (a: Action): string[] => {
  switch (a.t) {
    case 'Sprout': return [coordKey(a.coord)];
    case 'PlayFruit': return [coordKey(a.target)];
    case 'Bloom': return a.hexes.map(coordKey);
    default: return [];
  }
};

/** Does one of my tiles sit next to `key`? Growth must connect to your own network. */
export const touchesMine = (v: View, key: string): boolean =>
  allNeighbors(parseKey(key)).some((n) => v.board[coordKey(n)]?.owner === v.player);

/** A card against a tile, as a sum: `8 > 3` takes it, `3 < 6` does not. The same in every country. */
export const sum = (card: number, tile: number): string => `${card} ${card > tile ? '>' : card < tile ? '<' : '='} ${tile}`;

/** A held card on a tile it cannot take. A held card was MEANT for that tile, so silence would look broken. */
const whyNotTile = (v: View, card: number, key: string): string | null => {
  const tile = v.board[key]!;
  const held = v.hand.find((c) => c.id === card);
  if (!held) return null;
  if (tile.root) return tile.owner === v.player ? null : TAP_WHY.home;
  if (!touchesMine(v, key)) return TAP_WHY.connect;
  if (held.suit === null) return TAP_WHY.target;
  return held.rank <= tile.strength ? sum(held.rank, tile.strength) : TAP_WHY.target;
};

/** Why a tap on a pile did nothing on my turn, or null when it did something. */
export const whyNotPile = (v: View, legal: readonly Action[], sel: Sel, pile: 'deck' | 'discard'): string | null => {
  if (v.actor !== v.player) return null;
  if (v.phase === 'ACT') return legal.some((a) => a.t === 'Sprout') ? TAP_WHY.grow : null;
  if (v.phase !== 'DISCARD') return null;
  return pile === 'deck' ? TAP_WHY.throwCard : sel.card === null ? TAP_WHY.pick : null;
};

/**
 * Why a tap on `key` cannot do anything now, or null when it can — or when the tap has its own job
 * (inspecting a tile, painting a Bloom). Short, calm, and always true of the current position.
 */
export const whyNotTap = (v: View, legal: readonly Action[], sel: Sel, key: string): string | null => {
  // Their turn is quiet: the board already dims, and nobody needs a lesson while waiting.
  if (v.actor !== v.player) return null;
  if (v.terrain[key] === 'rock') return TAP_WHY.rock;
  if (v.phase === 'DRAW') return TAP_WHY.draw;
  if (v.phase === 'DISCARD') return v.board[key] ? null : TAP_WHY.throwCard;
  if (v.phase !== 'ACT') return null;
  // Painting a Bloom has its own undo gesture; a stray tap during it is a step back, not a lesson.
  if (sel.kind?.startsWith('bloom-')) return null;
  // Some legal move can use this hex: the board is not the thing that is wrong.
  if (legal.some((a) => actionHexKeys(a).includes(key))) return null;
  // With nothing held a tile is tapped to look at it; with a card held the answer is why it does not go there.
  if (v.board[key]) return sel.card === null ? null : whyNotTile(v, sel.card, key);
  if (sel.card === null && sel.kind === null) {
    return touchesMine(v, key) ? TAP_WHY.pick : TAP_WHY.connect;
  }
  return touchesMine(v, key) ? TAP_WHY.target : TAP_WHY.connect;
};
