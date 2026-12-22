// THE MATCH WINDOW ON A PHONE (owner, 2026-12-22: "On mobile - create equivalent, showing only in online
// games. Chat icon replaced with a planet button and the menu of chat planet as we have on desktop ... it
// takes over the whole cockpit area and cards - expanding a bit and making the board in game a bit smaller
// in smooth zoom out. When window is closed the board smoothly zooms back in ... Must work in blitz too -
// so the slightly smaller board still shows moves of opponent").
//
// The one rule: YOU NEVER MISS A MOVE. The whole board stays in sight, a step back, and the window's own
// head says whose turn it is, the score and (in Blitz) the time. It is the desktop's window
// (app/desk-window.ts), held in the hand: same glass, same keys, same panes. These are its pure sums.
import type { DeskPaneId } from './desk-window-plan.js';

export const HAND = Object.freeze({
  /** Air at the window's sides and foot, and between the board and the window (px). */
  edge: 8,
  /** The board steps back to this at most ("a bit smaller"), and always at least a little. */
  step: 0.86,
  most: 0.92,
  /** A window lower than this cannot hold a conversation; with the keyboard up it may. */
  least: 288,
  leastTyping: 190,
  /** The board is never smaller than this, even over a keyboard: a move must still read. */
  smallest: 0.42,
  /** The step back, and the step in again (ms): one long breath out, a quicker one in. */
  openMs: 380,
  closeMs: 300,
  /** Drag the head down this far (px) and the window goes. */
  dragAway: 64,
} as const);

export type HandScreen = {
  readonly width: number;
  /** What can be seen now: the keyboard takes the foot of it (visualViewport). */
  readonly viewTop: number;
  readonly viewBottom: number;
  readonly typing: boolean;
  /** The home bar's inset (px). */
  readonly safeBottom: number;
  /** The header's lowest mark. */
  readonly headBottom: number;
  /** The board as drawn at rest. */
  readonly boardTop: number;
  readonly boardBottom: number;
  /** The cockpit's top at rest: the window always covers all of it. */
  readonly dockTop: number;
};

export type HandBox = {
  readonly left: number; readonly top: number; readonly width: number; readonly height: number;
  /** How far the board steps back. */
  readonly scale: number;
  /** Where its middle then lies (px on the screen): the middle of the space above the window. */
  readonly boardMiddle: number;
};

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export const handWindowBox = (s: HandScreen): HandBox => {
  const bottom = Math.round(s.viewBottom - (s.typing ? HAND.edge : Math.max(HAND.edge, s.safeBottom)));
  const roof = Math.max(s.headBottom, s.viewTop) + HAND.edge;
  const tall = Math.max(1, s.boardBottom - s.boardTop);
  // The window's top: right under the board a step back, over the whole cockpit, never too low to talk in.
  const wanted = Math.min(roof + tall * HAND.step + HAND.edge, s.dockTop - HAND.edge);
  const lowest = bottom - (s.typing ? HAND.leastTyping : HAND.least);
  const top = Math.round(Math.max(Math.min(wanted, lowest), roof + tall * HAND.smallest + HAND.edge));
  const room = top - HAND.edge - roof;
  return {
    left: HAND.edge,
    top,
    width: Math.round(s.width - 2 * HAND.edge),
    height: Math.max(0, bottom - top),
    scale: clamp(room / tall, HAND.smallest, HAND.most),
    boardMiddle: roof + room / 2,
  };
};

/**
 * Where to pin the board (px from its box's top) so that scaling it by `scale` also carries its middle
 * to `middle`: one number moves, so the whole step is the compositor's.
 */
export const pinFor = (boxTop: number, boardMiddle: number, scale: number, middle: number): number =>
  scale >= 1 ? 0 : (middle - boxTop - (boardMiddle - boxTop) * scale) / (1 - scale);

/** The pane it opens on: a waiting message first, then where the player last was, then the chat. */
export const handOpeningPane = (panes: readonly DeskPaneId[], o: { unread: boolean; remembered: DeskPaneId | null }): DeskPaneId | null => {
  if (o.unread && panes.includes('chat')) return 'chat';
  if (o.remembered && panes.includes(o.remembered)) return o.remembered;
  return panes.includes('chat') ? 'chat' : panes[0] ?? null;
};
