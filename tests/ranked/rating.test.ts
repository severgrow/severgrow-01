import { describe, expect, it } from 'vitest';
import { RANKED, afterMatch, chanceToWin, newcomer, pickOpponent, rankAt, searchReach, type Rated } from '../../src/ranked/rating.js';

const settled = (rating: number): Rated => ({ rating, games: 50, rank: rankAt(rating) });

/** Small repeatable dice, so the season below is the same every run. */
const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe('the chance to win', () => {
  it('is even between equals, mirrored between two players, and never certain', () => {
    expect(chanceToWin(1000, 1000)).toBe(0.5);
    for (const [a, b] of [[1000, 1137], [900, 1500], [600, 3000]] as const) {
      expect(chanceToWin(a, b) + chanceToWin(b, a)).toBeCloseTo(1, 12);
      expect(chanceToWin(b, a)).toBeGreaterThan(0.5);
      expect(chanceToWin(b, a)).toBeLessThan(1);
    }
  });
  it('only rises with the lead', () => {
    let last = 0;
    for (let lead = -900; lead <= 900; lead += 10) {
      const p = chanceToWin(1000 + lead, 1000);
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
    }
  });
});

describe('after a match', () => {
  it('a win lifts, a loss lowers, and beating someone stronger is worth more', () => {
    const me = settled(1100);
    expect(afterMatch(me, 1100, 'win').rating).toBe(1112);
    expect(afterMatch(me, 1100, 'loss').rating).toBe(1088);
    expect(afterMatch(me, 1100, 'draw').rating).toBe(1100);
    expect(afterMatch(me, 1400, 'win').rating).toBeGreaterThan(afterMatch(me, 900, 'win').rating);
  });
  it('makes no points out of nothing between two settled players', () => {
    for (const [a, b] of [[1100, 1100], [1000, 1310]] as const) {
      const up = afterMatch(settled(a), b, 'win').rating - a;
      const down = b - afterMatch(settled(b), a, 'loss').rating;
      expect(Math.abs(up - down)).toBeLessThanOrEqual(1);
    }
  });
  it('shows no rank before the fifth match, then always one', () => {
    let me = newcomer();
    for (let i = 1; i < RANKED.placement; i++) { me = afterMatch(me, 1000, 'win'); expect(me.rank).toBeNull(); }
    me = afterMatch(me, 1000, 'win');
    expect(me.rank).toBe(rankAt(me.rating));
  });
  it('never takes a new rank back after one loss', () => {
    const me: Rated = { rating: 1051, games: 50, rank: 4 };
    const lost = afterMatch(me, 1051, 'loss');
    expect(lost.rating).toBeLessThan(1050);
    expect(lost.rank).toBe(4);
    let down = lost;
    while (down.rating >= 1010) down = afterMatch(down, 1000, 'loss');
    expect(down.rank).toBe(3);
  });
  it('never falls through the floor', () => {
    let me = newcomer();
    for (let i = 0; i < 200; i++) me = afterMatch(me, 700, 'loss');
    expect(me.rating).toBe(RANKED.floor);
    expect(me.rank).toBe(1);
  });
});

describe('who meets whom', () => {
  it('reaches further the longer you wait, and in the end reaches everyone', () => {
    expect([0, 6_000, 15_000, 30_000].map(searchReach)).toEqual([100, 200, 400, Infinity]);
  });
  it('takes the nearest player, never yourself, and nobody out of reach', () => {
    const me = { id: 'me', rating: 1000, waitedMs: 0 };
    const at = (id: string, rating: number, waitedMs = 0) => ({ id, rating, waitedMs });
    expect(pickOpponent(me, [me])).toBeNull();
    expect(pickOpponent(me, [at('far', 1400)])).toBeNull();
    expect(pickOpponent(me, [at('b', 1080), at('a', 960)])?.id).toBe('a');
    expect(pickOpponent(me, [at('far', 1400, 30_000)])?.id).toBe('far');
    expect(pickOpponent(me, [at('new', 1050), at('old', 950, 3_000)])?.id).toBe('old');
  });
});

describe('a season of players', () => {
  // 200 players whose true strengths differ, matched by the rules above; who wins follows the true strength.
  it('puts players in the right order: most are within one rank of the truth after 30 matches', () => {
    const roll = dice(7);
    const truth = Array.from({ length: 200 }, () => 1000 + 180 * (roll() + roll() + roll() + roll() - 2) * 1.7);
    let table = truth.map(newcomer);
    for (let round = 0; round < 30; round++) {
      const order = table.map((t, i) => ({ i, at: t.rating + 120 * (roll() - 0.5) })).sort((a, b) => a.at - b.at).map((x) => x.i);
      const next = [...table];
      for (let k = 0; k + 1 < order.length; k += 2) {
        const [a, b] = [order[k]!, order[k + 1]!];
        const won = roll() < chanceToWin(truth[a]!, truth[b]!);
        next[a] = afterMatch(table[a]!, table[b]!.rating, won ? 'win' : 'loss');
        next[b] = afterMatch(table[b]!, table[a]!.rating, won ? 'loss' : 'win');
      }
      table = next;
    }
    const off = table.map((t, i) => Math.abs(t.rank! - rankAt(truth[i]!)));
    const near = off.filter((d) => d <= 1).length / off.length;
    if (process.env.RANK_REPORT) process.stderr.write(`within one rank ${near}, exact ${off.filter((d) => d === 0).length / off.length}\n`);
    expect(near).toBeGreaterThan(0.8);
  });
});
