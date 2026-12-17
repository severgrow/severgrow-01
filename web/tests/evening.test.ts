// EVENING WARMTH (AAA item 12, queued by the owner 2026-12-16: "Optional: evening warmth. A slight
// warm tint on the table in the evening."). The match's table (the darker felt behind the board)
// takes a faint amber in the evening by the player's own clock: none by day, rising from five,
// full by half past seven, gone again by midnight. One still layer and one number: nothing animates,
// nothing ticks. Browser checks keep it off unless they ask (?sun=HH or ?sun=clock, the Planet sun's
// own switch), so pictures read the same at any time of day.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EVENING, eveningFor, eveningWarmth, mountEveningWarmth } from '../src/ui/evening.js';

const css = readFileSync(new URL('../src/ui/evening.css', import.meta.url), 'utf8');
const source = readFileSync(new URL('../src/ui/evening.ts', import.meta.url), 'utf8');
const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');

describe('how much evening it is', () => {
  it('none by day and late at night; full through the evening', () => {
    for (const h of [0, 1, 3, 6, 8, 12, 15, 16.9]) expect(eveningWarmth(h), `${h}h`).toBe(0);
    for (const h of [19.5, 20, 21, 22]) expect(eveningWarmth(h), `${h}h`).toBe(1);
    expect(eveningWarmth(23.99)).toBeLessThan(0.02);
  });
  it('rises and falls smoothly, never jumps', () => {
    let last = eveningWarmth(16);
    for (let h = 16; h <= 24; h += 1 / 60) {
      const w = eveningWarmth(h);
      expect(Math.abs(w - last), `${h.toFixed(2)}h`).toBeLessThan(0.02);
      last = w;
    }
    expect(eveningWarmth(18)).toBeGreaterThan(0.2);
    expect(eveningWarmth(18)).toBeLessThan(0.8);
  });
  it('browser checks keep it off unless they ask', () => {
    expect(eveningFor('still', 20)).toBe(0);
    expect(eveningFor(20, 9)).toBe(1);
    expect(eveningFor('clock', 20)).toBe(1);
    expect(eveningFor('clock', 9)).toBe(0);
  });
});

describe('the table takes it', () => {
  it('a faint amber on the felt layer, only in a match, never animated', () => {
    expect(css).toContain('#texture::after');
    expect(css).toContain('has-game');
    expect(css).toMatch(/var\(--evening, ?0\)/);
    expect(css).not.toMatch(/animation|transition|filter|blur/);
    // Slight: the strongest tint is a few percent.
    const alpha = Number(/--evening-alpha: ?([\d.]+)/.exec(css)?.[1]);
    expect(alpha).toBeGreaterThan(0);
    expect(alpha).toBeLessThanOrEqual(0.05);
    expect(EVENING.colour).toMatch(/^\d+, ?\d+, ?\d+$/);
  });
  it('sets one number when the page opens, returns, or on a tap in a new minute; no timers', () => {
    expect(source).not.toMatch(/setInterval|setTimeout|requestAnimationFrame/);
    const writes: string[] = [];
    const listeners = new Map<string, () => void>();
    let hour = 20;
    const doc = {
      documentElement: { style: { setProperty: (k: string, v: string) => writes.push(`${k}=${v}`) } },
      addEventListener: (type: string, fn: () => void) => listeners.set(`doc:${type}`, fn),
      visibilityState: 'visible',
    };
    const win = {
      addEventListener: (type: string, fn: () => void) => listeners.set(`win:${type}`, fn),
      location: { search: '?sun=clock' },
      navigator: { webdriver: true },
    };
    mountEveningWarmth(doc as unknown as Document, win as unknown as Window, () => new Date(2026, 11, 17, hour, 0));
    expect(writes).toEqual(['--evening=1']);
    expect([...listeners.keys()].sort()).toEqual(['doc:visibilitychange', 'win:pageshow', 'win:pointerdown']);
    listeners.get('win:pointerdown')!();
    expect(writes, 'the same value is never written again').toHaveLength(1);
    hour = 9;
    listeners.get('doc:visibilitychange')!();
    expect(writes.at(-1)).toBe('--evening=0');
  });
  it('main.ts only wires it', () => {
    expect(main).toContain("import { mountEveningWarmth } from './ui/evening.js';");
    expect(main).toContain('mountEveningWarmth();');
  });
});
