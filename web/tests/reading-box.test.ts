// WHERE A READING WINDOW STANDS OVER THE COCKPIT. Match Intel (the bulb) has always opened here: over
// the dock, 6px in from its sides, rising up to 112px above it so about half the map stays in view.
// The PACT window (owner, 2026-12-19: "a dark glass window that opens at the bulb icon") opens in the
// very same place, so both come from this one rule.
import { describe, expect, it } from 'vitest';
import { READING_LIFT, readingBox } from '../src/player/reading-box.js';

const phone = { left: 0, top: 540, width: 390, height: 304 };

describe('readingBox: a reading window over the cockpit', () => {
  it('covers the dock 6px in from its sides and rises 112px above it', () => {
    expect(READING_LIFT).toBe(112);
    expect(readingBox(phone, 390, 844)).toEqual({ left: 6, width: 378, top: 540 + 4 - 112, height: 304 - 8 + 112 });
  });

  it('never rises past 8px under the top of the screen, nor grows taller than the screen', () => {
    const tall = { left: 0, top: 60, width: 390, height: 700 };
    const box = readingBox(tall, 390, 844);
    expect(box.top).toBe(64 - 52);
    expect(box.top + box.height).toBeLessThanOrEqual(844 - 6);
  });

  it('a dock with no room above keeps its own top, and is never shorter than 140px', () => {
    const low = { left: 500, top: 0, width: 344, height: 90 };
    const box = readingBox(low, 844, 390);
    expect(box.top).toBe(6);
    expect(box.height).toBe(140);
    expect(box.left).toBe(506);
  });

  it('stays inside the screen sideways', () => {
    const wide = { left: -10, top: 600, width: 900, height: 200 };
    const box = readingBox(wide, 800, 900);
    expect(box.left).toBe(6);
    expect(box.width).toBe(788);
  });

  it('lifts nothing when asked for no lift (the one-line guidance bulb)', () => {
    expect(readingBox(phone, 390, 844, 0)).toEqual({ left: 6, width: 378, top: 544, height: 296 });
  });
});
