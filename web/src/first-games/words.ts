// WHICH WORDS POP UP, AND WHEN (docs/game/FIRST-GAMES.md). Pure: the position in, a line or null out. Each line belongs to
// one turn of one staged game, so an idea is said once, on the step where the player meets it. After
// them one thing is left to say: that the game is now their own.
import type { State } from '../../../src/engine/index.js';
import { FIRST_WORDS as W } from '../../../src/strings.js';
import { stagedTurn } from '../lessons/staged.js';
import { stepOf } from './plan.js';

export type WordsId = keyof typeof W;
/** One line and its name (the same name again changes nothing). The bulb says lines of its own (bulb/mount.ts). */
export type Words = { id: string; text: string };
const say = (id: WordsId): Words => ({ id, text: W[id] });

/**
 * By game, my turn (from 0) and the kind of step. SPARINGLY (owner, 2026-12-31: "text from lessons can be used during idles
 * messages or occasional info ... but sparingly and smart"): a `now` line is what no picture can say; every other line
 * comes only to a player who waits, or who has just tapped the wrong thing.
 */
const SCRIPT: Readonly<Record<string, readonly [WordsId, 'now' | 'wait']>> = Object.freeze({
  '1:0:draw': ['aim', 'now'], '1:0:pick': ['grow', 'wait'], '1:0:throw': ['toss', 'wait'], '1:2:bloom': ['bloom', 'now'],
  '2:1:pick': ['gold', 'now'], '2:2:pick': ['take', 'wait'], '2:3:draw': ['points', 'now'], '2:3:bomb-card': ['bomb', 'wait'], '2:3:bloom': ['extra', 'wait'],
  '3:0:pick': ['rock', 'wait'], '3:2:pick': ['strong', 'now'], '3:3:pile': ['pile', 'now'], '3:3:bloom': ['row', 'now'], '3:4:blast': ['blast', 'now'], '3:4:bloom': ['finish', 'wait'],
});

/** Something has just fallen because it was cut off: said while it is on the screen. */
const cutNow = (s: State): boolean => {
  const h = s.history ?? [];
  for (let i = h.length - 1; i >= 0; i--) {
    const e = h[i]!;
    if (e.t === 'Discard' && e.player === 0) return false;
    if (e.t === 'Sever') return true;
  }
  return false;
};

/** `waited`: the player has been still for a while, or tapped something else. */
export const stagedWords = (level: number, s: State, beatId: string | null, waited: boolean): Words | null => {
  if (level === 2 && stagedTurn(s, 0) === 2 && cutNow(s)) return say('fell');
  if (s.actor !== 0) return null;
  const line = beatId ? SCRIPT[`${level}:${stagedTurn(s, 0)}:${stepOf(beatId)}`] : undefined;
  return line && (waited || line[1] === 'now') ? say(line[0]) : null;
};

/** Level 4 opens: nothing is staged any more. */
export const realWords = (level: number, s: State): Words | null =>
  level === 4 && s.actor === 0 && s.phase === 'DRAW' && stagedTurn(s, 0) === 0 ? say('free') : null;
