// The PACT bots' numbers, set by the practice games of src/sim/pact-powers.ts (docs/PACT.md section 8).
import type { PowerId } from '../../pact/index.js';

/** What a power must be worth to be spent, in points: early in the match, and at its very end. */
export const NEED: Record<PowerId, [number, number]> = {
  double: [6, 1], bridge: [7, 1], wall: [10, 1], steal: [8, 1], hold: [0, 0], fresh: [5, 3],
};
/** What a power promises at the pick: always, and per point of its best use on the board right now. */
export const PICK: Record<PowerId, [number, number]> & { spread: number } = {
  double: [2, 0], bridge: [1.6, 0.4], wall: [1.8, 0], steal: [1.8, 0.1], hold: [2.2, 0], fresh: [2, 0], spread: 3,
};
/** Guessing: from which own turn, how sure, and how often each power is still unspent by own turn 3, 4, 5... */
export const GUESS: { from: number; sure: [number, number]; still: Record<PowerId, number[]> } = {
  from: 5,
  sure: [0.55, 0.4],
  still: {
    double: [1, 1, 0.97, 0.84, 0.74, 0.62, 0.44, 0.26, 0.2, 0.14],
    bridge: [1, 1, 0.98, 0.98, 0.93, 0.91, 0.74, 0.44, 0.33, 0.2],
    wall: [1, 0.91, 0.82, 0.7, 0.54, 0.38, 0.22, 0.08, 0.03],
    steal: [1, 0.82, 0.69, 0.56, 0.44, 0.31, 0.16, 0.05, 0.04],
    hold: [1, 1, 0.77, 0.49, 0.33, 0.22, 0.14, 0.1, 0.09],
    fresh: [1, 0.68, 0.53, 0.45, 0.35, 0.25, 0.17, 0.14, 0.13],
  },
};
