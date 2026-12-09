// CONTENT STUDIO — FOR SOMEONE WHO DOES NOT KNOW THE GAME (owner, 2026-12-09, ideas 4, 7 and 8). Pure
// choices for the showcase reel and the profile-grid preview; the page draws them
// (web/src/studio/showcase.ts, grid-preview.ts).
import type { FormatId } from './script.js';

/** A profile grid shows three rows of three. */
export const GRID_CELLS = 9;

/** The next nine clips as a profile shows them once posted in order: the last one posted first. */
export const profileOrder = <T>(clips: readonly T[]): T[] => clips.slice(0, GRID_CELLS).reverse();

/** A reel made for a stranger: what the game is, then what it looks like at its best. */
export const SHOWCASE_FORMATS: readonly FormatId[] = Object.freeze(['howto', 'flip', 'comeback', 'spot']);

/**
 * The order a reel plays the page's clips in, as indexes into `formats`: How to Play first (-1 when
 * the page has none, and the reel makes one), then every other clip as it stands on the page.
 */
export const reelOrder = (formats: readonly FormatId[]): number[] => {
  const how = formats.indexOf('howto');
  return [how, ...formats.map((_, i) => i).filter((i) => i !== how)];
};

/** Where "Play FUTASAKU" goes: the game, with the source tag the admin page's sources count. */
export const PLAY_URL = 'https://futasaku.com/?from=studio';
