// The light goes round the thing exactly: its turn, its size right now, its thickness, the cards under it (player/outline.ts).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CUT_EDGE, corners, glowScale, pivotAt, posed, roundedPath, without } from '../src/player/outline.js';

/** What a browser reports for a card `w` by `h`, scaled and turned about its middle. */
const reported = (w: number, h: number, deg: number, k: number, x = 100, y = 200) => {
  const a = (deg * Math.PI) / 180, W = k * (w * Math.abs(Math.cos(a)) + h * Math.abs(Math.sin(a))), H = k * (w * Math.abs(Math.sin(a)) + h * Math.abs(Math.cos(a)));
  return { left: x - W / 2, top: y - H / 2, width: W, height: H };
};
const side = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('the outline of a lit thing', () => {
  it('a thing that stands 10 px lower by its own transform breathes about one point, and its light stands still (the Draw pile in its turn)', () => {
    // as the browser draws it: about (ox, oy) of the page's own place, first the breath, then the move and the size
    const w = 50, h = 70, at = { x: 100, y: 500 }, origin = { x: 25, y: 70 }, moved = { x: 0, y: 10 }, grown = 1.2532;
    const drawn = (breath: number) => {
      const p = (x: number, y: number) => ({ x: at.x + origin.x + breath * (moved.x + grown * (x - origin.x)), y: at.y + origin.y + breath * (moved.y + grown * (y - origin.y)) });
      const a = p(0, 0), c = p(w, h);
      return corners({ box: { left: a.x, top: a.y, width: c.x - a.x, height: c.y - a.y }, w, h, deg: 0 });
    };
    for (const breath of [1, 1.0123, 1.03]) {
      const pts = drawn(breath), about = pivotAt(pts, { w, h, x: origin.x, y: origin.y, moved, grown, deg: 0 });
      expect(about.x).toBeCloseTo(125, 6);
      expect(about.y).toBeCloseTo(570, 6);
      const still = without({ pts, r: 4, under: [] }, about, breath).pts;
      still.forEach((q, i) => { expect(q.x).toBeCloseTo(drawn(1)[i]!.x, 6); expect(q.y).toBeCloseTo(drawn(1)[i]!.y, 6); });
    }
  });
  for (const [deg, k] of [[0, 1], [5.6, 1], [-5.25, 1.055], [3, 0.72], [-12, 1.25]] as const) {
    it(`a card turned ${deg} degrees at ${k} of its size: its own corners`, () => {
      const p = corners({ box: reported(49, 68, deg, k), w: 49, h: 68, deg });
      expect(side(p[0]!, p[1]!)).toBeCloseTo(49 * k, 3);
      expect(side(p[1]!, p[2]!)).toBeCloseTo(68 * k, 3);
      expect((p[0]!.x + p[2]!.x) / 2).toBeCloseTo(100, 3);
      expect((p[0]!.y + p[2]!.y) / 2).toBeCloseTo(200, 3);
      expect((Math.atan2(p[1]!.y - p[0]!.y, p[1]!.x - p[0]!.x) * 180) / Math.PI).toBeCloseTo(deg, 3);
    });
  }
  it('its thickness hangs under it, along the card and not along the screen', () => {
    const o = { box: reported(49, 68, 8, 1), w: 49, h: 68, deg: 8 }, flat = corners(o), thick = corners({ ...o, edge: CUT_EDGE });
    expect(thick.slice(0, 2)).toEqual(flat.slice(0, 2));
    expect(side(thick[2]!, flat[2]!)).toBeCloseTo(CUT_EDGE, 5);
    expect(thick[2]!.x).toBeLessThan(flat[2]!.x);
  });
  it('the thickness is the one the card is drawn with', () => {
    const css = readFileSync(new URL('../src/card-objects/card-objects.css', import.meta.url), 'utf8');
    expect(Math.max(...[...css.matchAll(/0 (\d*\.?\d+)px 0 #[0-9a-f]{6}/g)].map((m) => Number(m[1])))).toBe(CUT_EDGE);
  });
  it('a card lower in the pile is moved by a share of the card, and turned about its own middle', () => {
    const p = posed(corners({ box: reported(50, 70, 0, 1), w: 50, h: 70, deg: 0 }), { x: 2, y: 4, rot: 0 });
    expect(p[0]!.x).toBeCloseTo(75 + 1, 5);
    expect(p[0]!.y).toBeCloseTo(165 + 2.8, 5);
  });
  it('the glow is as wide for a small card as for a big one, within reason', () => {
    expect(glowScale(62)).toBe(1);
    expect(glowScale(49)).toBe(0.8);
    expect(glowScale(20)).toBe(0.7);
    expect(glowScale(400)).toBe(1.15);
  });
  it('a sharp corner stays sharp; a round one starts at its radius', () => {
    const sq = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }];
    expect(roundedPath(sq, 0)).not.toContain('Q');
    expect(roundedPath(sq, 5)).toMatch(/^M0\.00,5\.00Q0\.00,0\.00 5\.00,0\.00/);
  });
  it('without its breath: smaller about the point it grows from', () => {
    const o = without({ pts: [{ x: 10, y: 0 }, { x: 110, y: 20 }], r: 5, under: [] }, { x: 10, y: 100 }, 1.25);
    expect(o.pts).toEqual([{ x: 10, y: 20 }, { x: 90, y: 36 }]);
    expect(o.r).toBe(4);
  });
});
