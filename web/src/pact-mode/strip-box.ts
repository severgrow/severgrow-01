// WHERE THE PACT STRIP STANDS: over the cockpit, its foot just above the cards, its head just under
// the board, so the two things you decide a pact from stay in view. Pure arithmetic
// (web/tests/pact-strip.test.ts). mode.ts reads the three edges once when the strip opens and when
// the screen changes size, never at rest.
import type { PlacedBox } from '../player/clear-of-mark.js';

type Box = { left: number; top: number; width: number; height: number };
/** The strip's height: never shorter than its words need, never taller than a glance. */
export const STRIP = { min: 136, max: 166, widest: 560, edge: 6, gap: 2 } as const;

/** `cards`: the hand's top edge; `board`: the board's bottom edge when it stands above the cockpit, else null. */
export const stripBox = (dock: Box, cards: number, board: number | null, vw: number): PlacedBox => {
  // it never lies on a tile when the screen has the room: the board ends where the strip begins
  const foot = Math.floor(cards - STRIP.gap);
  const room = board === null ? STRIP.max : Math.floor(foot - board);
  const height = Math.min(STRIP.max, Math.max(STRIP.min, room));
  const full = Math.min(vw - 2 * STRIP.edge, dock.width - 2 * STRIP.edge);
  const width = Math.max(0, Math.min(STRIP.widest, full));
  const left = Math.max(STRIP.edge, Math.round(dock.left + (dock.width - width) / 2));
  return { left, width, height, top: Math.max(STRIP.edge, foot - height) };
};
