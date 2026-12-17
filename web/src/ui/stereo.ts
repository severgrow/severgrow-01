// STEREO (AAA pass item 1, owner 2026-12-16: "queue those yeah"): a sound comes from where it
// happens. A tile landing on the left of the board is heard a little to the left; a pile from where
// it sits. Subtle on purpose: the edges are STEREO_WIDTH from the centre, never a hard side, so both
// ears hear every sound (one earbud, a phone speaker or a mono setting loses nothing).
//
// Where a board sound sits is read from the board's own drawing (`centerOf`: orientation and
// rotation applied, arithmetic only), never from the page's layout, so placing a sound costs no
// layout. The piles use the boxes the step player has already measured for their flights.
import { getOrient, getRotation } from '../logic/orient.js';
import { centerOf } from './geom.js';

/** How far from the centre the edges of the board sound (a StereoPannerNode pan, -1..1). */
export const STEREO_WIDTH = 0.35;

/** The pan for `x` across a span: the span's left edge is -STEREO_WIDTH, its right edge +STEREO_WIDTH. */
export const panAcross = (x: number, left: number, right: number): number => {
  if (!Number.isFinite(x) || !(right > left)) return 0;
  const t = Math.max(-1, Math.min(1, ((x - left) / (right - left)) * 2 - 1));
  return Math.round(t * STEREO_WIDTH * 1000) / 1000 || 0;
};

/** The pan for a point on screen, across the window. */
export const panOnScreen = (x: number, width: number): number => panAcross(x, 0, width);

// The board's left and right edges, kept for the last board seen (one board per match) as it is
// drawn now: a turn or a new orientation mid-match (a phone turned on its side) measures them again.
let spanFor: readonly string[] | null = null;
let spanTag = '';
let span = { left: 0, right: 0 };
const spanOf = (keys: readonly string[]) => {
  const tag = `${getOrient()}:${getRotation()}:${centerOf(keys[0]!).x}`;
  if (keys !== spanFor || tag !== spanTag) {
    let left = Infinity, right = -Infinity;
    for (const k of keys) {
      const { x } = centerOf(k);
      if (x < left) left = x;
      if (x > right) right = x;
    }
    span = { left, right };
    spanFor = keys;
    spanTag = tag;
  }
  return span;
};

/** The pan for one hex: where it sits between the board's own left and right edges. */
export const boardPan = (keys: readonly string[], key: string): number => {
  if (!keys.length) return 0;
  const { left, right } = spanOf(keys);
  return panAcross(centerOf(key).x, left, right);
};

/** The pan for a group of hexes (a Bloom, a Blast): their middle. */
export const boardPanOf = (keys: readonly string[], targets: readonly string[]): number => {
  if (!keys.length || !targets.length) return 0;
  const { left, right } = spanOf(keys);
  let sum = 0;
  for (const k of targets) sum += centerOf(k).x;
  return panAcross(sum / targets.length, left, right);
};
