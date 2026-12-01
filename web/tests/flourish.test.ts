// 0.87 FLOURISH PASS (owner, 2026-12-01: "analyse the existing animations, like big cuts, blooms ...
// cheap, but very satisfying ... while being elegant, find 10 improvements"). The pure plans behind
// the ten additions; the page only plays what these return (web/src/logic/flourish.ts).
import { describe, expect, it } from 'vitest';
import { FLOURISH, bloomPeak, fuseSegments, recoilOffset, surgePlan } from '../src/logic/flourish.js';

describe('the fuse: the tear runs through the falling branch', () => {
  // a straight branch leaving the origin 0,0 along +q
  const tiles = [{ key: '1,0', at: 100 }, { key: '2,0', at: 180 }, { key: '3,0', at: 260 }];

  it('links every falling tile to the neighbour that fell before it, starting at the cut', () => {
    expect(fuseSegments('0,0', tiles).map((s) => [s.from, s.to])).toEqual([['0,0', '1,0'], ['1,0', '2,0'], ['2,0', '3,0']]);
  });

  it('each link lights just AHEAD of its tile, never before the cut starts', () => {
    const segs = fuseSegments('0,0', tiles);
    for (const [i, s] of segs.entries()) expect(s.at).toBe(Math.max(0, tiles[i]!.at - FLOURISH.fuseLeadMs));
    expect(fuseSegments('0,0', [{ key: '1,0', at: 10 }])[0]!.at).toBe(0);
  });

  it('a branch that forks is followed down both arms', () => {
    const fork = [{ key: '1,0', at: 100 }, { key: '2,0', at: 180 }, { key: '1,1', at: 180 }];
    expect(fuseSegments('0,0', fork).map((s) => [s.from, s.to])).toEqual([['0,0', '1,0'], ['1,0', '1,1'], ['1,0', '2,0']]);
  });

  it('a tile that touches nothing that fell earlier gets no link (no line across empty ground)', () => {
    expect(fuseSegments('0,0', [{ key: '1,0', at: 100 }, { key: '4,0', at: 300 }]).map((s) => s.to)).toEqual(['1,0']);
  });

  it('is the same for the same cut whatever order the tiles arrive in, and stays small', () => {
    expect(fuseSegments('0,0', [...tiles].reverse())).toEqual(fuseSegments('0,0', tiles));
    const long = Array.from({ length: 30 }, (_, i) => ({ key: `${i + 1},0`, at: 100 + i * 20 }));
    expect(fuseSegments('0,0', long).length).toBe(FLOURISH.fuseMaxSegments);
  });
});

describe('the Bloom crescendo: each tile lands a touch bigger than the last', () => {
  it('a single tile keeps the ordinary pop', () => {
    expect(bloomPeak(0, 1)).toBe(FLOURISH.bloomPeakFirst);
  });

  it('rises evenly from the ordinary pop to the finisher, and never past it', () => {
    for (const n of [3, 4, 5, 6]) {
      const peaks = Array.from({ length: n }, (_, i) => bloomPeak(i, n));
      expect(peaks[0]).toBe(FLOURISH.bloomPeakFirst);
      expect(peaks[n - 1]).toBe(FLOURISH.bloomPeakLast);
      for (let i = 1; i < n; i++) expect(peaks[i]!).toBeGreaterThan(peaks[i - 1]!);
    }
    expect(bloomPeak(9, 3)).toBe(FLOURISH.bloomPeakLast);
    expect(bloomPeak(-1, 3)).toBe(FLOURISH.bloomPeakFirst);
  });

  it('stays a pop, not a bounce: the finisher is at most 7% over size', () => {
    expect(FLOURISH.bloomPeakLast).toBeLessThanOrEqual(1.07);
  });
});

describe('the surge: my network answers a big cut with one wave', () => {
  const mine = ['0,0', '-1,0', '-2,0', '-3,0', '-2,1'];

  it('starts at the blade and reaches each tile a ring later', () => {
    const plan = surgePlan('0,0', mine);
    expect(plan[0]).toEqual({ key: '0,0', delay: 0 });
    const delay = (k: string) => plan.find((p) => p.key === k)!.delay;
    expect(delay('-1,0')).toBeLessThan(delay('-2,0'));
    expect(delay('-2,0')).toBeLessThan(delay('-3,0'));
    expect(delay('-2,1')).toBe(delay('-2,0')); // the same ring moves together
  });

  it('is over inside its cap however long the network is, and touches a bounded number of tiles', () => {
    const long = Array.from({ length: 40 }, (_, i) => `${-i},0`);
    const plan = surgePlan('0,0', long);
    expect(plan.length).toBe(FLOURISH.surgeMaxTiles);
    expect(Math.max(...plan.map((p) => p.delay))).toBeLessThanOrEqual(FLOURISH.surgeCapMs);
  });

  it('an empty network plans nothing', () => {
    expect(surgePlan('0,0', [])).toEqual([]);
  });
});

describe('the recoil: a tile pushed away from an impact', () => {
  it('moves straight away from the impact by the asked distance', () => {
    expect(recoilOffset({ x: 0, y: 0 }, { x: 10, y: 0 }, 2)).toEqual({ dx: 2, dy: 0 });
    const o = recoilOffset({ x: 0, y: 0 }, { x: 3, y: 4 }, 5);
    expect(o.dx).toBeCloseTo(3, 5);
    expect(o.dy).toBeCloseTo(4, 5);
  });

  it('a tile exactly on the impact does not move (no divide by zero)', () => {
    expect(recoilOffset({ x: 7, y: 7 }, { x: 7, y: 7 }, 3)).toEqual({ dx: 0, dy: 0 });
  });
});

describe('the limits every flourish keeps', () => {
  it('nothing here lengthens a move: each piece fits inside one consequence beat or its own short cap', () => {
    expect(FLOURISH.bowMs).toBeLessThanOrEqual(240);
    expect(FLOURISH.bladeMs).toBeLessThanOrEqual(240);
    expect(FLOURISH.recoilMs).toBeLessThanOrEqual(240);
    expect(FLOURISH.surgeCapMs + FLOURISH.surgeTileMs).toBeLessThanOrEqual(520);
  });

  it('photosensitivity: the fuse and the gold glint are thin lines well under the flash ceiling', () => {
    expect(FLOURISH.fuseAlpha).toBeLessThanOrEqual(0.6);
    expect(FLOURISH.goldAlpha).toBeLessThanOrEqual(0.9);
    expect(FLOURISH.fuseWidth).toBeLessThanOrEqual(3);
  });
});
