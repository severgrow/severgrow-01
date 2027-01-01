// CARDS AS REAL OBJECTS (owner, 2026-12-22): where the light lies, and that no motion sensor moves it.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOIL, foilAt } from '../src/card-objects/plan.js';

describe('the light on the cards', () => {
  it('lies on the middle of a resting hand and runs off to both sides', () => {
    const hand = [-10, -7, -3.5, 0, 3.5, 7, 10].map((rot) => foilAt(rot, 0));
    expect(hand[3]).toBe(50);
    expect([...hand].sort((a, b) => a - b)).toEqual(hand);
    expect(hand[0]).toBeLessThan(20);
    expect(hand[6]).toBeGreaterThan(80);
  });
  it('a mouse or a finger carries it across the hand, both ways, and never off its end', () => {
    expect(foilAt(-10, 12)).toBeGreaterThan(45);
    expect(foilAt(10, -12)).toBeLessThan(55);
    expect(foilAt(0, FOIL.reach)).toBeGreaterThan(foilAt(0, -FOIL.reach) + 60);
    expect([foilAt(90, 90), foilAt(-90, -90)]).toEqual([100, 0]);
  });
  it('reads no motion sensor and asks for none (owner, 2027-01-01: "tilt to light the cards option silly - I\'d say remove")', () => {
    const dir = new URL('../src/card-objects/', import.meta.url), all = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
    expect(all).not.toMatch(/deviceorientation|DeviceOrientation|requestPermission|card-tilt/i);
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
