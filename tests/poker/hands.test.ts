// Poker duel (docs/game/POKER.md): hand ranking with numbers 1-9 and 4 suits.
import { describe, expect, it } from 'vitest';
import { bestHand, compareHands, fullDeck } from '../../src/poker/index.js';
import type { PCard } from '../../src/poker/index.js';

/** "7a" = rank 7, suit a (a-d = 0-3). */
const c = (s: string): PCard => ({ rank: Number(s[0]), suit: 'abcd'.indexOf(s[1]!) });
const cs = (s: string): PCard[] => s.split(' ').map(c);
const best = (s: string) => bestHand(cs(s));

describe('poker deck', () => {
  it('has 36 distinct cards, 1-9 in 4 suits', () => {
    const d = fullDeck();
    expect(d).toHaveLength(36);
    expect(new Set(d.map((x) => `${x.rank}${x.suit}`)).size).toBe(36);
    for (let r = 1; r <= 9; r++) expect(d.filter((x) => x.rank === r)).toHaveLength(4);
  });
});

describe('hand categories (best 5 of 7)', () => {
  it.each([
    ['5a 6a 7a 8a 9a 1b 2c', 'straightFlush'],
    ['1a 2a 3a 4a 5a 9b 9c', 'straightFlush'],
    ['7a 7b 7c 7d 2a 3b 9c', 'fourOfAKind'],
    ['7a 7b 7c 2d 2a 3b 9c', 'fullHouse'],
    ['1a 3a 5a 7a 9a 2b 2c', 'flush'],
    ['1a 2b 3c 4d 5a 9b 9c', 'straight'],
    ['5a 6b 7c 8d 9a 1b 1c', 'straight'],
    ['4a 4b 4c 1d 6a 8b 9c', 'threeOfAKind'],
    ['4a 4b 6c 6d 1a 8b 9c', 'twoPair'],
    ['4a 4b 6c 7d 1a 8b 9c', 'pair'],
    ['1a 2b 4c 6d 7a 8b 9c', 'highCard'],
  ])('%s is %s', (hand, cat) => expect(best(hand).category).toBe(cat));

  it('no wrapping straight: 7-8-9-1-2 is not a straight', () => {
    expect(best('7a 8b 9c 1d 2a 4b 5c').category).toBe('highCard');
  });

  it('a straight needs five numbers in a row (6-7-8-9 + 1 is not)', () => {
    expect(best('6a 7b 8c 9d 1a 3b 3c').category).toBe('pair');
  });

  it('three pairs: the best two pairs count, plus the best kicker', () => {
    const h = best('2a 2b 5c 5d 8a 8b 9c');
    expect(h.category).toBe('twoPair');
    expect(h.scoring.map((x) => x.rank).sort()).toEqual([5, 5, 8, 8]);
    expect(h.cards.map((x) => x.rank).sort()).toEqual([5, 5, 8, 8, 9]);
  });

  it('two threes make a full house with the higher three', () => {
    const h = best('3a 3b 3c 6a 6b 6c 9d');
    expect(h.category).toBe('fullHouse');
    expect(h.cards.filter((x) => x.rank === 6)).toHaveLength(3);
  });
});

describe('scoring cards (what a win claims)', () => {
  it.each([
    ['1a 2b 4c 6d 7a 8b 9c', [9]],
    ['4a 4b 6c 7d 1a 8b 9c', [4, 4]],
    ['4a 4b 6c 6d 1a 8b 9c', [4, 4, 6, 6]],
    ['4a 4b 4c 1d 6a 8b 9c', [4, 4, 4]],
    ['1a 2b 3c 4d 5a 9b 9c', [1, 2, 3, 4, 5]],
    ['1a 3a 5a 7a 9a 2b 2c', [1, 3, 5, 7, 9]],
    ['7a 7b 7c 2d 2a 3b 9c', [2, 2, 7, 7, 7]],
    ['7a 7b 7c 7d 2a 3b 9c', [7, 7, 7, 7]],
    ['5a 6a 7a 8a 9a 1b 2c', [5, 6, 7, 8, 9]],
  ])('%s scores %j', (hand, ranks) => {
    expect(best(hand).scoring.map((x) => x.rank).sort((a, b) => a - b)).toEqual(ranks);
  });
});

describe('comparing hands', () => {
  const cmp = (a: string, b: string) => Math.sign(compareHands(best(a), best(b)));
  it('higher category wins', () => expect(cmp('4a 4b 6c 7d 1a 8b 9c', '1a 2b 4c 6d 7a 8b 9c')).toBe(1));
  it('the category order is the doc order', () => {
    const order = [
      '1a 2b 4c 6d 7a 8b 9c',
      '4a 4b 6c 7d 1a 8b 9c',
      '4a 4b 6c 6d 1a 8b 9c',
      '4a 4b 4c 1d 6a 8b 9c',
      '1a 2b 3c 4d 5a 9b 9c',
      '1a 3a 5a 7a 9a 2b 2c',
      '7a 7b 7c 2d 2a 3b 9c',
      '7a 7b 7c 7d 2a 3b 9c',
      '5a 6a 7a 8a 9a 1b 2c',
    ];
    for (let i = 1; i < order.length; i++) expect(cmp(order[i]!, order[i - 1]!)).toBe(1);
  });
  it('a higher pair beats a lower pair', () => expect(cmp('8a 8b 1c 2d 4a', '7a 7b 9c 6d 4b')).toBe(1));
  it('same pair: the kicker decides', () => expect(cmp('8a 8b 9c 2d 4a', '8c 8d 6c 5d 4b')).toBe(1));
  it('higher straight wins', () => expect(cmp('5a 6b 7c 8d 9a', '4a 5b 6c 7d 8a')).toBe(1));
  it('full house: the three decides first', () => expect(cmp('3a 3b 3c 2a 2b', '2c 2d 2a 9a 9b')).toBe(1));
  it('exactly equal hands tie (suits never break ties)', () => expect(cmp('5a 6b 7c 8d 9a', '5b 6c 7d 8a 9b')).toBe(0));
  it('a shared board plays for both: a tie', () => {
    const board = '5a 6b 7c 8d 9a';
    expect(cmp(`${board} 1b 2c`, `${board} 1c 2d`)).toBe(0);
  });
});
