import { describe, expect, it } from 'vitest';
import { cellCut, cutPath } from '../src/studio/cell-cut.js';

// One hex with its three near neighbours (below, below left, below right) and the one above.
const r = 30, h = r * Math.sqrt(3);
const hexes = {
  a: { cx: 0, cy: 0, r }, up: { cx: 0, cy: -h, r }, down: { cx: 0, cy: h, r },
  left: { cx: -1.5 * r, cy: h / 2, r }, right: { cx: 1.5 * r, cy: h / 2, r }, far: { cx: 0, cy: 2 * h, r },
};
const trace = (cut: NonNullable<ReturnType<typeof cellCut>>) => {
  const paths: number[][][] = [], clips: (string | undefined)[] = [];
  cutPath({ beginPath: () => paths.push([]), moveTo: (x: number, y: number) => paths.at(-1)!.push([x, y]), lineTo: (x: number, y: number) => paths.at(-1)!.push([x, y]), closePath: () => undefined, rect: () => undefined, clip: (rule?: unknown) => clips.push(rule as string) } as never, cut);
  return { paths, clips };
};

describe('the piece of a photograph that belongs to one tile', () => {
  it('is the hexagon on the flat board, whatever stands around it', () => {
    const cut = cellCut('a', hexes, 0, () => true)!;
    expect(cut).toMatchObject({ lip: 0, holes: [] });
    const { paths, clips } = trace(cut);
    expect(clips).toHaveLength(1);
    expect(Math.max(...paths[0]!.map(([, y]) => y!))).toBeCloseTo(h / 2, 5);
  });
  it('takes the side of a thick tile with it', () => {
    const { paths } = trace(cellCut('a', hexes, 5.5, () => false)!);
    const ys = paths[0]!.map(([, y]) => y!);
    expect(Math.max(...ys)).toBeCloseTo(h / 2 + 5.5, 5);
    expect(Math.min(...ys)).toBeCloseTo(-h / 2, 5);
  });
  it('leaves out what stands in front of it: those pixels are the neighbour\'s', () => {
    const cut = cellCut('a', hexes, 5.5, (k) => k !== 'left')!;
    expect(cut.holes).toEqual([hexes.down, hexes.right]);
    expect(trace(cut).clips[1]).toBe('evenodd');
  });
  it('knows no tile that is not on the board', () => expect(cellCut('nowhere', hexes, 5.5, () => false)).toBeNull());
});
