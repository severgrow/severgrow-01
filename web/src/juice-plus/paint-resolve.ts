// JUICE PASS 8: a painted Bloom resolves (/test only; docs/JUICE-PLUS.md). The hex that completes the
// shape is answered by a note a third (two steps) above its own, just after it, and the light
// Bloom-finish buzz. Every other hex keeps its one note (bloom-paint.ts `drawTick`).
import { HAPTICS } from '../logic/feedback.js';

export const PAINT_RESOLVE = Object.freeze({
  /** the resolve follows the last note by this much (seconds) */
  delayS: 0.07,
  /** a third above the last note */
  up: 2,
  gain: 1.1,
  buzz: HAPTICS.bloomFinish,
});

/** The resolve for hex `index` of a `tiles`-hex shape, or null while the shape is unfinished. */
export const paintResolve = (index: number, tiles: number, tune: readonly number[]): { step: number } | null => {
  if (index + 1 !== tiles) return null;
  const last = tune[index] ?? index;
  return { step: Math.min(8, Math.max(0, last + PAINT_RESOLVE.up)) };
};
