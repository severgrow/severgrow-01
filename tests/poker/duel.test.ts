// Poker duel (docs/game/POKER.md): rounds, Grow, folding, showdown, claiming, the duel result.
import { describe, expect, it } from 'vitest';
import { allCoords, coordKey } from '../../src/engine/board.js';
import { PokerError, apply, duelResult, legalActions, newDuel, viewFor } from '../../src/poker/index.js';
import type { DuelState, PAction, PCard, PHex, Player } from '../../src/poker/index.js';

const c = (s: string): PCard => ({ rank: Number(s[0]), suit: 'abcd'.indexOf(s[1]!) });
/** 9 cards: P0's two, P1's two, then the five shared (flop, turn, river). */
const deal = (s: string): PCard[] => s.split(' ').map(c);

// P0: the corner (-3,3) and (-3,2); P1: their mirrors (3,-3) and (3,-2). Every other hex is a 9.
const A1 = '-3,3';
const A2 = '-3,2';
const B1 = '3,-3';
const B2 = '3,-2';
const board = (nums: Record<string, number> = {}, owners: Record<string, Player> = {}): Record<string, PHex> => {
  const b: Record<string, PHex> = {};
  for (const k of allCoords(3).map(coordKey)) b[k] = { n: nums[k] ?? 9, owner: owners[k] ?? null };
  return b;
};
const START = { [A1]: 0, [A2]: 0, [B1]: 1, [B2]: 1 } as Record<string, Player>;
const FIVES = { [A1]: 5, [A2]: 5, [B1]: 5, [B2]: 5 };

// P0 pair of 4s beats P1 high card 9 (no straight, no flush).
const P0_PAIR_4 = deal('4a 4b 1c 2d 6a 7b 9c 3d 8a');
// Both play the board straight 5-9: a tie.
const TIE = deal('1b 2c 1c 2d 5a 6b 7c 8d 9a');

const duel = (decks: PCard[][], nums: Record<string, number> = {}, owners = START): DuelState =>
  newDuel(1, { board: board({ ...FIVES, ...nums }, owners), first: 0, decks });

const play = (s: DuelState, ...steps: [Player, PAction][]): DuelState => steps.reduce((st, [p, a]) => apply(st, a, p), s);
const check: PAction = { t: 'Check' };
const checks = (s: DuelState) => play(s, [s.toAct, check], [s.toAct === 0 ? 1 : 0, check]);
const codeOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof PokerError) return e.code;
    throw e;
  }
  return 'NO_ERROR';
};

describe('a new duel', () => {
  it('starts in round 1 at the flop Grow, 2 cards each, 3 shared', () => {
    const s = newDuel(3);
    expect(s.round).toBe(1);
    expect(s.phase).toBe('GROW');
    expect(s.street).toBe('flop');
    expect(s.community).toHaveLength(3);
    expect(s.hands[0]).toHaveLength(2);
    expect(s.hands[1]).toHaveLength(2);
    expect(s.toAct).toBe(s.firstPlayer);
  });

  it('deals 9 distinct cards from the 36', () => {
    const s = newDuel(8);
    const seen = [...s.hands[0], ...s.hands[1], ...s.community, ...s.deck].map((x) => `${x.rank}${x.suit}`);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toHaveLength(36);
  });

  it('the first player of round 1 depends on the seed', () => {
    const firsts = new Set(Array.from({ length: 30 }, (_, i) => newDuel(i + 1).firstPlayer));
    expect(firsts).toEqual(new Set([0, 1]));
  });
});

describe('Grow', () => {
  it('check, check: the turn, then the river, then the showdown', () => {
    let s = duel([P0_PAIR_4]);
    s = checks(s);
    expect(s.street).toBe('turn');
    expect(s.community).toHaveLength(4);
    expect(s.toAct).toBe(0);
    s = checks(s);
    expect(s.street).toBe('river');
    expect(s.community).toHaveLength(5);
    s = checks(s);
    // P0 won with a pair of 4s, but no 4 hex touches P0: nothing to claim, round 2 starts
    expect(s.round).toBe(2);
    expect(s.history[0]).toMatchObject({ kind: 'showdown', winner: 0 });
  });

  it('a stake marks the tile at risk; a match ends the Grow', () => {
    let s = duel([P0_PAIR_4]);
    s = play(s, [0, { t: 'Stake', hex: A1 }]);
    expect(s.stakes[0]).toEqual([A1]);
    expect(s.toAct).toBe(1);
    expect(viewFor(s, 1).atRisk).toEqual([A1]);
    s = play(s, [1, { t: 'Match', hexes: [B1] }]);
    expect(s.stakes[1]).toEqual([B1]);
    expect(s.street).toBe('turn');
    // staked tiles stay on the board with their owners until the round ends
    expect(s.board[A1]!.owner).toBe(0);
    expect(s.board[B1]!.owner).toBe(1);
  });

  it('a match may add up to more than the stake', () => {
    const s = play(duel([P0_PAIR_4]), [0, { t: 'Stake', hex: A1 }], [1, { t: 'Match', hexes: [B1, B2] }]);
    expect(s.stakes[1].sort()).toEqual([B1, B2].sort());
    expect(s.street).toBe('turn');
  });

  it('after a check the other player may stake, and the first must answer', () => {
    let s = play(duel([P0_PAIR_4]), [0, check], [1, { t: 'Stake', hex: B1 }]);
    expect(s.toAct).toBe(0);
    expect(legalActions(s).map((a) => a.t).sort()).toEqual(['Fold', 'Match']);
    s = play(s, [0, { t: 'Match', hexes: [A1] }]);
    expect(s.street).toBe('turn');
  });

  it('refuses illegal moves with a code', () => {
    const s = duel([P0_PAIR_4], { [A1]: 5 });
    expect(codeOf(() => apply(s, check, 1))).toBe('NOT_YOUR_TURN');
    expect(codeOf(() => apply(s, { t: 'Stake', hex: B1 }, 0))).toBe('NOT_YOUR_TILE');
    expect(codeOf(() => apply(s, { t: 'Stake', hex: '0,0' }, 0))).toBe('NOT_YOUR_TILE');
    expect(codeOf(() => apply(s, { t: 'Stake', hex: '9,9' }, 0))).toBe('BAD_HEX');
    expect(codeOf(() => apply(s, { t: 'Fold' }, 0))).toBe('NO_STAKE');
    expect(codeOf(() => apply(s, { t: 'Match', hexes: [A1] }, 0))).toBe('NO_STAKE');
    expect(codeOf(() => apply(s, { t: 'Claim', card: 0, hex: '0,0' }, 0))).toBe('WRONG_PHASE');
    const staked = apply(s, { t: 'Stake', hex: A1 }, 0);
    expect(codeOf(() => apply(staked, check, 1))).toBe('STAKE_PENDING');
    expect(codeOf(() => apply(staked, { t: 'Stake', hex: B1 }, 1))).toBe('STAKE_PENDING');
    expect(codeOf(() => apply(staked, { t: 'Match', hexes: [] }, 1))).toBe('BAD_HEXES');
    expect(codeOf(() => apply(staked, { t: 'Match', hexes: [B1, B1] }, 1))).toBe('BAD_HEXES');
    expect(codeOf(() => apply(staked, { t: 'Match', hexes: [A2] }, 1))).toBe('NOT_YOUR_TILE');
  });

  it('a staked tile cannot be staked or matched with again', () => {
    let s = play(duel([P0_PAIR_4]), [0, { t: 'Stake', hex: A1 }], [1, { t: 'Match', hexes: [B1] }]);
    expect(codeOf(() => apply(s, { t: 'Stake', hex: A1 }, 0))).toBe('ALREADY_STAKED');
    s = play(s, [0, { t: 'Stake', hex: A2 }]);
    expect(codeOf(() => apply(s, { t: 'Match', hexes: [B1] }, 1))).toBe('ALREADY_STAKED');
  });

  it('a match must reach the stake', () => {
    const s = play(duel([P0_PAIR_4], { [A1]: 7, [B1]: 3, [B2]: 3 }), [0, { t: 'Stake', hex: A1 }]);
    expect(codeOf(() => apply(s, { t: 'Match', hexes: [B1] }, 1))).toBe('MATCH_TOO_LOW');
    expect(codeOf(() => apply(s, { t: 'Match', hexes: [B1, B2] }, 1))).toBe('MATCH_TOO_LOW');
    expect(legalActions(s).map((a) => a.t)).toEqual(['Fold']);
  });

  it('with no tiles left you can still check, but must fold to a stake', () => {
    let s = play(duel([P0_PAIR_4]), [0, { t: 'Stake', hex: A1 }], [1, { t: 'Match', hexes: [B1, B2] }]);
    // turn: P0 has A2; P1 has nothing unstaked
    s = play(s, [0, check]);
    expect(legalActions(s).map((a) => a.t)).toEqual(['Check']);
    s = play(s, [1, check]);
    expect(s.street).toBe('river');
    s = play(s, [0, { t: 'Stake', hex: A2 }]);
    expect(legalActions(s)).toEqual([{ t: 'Fold' }]);
  });

  it('legal actions list every stake, the check, and the cheapest match', () => {
    const s = duel([P0_PAIR_4], { [A1]: 2, [A2]: 6, [B1]: 4, [B2]: 1 });
    expect(legalActions(s)).toEqual(expect.arrayContaining([{ t: 'Stake', hex: A1 }, { t: 'Stake', hex: A2 }, { t: 'Check' }]));
    expect(legalActions(s)).toHaveLength(3);
    const facing = play(s, [0, { t: 'Stake', hex: A1 }]);
    expect(legalActions(facing)).toEqual(expect.arrayContaining([{ t: 'Fold' }, { t: 'Match', hexes: [B1] }]));
    expect(legalActions(facing)).toHaveLength(2);
  });
});

describe('folding', () => {
  it("the folder's stakes go to the other player; theirs stay; nobody claims", () => {
    let s = duel([P0_PAIR_4, TIE, TIE], { '-2,3': 4 });
    s = play(s, [0, check], [1, { t: 'Stake', hex: B1 }], [0, { t: 'Match', hexes: [A1] }]);
    s = play(s, [0, { t: 'Stake', hex: A2 }], [1, { t: 'Fold' }]);
    expect(s.board[B1]!.owner).toBe(0);
    expect(s.board[A1]!.owner).toBe(0);
    expect(s.board[A2]!.owner).toBe(0);
    expect(s.board['-2,3']!.owner).toBe(null);
    expect(s.history[0]).toMatchObject({ kind: 'fold', winner: 0, moved: [B1], claimed: [] });
    expect(s.round).toBe(2);
    expect(s.stakes).toEqual([[], []]);
  });

  it('the folded hand is never shown', () => {
    const s = play(duel([P0_PAIR_4, TIE, TIE]), [0, { t: 'Stake', hex: A1 }], [1, { t: 'Fold' }]);
    expect(s.history[0]!.hands).toBeUndefined();
  });
});

describe('showdown and claiming', () => {
  const toShowdown = (s: DuelState) => checks(checks(checks(s)));

  it("the winner takes the loser's stakes, then claims a hex per scoring card, chaining", () => {
    // 4 hexes next to P0 (-2,3), then (-1,3) next only to that one, and a far 4 at the centre
    let s = duel([P0_PAIR_4, TIE, TIE], { '-2,3': 4, '-1,3': 4, '0,0': 4 });
    s = play(s, [0, { t: 'Stake', hex: A1 }], [1, { t: 'Match', hexes: [B1] }]);
    s = checks(checks(s));
    expect(s.phase).toBe('CLAIM');
    expect(s.toAct).toBe(0);
    expect(s.board[B1]!.owner).toBe(0);
    expect(s.claim).toEqual({ winner: 0, ranks: [4, 4] });
    expect(legalActions(s)).toEqual([
      { t: 'Claim', card: 0, hex: '-2,3' },
      { t: 'Claim', card: 1, hex: '-2,3' },
    ]);
    expect(codeOf(() => apply(s, { t: 'Claim', card: 0, hex: '-1,3' }, 0))).toBe('BAD_CLAIM'); // not touching yet
    expect(codeOf(() => apply(s, { t: 'Claim', card: 0, hex: '0,0' }, 0))).toBe('BAD_CLAIM');
    expect(codeOf(() => apply(s, { t: 'Claim', card: 0, hex: '-3,1' }, 0))).toBe('BAD_CLAIM'); // a 9, not a 4
    expect(codeOf(() => apply(s, { t: 'Claim', card: 0, hex: '-2,3' }, 1))).toBe('NOT_YOUR_TURN');
    s = play(s, [0, { t: 'Claim', card: 0, hex: '-2,3' }]);
    expect(s.board['-2,3']!.owner).toBe(0);
    expect(legalActions(s)).toEqual([{ t: 'Claim', card: 0, hex: '-1,3' }]);
    s = play(s, [0, { t: 'Claim', card: 0, hex: '-1,3' }]);
    expect(s.round).toBe(2);
    expect(s.history[0]).toMatchObject({ kind: 'showdown', winner: 0, moved: [B1], claimed: ['-2,3', '-1,3'] });
    expect(s.history[0]!.hands).toEqual([P0_PAIR_4.slice(0, 2), P0_PAIR_4.slice(2, 4)]);
  });

  it('a card with no legal hex claims nothing', () => {
    let s = toShowdown(duel([P0_PAIR_4, TIE, TIE], { '-2,3': 4 }));
    expect(s.phase).toBe('CLAIM');
    s = play(s, [0, { t: 'Claim', card: 1, hex: '-2,3' }]);
    expect(s.phase).toBe('GROW');
    expect(s.round).toBe(2);
    expect(s.history[0]!.claimed).toEqual(['-2,3']);
  });

  it('a hex taken by the other player cannot be claimed', () => {
    const s = toShowdown(duel([P0_PAIR_4, TIE, TIE], { '-2,3': 4 }, { ...START, '-2,3': 1 }));
    expect(s.round).toBe(2);
    expect(s.history[0]!.claimed).toEqual([]);
  });

  it('a tie: stakes go back, nobody claims', () => {
    let s = duel([TIE, TIE, TIE], { '-2,3': 5 });
    s = play(s, [0, { t: 'Stake', hex: A1 }], [1, { t: 'Match', hexes: [B1] }]);
    s = checks(checks(s));
    expect(s.round).toBe(2);
    expect(s.board[A1]!.owner).toBe(0);
    expect(s.board[B1]!.owner).toBe(1);
    expect(s.board['-2,3']!.owner).toBe(null);
    expect(s.history[0]).toMatchObject({ kind: 'tie', winner: null, moved: [], claimed: [] });
  });

  it('who acts first alternates each round', () => {
    let s = toShowdown(duel([TIE, TIE, TIE]));
    expect(s.round).toBe(2);
    expect(s.firstPlayer).toBe(1);
    expect(s.toAct).toBe(1);
    s = toShowdown(s);
    expect(s.firstPlayer).toBe(0);
  });
});

describe('the duel result', () => {
  const toShowdown = (s: DuelState) => checks(checks(checks(s)));

  it('ends after 3 rounds; mirrored, untouched boards are a draw', () => {
    const s = toShowdown(toShowdown(toShowdown(duel([TIE, TIE, TIE]))));
    expect(s.phase).toBe('OVER');
    expect(s.history).toHaveLength(3);
    expect(duelResult(s.board)).toEqual({ winner: null, totals: [10, 10], tiles: [2, 2] });
    expect(legalActions(s)).toEqual([]);
    expect(codeOf(() => apply(s, check, s.toAct))).toBe('WRONG_PHASE');
  });

  it('the higher total wins', () => {
    let s = toShowdown(duel([P0_PAIR_4, TIE, TIE], { '-2,3': 4 }));
    s = play(s, [0, { t: 'Claim', card: 0, hex: '-2,3' }]);
    s = toShowdown(toShowdown(s));
    expect(s.phase).toBe('OVER');
    expect(duelResult(s.board)).toEqual({ winner: 0, totals: [14, 10], tiles: [3, 2] });
  });

  it('totals, then tiles, then a draw', () => {
    const b = board({ [A1]: 9, [B1]: 4, [B2]: 5 }, { [A1]: 0, [B1]: 1, [B2]: 1 });
    expect(duelResult(b)).toEqual({ winner: 1, totals: [9, 9], tiles: [1, 2] });
    const c2 = board({ [A1]: 9, [B1]: 8 }, { [A1]: 0, [B1]: 1 });
    expect(duelResult(c2).winner).toBe(0);
  });
});

describe('purity', () => {
  it('apply never changes its input; the same moves give the same state', () => {
    const s = newDuel(77);
    const before = JSON.stringify(s);
    const a = legalActions(s)[0]!;
    const n1 = apply(s, a, s.toAct);
    expect(JSON.stringify(s)).toBe(before);
    expect(JSON.stringify(apply(newDuel(77), a, s.toAct))).toBe(JSON.stringify(n1));
  });

  it("a view never shows the other player's cards or the deck", () => {
    const s = newDuel(5);
    const v = viewFor(s, 0);
    expect(v.hand).toEqual(s.hands[0]);
    const text = JSON.stringify(v);
    expect(text).not.toContain('"deck"');
    expect(v).not.toHaveProperty('hands');
    expect(v.deckCount).toBe(s.deck.length);
  });

  it('the state is plain JSON', () => {
    const s = newDuel(9);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});
