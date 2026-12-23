// PACT balance tool (src/sim/pact-chaser.ts): the measuring bot must be level 7 plus the pact term
// and nothing else, or the balance numbers would measure a different player.
import { describe, expect, it } from 'vitest';
import { apply, newMatch, viewFor } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../src/bots/levels.js';
import { emptyLedger, stepLedger } from '../../src/pact/index.js';
import type { SeatLedger } from '../../src/pact/index.js';
import { chaseAction } from '../../src/sim/pact-chaser.js';

const walk = (seed: number, pick: (s: State, L: [SeatLedger, SeatLedger], i: number) => ReturnType<typeof chooseLevelAction>) => {
  let s = newMatch(seed);
  let L: [SeatLedger, SeatLedger] = [emptyLedger(), emptyLedger()];
  const moves: string[] = [];
  for (let i = 0; s.phase !== 'GAME_OVER'; i++) {
    const a = pick(s, L, i);
    moves.push(JSON.stringify(a));
    const n = apply(s, a);
    L = stepLedger(L, s, a, n);
    s = n;
  }
  return moves;
};

describe('the pact chaser (balance tool)', () => {
  it('with its plate face up it plays exactly like level 7', () => {
    for (const seed of [3, 4]) {
      const plain = walk(seed, (s, _L, i) => chooseLevelAction(viewFor(s, s.actor), 7, botSeed(s.seed, 7, s.turnNumber, i)));
      const chased = walk(seed, (s, L) => chaseAction(s, s.actor, L, 'punched', { pact: 'invader', gold: false }, 60));
      expect(chased).toEqual(plain);
    }
  });

  it('chasing changes its play, and the same chase plays the same game', () => {
    const plain = walk(5, (s, _L, i) => chooseLevelAction(viewFor(s, s.actor), 7, botSeed(s.seed, 7, s.turnNumber, i)));
    const a = walk(5, (s, L) => chaseAction(s, s.actor, L, 'sealed', { pact: 'topple', gold: true }, 60));
    const b = walk(5, (s, L) => chaseAction(s, s.actor, L, 'sealed', { pact: 'topple', gold: true }, 60));
    expect(a).toEqual(b);
    expect(a).not.toEqual(plain);
  });
});
