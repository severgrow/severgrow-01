// JUICE PASS 9: the result score counts with soft ticks (/test only; docs/JUICE-PLUS.md).
// A tick follows the number as it changes, thinned so a big score never rattles: at most one tick
// every `gapMs` and `maxTicks` in all. The note steps up the key with the count's progress.

export const COUNT_TICK = Object.freeze({
  /** never two ticks closer than this */
  gapMs: 80,
  /** a 900 ms count gets at most this many */
  maxTicks: 9,
  /** soft: under the result motif */
  gain: 0.45,
  /** the wood voice has nine notes (ui/recorded.ts `land`) */
  notes: 9,
});

/** Returns the note step (0..8) to tick now, or null. `shown` is the sum of the numbers on screen. */
export type CountTicker = (now: number, shown: number, k: number) => number | null;

export function countTicker(): CountTicker {
  let last = Number.NEGATIVE_INFINITY;
  let prev = 0;
  let n = 0;
  return (now, shown, k) => {
    if (shown === prev) return null;
    prev = shown;
    if (n >= COUNT_TICK.maxTicks || now - last < COUNT_TICK.gapMs) return null;
    last = now;
    n++;
    return Math.max(0, Math.min(COUNT_TICK.notes - 1, Math.round(k * (COUNT_TICK.notes - 1))));
  };
}
