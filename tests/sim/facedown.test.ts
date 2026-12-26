// FACE DOWN: the rule itself (src/sim/facedown.ts), before any bot is trusted with it.
import { describe, expect, it } from 'vitest';
import { newMatch, viewFor } from '../../src/engine/index.js';
import type { Card, Player, State, Terrain, Tile } from '../../src/engine/index.js';
import { NO_HABITS, belief, learn, masked, play, playMatch } from '../../src/sim/facedown.js';

const base = newMatch(11), clear = Object.fromEntries(Object.keys(base.terrain).map((k) => [k, 'normal'])) as Record<string, Terrain>;
const card = (id: number, rank: number, suit = 0): Card => ({ id, rank, suit }) as Card;
const at = (tiles: Record<string, [Player, number]>, hand: Card[]): State => ({
  ...base, history: [], terrain: clear, turnPlayer: 0, actor: 0, phase: 'ACT', hands: [hand, base.hands[1]],
  board: { ...base.board, ...Object.fromEntries(Object.entries(tiles).map(([k, [owner, strength]]) => [k, { owner, strength } as Tile])) },
});

describe('face down', () => {
  it('a tile laid on empty land lies face down: the other player sees the land, not the number', () => {
    const out = play(at({}, [card(1, 7), card(2, 2)]), new Set(), { t: 'Sprout', card: 1, coord: { q: -1, r: 1 } });
    expect([...out.down]).toEqual(['-1,1']);
    expect(masked(viewFor(out.state, 1), out.down).board['-1,1']).toMatchObject({ owner: 0, strength: 0 });
    expect(masked(viewFor(out.state, 0), out.down).board['-1,1']!.strength).toBe(7);
  });
  const facing = () => at({ '-1,1': [0, 5], '0,0': [1, 6], '1,-1': [1, 4] }, [card(1, 6), card(2, 8), card(3, 2)]);
  it('a card that is not higher is lost, uses the Grow, and turns the tile up', () => {
    const out = play(facing(), new Set(['0,0', '1,-1', '-1,1']), { t: 'Sprout', card: 1, coord: { q: 0, r: 0 } });
    expect(out.state.board['0,0']).toEqual({ owner: 1, strength: 6 });
    expect(out.fights).toEqual([{ key: '0,0', card: 1, rank: 6, stood: 6, won: false }]);
    expect([out.down.has('0,0'), out.state.sproutsThisTurn, out.state.hands[0].length, out.state.discard.at(-1)!.id]).toEqual([false, 1, 2, 1]);
  });
  it('a higher card takes the tile and lies face up', () => {
    const out = play(facing(), new Set(['0,0', '-1,1']), { t: 'Sprout', card: 2, coord: { q: 0, r: 0 } });
    expect(out.state.board['0,0']).toEqual({ owner: 0, strength: 8 });
    expect(out.down.has('0,0')).toBe(false);
  });
  it('a face-up tile cannot be attacked with a card that is too low', () => {
    expect(() => play(facing(), new Set(), { t: 'Sprout', card: 1, coord: { q: 0, r: 0 } })).toThrow();
  });
  it('in a Bloom each card fights its own tile, and what no longer joins withers', () => {
    const s = at({ '-1,1': [0, 5], '0,0': [1, 6], '1,-1': [1, 5] }, [card(1, 4, 0), card(2, 4, 1), card(3, 4, 2)]);
    const out = play(s, new Set(['0,0']), { t: 'Bloom', cards: [1, 2, 3], hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 1, r: 1 }] });
    expect(out.state.board['0,0']!.owner).toBe(1);
    expect([out.state.board['1,0'], out.state.board['1,1']]).toEqual([null, null]);
  });
  it('strengthening lays the tile face down again', () => {
    const out = play(facing(), new Set(), { t: 'Sprout', card: 2, coord: { q: -1, r: 1 } });
    expect(out.down.has('-1,1')).toBe(true);
  });
  it('a bot never uses a number it cannot see', () => {
    const one = facing(), two = at({ '-1,1': [0, 5], '0,0': [1, 1], '1,-1': [1, 9] }, one.hands[0]), down = new Set(['0,0', '1,-1']);
    expect(masked(viewFor(one, 0), down)).toEqual(masked(viewFor(two, 0), down));
    const b = belief(masked(viewFor(one, 0), down), 1, NO_HABITS);
    expect(b.reduce((x, y) => x + y, 0)).toBeCloseTo(1);
  });
  it('habits are learned from what was laid', () => {
    const h = learn(Array.from({ length: 200 }, () => [1, 9] as const));
    expect(h[1]![9]!).toBeGreaterThan(5);
    expect(h[0]![9]!).toBeCloseTo(1);
  });
  it('a match ends, the same way each time', () => {
    const x = { front: 0.5, habits: NO_HABITS };
    expect(playMatch(3, [x, x])).toEqual(playMatch(3, [x, x]));
  }, 60_000);
});
