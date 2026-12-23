// PACT, the table (docs/PACT.md sections 1, 2 and 4): the deal, the secret pick, one use, one guess,
// and what the other player may see.
import { describe, expect, it } from 'vitest';
import { apply, newMatch, viewFor } from '../../src/engine/index.js';
import type { Player, State } from '../../src/engine/index.js';
import { POWER_IDS, canGuess, canUse, couldHold, dealOffer, guess, holds, mustPick, newPact, ownTurn, pick, seenPact, stepPact, usePower } from '../../src/pact/index.js';
import type { Offer } from '../../src/pact/index.js';
import { position, table, theirTurn } from './helpers.js';

const OFFER: Offer = ['double', 'wall', 'steal'];

describe('the deal', () => {
  it('three different powers, the same for the same match', () => {
    for (let g = 0; g < 50; g++) {
      expect(new Set(dealOffer(g)).size).toBe(3);
      expect(dealOffer(g)).toEqual(dealOffer(g));
    }
  });
  it('every power as often, and every one of the 20 tables comes up', () => {
    const n = 6000;
    const count = new Map<string, number>();
    const tables = new Set<string>();
    for (let g = 0; g < n; g++) {
      const o = dealOffer(g);
      tables.add(o.join());
      for (const id of o) count.set(id, (count.get(id) ?? 0) + 1);
    }
    expect(tables.size).toBe(20);
    for (const id of POWER_IDS) expect(Math.abs(count.get(id)! / n - 0.5)).toBeLessThan(0.03);
  });
});

describe('the pick', () => {
  const opening = newMatch(4);
  const first = opening.turnPlayer;
  it('at the start of your own turn 3, before anything else', () => {
    const at = (turn: number, seat: Player): State => ({ ...opening, turnNumber: turn, turnPlayer: seat, actor: seat, phase: 'DRAW', startingPlayer: first });
    const second = (1 - first) as Player;
    const ps = newPact(4);
    expect(ownTurn(at(5, first), first)).toBe(3);
    expect([1, 3].map((t) => mustPick(ps, at(t, first), first))).toEqual([false, false]);
    expect(mustPick(ps, at(5, first), first)).toBe(true);
    expect(mustPick(ps, at(4, second), second)).toBe(false);
    expect(mustPick(ps, at(6, second), second)).toBe(true);
    const done = pick(ps, at(5, first), first, ps.offer[0]);
    expect(mustPick(done, at(5, first), first)).toBe(false);
    expect(() => pick(done, at(5, first), first, ps.offer[1])).toThrow();
    expect(() => pick(ps, at(5, first), first, POWER_IDS.find((id) => !ps.offer.includes(id))!)).toThrow();
  });
  it('both may pick the same one', () => {
    const s = position({ tiles: { '-1,1': [0, 4] }, hand: [3] });
    expect(pick(table(OFFER, null, 'wall'), s, 0, 'wall').seats.map((x) => x.power)).toEqual(['wall', 'wall']);
  });
});

describe('one use', () => {
  const s = position({ tiles: { '-1,1': [0, 4] }, hand: [3, 4] });
  it('once per match', () => {
    const x = usePower(table(OFFER, 'wall', 'steal'), s, 0, '0,0');
    expect(holds(x.ps, 0)).toBe(false);
    expect(canUse(x.ps, x.state, 0)).toBe(false);
    expect(() => usePower(x.ps, x.state, 0, '0,1')).toThrow();
  });
  it('an ordinary move is the engine\'s own, untouched', () => {
    const ps = table(OFFER, 'wall', 'steal');
    const a = { t: 'EndAct' } as const;
    expect(stepPact(ps, s, a)).toEqual({ ps, state: apply(s, a), sprung: null });
  });
});

describe('the guess', () => {
  const s = position({ tiles: { '-1,1': [0, 4] }, hand: [3, 4] });
  const ps = table(OFFER, 'wall', 'steal');
  it('right: their power is gone, yours stays', () => {
    const x = guess(ps, s, 0, 'steal');
    expect(x.seats.map((p) => p.status)).toEqual(['held', 'out']);
    expect(canUse(x, s, 0)).toBe(true);
  });
  it('wrong: yours is gone, theirs stays', () => {
    const x = guess(ps, s, 0, 'double');
    expect(x.seats.map((p) => p.status)).toEqual(['lost', 'held']);
    expect(canUse(x, s, 0)).toBe(false);
  });
  it('once, on your own turn, and only while both powers are still there to lose', () => {
    expect(canGuess(ps, s, 0)).toBe(true);
    expect(canGuess(ps, theirTurn(s), 0)).toBe(false);
    expect(canGuess(guess(ps, s, 0, 'steal'), s, 0)).toBe(false);
    expect(canGuess(usePower(ps, s, 0, '0,0').ps, s, 0), 'yours is spent: nothing to stake').toBe(false);
    expect(canGuess({ ...ps, seats: [ps.seats[0], { ...ps.seats[1], status: 'used' }] }, s, 0)).toBe(false);
    expect(canGuess(table(OFFER, 'wall', null), s, 0), 'they have not picked').toBe(false);
  });
  it('a lost HOLD saves nothing', () => {
    const t = position({ tiles: { '-1,1': [0, 4], '1,-1': [1, 8], '0,0': [1, 2], '0,1': [1, 3] }, hand: [5] });
    const out = guess(table(['steal', 'hold', 'fresh'], 'steal', 'hold'), t, 0, 'hold');
    expect(usePower(out, t, 0, '0,0').state.board['0,1']).toBeNull();
  });
});

describe('what the other player sees', () => {
  const s = position({ tiles: { '-1,1': [0, 4] }, hand: [3, 4] });
  const ps = table(OFFER, 'wall', 'steal');
  it('a pick stays secret until it is used or named', () => {
    expect(seenPact(ps, 1, 0)).toEqual({ picked: true, status: 'held', power: null });
    expect(seenPact(ps, 0, 0).power).toBe('wall');
    expect(seenPact(usePower(ps, s, 0, '0,0').ps, 0, 1).power).toBe('wall');
    expect(seenPact(guess(ps, s, 0, 'steal'), 1, 0).power).toBe('steal');
    expect(seenPact(guess(ps, s, 0, 'double'), 0, 1), 'a wrong guess gives it up unseen').toEqual({ picked: true, status: 'lost', power: null });
    expect(seenPact(ps, 1, 0, true).power, 'once the match is over').toBe('steal');
  });
  it('and never rides on the view of the match', () => {
    expect(JSON.stringify(viewFor(s, 0))).not.toContain('steal');
  });
  it('a wrong guess rules that one out', () => {
    expect(couldHold(ps, 0)).toEqual(OFFER);
    expect(couldHold(guess(ps, s, 0, 'double'), 0)).toEqual(['wall', 'steal']);
    expect(couldHold(guess(ps, s, 0, 'steal'), 0)).toEqual([]);
  });
});
