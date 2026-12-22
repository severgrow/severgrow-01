// THE LIGHT IN THE BOARD'S EDGE (owner, 2026-12-22: "the ring around the board the rim kinda looks bad
// with the 3d edges?"): with depth the turn light is a strip in the slab's side, never a line on the land.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STRIP_AT, edgePaths, falloff, type EdgeSide, type Pt } from '../src/ui/depth/edge-light.js';
import { DEPTH, SLAB } from '../src/ui/depth/data.js';

const S = 30, H = S * Math.sqrt(3) / 2;
const C: Pt[] = [[S, 0], [S / 2, H], [-S / 2, H], [-S, 0], [-S / 2, -H], [S / 2, -H]];
const hex: EdgeSide[] = C.map((a, i) => { const b = C[(i + 1) % 6]!; return { a, b, near: (a[1] + b[1]) / 2 > 1 }; });
const ys = (d: string) => [...d.matchAll(/[ML]-?[\d.]+,(-?[\d.]+)/g)].map((m) => Number(m[1]));

describe('where the strip lies', () => {
  it('shows below the thickness of a tile standing at the edge, and still on the slab', () => {
    expect(STRIP_AT).toBeGreaterThan(DEPTH + .8);
    expect(STRIP_AT).toBeLessThan(SLAB - .5);
  });
  const p = edgePaths(hex, .15);
  it('runs only along the sides that look at the player, on the side of the slab and not on its top', () => {
    expect(ys(p.strip)).toHaveLength(4);
    expect(Math.min(...ys(p.strip))).toBeCloseTo(STRIP_AT, 0);
    expect(Math.max(...ys(p.strip))).toBeCloseTo(H + STRIP_AT, 0);
  });
  it('is one unbroken line along neighbouring sides', () => { expect(p.strip.match(/M/g)).toHaveLength(1); });
  it('round the back it is only the light over the edge', () => {
    expect(ys(p.back)).toHaveLength(4);
    expect(Math.max(...ys(p.back))).toBeLessThanOrEqual(.1);
  });
  it('lights the whole body: the back edge, the foot, and the two corners between them', () => {
    expect(Math.max(...ys(p.body))).toBeCloseTo(H + SLAB, 0);
    expect(p.body.match(new RegExp(`v${SLAB}`, 'g'))).toHaveLength(2);
  });
});

describe('the fall-off', () => {
  const list = falloff(.42, 2.1, 9, 16);
  it('adds up to its peak at the line and never steps by more than an eye can miss', () => {
    expect(list.reduce((n, s) => n + s.opacity, 0)).toBeCloseTo(.42, 2);
    expect(Math.max(...list.map((s) => s.opacity))).toBeLessThan(.05);
    expect(list.every((s) => s.opacity > 0 && s.width > 0)).toBe(true);
  });
  it('is drawn from the widest stroke to the finest', () => {
    expect(list.map((s) => s.width)).toEqual(list.map((s) => s.width).sort((a, b) => b - a));
  });
});

describe('how it behaves', () => {
  const css = readFileSync(new URL('../src/ui/depth/edge-light.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  it('is the same lamp: no motion of its own, and no filter', () => {
    expect(css).not.toMatch(/animation|transition|blur|drop-shadow/);
    expect(css).toContain('filter: none');
  });
  it('is a trace while they play and lit on your turn', () => {
    expect(Number(css.match(/#board \.planet-turn-glow\.edge-light \{ opacity: ([\d.]+)/)![1])).toBeLessThanOrEqual(.12);
    expect(css).toMatch(/body\[data-turn='you'\] #board \.planet-turn-glow\.edge-light \{ opacity: 1; \}/);
  });
});
