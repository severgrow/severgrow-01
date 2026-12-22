// Where the real final board goes in the result card's window (win-scene/final-board.ts).
import { describe, expect, it } from 'vitest';
import { finalBoardArea } from '../src/win-scene/final-board.js';

describe('the final board in its window', () => {
  const W = 330, H = 360; // about the classic board, in its own units
  for (const [w, h] of [[362, 560], [362, 200], [128, 128], [900, 500]] as const) it(`is whole and as large as it can be in ${w}x${h}`, () => {
    const a = finalBoardArea(w, h, W, H);
    expect(a.w / a.h).toBeCloseTo(W / H, 6);
    const k = a.w / W;
    expect(a.cx - a.w / 2).toBeGreaterThanOrEqual(5 * k);
    expect(a.cy - a.h / 2).toBeGreaterThanOrEqual(25 * k); // room for a crown over the highest hex
    expect(h - (a.cy + a.h / 2)).toBeGreaterThanOrEqual(9 * k); // room for the board's thickness
    expect(Math.min((w - a.w) / k - 12, (h - a.h) / k - 26 - 13)).toBeCloseTo(0, 6);
  });
});
