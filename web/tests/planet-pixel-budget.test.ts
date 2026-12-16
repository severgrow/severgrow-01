// THE PLANET NEVER DRAWS MORE PIXELS THAN A 4K SCREEN HAS (desktop pass D7, 2026-12-16; queued item 2,
// "smooth on 4K and 144 Hz"). The Planet is redrawn on every frame while it turns, glides or its stars
// drift, and that work grows with the canvas. A 4K screen and everything smaller keeps its full
// sharpness; only 5K/6K-class screens (a 2560 x 1440 window at 2x is 5120 x 2880) draw the Planet
// at a 4K screen's pixel count and let the browser scale it up.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLANET_MAX_PIXELS, planetPixelRatio, planetQuality } from '../src/sphere/pixel-budget.js';

const device = (w: number, h: number, dpr: number) => {
  const r = planetPixelRatio(w, h, dpr);
  return Math.round(w * r) * Math.round(h * r);
};

describe('the Planet pixel budget', () => {
  it('is a 4K screen', () => {
    expect(PLANET_MAX_PIXELS).toBe(3840 * 2160);
  });
  it('changes nothing on phones, laptops, 1080p, 1440p and 4K screens', () => {
    for (const [w, h, dpr] of [[390, 844, 3], [320, 568, 2], [1440, 900, 2], [1728, 1117, 2], [1920, 1080, 1],
      [2560, 1440, 1], [2560, 1440, 1.5], [3840, 2160, 1], [1920, 1080, 2]] as const) {
      expect(planetPixelRatio(w, h, dpr)).toBe(Math.min(dpr, 2));
      expect(planetQuality(w, h, dpr)).toBe(1);
    }
  });
  it('a 5K-class screen draws the Planet at a 4K screen\'s pixel count', () => {
    expect(planetPixelRatio(2560, 1440, 2)).toBeCloseTo(1.5, 10);
    expect(device(2560, 1440, 2)).toBe(3840 * 2160);
    expect(planetQuality(2560, 1440, 2)).toBeCloseTo(0.75, 10);
  });
  it('never more than the budget, whatever the screen', () => {
    for (const [w, h, dpr] of [[3008, 1692, 2], [5120, 2880, 1], [7680, 4320, 1], [3840, 2160, 2], [3440, 1440, 2]] as const) {
      expect(device(w, h, dpr)).toBeLessThanOrEqual(PLANET_MAX_PIXELS * 1.001);
      expect(planetQuality(w, h, dpr)).toBeLessThan(1);
    }
  });
  it('keeps the existing 2x ceiling and survives odd input', () => {
    expect(planetPixelRatio(390, 844, 3)).toBe(2);
    expect(planetPixelRatio(800, 600, 0)).toBe(1);
    expect(planetPixelRatio(800, 600, Number.NaN)).toBe(1);
    expect(planetPixelRatio(0, 0, 2)).toBe(2);
  });
  it('is what the game\'s Planet sizes its canvas with', () => {
    const src = readFileSync(new URL('../src/sphere/planet.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/renderer\.resize\(view\.width, view\.height, planetQuality\(view\.width, view\.height, devicePixelRatio\)\)/);
  });
});
