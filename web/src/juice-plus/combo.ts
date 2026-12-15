// JUICE PASS 7: good moves in a row build up (/test only; docs/JUICE-PLUS.md). A turn of mine with a
// cut, a take or a Bloom is a good turn. From the second good turn in a row a small glass note follows
// it, one step up the key each time, capped. My turns are every other turn number, so a gap of more
// than two is a quiet turn between: the count starts again. The landing's own note is never moved.
import type { Player } from '../../../src/engine/index.js';
import type { Step } from '../logic/anim.js';

export const COMBO = Object.freeze({
  /** the count stops climbing here */
  maxLevel: 4,
  /** level 2 plays step 5, level 3 step 6, level 4 step 7 */
  baseStep: 3,
  /** after the landing or the cut */
  delayS: 0.14,
  gain: 1.2,
});

/** Is this step a good move of `me`'s: a Bloom, a take, or a cut of theirs? */
export const goodStep = (step: Step, me: Player): boolean => {
  if (step.k === 'grow') return step.player === me && (step.style === 'bloom' || step.tiles.some((t) => t.replaced));
  if (step.k === 'sever') return step.by === me && step.player !== me;
  return false;
};

export const comboTracker = () => {
  let lastTurn: number | null = null;
  let level = 0;
  return {
    /** A good action on turn `turn`: the run's length now, or 0 when this turn was counted already. */
    good(turn: number): number {
      if (turn === lastTurn) return 0;
      level = lastTurn !== null && turn === lastTurn + 2 ? Math.min(COMBO.maxLevel, level + 1) : 1;
      lastTurn = turn;
      return level;
    },
  };
};

/** The note for a run of `level` good turns, or null (the first good turn is silent). */
export const comboStep = (level: number): number | null =>
  level < 2 ? null : Math.min(8, COMBO.baseStep + Math.min(level, COMBO.maxLevel));
