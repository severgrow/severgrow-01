// Poker duel (docs/game/POKER.md, Setup): the numbered board and the start tiles.
import { describe, expect, it } from 'vitest';
import { allCoords, coordKey, hexDistance, isAdjacent, mirror, parseKey } from '../../src/engine/board.js';
import { newDuel } from '../../src/poker/index.js';

const keys = allCoords(3).map(coordKey);
const mkey = (k: string) => coordKey(mirror(parseKey(k)));

describe('poker board', () => {
  it.each([1, 2, 3, 42, 99991])('seed %i: 37 hexes, numbers 1-9, mirrored through the centre', (seed) => {
    const { board } = newDuel(seed);
    expect(Object.keys(board).sort()).toEqual([...keys].sort());
    for (const k of keys) {
      const h = board[k]!;
      expect(h.n).toBeGreaterThanOrEqual(1);
      expect(h.n).toBeLessThanOrEqual(9);
      expect(board[mkey(k)]!.n).toBe(h.n);
    }
  });

  it.each([1, 7, 1234])('seed %i: every number 4 times, the centre number a 5th time', (seed) => {
    const { board } = newDuel(seed);
    const count = (n: number) => keys.filter((k) => board[k]!.n === n).length;
    const centre = board['0,0']!.n;
    for (let n = 1; n <= 9; n++) expect(count(n)).toBe(n === centre ? 5 : 4);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('seed %i: each side starts with a corner and a rim neighbour, opposite the other', (seed) => {
    const { board } = newDuel(seed);
    const mine = keys.filter((k) => board[k]!.owner === 0);
    const theirs = keys.filter((k) => board[k]!.owner === 1);
    expect(mine).toHaveLength(2);
    expect(theirs.sort()).toEqual(mine.map(mkey).sort());
    const [a, b] = mine.map(parseKey) as [ReturnType<typeof parseKey>, ReturnType<typeof parseKey>];
    expect(isAdjacent(a, b)).toBe(true);
    const O = { q: 0, r: 0 };
    expect(hexDistance(a, O)).toBe(3);
    expect(hexDistance(b, O)).toBe(3);
    const isCorner = (c: { q: number; r: number }) => [c.q, c.r, -c.q - c.r].filter((x) => x === 0).length === 1 && [Math.abs(c.q), Math.abs(c.r), Math.abs(c.q + c.r)].filter((x) => x === 3).length === 2;
    expect(isCorner(a) || isCorner(b)).toBe(true);
    // the rest of the board starts empty
    expect(keys.filter((k) => board[k]!.owner === null)).toHaveLength(33);
  });

  it('the same seed gives the same board; seeds differ', () => {
    expect(newDuel(5).board).toEqual(newDuel(5).board);
    const layouts = new Set([1, 2, 3, 4, 5, 6].map((s) => JSON.stringify(newDuel(s).board)));
    expect(layouts.size).toBeGreaterThan(1);
  });

  it('start corners vary with the seed', () => {
    const starts = new Set<string>();
    for (let s = 1; s <= 200; s++) {
      const b = newDuel(s).board;
      starts.add(keys.filter((k) => b[k]!.owner === 0).sort().join('|'));
    }
    expect(starts.size).toBe(12);
  });
});
