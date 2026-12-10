import { describe, expect, it } from 'vitest';
import { PROBE_MIN_INK, PROBE_SHOWS, TILE_SHOWS_AT, inkOf, patchDifference, picturesUnpainted, shotsVerdict, tileShows } from '../../src/studio/shots.js';

const patch = (r: number, g: number, b: number, n = 9): number[] => Array.from({ length: n }, () => [r, g, b, 255]).flat();

describe('is a board photograph whole (owner, 2026-12-10: "sometimes the board is empty")', () => {
  it('measures how different two patches are, over the colours only', () => {
    expect(patchDifference(patch(10, 10, 10), patch(10, 10, 10))).toBe(0);
    expect(patchDifference(patch(10, 20, 30), patch(20, 40, 60))).toBe(20);
    // (alpha is not counted, and nothing to compare is no difference)
    expect(patchDifference([1, 2, 3, 0], [1, 2, 3, 255])).toBe(0);
    expect(patchDifference([], [])).toBe(0);
  });

  it('a tile shows when its middle is not the bare cell', () => {
    const bare = patch(28, 30, 31);
    expect(tileShows(patch(96, 150, 40), bare)).toBe(true); // grass on the dark cell
    expect(tileShows(bare, bare)).toBe(false); // the sprite never arrived
    expect(tileShows(patch(30, 32, 33), bare)).toBe(false); // a little grain is not a tile
    expect(TILE_SHOWS_AT).toBeGreaterThanOrEqual(4);
  });

  it('passes a whole set of photographs and says how much was looked at', () => {
    const hexes = Array.from({ length: 37 }, () => ({ r: 53 }));
    expect(shotsVerdict({ cells: 37, hexes, counts: [{ tiles: 12, missing: 0 }, { tiles: 14, missing: 0 }] })).toEqual({ ok: true, why: null, tiles: 26, shots: 2 });
  });

  it('fails when a single placed tile is missing from any picture', () => {
    const hexes = Array.from({ length: 37 }, () => ({ r: 53 }));
    const v = shotsVerdict({ cells: 37, hexes, counts: [{ tiles: 12, missing: 0 }, { tiles: 14, missing: 1 }] });
    expect(v.ok).toBe(false);
    expect(v.why).toBe('1 of 26 tiles are not in the picture');
  });

  it('fails when the cells were not measured: a clip animates by them', () => {
    const flat = Array.from({ length: 37 }, () => ({ r: 0 }));
    expect(shotsVerdict({ cells: 37, hexes: flat, counts: [{ tiles: 3, missing: 0 }] }).why).toBe('a cell of the board has no size');
    expect(shotsVerdict({ cells: 37, hexes: [], counts: [] }).ok).toBe(false);
    expect(shotsVerdict({ cells: 0, hexes: [], counts: [] }).ok).toBe(false);
    expect(shotsVerdict({ cells: 37, hexes: Array.from({ length: 37 }, () => ({ r: Number.NaN })), counts: [] }).ok).toBe(false);
  });
});

describe('was every picture of the board painted (owner, 2026-12-10: "not all the skin tile actually load")', () => {
  // a strip of square cells, one per picture the board is made of; `alpha[i]` is how solid cell i is
  const strip = (width: number, cell: number, rows: number, alpha: readonly number[]): Uint8ClampedArray => {
    const out = new Uint8ClampedArray(width * cell * rows * 4);
    const perRow = Math.floor(width / cell);
    alpha.forEach((a, i) => {
      const x0 = (i % perRow) * cell;
      const y0 = Math.floor(i / perRow) * cell;
      for (let y = y0; y < y0 + cell; y++) for (let x = x0; x < x0 + cell; x++) out[(y * width + x) * 4 + 3] = a;
    });
    return out;
  };

  it('measures ink as how solid a cell is', () => {
    expect(inkOf([0, 0, 0, 255, 0, 0, 0, 255])).toBe(1);
    expect(inkOf([9, 9, 9, 0, 9, 9, 9, 0])).toBe(0);
    expect(inkOf([0, 0, 0, 255, 0, 0, 0, 0])).toBe(0.5);
    expect(inkOf([])).toBe(0);
  });

  it('passes when every picture is there', () => {
    expect(picturesUnpainted(strip(48, 12, 1, [255, 200, 128]), 48, 12, [1, 0.8, 0.5])).toBe(0);
  });

  it('counts a picture the browser left out: its cell is empty', () => {
    expect(picturesUnpainted(strip(48, 12, 1, [255, 0, 128]), 48, 12, [1, 0.8, 0.5])).toBe(1);
    expect(picturesUnpainted(strip(48, 12, 1, [0, 0, 0]), 48, 12, [1, 0.8, 0.5])).toBe(3);
  });

  it('wants a real share of the ink, not a trace of it', () => {
    const ink = 0.8;
    const just = Math.ceil(255 * ink * PROBE_SHOWS) + 1;
    expect(picturesUnpainted(strip(24, 12, 1, [just]), 24, 12, [ink])).toBe(0);
    expect(picturesUnpainted(strip(24, 12, 1, [Math.floor(255 * ink * PROBE_SHOWS) - 2]), 24, 12, [ink])).toBe(1);
  });

  it('does not look for a picture that has no ink to show (a blank one can never fail a board)', () => {
    expect(picturesUnpainted(strip(24, 12, 1, [0, 0]), 24, 12, [PROBE_MIN_INK / 2, 0])).toBe(0);
  });

  it('reads the cells row after row when they do not fit one', () => {
    // three cells per row: the fifth picture is the middle cell of the second row
    expect(picturesUnpainted(strip(36, 12, 2, [255, 255, 255, 255, 0]), 36, 12, [1, 1, 1, 1, 1])).toBe(1);
    expect(picturesUnpainted(strip(36, 12, 2, [255, 255, 255, 255, 255]), 36, 12, [1, 1, 1, 1, 1])).toBe(0);
  });

  it('a strip too short for its pictures counts the ones it cannot see', () => {
    expect(picturesUnpainted(strip(36, 12, 1, [255, 255, 255]), 36, 12, [1, 1, 1, 1])).toBe(1);
  });
});
