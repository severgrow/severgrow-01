/**
 * When the score bar must fit its names again (app/lessons.ts renderHud -> app/layout.ts fitHudNames).
 * The fit forces a layout read, so it runs only when the scores or a class on <html> that can change
 * the bar's width changed. These flags flip on everyday taps but only start or stop animations and
 * fade the guide (web/tests/score-fit-key.test.ts reads every rule that uses them), so they are left
 * out of the key. `fan-awake` is set by every touch on the cards or piles (it only makes a see-through
 * fan solid again), so with it in the key each such tap re-measured the bar.
 */
export const MOTION_ONLY_FLAGS = ['futa04-move-active', 'idle-urgency', 'gd-tired', 'fan-awake', 'bulb-answer'] as const;

const IGNORED: ReadonlySet<string> = new Set(MOTION_ONLY_FLAGS);

export function scoreFitKey(scores: readonly [number, number], className: string): string {
  const classes = className.split(/\s+/).filter((c) => c && !IGNORED.has(c));
  return `${scores[0]}:${scores[1]}:${classes.join(' ')}`;
}
