// PACT (docs/PACT.md, "The pool"): the rules of the pacts added in pact-0.3, each pinned on a small
// position read through the public ledger exactly as a match reads it.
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
/** P0's ledger after one move from a fresh ledger. */
const after = (s: State, a: Action): { L: SeatLedger; n: State } => {
  const n = apply(s, a);
  return { L: stepLedger([emptyLedger(), emptyLedger()], s, a, n)[0], n };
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
  it(`FIRST LIGHT: holding the centre by your own turn ${PACT_NUMBERS.centreBy} punches it; later does not`, () => {
    const early = position({ tiles: { '-1,1': [0, 3] }, hand: [5, 6, 7], turn: PACT_NUMBERS.centreBy });
    const { L, n } = after(early, grow(early, 5, '0,0'));
    expect(L.centreTurn).toBe(PACT_NUMBERS.centreBy);
    expect(goal('first-light').met(L, n, 0)).toBe(true);
    const late = position({ tiles: { '-1,1': [0, 3] }, hand: [5, 6, 7], turn: PACT_NUMBERS.centreBy + 1 });
    const b = after(late, grow(late, 5, '0,0'));
    expect(b.L.centreTurn).toBe(PACT_NUMBERS.centreBy + 1);
    expect(goal('first-light').met(b.L, b.n, 0)).toBe(false);
  });

  it('GOLDEN NINE: a 9 grown or strengthened onto gold punches it; a 9 on plain ground or an 8 on gold does not', () => {
    const s = position({ tiles: { '-1,1': [0, 3] }, rich: ['0,0'], hand: [9, 8, 9] });
    expect(goal('golden-nine').met(after(s, grow(s, 9, '0,0')).L, s, 0)).toBe(true);
    expect(goal('golden-nine').met(after(s, grow(s, 8, '0,0')).L, s, 0)).toBe(false);
    expect(goal('golden-nine').met(after(s, grow(s, 9, '-1,0')).L, s, 0)).toBe(false);
    const own = position({ tiles: { '-1,1': [0, 3], '0,0': [0, 5] }, rich: ['0,0'], hand: [9, 8, 7] });
    const st = after(own, grow(own, 9, '0,0'));
    expect(st.n.board['0,0']).toMatchObject({ owner: 0, strength: 9 });
    expect(goal('golden-nine').met(st.L, st.n, 0)).toBe(true);
  });

  it(`HIGH HAND: putting a card below ${PACT_NUMBERS.highHand} on the board breaks it`, () => {
    const s = position({ tiles: { '-1,1': [0, 3] }, hand: [2, 3, 7] });
    expect(vow('high-hand').broken(after(s, grow(s, 2, '0,0')).L, s, 0)).toBe(true);
    expect(vow('high-hand').broken(after(s, grow(s, 3, '0,0')).L, s, 0)).toBe(false);
    expect(vow('high-hand').broken(emptyLedger(), s, 0)).toBe(false);
  });

  it('MERCY: cutting their tiles off from their home breaks it; a take that cuts nothing does not', () => {
    // their arm (1,-1)-(0,0)-(-1,0): taking (0,0) cuts (-1,0) off
    const s = position({ tiles: { '-1,1': [0, 3], '0,0': [1, 1], '1,-1': [1, 1], '-1,0': [1, 1] }, hand: [5, 6, 7] });
    const cut = after(s, grow(s, 5, '0,0'));
    expect(cut.n.board['-1,0']).toBeNull();
    expect(cut.L.cutsMade).toBe(1);
    expect(vow('mercy').broken(cut.L, cut.n, 0)).toBe(true);
    const plain = position({ tiles: { '-1,1': [0, 3], '0,0': [1, 1], '1,-1': [1, 1] }, hand: [5, 6, 7] });
    const take = after(plain, grow(plain, 5, '0,0'));
    expect(take.L.takes).toBe(1);
    expect(vow('mercy').broken(take.L, take.n, 0)).toBe(false);
  });

  it(`HARDWOOD: at least ${PACT_NUMBERS.hardwoodTiles} tiles, none below ${PACT_NUMBERS.hardwood}`, () => {
    const tiles: Record<string, [Player, number]> = { '-1,1': [0, 4], '-1,2': [0, 5], '-2,1': [0, 9], '0,1': [0, 4], '-1,0': [0, 6] };
    expect(end('hardwood').held(emptyLedger(), position({ tiles, hand: [5] }), 0)).toBe(true);
    expect(end('hardwood').held(emptyLedger(), position({ tiles: { ...tiles, '0,0': [0, 3] }, hand: [5] }), 0)).toBe(false);
    const four = { ...tiles };
    delete four['-1,0'];
    expect(end('hardwood').held(emptyLedger(), position({ tiles: four, hand: [5] }), 0)).toBe(false);
  });

  it(`SANCTUARY: none of their tiles within ${PACT_NUMBERS.sanctuary} of your home`, () => {
    const mine: Record<string, [Player, number]> = { '-1,1': [0, 4] };
    expect(end('sanctuary').held(emptyLedger(), position({ tiles: { ...mine, '1,0': [1, 5] }, hand: [5] }), 0)).toBe(true);
    expect(end('sanctuary').held(emptyLedger(), position({ tiles: { ...mine, '0,0': [1, 5] }, hand: [5] }), 0)).toBe(false);
  });
});
