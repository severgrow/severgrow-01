// PACT (docs/PACT.md, "The pool"): the rules of the pacts added or changed by the balance pass
// (pact-0.3 to pact-0.8), each pinned on a small position read through the public ledger exactly
// as a match reads it. Homes on this board: P0 at -2,2 and P1 at 2,-2.
import { describe, expect, it } from 'vitest';
import { apply, createCards, newGame } from '../../src/engine/index.js';
import type { Action, Card, Player, State } from '../../src/engine/index.js';
import { PACT_NUMBERS, emptyLedger, pactById, stepLedger } from '../../src/pact/index.js';
import type { SeatLedger } from '../../src/pact/index.js';
import { fixture } from '../helpers.js';

/** A position with P0 to move on its own turn `turn` (P0 started). Cards come from a real deck. */
const position = (o: { tiles: Record<string, [Player, number]>; rich?: string[]; hand: number[]; turn?: number }): State => {
  const base = newGame(5);
  const f = fixture({ tiles: o.tiles, ...(o.rich ? { rich: o.rich } : {}) });
  const pool = createCards(base.config);
  const take = (ranks: number[]): Card[] =>
    ranks.map((rank) => {
      const i = pool.findIndex((c) => c.rank === rank && c.suit !== null);
      return pool.splice(i, 1)[0]!;
    });
  const hand = take(o.hand);
  const opp = take([1, 1, 2]);
  return {
    ...base, config: f.config, board: f.board, terrain: f.terrain, hands: [hand, opp], deck: pool, discard: [],
    phase: 'ACT', turnPlayer: 0, actor: 0, startingPlayer: 0, turnNumber: 2 * (o.turn ?? 1) - 1,
    sproutsThisTurn: 0, drawnFromDiscard: null, deckFinal: null, history: [],
  };
};
const cardOf = (s: State, rank: number): number => s.hands[0].find((c) => c.rank === rank)!.id;
const grow = (s: State, rank: number, key: string): Action => {
  const [q, r] = key.split(',').map(Number) as [number, number];
  return { t: 'Sprout', card: cardOf(s, rank), coord: { q, r } };
};
/** P0's ledger after one move (from a fresh ledger, or from `from`). */
const after = (s: State, a: Action, from: Partial<SeatLedger> = {}): { L: SeatLedger; n: State } => {
  const n = apply(s, a);
  return { L: stepLedger([{ ...emptyLedger(), ...from }, emptyLedger()], s, a, n)[0], n };
};
const goal = (id: string) => {
  const d = pactById(id);
  if (d.kind !== 'goal') throw new Error(id);
  return d;
};
const vow = (id: string) => {
  const d = pactById(id);
  if (d.kind !== 'vow') throw new Error(id);
  return d;
};
const end = (id: string) => {
  const d = pactById(id);
  if (d.kind !== 'end') throw new Error(id);
  return d;
};

describe('the pact-0.3 pacts', () => {

  it(`INVADER: ${PACT_NUMBERS.invader} of your tiles at once nearer their home than yours`, () => {
    // a chain from home through the centre; five tiles already on their side
    const tiles: Record<string, [Player, number]> = { '-1,1': [0, 3], '0,0': [0, 3], '1,-1': [0, 3], '1,0': [0, 3], '0,-1': [0, 3], '1,-2': [0, 3], '0,-2': [0, 3] };
    const s = position({ tiles, hand: [5, 6, 7] });
    expect(goal('invader').progress(emptyLedger(), s, 0)).toEqual({ have: PACT_NUMBERS.invader - 1, need: PACT_NUMBERS.invader });
    const a = after(s, grow(s, 5, '2,-1'));
    expect(a.L.theirSideMax).toBe(PACT_NUMBERS.invader);
    expect(goal('invader').met(a.L, a.n, 0)).toBe(true);
    const home = after(s, grow(s, 5, '-1,2'));
    expect(goal('invader').met(home.L, home.n, 0)).toBe(false);
  });

  it(`HEARTH: every open cell next to your home yours by your turn ${PACT_NUMBERS.hearthBy} punches it; later does not`, () => {
    const five: Record<string, [Player, number]> = { '-1,1': [0, 3], '-1,2': [0, 3], '-2,3': [0, 3], '-3,3': [0, 3], '-3,2': [0, 3] };
    const s = position({ tiles: five, hand: [5, 6, 7], turn: PACT_NUMBERS.hearthBy });
    expect(goal('hearth').met(after(s, grow(s, 5, '0,1')).L, s, 0)).toBe(false);
    const a = after(s, grow(s, 5, '-2,1'));
    expect(a.L.ringClosed).toBe(true);
    expect(a.L.ringClosedTurn).toBe(PACT_NUMBERS.hearthBy);
    expect(goal('hearth').met(a.L, a.n, 0)).toBe(true);
    const late = position({ tiles: five, hand: [5, 6, 7], turn: PACT_NUMBERS.hearthBy + 1 });
    const b = after(late, grow(late, 5, '-2,1'));
    expect(b.L.ringClosed).toBe(true);
    expect(b.L.ringClosedTurn).toBe(PACT_NUMBERS.hearthBy + 1);
    expect(goal('hearth').met(b.L, b.n, 0)).toBe(false);
    // the first time it closed is what counts: closed early, opened, closed again later still punched
    const again = after(late, grow(late, 5, '-2,1'), { ringClosed: true, ringClosedTurn: 2 });
    expect(again.L.ringClosedTurn).toBe(2);
    expect(goal('hearth').met(again.L, again.n, 0)).toBe(true);
  });

  // owner, 2026-12-19: GENTLE and LOW HAND ("not really fun") gave way to two clean vows
  it('HOMEBODY: a tile nearer their home than yours breaks it; the centre is no one\'s side', () => {
    const s = position({ tiles: { '-1,1': [0, 3], '0,0': [0, 3] }, hand: [5, 6, 7] });
    const own = after(s, grow(s, 5, '0,1'));
    expect(own.L.theirSideMax).toBe(0);
    expect(vow('homebody').broken(own.L, own.n, 0)).toBe(false);
    const over = after(s, grow(s, 5, '1,-1'));
    expect(over.L.theirSideMax).toBe(1);
    expect(vow('homebody').broken(over.L, over.n, 0)).toBe(true);
    // the centre itself is the same distance from both homes
    const c = position({ tiles: { '-1,1': [0, 3] }, hand: [5, 6, 7] });
    expect(vow('homebody').broken(after(c, grow(c, 5, '0,0')).L, c, 0)).toBe(false);
    // coming back home does not mend it
    expect(vow('homebody').broken(after(s, grow(s, 5, '0,1'), { theirSideMax: 1 }).L, s, 0)).toBe(true);
  });

  it('MODEST: holding a gold tile breaks it, grown or taken; letting it go does not mend it', () => {
    const s = position({ tiles: { '-1,1': [0, 3], '0,0': [1, 1] }, rich: ['0,0', '-1,2'], hand: [5, 6, 7] });
    const plain = after(s, grow(s, 5, '0,1'));
    expect(plain.L.goldHeldMax).toBe(0);
    expect(vow('modest').broken(plain.L, plain.n, 0)).toBe(false);
    const grown = after(s, grow(s, 5, '-1,2'));
    expect(grown.L.goldHeldMax).toBe(1);
    expect(vow('modest').broken(grown.L, grown.n, 0)).toBe(true);
    const taken = after(s, grow(s, 5, '0,0'));
    expect(taken.L.goldHeldMax).toBe(1);
    expect(vow('modest').broken(taken.L, taken.n, 0)).toBe(true);
    expect(vow('modest').broken(after(s, grow(s, 5, '0,1'), { goldHeldMax: 1 }).L, s, 0)).toBe(true);
  });

  it(`HARDWOOD: at least ${PACT_NUMBERS.hardwoodTiles} tiles, none below ${PACT_NUMBERS.hardwood}`, () => {
    const tiles: Record<string, [Player, number]> = { '-1,1': [0, 4], '-1,2': [0, 5], '-2,1': [0, 9], '0,1': [0, 4], '-1,0': [0, 6] };
    expect(end('hardwood').held(emptyLedger(), position({ tiles, hand: [5] }), 0)).toBe(true);
    expect(end('hardwood').held(emptyLedger(), position({ tiles: { ...tiles, '0,0': [0, 3] }, hand: [5] }), 0)).toBe(false);
    const four = { ...tiles };
    delete four['-1,0'];
    expect(end('hardwood').held(emptyLedger(), position({ tiles: four, hand: [5] }), 0)).toBe(false);
  });
});

// owner, 2026-12-18: at least half the goals and end pacts point at the other player and can be
// blocked by them. These are the ones pact-0.8 added.
describe('the pact-0.8 pacts that point at the other player', () => {
  it(`TOPPLE: take their highest tile on the board ${PACT_NUMBERS.topTakes} times; a lower take does not count`, () => {
    // their arm from home: 1,-1 (1) - 0,0 (4, their highest) - -1,0 (2)
    const s = position({ tiles: { '-1,1': [0, 3], '1,-1': [1, 1], '0,0': [1, 4], '-1,0': [1, 2] }, hand: [5, 6, 7] });
    const top = after(s, grow(s, 5, '0,0'));
    expect(top.L.takes).toBe(1);
    expect(top.L.topTakes).toBe(1);
    expect(goal('topple').met(top.L, top.n, 0)).toBe(1 >= PACT_NUMBERS.topTakes);
    const low = after(s, grow(s, 5, '-1,0'));
    expect(low.L.takes).toBe(1);
    expect(low.L.topTakes).toBe(0);
    const second = after(s, grow(s, 5, '0,0'), { topTakes: PACT_NUMBERS.topTakes - 1 });
    expect(goal('topple').met(second.L, second.n, 0)).toBe(true);
    expect(goal('topple').met(after(s, grow(s, 5, '-1,0'), { topTakes: PACT_NUMBERS.topTakes - 1 }).L, s, 0)).toBe(false);
    // a tie for their highest counts too
    const tie = position({ tiles: { '-1,1': [0, 3], '1,-1': [1, 4], '0,0': [1, 4] }, hand: [5, 6, 7] });
    expect(after(tie, grow(tie, 5, '0,0')).L.topTakes).toBe(1);
  });

  it(`BREACH: ${PACT_NUMBERS.breach} of your tiles at once on the open cells next to their home`, () => {
    // a chain from home to their door: 1,-1, 1,-2 and 2,-3 already touch their home
    const tiles: Record<string, [Player, number]> = { '-1,1': [0, 3], '0,0': [0, 3], '1,-1': [0, 3], '1,-2': [0, 3], '2,-3': [0, 3] };
    const s = position({ tiles, hand: [5, 6, 7] });
    expect(goal('breach').progress(emptyLedger(), s, 0)).toEqual({ have: Math.min(3, PACT_NUMBERS.breach), need: PACT_NUMBERS.breach });
    const a = after(s, grow(s, 5, '2,-1'));
    expect(a.L.theirRingMax).toBe(4);
    expect(goal('breach').met(a.L, a.n, 0)).toBe(4 >= PACT_NUMBERS.breach);
    const wide = after(s, grow(s, 5, '1,0'));
    expect(wide.L.theirRingMax).toBe(3);
    expect(goal('breach').met(wide.L, wide.n, 0)).toBe(3 >= PACT_NUMBERS.breach);
  });

  it(`DOORSTEP: at the end, ${PACT_NUMBERS.doorstep} of your tiles next to their home`, () => {
    const chain: Record<string, [Player, number]> = { '-1,1': [0, 3], '0,0': [0, 3] };
    expect(end('doorstep').held(emptyLedger(), position({ tiles: { ...chain, '1,-1': [0, 3] }, hand: [5] }), 0)).toBe(true);
    expect(end('doorstep').held(emptyLedger(), position({ tiles: chain, hand: [5] }), 0)).toBe(false);
    // their own tile on that cell does not count for you
    expect(end('doorstep').held(emptyLedger(), position({ tiles: { ...chain, '1,-1': [1, 3] }, hand: [5] }), 0)).toBe(false);
    expect(end('doorstep').progress(emptyLedger(), position({ tiles: chain, hand: [5] }), 0)).toEqual({ have: 0, need: PACT_NUMBERS.doorstep });
  });

  it(`CROWN: at the end, the centre and ${PACT_NUMBERS.crownAround} of the cells around it`, () => {
    const around: Record<string, [Player, number]> = { '-1,1': [0, 3], '-1,0': [0, 3], '0,1': [0, 3] };
    const crowned = position({ tiles: { ...around, '0,0': [0, 3] }, hand: [5] });
    expect(end('crown').held(emptyLedger(), crowned, 0)).toBe(true);
    expect(end('crown').progress(emptyLedger(), crowned, 0)).toEqual({ have: 1 + PACT_NUMBERS.crownAround, need: 1 + PACT_NUMBERS.crownAround });
    // the ring without the centre, or the centre with too few around it, is not a crown
    const ringOnly = position({ tiles: { ...around, '1,-1': [0, 3] }, hand: [5] });
    expect(end('crown').held(emptyLedger(), ringOnly, 0)).toBe(false);
    expect(end('crown').progress(emptyLedger(), ringOnly, 0)).toEqual({ have: PACT_NUMBERS.crownAround, need: 1 + PACT_NUMBERS.crownAround });
    const thin = position({ tiles: { '-1,1': [0, 3], '0,0': [0, 3] }, hand: [5] });
    expect(end('crown').held(emptyLedger(), thin, 0)).toBe(false);
    // their tile on the centre denies it
    expect(end('crown').held(emptyLedger(), position({ tiles: { ...around, '0,0': [1, 3] }, hand: [5] }), 0)).toBe(false);
  });
});
