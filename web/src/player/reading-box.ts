// WHERE A READING WINDOW STANDS OVER THE COCKPIT. Match Intel (the bulb) has always opened here, and
// the PACT window opens in the same place (owner, 2026-12-19: "a dark glass window that opens at the
// bulb icon"): over the dock, 6px in from its sides, rising up to READING_LIFT above it so about half
// the map stays in view while the words are read. Pure arithmetic (web/tests/reading-box.test.ts).
import type { PlacedBox } from './clear-of-mark.js';

/** How far a reading window may rise above the cockpit, bounded by the screen. */
export const READING_LIFT = 112;

type DockBox = { left: number; top: number; width: number; height: number };

/** The window's box for a dock at `dock` on a `vw` x `vh` screen (`lift` 0: no higher than the dock). */
export const readingBox = (dock: DockBox, vw: number, vh: number, lift = READING_LIFT): PlacedBox => {
  const up = Math.min(lift, Math.max(0, Math.round(dock.top - 8)));
  return {
    left: Math.max(6, dock.left + 6),
    width: Math.max(0, Math.min(vw - 12, dock.width - 12)),
    top: Math.max(6, dock.top + 4 - up),
    height: Math.max(140, Math.min(vh - dock.top - 8 + up, dock.height - 8 + up, vh - 12)),
  };
};
