// KEYS ARE DEALT INTO A SHEET, AND THE FILM ADVANCES ON A CUT (owner, 2026-12-13: "Do all 8 of the
// ideas"; details 5 and 8 of the "Eight details").
//
//  5. A sheet and everything on it used to appear as one block. Now the sheet lands first and its
//     keys are dealt onto it one after another, like cards. Capped at six so a long list stays
//     fast; the keys are tappable from the first frame (the deal is paint only).
//  8. The film grain was one frozen frame, so it could read as dust on the screen. Every cut (a
//     screen change, a sheet opening) now moves the film on by one frame. No loop: nothing happens
//     between cuts.
//
// Both hang off the one place every surface arrives (enterSurface), so there is no second timing
// system. web/e2e/eight-details.ts checks them on screen.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEAL, dealDelays } from '../src/ui/dealt-keys.js';
import { INTERFACE_MOTION } from '../src/ui/interface-motion.js';
import { grainFrameOffset } from '../src/player/atmosphere.js';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('detail 5: keys are dealt into a sheet', () => {
  it('deals at most six keys, however long the list is', () => {
    expect(DEAL.cap).toBe(6);
    expect(dealDelays(4)).toHaveLength(4);
    expect(dealDelays(40)).toHaveLength(6);
    expect(dealDelays(0)).toEqual([]);
  });

  it('the sheet lands first, then one key after another on an even beat', () => {
    const delays = dealDelays(6);
    expect(delays[0]).toBeGreaterThanOrEqual(INTERFACE_MOTION.stagger); // after the sheet has started to land
    for (let i = 1; i < delays.length; i++) expect(delays[i]! - delays[i - 1]!).toBe(DEAL.step);
    expect(DEAL.step).toBeGreaterThan(0);
    expect(DEAL.step).toBeLessThan(INTERFACE_MOTION.open);
  });

  it('is over within half a second, so nothing waits on it', () => {
    const last = dealDelays(6).at(-1)! + INTERFACE_MOTION.open;
    expect(last).toBeLessThanOrEqual(500);
  });

  it('a surface that arrives late keeps its own delay in front of the deal', () => {
    expect(dealDelays(2, 50)).toEqual([50 + DEAL.first, 50 + DEAL.first + DEAL.step]);
  });

  it('travels no further than a sheet does', () => {
    expect(DEAL.travel).toBeGreaterThan(0);
    expect(DEAL.travel).toBeLessThanOrEqual(INTERFACE_MOTION.screen);
  });

  it('is finite paint: no timers, no loops, no filter, and it never locks input', () => {
    const source = read('../src/ui/dealt-keys.ts').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(source).not.toMatch(/setInterval|requestAnimationFrame|setTimeout/);
    expect(source).not.toMatch(/filter:|style\.filter|backdrop|inert|pointerEvents|pointer-events/); // (`.filter(` on a list is fine)
    expect(source).not.toMatch(/iterations/);
    expect(source).toMatch(/fill: 'backwards'/); // nothing lingers once a key has arrived
  });

  it('is asked for by the four lists the owner saw: difficulty and levels, tutorial levels, matches, achievements', () => {
    const html = read('../index.html');
    expect(html).toMatch(/<section id="levels"[^>]*data-ix-deal="#level-grid > \*"/);
    expect(html).toMatch(/<section id="sheet-tutorial"[^>]*data-ix-deal="#tutorial-levels > \*"/);
    expect(html).toMatch(/<div id="online-matches-panel"[^>]*data-ix-deal="#online-matches > li"/);
    expect(html).toMatch(/<section id="online-world-panel"[^>]*data-ix-deal="\.world-achievement"/);
  });
});

describe('detail 8: the film grain advances one frame per cut', () => {
  it('every frame sits somewhere else than the one before it', () => {
    let previous = grainFrameOffset(0);
    for (let n = 1; n <= 200; n++) {
      const next = grainFrameOffset(n);
      expect(Math.abs(next.x - previous.x) + Math.abs(next.y - previous.y)).toBeGreaterThanOrEqual(40);
      previous = next;
    }
  });

  it('moves by whole pixels inside one tile of the grain, so it is never blurred or stretched', () => {
    for (let n = 0; n <= 200; n++) {
      const { x, y } = grainFrameOffset(n);
      expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1024);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThan(1024);
    }
  });

  it('is the same film every time: frame n is always the same place', () => {
    expect(grainFrameOffset(7)).toEqual(grainFrameOffset(7));
    expect(grainFrameOffset(0)).toEqual({ x: 0, y: 0 }); // the first frame is the grain as it always was
  });

  it('keeps one opacity everywhere and runs no loop', () => {
    const source = read('../src/player/atmosphere.ts');
    expect(source).toMatch(/#futa04-film-grain \{[^}]*opacity: \.085;/);
    const code = source.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(code).not.toMatch(/setInterval/);
    expect(code).toMatch(/onSurfaceEnter\(/);
  });
});
