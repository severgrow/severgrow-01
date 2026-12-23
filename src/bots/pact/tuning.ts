// The PACT bots' numbers, set by the practice games of src/sim/pact-powers.ts (docs/PACT.md section 8).
import type { PowerId } from '../../pact/index.js';

/** What a power must be worth to be spent, in points: early in the match, and at its very end. */
export const NEED: Record<PowerId, [number, number]> = {
  double: [6, 1], bridge: [7, 1], wall: [10, 1], steal: [8, 1], hold: [0, 0], fresh: [5, 3],
};
/** What a power promises at the pick: always, and per point of its best use on the board right now. */
export const PICK: Record<PowerId, [number, number]> & { spread: number } = {
  double: [2, 0], bridge: [1, 0.5], wall: [1, 0.5], steal: [1, 0.5], hold: [2, 0], fresh: [2, 0], spread: 3,
};
/** Guessing: from which own turn, how sure, and how often each power is still unspent by own turn 3, 4, 5... */
export const GUESS: { from: number; sure: [number, number]; still: Record<PowerId, number[]> } = {
  from: 5,
  sure: [0.8, 0.5],
  still: { double: [1], bridge: [1], wall: [1], steal: [1], hold: [1], fresh: [1] },
};
