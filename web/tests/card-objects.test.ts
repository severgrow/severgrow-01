// CARDS AS REAL OBJECTS (owner, 2026-12-22): where the light lies, and that a trembling hand moves nothing.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOIL, foilAt, leanOf, readTilt, type Tilt } from '../src/card-objects/plan.js';
import { CARD_OBJECTS_LIVE, cardObjectsOnRoute } from '../src/test-route.js';

describe('the light on the cards', () => {
  it('is on /test only', () => {
    expect(CARD_OBJECTS_LIVE).toBe(false);
    expect([cardObjectsOnRoute('/'), cardObjectsOnRoute('/test/')]).toEqual([false, true]);
  });
  it('lies on the middle of a resting hand and runs off to both sides', () => {
    const hand = [-10, -7, -3.5, 0, 3.5, 7, 10].map((rot) => foilAt(rot, 0));
    expect(hand[3]).toBe(50);
    expect([...hand].sort((a, b) => a - b)).toEqual(hand);
    expect(hand[0]).toBeLessThan(20);
    expect(hand[6]).toBeGreaterThan(80);
  });
  it('a tilt carries it across the hand, both ways, and never off its end', () => {
    expect(foilAt(-10, 12)).toBeGreaterThan(45);
    expect(foilAt(10, -12)).toBeLessThan(55);
    expect([foilAt(90, 90), foilAt(-90, -90)]).toEqual([100, 0]);
  });
  it('reads from the way the phone is held, and ignores a trembling hand', () => {
    let t: Tilt = { level: null, at: 0 };
    t = readTilt(t, 31);
    expect(t).toEqual({ level: 31, at: 0 });
    for (const d of [31.6, 30.5, 31.9, 30.2]) t = readTilt(t, d);
    expect(t.at).toBe(0);
    t = readTilt(t, 41);
    expect(t.at).toBeGreaterThan(8);
    for (let i = 0; i < 400; i++) t = readTilt(t, 41);
    expect(Math.abs(t.at)).toBeLessThan(FOIL.step); // held there, it becomes the new level
    expect(readTilt(t, NaN)).toBe(t);
  });
  it('knows left from right however the phone is turned', () => {
    const o = { beta: 12, gamma: -7 };
    expect([leanOf(o, 0), leanOf(o, 90), leanOf(o, 270)]).toEqual([-7, 12, -12]);
  });
  it('is a slight light: it never washes the print (owner, 2026-12-23: "maybe too strong? ... more subtle a bit")', () => {
    const css = readFileSync(new URL('../src/card-objects/card-objects.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const light = (sel: string) => Math.max(...[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, x]) => x!.includes(sel)).flatMap(([, , body]) => [...body!.matchAll(/rgb\(255 2\d\d 2\d\d \/ ([\d.]+)\)/g)].map((m) => Number(m[1]))));
    expect(light('.card-light')).toBeLessThanOrEqual(0.28);
    expect(light('.card-foil')).toBeLessThanOrEqual(0.42);
  });
  it('a card in shade stays solid', () => {
    const css = readFileSync(new URL('../src/card-objects/card-objects.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const opacity = /(?:^|[;\s])opacity:\s*([\d.]+)/.exec(body!)?.[1];
      if (opacity && !sel!.includes('.card-foil')) expect(opacity, sel).toBe('1');
    }
    expect(css).not.toMatch(/filter:|infinite|@keyframes/);
  });
});
