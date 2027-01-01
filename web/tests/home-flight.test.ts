// THE HOME TILE CARRIES THE FLIGHT (owner, 2026-12-23: "should have something common like a home tile of the
// skin on the planet coming nicely into home tile in game. Alligned nicely", and at the end "that board
// transfers like it was into the planet like in the content studio"). The rules of that, without a page.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DESCENT } from '../src/descent/mount.js';
import { FOLD, RIDE, boardPose, foldAt, homeLift, homeLight, homeSunk } from '../src/descent/ride.js';
import { EYE, SIGHT_TIP, sightRise } from '../src/sphere/sight.js';
import { TILE_FLAT, TILE_POINTY, boardOutline, foldPicture, hexEdge } from '../src/ui/board-fold.js';

const steps = Array.from({ length: 201 }, (_, i) => i / 200);

// Rewritten 2026-12-31 on the owner's word ("the perspective of it when planet zooms out is off and cheap"). Before,
// the match's tile was held 30 px high over a globe that shrank and turned away beneath it: a flat sticker.
describe('one tile, lying on the ground', () => {
  it('on the way down the match\'s tile is laid over the globe\'s only once the ground lies flat under the eye', () => {
    for (const t of steps.filter((v) => v <= RIDE.overFrom)) expect(homeLight(t)).toBe(0);
    for (const t of steps.filter((v) => v >= RIDE.overTo)) expect(homeLight(t)).toBe(1);
    expect(RIDE.overFrom).toBeGreaterThan(.5);
    expect(RIDE.overTo).toBeLessThan(DESCENT.boardAt);
  });
  it('on the way home it has sunk into its land before the camera leaves', () => {
    expect(homeSunk(FOLD.restMs, 0, true)).toBe(0);
    expect(homeSunk(FOLD.sinkMs, 0, true)).toBe(0);
    expect(homeSunk(0, 0, true)).toBe(1);
    for (const t of steps) expect(homeSunk(0, t, true)).toBe(1);
  });
  it('never thins out over ground that is still dark, however few frames the phone offers', () => {
    expect(homeSunk(0, 0, true, FOLD.groundMs)).toBe(0);
    expect(homeSunk(0, .1, true, FOLD.groundMs + 160)).toBe(1);
    // (GitHub, 2027-01-01: the camera left while the ground was still coming up, and there were two tiles)
    expect(homeSunk(0, .1, true, 0)).toBe(1);
    expect(readFileSync(new URL('../src/descent/descent.css', import.meta.url), 'utf8')).toContain(`.world-grid { transition: opacity ${FOLD.groundMs}ms ease-out; }`);
  });
  it('is lifted a little as the ground comes up, and laid down at exactly its land\'s size', () => {
    expect(homeLift(FOLD.restMs, 0)).toBe(1); // the tile the board folded into, untouched
    expect(homeLift(FOLD.sinkMs, 0)).toBeCloseTo(1 + FOLD.over, 9);
    expect(homeLift(0, 1)).toBe(1);
  });
  it('with no land of mine there it goes with the ground, and is gone before that leans away', () => {
    expect(homeSunk(0, 0, false)).toBe(0);
    expect(homeSunk(0, .3, false)).toBe(1);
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
