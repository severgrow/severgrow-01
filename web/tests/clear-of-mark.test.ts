// The corner logo is drawn above every window and takes no taps (it must stay sharp over a veiled
// match). A window that shares its corner therefore has its Close key DRAWN UNDER the logo: the key
// works, but the player cannot see it. Owner, 2026-12-12: "Make sure x button that closes current
// window is visible on all phones ... player is stuck can't go back - should never happen".
// The in-match Rules sheet is placed by script, so its rule lives here as plain arithmetic.
import { describe, expect, it } from 'vitest';
import { belowTheMark } from '../src/player/clear-of-mark.js';

const mark = { left: 722, right: 786, top: 22, bottom: 44 };

describe('a script-placed window starts below the corner logo', () => {
  it('moves down, and keeps its foot where it was, when the logo sits on its top edge', () => {
    // The phone on its side: the Rules sheet stood at y 13 with its Close key right under the logo.
    const out = belowTheMark({ left: 472, top: 13, width: 326, height: 300 }, mark);
    expect(out.top).toBe(52); // 8px of air under the logo's foot
    expect(out.top + out.height).toBe(313); // the foot has not moved
    expect(out.left).toBe(472);
    expect(out.width).toBe(326);
  });

  it('leaves a window alone when the logo is wholly above it (the upright phone)', () => {
    const box = { left: 6, top: 410, width: 381, height: 400 };
    expect(belowTheMark(box, { left: 305, right: 387, top: 84, bottom: 110 })).toEqual(box);
  });

  it('leaves a window alone when the logo is beside it, not over it', () => {
    const box = { left: 60, top: 13, width: 300, height: 300 };
    expect(belowTheMark(box, mark)).toEqual(box);
  });

  it('leaves a window alone when there is no logo on the screen', () => {
    const box = { left: 472, top: 13, width: 326, height: 300 };
    expect(belowTheMark(box, null)).toEqual(box);
    expect(belowTheMark(box, { left: 0, right: 0, top: 0, bottom: 0 })).toEqual(box);
  });

  it('never squeezes the window below its smallest readable height', () => {
    const out = belowTheMark({ left: 472, top: 13, width: 326, height: 150 }, mark, 8, 140);
    expect(out.top).toBe(52);
    expect(out.height).toBe(140);
  });
});
