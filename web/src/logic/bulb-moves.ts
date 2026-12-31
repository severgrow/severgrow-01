// THE MOVES THE BULB TALKS ABOUT (docs/game/BULB.md). Pure, and run in the bot's worker (bot.worker.ts), so the page
// never waits for it: about 6 ms a step on a desktop.
//
// The brain is the level 8 opponent, unchanged: it reads the player's View and nothing else, and it beats level 5 in
// 20 of 24 games. The second idea is the best move of another kind, only when it is a real one.
import { coordKey } from '../../../src/engine/index.js';
import type { Action, View } from '../../../src/engine/index.js';
import { rankActions } from '../../../src/bots/GreedyBot.js';
import { chooseLevelAction } from '../../../src/bots/levels.js';

export type BulbMoves = { best: Action | null; other: Action | null };

export const BULB_LEVEL = 8;
/** A second idea is worth at least this much by the bots' own count (a tile is about 1)... */
export const OTHER_MIN = 1.5;
/** ...and at least this share of the best one. */
export const OTHER_SHARE = 0.5;

const cardsOf = (a: Action): readonly number[] => 'cards' in a ? a.cards : 'card' in a ? [a.card] : [];
/** Two moves are the same idea when they are of one kind, or go to the same tile. */
const placeOf = (a: Action): string => a.t === 'Sprout' ? coordKey(a.coord) : a.t === 'PlayFruit' || a.t === 'MegaBomb' ? coordKey(a.target) : '';
const sameIdea = (a: Action, b: Action): boolean => a.t === b.t || (!!placeOf(a) && placeOf(a) === placeOf(b));

/** `card`: the card in the player's fingers; then the answer is where that one goes. */
export const bulbMoves = (v: View, seed: number, card: number | null = null): BulbMoves => {
  if (v.result !== null || v.actor !== v.player) return { best: null, other: null };
  if (v.phase !== 'ACT') return { best: chooseLevelAction(v, BULB_LEVEL, seed), other: null };
  const ranked = rankActions(v);
  if (card !== null) {
    const mine = ranked.find((r) => r.action.t !== 'Bloom' && cardsOf(r.action).includes(card));
    if (mine) return { best: mine.action, other: null };
  }
  const best = chooseLevelAction(v, BULB_LEVEL, seed);
  const worth = ranked.find((r) => JSON.stringify(r.action) === JSON.stringify(best))?.score ?? 0;
  const other = ranked.find((r) => r.action.t !== 'EndAct' && !sameIdea(r.action, best) && r.score >= Math.max(OTHER_MIN, worth * OTHER_SHARE));
  return { best, other: other?.action ?? null };
};
