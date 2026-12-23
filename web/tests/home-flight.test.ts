// THE HOME TILE CARRIES THE FLIGHT (owner, 2026-12-23: "should have something common like a home tile of the
// skin on the planet coming nicely into home tile in game. Alligned nicely", and at the end "that board
// transfers like it was into the planet like in the content studio"). The rules of that, without a page.
import { describe, expect, it } from 'vitest';
import { FOLD, RIDE, boardPose, foldAt, homeLight, homeSize } from '../src/descent/ride.js';
import { EYE, SIGHT_TIP, sightRise } from '../src/sphere/sight.js';
import { TILE_FLAT, TILE_POINTY, boardOutline, foldPicture, hexEdge } from '../src/ui/board-fold.js';

const steps = Array.from({ length: 201 }, (_, i) => i / 200);

describe('the home on its way', () => {
  const full = 74, tileAt = (t: number) => 8 * (full / 8) ** (t * t * (3 - 2 * t));
  it('is easy to see long before the camera is close, and exactly the board\'s size when it lands', () => {
    expect(homeSize(tileAt(.25), .25, full)).toBeGreaterThan(24);
    expect(homeSize(full, 1, full)).toBe(full);
    expect(homeSize(8, 0, full)).toBeCloseTo(8, 6); // it wakes at the size its land has on the Planet
  });
  it('only ever grows on the way down (and so only ever shrinks on the way up)', () => {
    for (const end of [30, 48, 74, 120]) {
      const at = (t: number) => homeSize(8 * (end / 8) ** (t * t * (3 - 2 * t)), t, end);
      for (let i = 1; i < steps.length; i++) expect(at(steps[i]!)).toBeGreaterThanOrEqual(at(steps[i - 1]!) - .12);
    }
  });
  it('is fully there within the first tenth, and never dims again', () => {
    expect(homeLight(0)).toBe(0);
    for (const t of steps.filter((v) => v >= .1)) expect(homeLight(t)).toBe(1);
  });
});

describe('the board lies on the same ground', () => {
  it('has the size of the ground under it, comes to light on the way, and is whole before the landing', () => {
    expect(boardPose(.2)).toEqual({ scale: .2, light: 0 });
    expect(boardPose(1)).toEqual({ scale: 1, light: 1 });
    expect(boardPose(RIDE.boardFull)).toEqual({ scale: RIDE.boardFull, light: 1 });
    expect(RIDE.boardFull).toBeLessThan(.95);
  });
});

describe('your land on the whole globe', () => {
  it('stands above the middle of the disc, inside it, and still faces you', () => {
    expect(sightRise(100)).toBeGreaterThan(55);
    expect(sightRise(100)).toBeLessThan(92);
    expect(Math.cos(SIGHT_TIP)).toBeGreaterThan(.6);
    expect(EYE).toBe(3.6);
  });
});

describe('the board folds into one tile', () => {
  // the match's own board: flat-topped hexes, radius 3
  const cells: { cx: number; cy: number; r: number }[] = [];
  for (let q = -3; q <= 3; q++) for (let r = Math.max(-3, -q - 3); r <= Math.min(3, -q + 3); r++) cells.push({ cx: 200 + 45 * q, cy: 300 + 30 * Math.sqrt(3) * (r + q / 2), r: 30 });
  it('its edge goes once round the board, with the six corners of the tile in it', () => {
    const o = boardOutline(cells, TILE_FLAT, 1)!;
    expect([o.cx, o.cy].map(Math.round)).toEqual([200, 300]);
    expect(o.pts.length).toBeLessThan(60); // cheap enough for every frame on a phone
    for (let c = 0; c < 6; c++) {
      const corner = (Math.PI / 3) * c;
      expect(Math.min(...o.pts.map((p) => Math.abs(Math.atan2(Math.sin(p.a - corner), Math.cos(p.a - corner)))))).toBeLessThan(1e-9);
    }
    const turn = o.pts.reduce((sum, p, i) => { const d = o.pts[(i + 1) % o.pts.length]!.a - p.a; return sum + Math.atan2(Math.sin(d), Math.cos(d)); }, 0);
    expect(Math.abs(turn)).toBeCloseTo(Math.PI * 2, 6);
  });
  it('the tile it becomes has straight sides, lying as asked', () => {
    expect(hexEdge(0, TILE_FLAT)).toBeCloseTo(1, 9);
    expect(hexEdge(Math.PI / 6, TILE_FLAT)).toBeCloseTo(Math.sqrt(3) / 2, 9);
    expect(hexEdge(Math.PI / 6, TILE_POINTY)).toBeCloseTo(1, 9);
    expect(hexEdge(0)).toBeCloseTo(Math.sqrt(3) / 2, 9);
  });
  it('draws the picture in with the edge: every slice carries its own two corners to the new edge', () => {
    const o = boardOutline(cells, TILE_FLAT, 1)!;
    const moves: number[][] = [];
    const g = { save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, clip() {}, transform: (...m: number[]) => { moves.push(m); } };
    let drawn = 0;
    const from = { x: 200, y: 300, r: o.reach }, to = { x: 190, y: 120, r: 40 };
    foldPicture(g as unknown as CanvasRenderingContext2D, o, { from, to, melt: 1, lie0: TILE_FLAT }, () => { drawn++; });
    expect(drawn).toBe(o.pts.length);
    moves.forEach(([a, b, c, d, e, f], i) => {
      const p = o.pts[i]!, x = from.x + Math.cos(p.a) * p.r, y = from.y + Math.sin(p.a) * p.r;
      const out = hexEdge(p.a, TILE_FLAT) * to.r;
      expect(a! * x + c! * y + e!).toBeCloseTo(to.x + Math.cos(p.a) * out, 5);
      expect(b! * x + d! * y + f!).toBeCloseTo(to.y + Math.sin(p.a) * out, 5);
    });
  });
  it('starts as the board itself and ends as the tile, home standing', () => {
    expect(foldAt(0)).toEqual({ go: 0, melt: 0, turn: 0, stand: 0 });
    expect(foldAt(1)).toEqual({ go: 1, melt: 1, turn: 1, stand: 1 });
    for (let i = 1; i < steps.length; i++) for (const k of ['go', 'melt', 'turn'] as const) expect(foldAt(steps[i]!)[k]).toBeGreaterThanOrEqual(foldAt(steps[i - 1]!)[k]);
    expect(FOLD.ms).toBeLessThanOrEqual(600);
  });
});
