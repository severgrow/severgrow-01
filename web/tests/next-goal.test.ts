// The one line that says what is next on a won level's card (web/src/logic/next-goal.ts).
import { describe, expect, it } from 'vitest';
import { NEXT_GOAL } from '../../src/strings.js';
import { nextGoal } from '../src/logic/next-goal.js';
import { modeOpen, NEW_START_DOORS, shutUntil, type UnlockFacts } from '../src/logic/unlocks.js';

const SKIN: Record<number, string> = { 10: 'Volcano', 30: 'Dune', 60: 'Ocean', 100: 'Void' };
const player = (level: number, more: Partial<UnlockFacts> = {}): UnlockFacts => ({ veteran: false, account: false, level, duels: 0, metOnline: false, ...more });
const say = (level: number, f = player(level)): string | null => {
  const g = nextGoal({ level, last: 100, shut: (m) => shutUntil(m, f), skinAt: (n) => (n === 10 ? null : SKIN[n] ?? null) });
  return g && NEXT_GOAL(g);
};

describe('what is next, on the card of a won level', () => {
  it('a new player: Practice, then Play online, then boards and skins, the nearest first', () => {
    expect([1, 2, 3, 9, 10, 19, 20, 21, 29, 59, 95].map((n) => say(n))).toEqual([
      '2 more levels to Practice', '1 more level to Practice', '7 more levels to Play online', '1 more level to Play online',
      '10 more levels to a new board', '1 more level to a new board', '10 more levels to the Dune skin', '9 more levels to the Dune skin',
      '1 more level to the Dune skin', '1 more level to the Ocean skin', '5 more levels to the Void skin',
    ]);
  });
  it('says nothing of a mode the player already has, and nothing after the last level', () => {
    for (const f of [player(4, { veteran: true }), player(4, { account: true })]) expect(say(4, f)).toBe('6 more levels to a new board');
    expect(say(100)).toBeNull();
  });
  it('never names a mode that is not on the menu yet: the Planet, Face Down and Ranked arrive as a surprise', () => {
    for (let n = 1; n <= 100; n++) expect(say(n) ?? '').not.toMatch(/Planet|Face Down|Ranked/i);
    expect(modeOpen('planet', player(4), NEW_START_DOORS)).toBe(false);
  });
  it('is short, has no full stop, and hurries nobody', () => {
    for (let n = 1; n < 100; n++) {
      const line = say(n)!;
      expect(line.length).toBeLessThanOrEqual(34);
      expect(line).not.toMatch(/[.!]|only|hurry|today|left/i);
    }
  });
});
