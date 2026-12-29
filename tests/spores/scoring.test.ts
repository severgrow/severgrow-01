// Spores (docs/game/SPORES.md, Playing a hand): hand types, card values, the board bonuses,
// terrain, mutations and the "evens score nothing" boss.
import { describe, expect, it } from 'vitest';
import { allCoords, coordKey } from '../../src/engine/board.js';
import { handType, scoreHand } from '../../src/spores/index.js';
import type { Mutation, SCard, Terrain } from '../../src/spores/index.js';

let nextId = 1;
/** "7a" = 7 of suit a; "7a+g" Glowing, "7a+t" Twin. */
const card = (s: string): SCard => ({ id: nextId++, rank: Number(s[0]), suit: 'abcd'.indexOf(s[1]!), bonus: 0, ...(s.includes('+g') ? { glowing: true } : {}), ...(s.includes('+t') ? { twin: true } : {}) });
const cards = (s: string) => s.split(' ').map(card);
/** Five hexes, none touching another. */
const SPREAD = ['0,0', '2,-2', '-2,2', '2,0', '-2,0'];

const emptyBoard = (): Record<string, SCard | null> => Object.fromEntries(allCoords(3).map((c) => [coordKey(c), null]));
const plain = (): Record<string, Terrain> => Object.fromEntries(allCoords(3).map((c) => [coordKey(c), 'plain' as Terrain]));

const score = (
  hand: string,
  opts: { hexes?: string[]; board?: Record<string, SCard | null>; terrain?: Record<string, Terrain>; mutations?: Mutation[]; lastHand?: boolean; evensNothing?: boolean } = {},
) => {
  const cs = cards(hand);
  const hexes = opts.hexes ?? SPREAD;
  return scoreHand({
    board: opts.board ?? emptyBoard(),
    terrain: opts.terrain ?? plain(),
    placed: cs.map((c, i) => ({ card: c, hex: hexes[i]! })),
    mutations: opts.mutations ?? [],
    lastHand: opts.lastHand ?? false,
    evensNothing: opts.evensNothing ?? false,
  });
};

describe('hand types', () => {
  it.each([
    ['5a 6a 7a 8a 9a', 'straightFlush'],
    ['1b 2b 3b 4b 5b', 'straightFlush'],
    ['7a 7b 7c 7d 2a', 'fourOfAKind'],
    ['7a 7b 7c 2d 2a', 'fullHouse'],
    ['1a 3a 5a 7a 9a', 'flush'],
    ['1a 2b 3c 4d 5a', 'straight'],
    ['5a 6b 7c 8d 9a', 'straight'],
    ['4a 4b 4c 1d 6a', 'threeOfAKind'],
    ['4a 4b 6c 6d 1a', 'twoPair'],
    ['4a 4b 6c 7d 1a', 'pair'],
    ['1a 2b 4c 6d 8a', 'highCard'],
    ['7a 8b 9c 1d 2a', 'highCard'],
    ['9a', 'highCard'],
    ['3a 3b', 'pair'],
    ['3a 3b 3c 3d', 'fourOfAKind'],
  ])('%s is %s', (hand, type) => expect(handType(cards(hand))).toBe(type));

  it('a Twin counts as two cards of its number and suit', () => {
    expect(handType(cards('7a+t'))).toBe('pair');
    expect(handType(cards('7a+t 7b'))).toBe('threeOfAKind');
    expect(handType(cards('7a+t 7b+t'))).toBe('fourOfAKind');
    expect(handType(cards('7a+t 2b+t 2c'))).toBe('fullHouse');
    expect(handType(cards('1a+t 3a 5a 7a'))).toBe('flush');
  });
});

describe('score = (card values + hand bonus) × multiplier', () => {
  it.each([
    // values, bonus, base multiplier; no tiles touch
    ['1a 2b 4c 6d 8a', (21 + 0) * 1],
    ['4a 4b 6c 7d 1a', (22 + 10) * 2],
    ['4a 4b 6c 6d 1a', (21 + 20) * 2],
    ['4a 4b 4c 1d 6a', (19 + 30) * 3],
    ['1a 2b 3c 4d 5a', (15 + 30) * 4],
    ['1a 3a 5a 7a 9a', (25 + 35) * 4],
    ['7a 7b 7c 2d 2a', (25 + 40) * 4],
    ['7a 7b 7c 7d 2a', (30 + 60) * 7],
    ['5a 6a 7a 8a 9a', (35 + 100) * 8],
  ])('%s scores %i', (hand, expected) => {
    const b = score(hand);
    expect(b.score).toBe(expected);
    expect(b.connections).toBe(0);
    expect(b.lines).toBe(0);
  });

  it('every placed card adds its value; a Twin adds it once', () => {
    expect(score('7a+t').score).toBe((7 + 10) * 2);
    expect(score('7a+t 7b').score).toBe((14 + 30) * 3);
  });

  it('+1 multiplier per connection, counting older tiles but not old-to-old links', () => {
    expect(score('4a 4b', { hexes: ['0,0', '1,0'] }).score).toBe((8 + 10) * (2 + 1));
    const board = { ...emptyBoard(), '-1,0': card('9c'), '-2,0': card('9d') };
    // new 4s at 0,0 and 1,0: links new-new (1) + 0,0 to -1,0 (1); -1,0 to -2,0 is old
    const b = score('4a 4b', { hexes: ['0,0', '1,0'], board });
    expect(b.connections).toBe(2);
    // and 4 tiles in a row along an axis: one line
    expect(b.lines).toBe(1);
    expect(b.score).toBe((8 + 10) * (2 + 2 + 2));
  });

  it('+2 multiplier per straight line of 3 or more', () => {
    const b = score('2a 5b 8c', { hexes: ['-1,0', '0,0', '1,0'] });
    expect(b.connections).toBe(2);
    expect(b.lines).toBe(1);
    expect(b.score).toBe(15 * (1 + 2 + 2));
  });

  it('a bent row of 3 is not a line', () => {
    const b = score('2a 5b 8c', { hexes: ['-1,0', '0,0', '0,1'] });
    expect(b.lines).toBe(0);
  });

  it('a line made only of older tiles does not count', () => {
    const board = { ...emptyBoard(), '-1,-1': card('1a'), '0,-1': card('1b'), '1,-1': card('1c') };
    expect(score('9d', { hexes: ['3,-3'], board }).lines).toBe(0);
  });
});

describe('the home (owner, 2026-11-23)', () => {
  it('counts as a touching tile: connections, lines, Lone cap; never a value or Deep network', () => {
    const home = '-2,2';
    const one = scoreHand({ board: emptyBoard(), terrain: plain(), placed: [{ card: card('5a'), hex: '-1,1' }], mutations: ['loneCap', 'deepNetwork'], lastHand: false, evensNothing: false, home });
    expect(one.connections).toBe(1);
    expect(one.values).toEqual([5]);
    expect(one.mult).toBe(1 + 1);
    // home, -1,1, 0,0 in a row along the axis: a line
    const row = scoreHand({ board: emptyBoard(), terrain: plain(), placed: [{ card: card('5a'), hex: '-1,1' }, { card: card('6b'), hex: '0,0' }], mutations: [], lastHand: false, evensNothing: false, home });
    expect(row.lines).toBe(1);
    expect(row.connections).toBe(2);
  });
});

describe('terrain', () => {
  it('damp doubles the card, rich soil adds 3', () => {
    const terrain = { ...plain(), '0,0': 'damp' as Terrain, '2,-2': 'rich' as Terrain };
    expect(score('6a 2b', { terrain }).values).toEqual([12, 5]);
  });
});

describe('mutations', () => {
  const all = (m: Mutation, hand: string, opts: Parameters<typeof score>[1] = {}) => score(hand, { ...opts, mutations: [m] });

  it('Odd bloom: odd numbers count double', () => expect(all('oddBloom', '3a 4b').values).toEqual([6, 4]));
  it('Even root: +2 multiplier per even card', () => expect(all('evenRoot', '2a 4b 5c').mult).toBe(1 + 4));
  it('Deep network: +1 multiplier per tile already on the board', () => {
    const board = { ...emptyBoard(), '3,-3': card('1a'), '-3,3': card('1b') };
    expect(all('deepNetwork', '5a', { board, hexes: ['0,0'] }).mult).toBe(1 + 2);
  });
  it('Lone cap: a card touching no tile scores ×3', () => {
    expect(all('loneCap', '5a 6b', { hexes: ['0,0', '1,0'] }).values).toEqual([5, 6]);
    expect(all('loneCap', '5a 6b', { hexes: ['0,0', '2,0'] }).values).toEqual([15, 18]);
  });
  it('Spore burst: a played 9 gives +1 to each touching played card', () => {
    expect(all('sporeBurst', '9a 4b 5c', { hexes: ['0,0', '1,0', '-1,0'] }).values).toEqual([9, 5, 6]);
    expect(all('sporeBurst', '9a 9b', { hexes: ['0,0', '1,0'] }).values).toEqual([10, 10]);
  });
  it('Mycorrhiza: ×2 when a played tile ends in a group of 5 or more', () => {
    const hexes = ['-2,0', '-1,0', '0,0', '1,0'];
    const four = all('mycorrhiza', '1a 3b 5c 7d', { hexes });
    expect(four.factor).toBe(1);
    const board = { ...emptyBoard(), '2,0': card('2a') };
    const five = all('mycorrhiza', '1a 3b 5c 7d', { hexes, board });
    expect(five.factor).toBe(2);
    expect(five.score).toBe(Math.floor(five.chips * five.mult * 2));
  });
  it('Fruiting: the last hand scores ×2', () => {
    expect(all('fruiting', '5a').factor).toBe(1);
    expect(all('fruiting', '5a', { lastHand: true }).factor).toBe(2);
  });
  it('card value order: number, Odd bloom, rich, Glowing, damp, Lone cap', () => {
    const terrain = { ...plain(), '0,0': 'rich' as Terrain };
    const b = score('3a+g', { terrain, mutations: ['oddBloom', 'loneCap'] });
    // 3 → 6 (odd bloom) → 9 (rich) → 14 (glowing) → ×3 lone
    expect(b.values).toEqual([42]);
    const damp = { ...plain(), '0,0': 'damp' as Terrain };
    expect(score('3a+g', { terrain: damp, mutations: ['oddBloom'] }).values).toEqual([22]);
  });
  it('a Decay bonus adds to the card', () => {
    const c = { ...card('1a'), bonus: 2 };
    const b = scoreHand({ board: emptyBoard(), terrain: plain(), placed: [{ card: c, hex: '0,0' }], mutations: [], lastHand: false, evensNothing: false });
    expect(b.values).toEqual([3]);
  });
  it('all mutations at once stay whole numbers', () => {
    const board = { ...emptyBoard(), '2,0': card('9a'), '3,0': card('9b') };
    const b = score('9a+t 9b+g 9c 9d 1a', {
      hexes: ['-2,0', '-1,0', '0,0', '1,0', '-3,3'],
      board,
      lastHand: true,
      mutations: ['mycorrhiza', 'oddBloom', 'evenRoot', 'sporeBurst', 'deepNetwork', 'loneCap', 'fruiting', 'decay'],
    });
    expect(Number.isSafeInteger(b.score)).toBe(true);
    expect(b.score).toBeGreaterThan(5_000);
  });
});

describe('boss: evens score nothing', () => {
  it('even cards have value 0 but still make the hand', () => {
    const b = score('4a 4b 5c', { evensNothing: true });
    expect(b.values).toEqual([0, 0, 5]);
    expect(b.type).toBe('pair');
    expect(b.score).toBe((5 + 10) * 2);
  });
});
