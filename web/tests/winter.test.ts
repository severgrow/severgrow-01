// "Final 20" item 18 (owner, 2026-12-16: "ok but very subtle and stylish and modern"): a winter touch
// from 1 December to 6 January. One light snowfall when the menu first opens (it ends; nothing loops),
// and a faint frost light along the top of the menu. Off by itself after 6 January.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SNOW, winterOn, winterWanted } from '../src/player/winter';

describe('winter touch', () => {
  it('is on from 1 December to 6 January, local date, and off otherwise', () => {
    expect(winterOn(new Date(2026, 11, 1))).toBe(true);
    expect(winterOn(new Date(2026, 11, 16))).toBe(true);
    expect(winterOn(new Date(2026, 11, 31, 23, 59))).toBe(true);
    expect(winterOn(new Date(2027, 0, 1))).toBe(true);
    expect(winterOn(new Date(2027, 0, 6, 23, 59))).toBe(true);
    expect(winterOn(new Date(2027, 0, 7))).toBe(false);
    expect(winterOn(new Date(2026, 10, 30, 23, 59))).toBe(false);
    expect(winterOn(new Date(2027, 6, 1))).toBe(false);
  });

  it('?winter=1 and ?winter=0 override the date; browser checks see it only when they ask', () => {
    const d = new Date(2026, 11, 16);
    expect(winterWanted(d, new URLSearchParams(''), false)).toBe(true);
    expect(winterWanted(d, new URLSearchParams('winter=0'), false)).toBe(false);
    expect(winterWanted(new Date(2027, 6, 1), new URLSearchParams('winter=1'), false)).toBe(true);
    expect(winterWanted(d, new URLSearchParams(''), true)).toBe(false);
    expect(winterWanted(d, new URLSearchParams('winter=1'), true)).toBe(true);
  });

  it('the snowfall is light, ends, and every flake finishes within 15 s', () => {
    expect(SNOW.length).toBeGreaterThanOrEqual(10);
    expect(SNOW.length).toBeLessThanOrEqual(20);
    for (const f of SNOW) {
      expect(f.delay + f.dur).toBeLessThanOrEqual(15);
      expect(f.size).toBeLessThanOrEqual(4);
      expect(f.alpha).toBeLessThanOrEqual(0.7);
    }
  });

  it('CSS: one run, transform and opacity only, no blur, nothing under reduced motion', () => {
    const css = readFileSync(new URL('../src/player/winter.css', import.meta.url), 'utf8');
    expect(css).not.toMatch(/infinite/);
    expect(css).not.toMatch(/filter|backdrop/);
    expect(css).toMatch(/animation:[^;]*\b1\b[^;]*both/);
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*#winter-snow[^{]*\{[^}]*display: none/);
    expect(css).toMatch(/\.reduce-motion #winter-snow[^{]*\{[^}]*display: none/);
  });

  it('main mounts it', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toContain('mountWinter(');
  });
});
