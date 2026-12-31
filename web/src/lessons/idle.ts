// THE SAFETY NET'S CLOCK — three calm steps, reset by any touch.
//
// 6 s WHISPER, 12 s GUIDE, 20 s the light guide (pointer + glow, no heavy dim). It holds no game
// rule: it only reports which step the player has been quiet through, so the UI can raise the tier
// for that moment. A new touch resets it to zero.
export const IDLE_STEPS_MS = Object.freeze([6_000, 12_000, 20_000] as const);

/**
 * THE NEW START'S PACE, levels 4-10 (owner, 2026-12-31: "Up to level 10 the screen can show what to do a bit after
 * increasing idle, maxing at 7s or so"). For each level: the thing to touch glows, then the lights go down and the
 * hand shows the move, then the hand once more. The wait grows as the player does; nobody waits more than 7 s for the
 * move. Three quick moves in a row say this player knows: they get level 10's wait until they slow down.
 */
const PACE: Readonly<Record<number, readonly [number, number, number]>> = Object.freeze({
  4: [1_500, 3_000, 9_000], 5: [2_000, 3_800, 10_000], 6: [2_500, 4_600, 11_000], 7: [3_200, 5_400, 12_000],
  8: [4_000, 6_200, 13_000], 9: [4_500, 7_000, 14_000], 10: [5_000, 7_000, 14_000],
});
export const FLUENT_MS = 2_600;
/** `last`: how long the player's latest steps took, newest last. */
export const paceSteps = (level: number, last: readonly number[]): readonly number[] =>
  last.length >= 3 && last.slice(-3).every((ms) => ms < FLUENT_MS) ? PACE[10]! : PACE[level] ?? PACE[10]!;

/**
 * A staged game (1-3). A new step is lit at once, so its first step is a reminder: the hand again, and a line of words
 * if it has one. A known step (`leave`, first-games/plan.ts): the glow, then the hand and the words, then once more.
 */
export const stagedSteps = (leave: { glow: number; show: number } | null): readonly number[] =>
  leave ? [leave.glow, leave.show, leave.show + 8_000] : [4_500, 10_000, 20_000];

export type IdleStage = 0 | 1 | 2 | 3;

export type IdleWatch = {
  /** Begin (or restart) from zero. */
  reset: () => void;
  /** Stop without changing the stage (leaving the level, opening a sheet). */
  stop: () => void;
  stage: () => IdleStage;
};

/**
 * `onStage` runs on every step (1 at 6 s, 2 at 12 s, 3 at 20 s). The timers are the platform's,
 * passed in so a test can drive them with fake timers; the production caller uses the defaults.
 */
export const createIdleWatch = (
  onStage: (stage: IdleStage) => void,
  timers: Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'> = globalThis,
  steps: () => readonly number[] = () => IDLE_STEPS_MS,
): IdleWatch => {
  let handles: ReturnType<typeof setTimeout>[] = [];
  let stage: IdleStage = 0;
  const stop = () => {
    for (const h of handles) timers.clearTimeout(h);
    handles = [];
  };
  const reset = () => {
    stop();
    stage = 0;
    steps().forEach((ms, i) => {
      handles.push(timers.setTimeout(() => {
        stage = (i + 1) as IdleStage;
        onStage(stage);
      }, ms));
    });
  };
  return { reset, stop, stage: () => stage };
};
