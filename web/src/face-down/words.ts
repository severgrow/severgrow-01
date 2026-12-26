// FACE DOWN in words (docs/FACE-DOWN.md): the key, the first-time card, the display's lines and the history sheet's.
// Nothing here ever says a number the player may not know. Pure.
import { coordKey } from '../../../src/engine/index.js';
import type { Action } from '../../../src/engine/index.js';
import { fightsOf, kindUnder } from '../../../src/facedown/index.js';
import type { FaceState } from '../../../src/facedown/index.js';
import { OPP } from '../../../src/strings.js';

export const FACE_DOWN = Object.freeze({
  name: 'Face Down',
  key: 'Face Down',
  /** The first-time card: one line for each thing that is different. */
  rules: Object.freeze([
    Object.freeze({ picture: 'hidden', line: 'Your tiles lie face down. Only you see your numbers.' }),
    Object.freeze({ picture: 'fight', line: 'Land on a hidden tile and they fight. The higher number wins.' }),
    Object.freeze({ picture: 'lost', line: 'Not higher? Your card is lost, and their tile stays, face up.' }),
    Object.freeze({ picture: 'again', line: 'Strengthen a tile to turn it face down again.' }),
  ] as const),
  play: 'Play',
  resume: 'Carry on',
  gotIt: 'Got it',
  allRules: 'All the rules',
  close: 'Close',
  started: (theyStart: boolean) => `New Face Down match. ${theyStart ? `${OPP.label} goes first.` : 'You go first.'}`,
  /** A tile's spoken description, in place of "strength N". */
  spoken: (mine: boolean, strength: number, down: boolean) => (!down ? `tile, strength ${strength}, face up` : mine ? `tile, strength ${strength}, face down` : 'tile, face down'),
});

/** The dot display's line for a fight. */
export const fightLine = (rank: number, stood: number, won: boolean): string => (won ? `${rank} BEATS ${stood}` : `${stood} HOLDS`);

/** The history sheet's line for a fight or for a move of theirs that a plain line would give away; null = the plain line is fine. */
export const describeFace = (before: FaceState, a: Action, me: 0 | 1, plain: () => string): string => {
  const mine = before.actor === me, who = mine ? 'You' : OPP.The;
  const fights = before.phase === 'ACT' ? fightsOf(before, a).filter((f) => f.hidden) : [];
  if (fights.length) {
    const lines = fights.map((f) => (f.won ? `${f.rank} beat ${f.stood}` : `${f.stood} held against ${f.rank}`));
    return `${who} attacked: ${lines.join(', ')}.`;
  }
  if (mine) {
    if (a.t === 'PlayFruit' && kindUnder(before.board[coordKey(a.target)])) return `You used a Bomb on a hidden tile.`;
    return plain();
  }
  if (a.t === 'Bloom') return `${who} Bloomed ${a.cards.length} tiles, face down.`;
  if (a.t === 'Sprout') return before.board[coordKey(a.coord)]?.owner === before.turnPlayer ? `${who} strengthened a tile.` : `${who} grew a tile, face down.`;
  return plain();
};
