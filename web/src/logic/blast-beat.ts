// THE BLAST'S BEAT (owner, 2026-12-31: "blast feels too fast -- should have more waiting time and drop typa thing --- nothing
// too crazy but heavier impact feel"). One plan for the picture, the sound and the buzz:
//
//   lift   two Bombs rise over the tile while the room's light goes down
//   hang   they stand there, and nothing else happens: the wait
//   drop   they fall, faster and faster
//   stop   contact: everything holds still for a tenth of a second
//   fall   then the land goes, ring after ring
//
// Pure: no clock, no DOM. With Reduce motion the Blast lands at once, as it always did.
import { MOTION, PINNED } from './motion.js';

/** The shortest a Blast holds the screen, ms at Normal speed (it is the heaviest move in the game). */
export const BLAST_FLOOR = 640;

export type BlastBeat = {
  /** When the Bombs stop rising, start to fall, and hit: ms from the start at Normal speed. */
  up: number; drop: number; hit: number;
  /** When the ring `r` away from the target starts to go. */
  fallAt: (r: number) => number;
  /** The whole beat. */
  hold: number;
};
export const blastBeat = (rings: number, still = false): BlastBeat => {
  const up = still ? 0 : PINNED.blastLift, drop = up + (still ? 0 : PINNED.blastHang), hit = drop + (still ? 0 : PINNED.blastDrop);
  const fallAt = (r: number): number => hit + PINNED.blastStop + Math.min(r, 9) * PINNED.blastRing;
  return { up, drop, hit, fallAt, hold: Math.round(Math.max(BLAST_FLOOR, Math.min(PINNED.blastMax, fallAt(rings) + MOTION.move * 1.15 + 160))) };
};

export type BombLook = {
  /** Height over the tile, in hex radii; size (1 = resting on it); how solid. */
  lift: number; scale: number; alpha: number;
  /** The shadow under them: its size and depth. Small and dark is close to the ground. */
  shade: number; dark: number;
};
/** The most the Bombs rise, in hex radii. */
export const BLAST_HEIGHT = 1.5;
const out = (x: number): number => 1 - (1 - x) ** 3;

/** How the two Bombs look `t` ms into the beat, up to the hit. */
export const bombLook = (t: number, b: BlastBeat): BombLook => {
  const at = (h: number, alpha: number): BombLook => ({ lift: BLAST_HEIGHT * h, scale: 1 + 0.3 * h, alpha, shade: 0.72 + 0.75 * h, dark: (0.62 - 0.34 * h) * alpha });
  if (t < b.up) { const p = out(t / b.up); return at(0.35 + 0.6 * p, Math.min(1, p * 1.4)); }
  // hanging, they still gain the last of their height, slower and slower: a held breath, not a freeze
  if (t < b.drop) return at(0.95 + 0.05 * out((t - b.up) / (b.drop - b.up)), 1);
  const p = b.hit > b.drop ? Math.min(1, (t - b.drop) / (b.hit - b.drop)) : 1;
  return at(1 - p * p * p, 1);
};
