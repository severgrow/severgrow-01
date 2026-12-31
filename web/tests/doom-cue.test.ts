// A TILE ABOUT TO BE LOST (owner, 2026-12-31: the red outline "looks to cheap 2d -- make it look really good"): its light goes
// and its ground breaks. Never a line round it, never over its number.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { S, centerOf, cornerPts } from '../src/ui/geom.js';
import { DOOM, drawDoom, fissures } from '../src/ui/doom-cue.js';

const KEYS = ['0,0', '1,-1', '-2,1', '3,-3', '-3,3', '2,1', '0,-3', '-1,-1'];
const src = (p: string): string => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

describe('the ground gives way', () => {
  it('breaks into three, the same way every time, and no two tiles alike', () => {
    for (const key of KEYS) expect(fissures(key)).toEqual(fissures(key));
    expect(new Set(KEYS.map((k) => fissures(k).lines.map((l) => l.map(([x, y]) => `${Math.round(x - centerOf(k).x)},${Math.round(y - centerOf(k).y)}`).join(' ')).join('|'))).size).toBe(KEYS.length);
    expect(fissures('0,0').lines).toHaveLength(DOOM.breaks * 2);
  });
  it('every main break starts on the rim; nothing reaches the number, nothing leaves the tile', () => {
    for (const key of KEYS) {
      const c = centerOf(key), pts = cornerPts(key, S);
      const inside = (x: number, y: number, by: number): boolean => pts.every((a, i) => { const b = pts[(i + 1) % 6]!; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / l * Math.sign((b[0] - a[0]) * (c.y - a[1]) - (b[1] - a[1]) * (c.x - a[0])) >= -by; });
      const { lines } = fissures(key);
      for (const [x, y] of lines.flat()) { expect(Math.hypot(x - c.x, y - c.y)).toBeGreaterThanOrEqual(DOOM.clear * S - 0.01); expect(inside(x, y, 0.6), `${key} ${x},${y}`).toBe(true); }
      for (let i = 0; i < lines.length; i += 2) expect(inside(...(lines[i]![0] as [number, number]), -0.4), 'from the rim').toBe(false);
    }
  });
  it('is drawn with fills: the one thin stroke is the lip the lamp catches, and nothing in it moves or blurs', () => {
    const css = src('player/smart-cockpit-2.css').match(/#board \.doom[^{]*\{[^}]*\}/g)!;
    expect(css.length).toBeGreaterThanOrEqual(6);
    for (const rule of css) {
      expect(rule).not.toMatch(/animation|filter|dasharray/);
      if (!/doom-edge|\.doom \{/.test(rule)) expect(rule, rule).toMatch(/stroke:none/);
    }
  });
  it('one picture for a cut, a Blast and the warning before their cut', () => {
    const board = src('ui/board.ts');
    expect(board).toMatch(/drawDoom\([^;]*classList\.add\('will-cut'\)/);
    expect(board).toMatch(/drawDoom\([^;]*classList\.add\('blast-affected'\)/);
    expect(src('readable/board-cues.ts')).toMatch(/drawDoom\(key, deps\.board\.fx\)/);
    expect(typeof drawDoom).toBe('function');
  });
});
