// The Face Down opponent (src/bots/facedown.ts): it cannot look, it learns, it hides, and it always has a legal move.
import { describe, expect, it } from 'vitest';
import { coordKey, legalActions } from '../../src/engine/index.js';
import type { Card, Terrain, Tile } from '../../src/engine/index.js';
import { KIND, applyFace, openFaceDown, viewFace } from '../../src/facedown/index.js';
import type { FaceNote, FaceState } from '../../src/facedown/index.js';
import { chanceToBeat, chooseFace, guess, habitOf, honesty } from '../../src/bots/facedown.js';
import { playFace } from '../../src/sim/facedown.js';

const base = openFaceDown(11), card = (id: number, rank: number, suit = 0): Card => ({ id, rank, suit }) as Card;
const facing = (hidden: number, seen: FaceNote['seen'] = [[], []]): FaceState => ({
  ...base, terrain: Object.fromEntries(Object.keys(base.terrain).map((k) => [k, 'normal'])) as Record<string, Terrain>, turnPlayer: 0, actor: 0, phase: 'ACT', faceDown: { seen },
  hands: [[card(1, 6), card(2, 8, 1), card(3, 2, 2)], base.hands[1]],
  board: { ...base.board, '-1,1': { owner: 0, strength: 5, down: KIND.grow } as Tile, '0,0': { owner: 1, strength: hidden, down: KIND.growFront } as Tile, '1,-1': { owner: 1, strength: 4, down: KIND.grow } as Tile },
});
const low = Array.from({ length: 6 }, () => [KIND.growFront, 2] as const), high = Array.from({ length: 6 }, () => [KIND.growFront, 9] as const);

describe('the face-down opponent', () => {
  it('plays the same whatever the hidden number is', () => {
    for (let seed = 0; seed < 12; seed++) expect(chooseFace(viewFace(facing(1), 0), seed)).toEqual(chooseFace(viewFace(facing(9), 0), seed));
  });
  it('its guess is a set of chances that adds up to one', () => {
    for (const k of [1, 2, 3, 4, 5] as const) expect(guess(viewFace(facing(3), 0), k).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
  it('a player whose front tiles keep turning out low is believed less', () => {
    const beat = (seen: FaceNote['seen']) => chanceToBeat(viewFace(facing(5, seen), 0), '0,0', 6);
    expect(beat([[], low])).toBeGreaterThan(beat([[], []]));
    expect(beat([[], high])).toBeLessThan(beat([[], []]));
    expect(habitOf(KIND.growFront, low)[0]).toBeGreaterThan(habitOf(KIND.growFront, [])[0]);
  });
  it('a tile lying face up is no guess', () => {
    const s = facing(5);
    s.board['0,0'] = { owner: 1, strength: 6 };
    const v = viewFace(s, 0);
    expect([chanceToBeat(v, '0,0', 6), chanceToBeat(v, '0,0', 8)]).toEqual([0, 1]);
  });
  it('the more it is attacked, the more often its front tiles are really high', () => {
    const v = (n: number) => ({ ...viewFace(facing(5, [low.concat(low).slice(0, n), []]), 0), turnNumber: 10 });
    expect(honesty(v(6))).toBeGreaterThan(honesty(v(0)));
    expect([honesty(v(0)) > 0, honesty(v(12)) < 1]).toEqual([true, true]);
  });
  it('near the enemy it lays both high and low cards', () => {
    const s = facing(5), laid = new Set<number>();
    s.board['0,0'] = null; s.board['1,-1'] = { owner: 1, strength: 9, down: KIND.grow } as Tile;
    for (let seed = 0; seed < 40; seed++) {
      const a = chooseFace(viewFace(s, 0), seed, { replies: 0 });
      if (a.t === 'Sprout' && !s.board[coordKey(a.coord)]) laid.add(applyFace(s, a).board[coordKey(a.coord)]!.strength);
    }
    expect([...laid].sort()).toEqual([2, 8]);
  });
  it('whole matches end, the same way each time', () => {
    const quick = { replies: 1 };
    expect(playFace(3, [quick, quick])).toEqual(playFace(3, [quick, quick]));
  }, 60_000);
  it('only ever plays a move the rules list, also when it holds two of the same card', () => {
    for (const seed of [41, 42]) {
      let s = openFaceDown(seed);
      for (let n = 0; n < 300 && s.phase !== 'GAME_OVER'; n++) {
        const v = viewFace(s, s.actor), a = chooseFace(v, seed * 1000 + n, { replies: 0 });
        expect(legalActions(v).some((x) => JSON.stringify(x) === JSON.stringify(a)), JSON.stringify(a)).toBe(true);
        s = applyFace(s, a);
      }
    }
  }, 60_000);
});
