// PACT (docs/PACT.md section 13): a word at the table is final, so the moves before it in the same turn
// become final too. `rebase()` empties the take-back list and starts the log again from this position.
import { describe, expect, it } from 'vitest';
import { legalActions, newMatch, viewFor } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import { Session } from '../src/logic/session.js';

/** A position where the player has drawn and then made one take-back-able move. */
const afterOneMove = (): Session | null => {
  for (let seed = 1; seed < 60; seed++) {
    const start: State = newMatch(seed);
    if (start.turnPlayer !== 0) continue;
    const s = new Session(start, 0);
    const draw = s.legal.find((a) => a.t === 'Draw' && a.from === 'deck');
    if (!draw || !s.play(draw)) continue;
    const grow = s.legal.find((a) => a.t === 'Sprout');
    if (!grow || !s.play(grow)) continue;
    return s;
  }
  return null;
};

describe('Session.rebase', () => {
  it('makes every move so far final, keeps the position, and the log starts again from it', () => {
    const s = afterOneMove();
    expect(s).not.toBeNull();
    expect(s!.canUndo).toBe(true);
    const state = s!.state;
    s!.rebase();
    expect(s!.canUndo).toBe(false);
    expect(s!.undo()).toBe(false);
    expect(s!.state).toBe(state);
    expect([s!.log, s!.base]).toEqual([[], state]);
    // the next move of the same turn can be taken back again, but only to the new start
    const more = legalActions(viewFor(s!.state, 0)).find((a) => a.t === 'EndAct' || a.t === 'Sprout');
    if (more && s!.play(more) && s!.canUndo) {
      expect(s!.undo()).toBe(true);
      expect(s!.state).toBe(state);
      expect(s!.canUndo).toBe(false);
    }
  });
});
