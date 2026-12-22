// THE TABLE IS ALIVE, AND CALM (owner, 2026-12-22: "make the whole screen look organic natural alive but
// calm"; "the light on cards in hand looks unnatural if it's the same on each card").
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { breathFrames, CALM, cloudOn, cloudPath, gustFrames, pick } from '../src/calm/plan.js';
import { lightOn, thrownUnder } from '../src/card-objects/plan.js';
import { CALM_LIVE, calmOnRoute } from '../src/test-route.js';
import { SKIN_IDS } from '../src/ui/skin-ids.js';

const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

describe('one lamp over the hand', () => {
  const hand = Array.from({ length: 7 }, (_, i) => lightOn(i, 7, (i - 3) * 3, 20 + i));
  it('no two cards of a hand catch it alike', () => {
    expect(new Set(hand.map((l) => `${l.x}`)).size).toBe(7);
    expect(new Set(hand.map((l) => `${l.crest}/${l.lean}/${l.bow}`)).size).toBe(7);
  });
  it('it is one lamp: further right in the hand, it lies further to the left of the card', () => {
    for (let i = 1; i < 7; i++) expect(hand[i]!.x).toBeLessThan(hand[i - 1]!.x);
    expect(hand[0]!.x, 'the first card is lit from its right').toBeGreaterThan(50);
    expect(hand[6]!.x, 'the last from its left').toBeLessThan(0);
    for (const l of hand) expect(l.y, 'always from above').toBeLessThan(0);
  });
  it('a card keeps its own bow wherever it lies, and it stays a bow', () => {
    expect(lightOn(3, 7, 0, 5)).toEqual(lightOn(3, 7, 0, 5));
    for (let id = 0; id < 60; id++) {
      const l = lightOn(id % 7, 7, 0, id);
      expect(l.crest).toBeGreaterThanOrEqual(14); expect(l.crest).toBeLessThanOrEqual(80);
      expect(Math.abs(l.lean - 97)).toBeLessThanOrEqual(8);
      expect(l.bow).toBeGreaterThanOrEqual(0.6); expect(l.bow).toBeLessThanOrEqual(1.2);
    }
  });
});

describe('thrown cards lie as they fell', () => {
  it('one alone, then one under it, then two, each at its own small angle', () => {
    expect([0, 1, 2, 3, 40].map((n) => thrownUnder(n).length)).toEqual([0, 0, 1, 2, 2]);
    for (let n = 2; n < 60; n++) for (const c of thrownUnder(n)) {
      expect(Math.abs(c.rot)).toBeGreaterThanOrEqual(1.2); expect(Math.abs(c.rot)).toBeLessThanOrEqual(3.6);
      expect(Math.hypot(c.x, c.y)).toBeLessThan(3);
    }
  });
  it('a card that is covered stays where it lay', () => {
    expect(thrownUnder(10)[1]).toEqual(thrownUnder(9)[0]);
  });
});

describe('what happens by itself', () => {
  it('is on /test only', () => {
    expect(CALM_LIVE).toBe(false);
    expect([calmOnRoute('/'), calmOnRoute('/test/')]).toEqual([false, true]);
  });
  it('a cloud crosses now and then, never as the match opens, and leaves nothing behind', () => {
    expect([1, 2, 3, 4, 5, 6, 10, 11].filter(cloudOn)).toEqual([5, 10]);
    const path = cloudPath(390, 400, 5);
    expect([path[0]!.opacity, path.at(-1)!.opacity]).toEqual([0, 0]);
  });
  it('dust is pushed straight away from the blow, the near more than the far, and comes home', () => {
    const near = gustFrames(60, 0, 1)!, far = gustFrames(0, 700, 1)!;
    const px = (f: Keyframe[]) => (f[1]!.translate as string).split(' ').map(parseFloat);
    expect(px(near)[0]).toBeGreaterThan(30); expect(px(near)[1]).toBe(0);
    expect(px(far)[1]).toBeLessThan(px(near)[0]!);
    expect(near.at(-1)!.translate).toBe('0 0');
    expect(gustFrames(3000, 0, 0.3)).toBeNull();
  });
  it('every set lets go of something of its own, which is gone at the end', () => {
    for (const set of SKIN_IDS) {
      const f = breathFrames(set, 3);
      expect([f[0]!.opacity, f.at(-1)!.opacity], set).toEqual([0, 0]);
      expect(f.every((k) => !/NaN/.test(String(k.transform)))).toBe(true);
    }
  });
  it('picks the same tile for the same turn', () => {
    expect(pick(77, 9)).toBe(pick(77, 9));
    expect(new Set(Array.from({ length: 40 }, (_, i) => pick(i, 9))).size).toBeGreaterThan(5);
    expect(pick(3, 0)).toBe(0);
  });
  it('runs nothing at rest: no frame loop, no timer, no endless animation, no filter', () => {
    const code = read('calm/mount.ts') + read('calm/plan.ts'), css = read('calm/calm.css');
    expect(code).not.toMatch(/requestAnimationFrame|setInterval|setTimeout|Math\.random|Date\.now|Infinity/);
    expect(css).not.toMatch(/filter|infinite|@keyframes|mix-blend/);
    expect(CALM.cloudMs).toBeLessThanOrEqual(12_000);
  });
});
