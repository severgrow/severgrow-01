// PACT (docs/PACT.md, "The pool"): the rules of the pacts added or changed by the balance pass
// (pact-0.3 to pact-0.6), each pinned on a small position read through the public ledger exactly
// as a match reads it.
import { describe, expect, it } from 'vitest';
import { apply, createCards, legalActions, newGame, viewFor } from '../../src/engine/index.js';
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
/** P0 ends its turn quietly (no move on the board), its ledger stepped all the way. */
const endTurn = (s: State, from: Partial<SeatLedger>): SeatLedger => {
  let L: [SeatLedger, SeatLedger] = [{ ...emptyLedger(), ...from }, emptyLedger()];
  const order = ['EndAct', 'Discard', 'Continue', 'RotPick'];
  while (s.turnPlayer === 0 && s.phase !== 'GAME_OVER') {
    const legal = legalActions(viewFor(s, s.actor));
    const a = order.map((t) => legal.find((x) => x.t === t)).find(Boolean) ?? legal.find((x) => x.t !== 'Knock')!;
    const n = apply(s, a);
    L = stepLedger(L, s, a, n);
    s = n;
  }
  return L[0];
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
  it(`GOLD VEIN: holding ${PACT_NUMBERS.goldVein} gold hexes at once punches it`, () => {
    const tiles: Record<string, [Player, number]> = { '-1,0': [0, 3], '0,1': [0, 3], '-2,1': [0, 3], '-1,1': [0, 3] };
    const four = position({ tiles, rich: ['-1,0', '0,1', '-2,1', '0,0'], hand: [5, 6, 7] });
    const a = after(four, grow(four, 5, '0,0'));
    expect(a.L.goldHeldMax).toBe(4);
    expect(goal('gold-vein').met(a.L, a.n, 0)).toBe(true);
    const three = position({ tiles, rich: ['-1,0', '0,1', '0,0'], hand: [5, 6, 7] });
    expect(goal('gold-vein').met(after(three, grow(three, 5, '0,0')).L, three, 0)).toBe(false);
  });

  it(`CROWN: the centre held at the end of ${PACT_NUMBERS.crown} of your turns in a row`, () => {
    const holding = position({ tiles: { '-1,1': [0, 3], '0,0': [0, 6] }, hand: [5, 6, 7] });
    const L = endTurn(holding, { centreRun: PACT_NUMBERS.crown - 1, centreBest: PACT_NUMBERS.crown - 1 });
    expect(L.centreRun).toBe(PACT_NUMBERS.crown);
    expect(goal('crown').met(L, holding, 0)).toBe(true);
    const lost = position({ tiles: { '-1,1': [0, 3], '0,0': [1, 6] }, hand: [5, 6, 7] });
    const M = endTurn(lost, { centreRun: PACT_NUMBERS.crown - 1, centreBest: PACT_NUMBERS.crown - 1 });
    expect(M.centreRun).toBe(0);
    expect(goal('crown').met(M, lost, 0)).toBe(false);
  });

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

  it('HEARTH: every open cell next to your home yours at once punches it', () => {
    const five: Record<string, [Player, number]> = { '-1,1': [0, 3], '-1,2': [0, 3], '-2,3': [0, 3], '-3,3': [0, 3], '-3,2': [0, 3] };
    const s = position({ tiles: five, hand: [5, 6, 7] });
    expect(goal('hearth').met(after(s, grow(s, 5, '0,1')).L, s, 0)).toBe(false);
    const a = after(s, grow(s, 5, '-2,1'));
    expect(a.L.ringClosed).toBe(true);
    expect(goal('hearth').met(a.L, a.n, 0)).toBe(true);
  });

  it(`NINE LIVES: ${PACT_NUMBERS.nineLives} of your tiles are 9s on the final board`, () => {
    const nines: Record<string, [Player, number]> = { '-1,1': [0, 9], '-1,2': [0, 9], '-2,1': [0, 9] };
    expect(end('nine-lives').held(emptyLedger(), position({ tiles: nines, hand: [5] }), 0)).toBe(true);
    expect(end('nine-lives').held(emptyLedger(), position({ tiles: { ...nines, '-2,1': [0, 8] }, hand: [5] }), 0)).toBe(false);
  });

  it(`GENTLE: take at most ${PACT_NUMBERS.gentle}; the next take breaks it`, () => {
    const s = position({ tiles: { '-1,1': [0, 3], '0,0': [1, 1], '1,-1': [1, 1] }, hand: [5, 6, 7] });
    expect(vow('gentle').broken(after(s, grow(s, 5, '0,0'), { takes: PACT_NUMBERS.gentle - 1 }).L, s, 0)).toBe(false);
    expect(vow('gentle').broken(after(s, grow(s, 5, '0,0'), { takes: PACT_NUMBERS.gentle }).L, s, 0)).toBe(true);
  });

  it(`HUMBLE: holding more than ${PACT_NUMBERS.humble} gold hex at once breaks it`, () => {
    const s = position({ tiles: { '-1,1': [0, 3], '-1,0': [0, 3] }, rich: ['-1,0', '0,0'], hand: [5, 6, 7] });
    expect(vow('humble').broken(emptyLedger(), s, 0)).toBe(false);
    expect(vow('humble').broken(after(s, grow(s, 5, '0,1')).L, s, 0)).toBe(false);
    expect(vow('humble').broken(after(s, grow(s, 5, '0,0')).L, s, 0)).toBe(true);
  });

  it(`LOW HAND: at most ${PACT_NUMBERS.lowHand} 9s put on the board; the next breaks it`, () => {
    const s = position({ tiles: { '-1,1': [0, 3] }, hand: [9, 8, 7] });
    expect(vow('low-hand').broken(after(s, grow(s, 9, '0,0'), { ninesPlaced: PACT_NUMBERS.lowHand - 1 }).L, s, 0)).toBe(false);
    expect(vow('low-hand').broken(after(s, grow(s, 9, '0,0'), { ninesPlaced: PACT_NUMBERS.lowHand }).L, s, 0)).toBe(true);
    expect(vow('low-hand').broken(after(s, grow(s, 8, '0,0'), { ninesPlaced: PACT_NUMBERS.lowHand }).L, s, 0)).toBe(false);
  });

  it(`HIGH HAND: putting a card below ${PACT_NUMBERS.highHand} on the board breaks it`, () => {
    const s = position({ tiles: { '-1,1': [0, 3] }, hand: [2, 3, 7] });
    expect(vow('high-hand').broken(after(s, grow(s, 2, '0,0')).L, s, 0)).toBe(true);
    expect(vow('high-hand').broken(after(s, grow(s, 3, '0,0')).L, s, 0)).toBe(false);
    expect(vow('high-hand').broken(emptyLedger(), s, 0)).toBe(false);
  });

  it(`MERCY: cut off at most ${PACT_NUMBERS.mercy} of their tiles; a take that cuts nothing costs nothing`, () => {
    // their arm (1,-1)-(0,0)-(-1,0): taking (0,0) cuts (-1,0) off
    const s = position({ tiles: { '-1,1': [0, 3], '0,0': [1, 1], '1,-1': [1, 1], '-1,0': [1, 1] }, hand: [5, 6, 7] });
    const cut = after(s, grow(s, 5, '0,0'));
    expect(cut.n.board['-1,0']).toBeNull();
    expect(cut.L.cutsMade).toBe(1);
    expect(vow('mercy').broken(cut.L, cut.n, 0)).toBe(false);
    expect(vow('mercy').broken(after(s, grow(s, 5, '0,0'), { cutsMade: PACT_NUMBERS.mercy }).L, cut.n, 0)).toBe(true);
    const plain = position({ tiles: { '-1,1': [0, 3], '0,0': [1, 1], '1,-1': [1, 1] }, hand: [5, 6, 7] });
    const take = after(plain, grow(plain, 5, '0,0'), { cutsMade: PACT_NUMBERS.mercy });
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

  it(`HOARD: ${PACT_NUMBERS.hoard} gold hexes yours on the final board`, () => {
    const gold = ['0,0', '-1,0', '0,1'];
    const mine = (n: number): Record<string, [Player, number]> =>
      Object.fromEntries([['-1,1', [0, 3]], ...gold.slice(0, n).map((k) => [k, [0, 3]])]);
    const at = (n: number) => position({ tiles: mine(n), rich: gold, hand: [5] });
    expect(end('hoard').held(emptyLedger(), at(PACT_NUMBERS.hoard), 0)).toBe(true);
    expect(end('hoard').held(emptyLedger(), at(PACT_NUMBERS.hoard - 1), 0)).toBe(false);
    expect(end('hoard').progress(emptyLedger(), at(PACT_NUMBERS.hoard - 1), 0)).toEqual({ have: PACT_NUMBERS.hoard - 1, need: PACT_NUMBERS.hoard });
    // gold held earlier and lost does not count: only the final board
    expect(end('hoard').held({ ...emptyLedger(), goldHeldMax: 5 }, at(PACT_NUMBERS.hoard - 1), 0)).toBe(false);
  });
});
