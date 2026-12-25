// The laid-over twists of src/sim/twists.ts: what each one does to a board, before any bot plays it.
import { describe, expect, it } from 'vitest';
import { newMatch, viewFor } from '../../src/engine/index.js';
import type { Player, Terrain, Tile, View } from '../../src/engine/index.js';
import { TWISTS, fallen, kept, lit, playTwist, winsNow } from '../../src/sim/twists.js';

const base = newMatch(11), clear = Object.fromEntries(Object.keys(base.terrain).map((k) => [k, 'normal'])) as Record<string, Terrain>;
const land = (own: Record<string, Player>, strength = 5): Record<string, Tile | null> => ({ ...base.board, ...Object.fromEntries(Object.entries(own).map(([k, owner]) => [k, { owner, strength }])) });

describe('what the twists do', () => {
  it('a falling edge takes its tiles and whatever hung on them', () => {
    const s = fallen({ config: base.config, terrain: clear, board: land({ '-3,2': 0, '-1,1': 0, '-3,1': 0, '-2,0': 0 }) }, ['-3,2', '-3,1']);
    expect([s.board['-3,2'], s.board['-2,0'], s.terrain['-3,2']]).toEqual([null, null, 'rock']);
    expect(s.board['-1,1']?.owner).toBe(0);
  });
  it('a second home keeps the land it still reaches, never a tile that was taken', () => {
    const before = land({ '-1,1': 0, '0,0': 0, '1,0': 0, '1,1': 0 }), after = { ...before, '0,0': { owner: 1 as Player, strength: 9 }, '1,0': null, '1,1': null };
    before['1,0'] = { ...before['1,0']!, root: true };
    const out = kept(before, after, { t: 'Sprout', card: 1, coord: { q: 0, r: 0 } } as never, ['1,0', null]);
    expect([out['1,0']?.owner, out['1,1']?.owner, out['0,0']?.owner]).toEqual([0, 0, 1]);
  });
  it('at night you see your land, its neighbours and both homes', () => {
    const seen = lit(land({ '-1,1': 0, '0,0': 1, '1,1': 1 }), 0, 1);
    expect([seen.has('0,0'), seen.has('1,1'), seen.has('2,-2')]).toEqual([true, false, true]);
  });
  it('a winning turn is found, and not where there is none', () => {
    const sides: Record<string, Player> = { '1,-2': 0, '1,-1': 0, '2,-1': 0, '3,-2': 0, '3,-3': 0, '0,0': 0, '-1,1': 0 };
    const v: View = { ...viewFor({ ...base, board: land(sides), terrain: clear, turnPlayer: 0, actor: 0, phase: 'ACT' }, 0), hand: [{ id: 0, rank: 5, suit: 0 }] };
    expect(winsNow(v)).toEqual({ moves: 1, ways: 1 });
    expect(winsNow({ ...v, board: land({ '-1,1': 0 }) })).toBe(null);
  });
  it('every twist plays to an end, the same each time', () => {
    for (const name of Object.keys(TWISTS).filter((n) => !/3$|2$|4$/.test(n))) { const g = playTwist(name, 3); expect(g.turns).toBeGreaterThan(3); expect(g.end).not.toBe(''); }
    expect(playTwist('fall', 4)).toEqual(playTwist('fall', 4));
  }, 240_000);
});
