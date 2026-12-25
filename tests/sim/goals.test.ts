// The board goals tried in src/sim/goals.ts: their rules, before any bot plays them.
import { describe, expect, it } from 'vitest';
import { coordKey, hexDistance, neighbors, newMatch, parseKey } from '../../src/engine/index.js';
import type { Player, State, Tile } from '../../src/engine/index.js';
import { MODES, RING, afterTurn, openMatch, playGoalMatch } from '../../src/sim/goals.js';

const at = (land: Record<string, Player>): Record<string, Tile | null> => Object.fromEntries(Object.entries(land).map(([k, owner]) => [k, { owner, strength: 5 }]));

describe('holding the middle', () => {
  const m = MODES.hold3!;
  it('counts the ends of your own turns, in a row, and the third wins', () => {
    const mine = at({ '0,0': 0 });
    let c = afterTurn(m, mine, [0, 0], 0);
    expect(c).toEqual({ held: [1, 0], winner: null });
    c = afterTurn(m, mine, c.held, 1); // their turn ends and I still have it
    expect(c).toEqual({ held: [1, 0], winner: null });
    c = afterTurn(m, mine, afterTurn(m, mine, c.held, 0).held, 1);
    expect(c.held).toEqual([2, 0]);
    expect(afterTurn(m, mine, c.held, 0).winner).toBe(0);
  });
  it('losing it, or an empty middle, starts the count again', () => {
    expect(afterTurn(m, at({ '0,0': 1 }), [2, 0], 1)).toEqual({ held: [0, 1], winner: null });
    expect(afterTurn(m, at({}), [2, 0], 1)).toEqual({ held: [0, 0], winner: null });
  });
});

describe('a middle that sleeps, and a count that adds up', () => {
  it('counts nothing until it wakes', () => {
    const m = MODES.wake8hold2!, mine = at({ '0,0': 0 });
    expect(afterTurn(m, mine, [0, 0], 0, 8)).toEqual({ held: [0, 0], winner: null });
    expect(afterTurn(m, mine, [0, 0], 0, 9)).toEqual({ held: [1, 0], winner: null });
    const all = at(Object.fromEntries(RING.map((k) => [k, 1])) as Record<string, Player>);
    expect(afterTurn(MODES.wake8surround6!, all, [0, 0], 1, 8).winner).toBe(null);
    expect(afterTurn(MODES.wake8surround6!, all, [0, 0], 1, 10).winner).toBe(1);
  });
  it('keeps both counts when the middle changes hands', () => {
    const m = MODES.add5!;
    expect(afterTurn(m, at({ '0,0': 1 }), [4, 2], 1)).toEqual({ held: [4, 3], winner: null });
    expect(afterTurn(m, at({ '0,0': 0 }), [4, 3], 0).winner).toBe(0);
  });
});

describe('surrounding the middle', () => {
  it('all six sides, at the end of your own turn', () => {
    const m = MODES.surround6!;
    const all = at(Object.fromEntries(RING.map((k) => [k, 1])) as Record<string, Player>);
    expect(RING).toHaveLength(6);
    expect(afterTurn(m, all, [0, 0], 1).winner).toBe(1);
    expect(afterTurn(m, { ...all, [RING[0]!]: { owner: 0, strength: 1 } }, [0, 0], 1).winner).toBe(null);
  });
  it('the middle is a rock nobody can take, with six open sides; the rest of the map is the deal\'s own', () => {
    const s = openMatch(MODES.surround6!, 5), plain = newMatch(5);
    expect(s.terrain['0,0']).toBe('rock');
    for (const k of RING) expect(s.terrain[k]).toBe('normal');
    expect(s.hands).toEqual(plain.hands);
  });
});

describe('the edge', () => {
  it('gold only on the rim, stone in the middle, the same for both sides, no two deals forced alike', () => {
    const maps = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const s: State = openMatch(MODES.edge!, seed);
      const gold = Object.keys(s.terrain).filter((k) => s.terrain[k] === 'rich');
      expect(gold).toHaveLength(8);
      for (const k of gold) { const c = parseKey(k); expect(Math.max(Math.abs(c.q), Math.abs(c.r), Math.abs(c.q + c.r))).toBe(3); }
      expect(s.terrain['0,0']).toBe('rock');
      for (const [k, t] of Object.entries(s.terrain)) { const c = parseKey(k); expect(s.terrain[coordKey({ q: -c.q || 0, r: -c.r || 0 })]).toBe(t); }
      // both homes can still reach each other over open ground
      const homes = Object.keys(s.board).filter((k) => s.board[k]?.root), seen = new Set([homes[0]!]), q = [homes[0]!];
      while (q.length) for (const n of neighbors(parseKey(q.pop()!), 3)) { const k = coordKey(n); if (!seen.has(k) && s.terrain[k] !== 'rock') { seen.add(k); q.push(k); } }
      expect(seen.has(homes[1]!)).toBe(true);
      maps.add(gold.sort().join(' '));
    }
    expect(maps.size).toBeGreaterThan(5);
  });
});

describe('the wings', () => {
  it('two gold corners, mirrored, and neither home is nearer to the gold than the other', () => {
    const s = openMatch(MODES.wings!, 4), homes = Object.keys(s.board).filter((k) => s.board[k]?.root).map(parseKey);
    const gold = Object.keys(s.terrain).filter((k) => s.terrain[k] === 'rich').map(parseKey);
    expect(gold).toHaveLength(6);
    const sum = homes.map((h) => gold.reduce((n, c) => n + hexDistance(c, h), 0));
    expect(sum[0]).toBe(sum[1]);
  });
});

describe('a match', () => {
  it('is the same every time, and ends by the goal, a surround or the score', () => {
    for (const name of ['hold3', 'edge']) {
      const a = playGoalMatch(name, 3), b = playGoalMatch(name, 3);
      expect(a).toEqual(b);
      expect(['goal', 'strangle', 'double_strangle', 'deck_exhaustion', 'turn_limit']).toContain(a.end);
    }
  }, 120_000);
});
