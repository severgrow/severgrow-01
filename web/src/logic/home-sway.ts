// AAA ITEM 8: A SMALL MOVE BEFORE AND AFTER (owner, 2026-12-16: "queue those yeah"; the item read
// "card dip, tile bounce, a tree's single sway").
//
// The audit found most of it already in the game and tuned by the owner:
//   before  the card dips under the finger as it is pressed (logic/press.ts: 1.5-3 px by weight),
//           and the throw is a flick that is fastest as it leaves the hand (ui/throw-boomerang.ts);
//           a wind-up in front of it would slow the throw the owner asked to be snappy.
//   after   a grown tile lands a touch over size and gives one pixel before it rests (the grow
//           pop), a Bloom bows as one, and the hand closes its gap with a weight-scaled overshoot.
// The one beat missing was the tree: a tile landing right beside a home moved nothing at the home.
//
// THE TREE'S SINGLE SWAY. A home that is a plant (the Garden and Sakura trees, the Cap mushrooms)
// leans once away from a tile that lands beside it, gives a hair back the other way, and is still.
// It is a skew about the home's base, the same gesture as the grass and the terrarium's moss
// (style.css `amb-sway`, `tr-sway`): the ground under the plant stays planted while its top moves,
// which a rotation would not do (it would tip the hex ground with it). A volcano, a whirlpool, a
// reactor, a dune or the void does not sway.
//
// Presentation only and pure: the page plays what this returns (ui/flourish-fx.ts `homeSway`). It
// adds nothing to a step's length, never loops, and does nothing with Reduce motion or Speed off.
import { hexDistance, parseKey } from '../../../src/engine/index.js';

export const HOME_SWAY = Object.freeze({
  /** The whole sway, ms at Normal speed. With `startAt` it ends inside the grow step's own wait. */
  ms: 220,
  /** It starts as the tile arrives: this share into the tile's pop (MOTION.move). */
  startAt: 0.6,
  /** The peak lean, degrees of skew, for a tile straight to the side. A hair, not a gust. */
  deg: 2.4,
  /** Where the lean peaks, and where it has given back this share of it the other way. */
  peakAt: 0.3,
  give: 0.25,
  giveAt: 0.68,
  /** A tile straight above or below leans the home this share of the full lean, to a side fixed by its hex. */
  upright: 0.5,
});

/** The sets whose home is a plant. */
export const SWAYING_SETS = Object.freeze(['forest', 'sakura', 'cap'] as const);

export const swaysFor = (set: string): boolean => (SWAYING_SETS as readonly string[]).includes(set);

/** A side (+1 or -1) fixed by the hex, so the same tile always leans the home the same way. */
const sideOf = (key: string): 1 | -1 => {
  let h = 7;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return (h >>> 0) % 2 === 0 ? 1 : -1;
};

/**
 * The lean, in degrees of `skewX` about the home's base. SVG's y runs down, so with the pivot at the
 * base a point above it has a negative y and `skewX(+a)` moves it LEFT: a tile on the right (dx > 0)
 * gets a positive lean, and the home leans away from it. The lean follows the tile's sideways share;
 * a tile straight above or below (no sideways share) still sways it, half as far, to a fixed side.
 */
export const swayLean = (dx: number, dy: number, tileKey: string): number => {
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return 0;
  const across = dx / len;
  if (Math.abs(across) < 0.2) return HOME_SWAY.deg * HOME_SWAY.upright * sideOf(tileKey);
  return HOME_SWAY.deg * across;
};

const deg = (d: number): string => `skewX(${Number(d.toFixed(2))}deg)`;

/**
 * One lean, one give, still. Played on an even clock (`easing: 'linear'`) with the shape in the
 * frames: a quick lean that decelerates into its peak, an eased return through upright to the give,
 * and a soft rest.
 */
export const swayFrames = (lean: number): Keyframe[] => [
  { transform: deg(0), easing: 'cubic-bezier(0.2, 0.9, 0.2, 1)' },
  { transform: deg(lean), offset: HOME_SWAY.peakAt, easing: 'cubic-bezier(0.45, 0, 0.3, 1)' },
  { transform: deg(-lean * HOME_SWAY.give), offset: HOME_SWAY.giveAt, easing: 'cubic-bezier(0.2, 0.9, 0.2, 1)' },
  { transform: deg(0) },
];

/** The homes (by index in `homes`) one hex away from `tileKey`. */
export const homesBeside = (tileKey: string, homes: readonly string[]): number[] => {
  const at = parseKey(tileKey);
  const out: number[] = [];
  homes.forEach((home, i) => {
    if (hexDistance(parseKey(home), at) === 1) out.push(i);
  });
  return out;
};
