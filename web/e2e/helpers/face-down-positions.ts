// Face Down matches for browser checks: the mode's own rules and opponent play a match in Node until a moment with the
// move a check needs, and the page opens on that position (the offline save holds it as its base).
import { legalActions } from '../../../src/engine/index.js';
import type { Action } from '../../../src/engine/index.js';
import { chooseFace } from '../../../src/bots/facedown.js';
import { applyFace, fightsOf, openFaceDown, viewFace } from '../../../src/facedown/index.js';
import type { FaceState, Fight } from '../../../src/facedown/index.js';
import { positionSave } from '../position.js';

export type FaceMoment = { s: FaceState; a: Action; fights: readonly Fight[] };

/** My move at a moment `want` accepts, in the first match that has one. */
export const findMove = (want: (a: Action, fights: readonly Fight[], s: FaceState) => boolean): FaceMoment => {
  for (let seed = 1; seed < 200; seed++) {
    let s = openFaceDown(seed);
    for (let n = 0; s.phase !== 'GAME_OVER' && n < 150; n++) {
      if (s.actor === 0 && s.phase === 'ACT') for (const a of legalActions(viewFace(s, 0))) {
        const fights = fightsOf(s, a);
        if (want(a, fights, s)) return { s, a, fights };
      }
      s = applyFace(s, chooseFace(viewFace(s, s.actor), seed * 31 + n, { replies: 0 }));
    }
  }
  throw new Error('no such moment in 200 matches');
};

/** My turn with this many cards or fewer left in the Draw pile. */
export const nearTheEnd = (left: number): FaceState => {
  for (let seed = 1; seed < 200; seed++) {
    let s = openFaceDown(seed);
    for (let n = 0; s.phase !== 'GAME_OVER' && n < 150; n++) {
      if (s.actor === 0 && s.phase === 'DRAW' && s.deck.length <= left) return s;
      s = applyFace(s, chooseFace(viewFace(s, s.actor), seed * 31 + n, { replies: 0 }));
    }
  }
  throw new Error('no match reached its end');
};

export const saveOf = (s: FaceState): string => positionSave({ state: s, level: 9, coach: { step: 99, taught: [], known: [], choice: 0, summaryDone: true } });
