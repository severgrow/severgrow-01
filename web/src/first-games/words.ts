// WHICH WORDS POP UP, AND WHEN (docs/game/FIRST-GAMES.md). Pure: the position in, a line or null out. Each line belongs to
// one turn of one staged game, so an idea is said once, on the step where the player meets it. After
// them one thing is left to say: that the game is now their own.
import type { State } from '../../../src/engine/index.js';
import { FIRST_WORDS as W } from '../../../src/strings.js';
import { stagedTurn } from '../lessons/staged.js';

export type WordsId = keyof typeof W;
export type Words = { id: WordsId; text: string };
const say = (id: WordsId): Words => ({ id, text: W[id] });

/** By game, my turn (from 0) and the kind of step. */
const SCRIPT: Readonly<Record<string, WordsId>> = Object.freeze({
  '1:0:draw': 'aim', '1:0:pick': 'grow', '1:0:throw': 'toss', '1:2:bloom': 'bloom',
  '2:0:pick': 'gold', '2:1:draw': 'fell', '2:1:pick': 'take', '2:2:bomb-card': 'bomb', '2:3:draw': 'points', '2:3:pick': 'extra',
  '3:0:draw': 'rock', '3:0:pick': 'strong', '3:1:pile': 'pile', '3:1:bloom': 'row', '3:2:blast': 'blast', '3:2:bloom': 'finish',
});

/** A tile stays with its card's words, so the line does not leave in the middle of a move. */
const step = (id: string): string => id.split(':')[0]!.replace(/^tile$|^can-win$/, 'pick').replace(/^throw-pile$/, 'throw')
  .replace(/^bloom-tiles$/, 'bloom').replace(/^bomb-tile$/, 'bomb-card').replace(/^blast-tile$/, 'blast');

/** Their move has just cut some of mine off: the first loss is explained while it happens. */
const lostNow = (s: State): boolean => {
  const h = s.history ?? [];
  for (let i = h.length - 1; i >= 0; i--) {
    const e = h[i]!;
    if (e.t === 'Discard' && e.player === 0) return false;
    if (e.t === 'Sever') return true;
  }
  return false;
};

export const stagedWords = (level: number, s: State, beatId: string | null): Words | null => {
  if (s.actor !== 0) return level === 2 && stagedTurn(s, 0) === 1 && lostNow(s) ? say('fell') : null;
  const id = beatId ? SCRIPT[`${level}:${stagedTurn(s, 0)}:${step(beatId)}`] : undefined;
  return id ? say(id) : null;
};

/** Level 4 opens: nothing is staged any more. */
export const realWords = (level: number, s: State): Words | null =>
  level === 4 && s.actor === 0 && s.phase === 'DRAW' && stagedTurn(s, 0) === 0 ? say('free') : null;
