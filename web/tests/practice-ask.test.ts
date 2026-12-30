// An unfinished Practice game is never thrown away unasked (2026-12-30). A phone that drops the page mid-game left
// the save on the device with no way back to it, and the next Practice tap reset the streak. The owner's rule for
// levels (2026-10-19: entering with an unfinished save ASKS) now holds for every game in that save.
import { describe, expect, it } from 'vitest';
import { apply, legalActions, legalActionsForState, newGame } from '../../src/engine/index.js';
import type { Action, State } from '../../src/engine/index.js';
import { applyFace, openFaceDown, viewFace } from '../../src/facedown/index.js';
import { encodeSave } from '../src/logic/persist.js';
import { asksFor, tierName, unfinishedGame } from '../src/menu/practice-ask.js';

/** `n` first-legal moves of a game (the same player opens every seed the same way). */
const played = (seed: number, n: number): Action[] => {
  let s: State = newGame(seed);
  const out: Action[] = [];
  for (let i = 0; i < n && s.phase !== 'GAME_OVER'; i++) { const a = legalActionsForState(s)[0]!; out.push(a); s = apply(s, a); }
  return out;
};
const save = (more: object, moves = 12, seed = 5) => encodeSave({ seed, actions: played(seed, moves), coach: null, level: 5, ...more } as never);

describe('the game a tap would throw away', () => {
  it('names the tier of an unfinished Practice game', () => {
    expect(unfinishedGame(save({ difficulty: 'hard' }))).toEqual({ kind: 'practice', name: 'Hard' });
    expect(unfinishedGame(save({ difficulty: 'easy' }))).toEqual({ kind: 'practice', name: 'Easy' });
    expect(unfinishedGame(save({ blitz: true, map: 12 }))).toEqual({ kind: 'practice', name: 'Blitz' });
  });
  it('knows a Face Down game', () => {
    const base = openFaceDown(7), moves: Action[] = [];
    let s = base;
    while (moves.length < 12) { const a = legalActions(viewFace(s, s.turnPlayer))[0]!; moves.push(a); s = applyFace(s, a); }
    const at = (actions: Action[]) => unfinishedGame(encodeSave({ seed: base.seed, actions, coach: null, level: 9, base }));
    expect(at(moves)).toEqual({ kind: 'facedown', name: 'Face Down' });
    expect(at([])).toBeNull();
  });
  it('is nobody\'s loss when the player has not moved yet, when it is over, or when there is none', () => {
    expect(unfinishedGame(save({ difficulty: 'hard' }, 0))).toBeNull();
    expect(unfinishedGame(save({ difficulty: 'hard' }, 5000))).toBeNull();
    expect(unfinishedGame(null)).toBeNull();
    expect(unfinishedGame('rubbish')).toBeNull();
  });
  it('a game with no tier of its own (offered while an opponent is looked for) is asked about too', () => {
    expect(unfinishedGame(save({}))).toEqual({ kind: 'practice', name: 'Practice' });
    expect(unfinishedGame(save({ difficulty: 'a tier that is gone' }))).toEqual({ kind: 'practice', name: 'Practice' });
  });
  it('leaves the tutorial alone', () => {
    expect(unfinishedGame(save({ difficulty: 'hard', coach: { tutorial: { version: 3, chapter: 1 } } }))).toBeNull();
  });
});

describe('which keys ask', () => {
  const practice = { kind: 'practice', name: 'Hard' } as const, down = { kind: 'facedown', name: 'Face Down' } as const;
  it('every Practice key asks over any unfinished game; Face Down goes straight back into its own', () => {
    expect(asksFor('practice', practice)).toBe(true);
    expect(asksFor('practice', down)).toBe(true);
    expect(asksFor('facedown', practice)).toBe(true);
    expect(asksFor('facedown', down)).toBe(false);
    expect(asksFor('practice', null)).toBe(false);
  });
  it('names the game by its tier, never by the numbers painted on its key', () => {
    expect(['easy', 'medium', 'hard', 'pro', undefined].map(tierName)).toEqual(['Easy', 'Medium', 'Hard', 'Blitz', null]);
  });
});
