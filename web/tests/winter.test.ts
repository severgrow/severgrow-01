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

  // OWNER, 2026-12-22 ("the snow looks cheap and 2d"): one row of at most 20 equal dots (4 px and under)
  // became three distances. Still light, still over within 15 s.
  it('the snowfall is light, ends, and every flake finishes within 15 s', () => {
    expect(SNOW.length).toBeGreaterThanOrEqual(20);
    expect(SNOW.length).toBeLessThanOrEqual(28);
    for (const f of SNOW) {
      expect(f.delay).toBeGreaterThanOrEqual(0);
      expect(f.delay + f.dur).toBeLessThanOrEqual(15);
      expect(f.alpha).toBeLessThanOrEqual(0.75);
      // A pendulum never swings on after its flake has gone.
      expect(f.delay + Math.ceil(f.dur / f.beat) * f.beat).toBeLessThanOrEqual(18.5);
    }
  });

  it('has depth: the nearer, the larger, clearer, faster and further carried by the one wind', () => {
    const of = (plane: string) => SNOW.filter((f) => f.plane === plane);
    const [far, mid, near] = [of('far'), of('mid'), of('near')];
    const max = (l: typeof SNOW, k: 'size' | 'dur' | 'drift' | 'alpha') => Math.max(...l.map((f) => f[k]));
    const min = (l: typeof SNOW, k: 'size' | 'dur' | 'drift' | 'alpha') => Math.min(...l.map((f) => f[k]));
    expect(far.length).toBeGreaterThan(mid.length);
    expect(mid.length).toBeGreaterThan(near.length);
    for (const [a, b] of [[far, mid], [mid, near]] as const) {
      expect(max(a, 'size')).toBeLessThan(min(b, 'size'));
      expect(min(a, 'dur')).toBeGreaterThan(max(b, 'dur'));
      expect(max(a, 'drift')).toBeLessThan(min(b, 'drift'));
    }
    expect(max(near, 'alpha')).toBeLessThan(0.2);
    expect(SNOW.every((f) => f.drift > 0), 'one wind').toBe(true);
  });

  it('CSS: ends, transform only, a steady fall, no blur, nothing under reduced motion', () => {
    const css = readFileSync(new URL('../src/player/winter.css', import.meta.url), 'utf8');
    expect(css).not.toMatch(/infinite/);
    expect(css).not.toMatch(/filter|backdrop/);
    expect(css).toMatch(/animation: winter-fall var\(--dur\) linear var\(--delay\) 1 both/);
    const frames = [...css.matchAll(/@keyframes [\s\S]*?\n\}/g)].map((m) => m[0]).join('');
    expect(frames).not.toMatch(/opacity|left|top|width/);
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*#winter-snow[^{]*\{[^}]*display: none/);
    expect(css).toMatch(/\.reduce-motion #winter-snow[^{]*\{[^}]*display: none/);
  });

  it('main mounts it', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toContain('mountWinter(');
  });
});
