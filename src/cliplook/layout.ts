// THE CLIP'S PAGE, SHARED WITH THE REPLAYS (owner, 2026-12-13: "start making replays look like
// current content clips"). Pure numbers and geometry, no DOM.
//
// The Content Studio's clips are the look a shared FUTASAKU video has: the mark in a band at the top,
// the dot display with the words, the board nearly as wide as the frame, the hand straight under it
// and FUTASAKU.COM in a band of the same height at the foot, all on one centre line. The game may
// never import the studio (web/tests/studio-route.test.ts), so the page lives here a second time, for
// the replay's video, poster and screen. These are the studio's own values (`src/studio/script.ts`,
// `cover.ts`, `fan.ts`), and `tests/cliplook/layout.test.ts` holds them equal, value for value,
// until the studio reads them from here itself.
import type { Card } from '../engine/index.js';

export const FRAME = Object.freeze({ w: 1080, h: 1920 });

export type Rect = { x: number; y: number; w: number; h: number };

/** The display, the board and the hand share these two edges, centred on the frame. */
export const COLUMN = Object.freeze({ left: 134, right: 946, centre: 540, width: 812 });

/** Words that sit beside the platforms' button rail keep to this narrower column. */
export const TEXT_COLUMN = Object.freeze({ left: 162, right: 918, width: 756 });

/** The board's own drawing is this many of its units wide and tall (the game's radius-3 board). */
export const BOARD_UNITS = Object.freeze({ w: 334, h: 367.7, pad: 1.985 });

/** The air between the display, the board and the hand: one size. */
export const NAME_GAP = 44;
/** The band above the display (the mark) and the band under the hand (the address): one height. */
export const BAND = 156;
/** The air left on each side of the board. */
export const BOARD_MARGIN = 36;

const HOOK = { y: BAND, h: 186 };
const BOARD_W = FRAME.w - 2 * BOARD_MARGIN;
const BOARD_SCALE = BOARD_W / BOARD_UNITS.w;
const BOARD_EDGE = (BOARD_UNITS.h / 2 - BOARD_UNITS.pad) * BOARD_SCALE;
const BOARD = { cx: 540, cy: Math.round(HOOK.y + HOOK.h + NAME_GAP + BOARD_EDGE), w: BOARD_W };
/** The highest and lowest pixel of the board's own edge. */
export const BOARD_HEAD = Math.round(BOARD.cy - BOARD_EDGE);
export const BOARD_FOOT = Math.round(BOARD.cy + BOARD_EDGE);
const HAND = { y: BOARD_FOOT + NAME_GAP, h: FRAME.h - BAND - (BOARD_FOOT + NAME_GAP) };
/** The capitals of the site's name. */
const NAME = { h: 38 };
/** The mark's height in its band. */
const MARK = { h: 60 };

export const LAYOUT = Object.freeze({
  board: BOARD,
  /** The board is only ever drawn inside this band. */
  boardBand: { top: HOOK.y + HOOK.h - 64, bottom: HAND.y + 96 },
  slots: {
    /** The mark, in the middle of the band above the display. */
    mark: { x: COLUMN.centre - 160, y: Math.round((BAND - MARK.h) / 2), w: 320, h: MARK.h },
    /** The display. */
    hook: { x: COLUMN.left, y: HOOK.y, w: COLUMN.width, h: HOOK.h },
    /** A thin timer in the air under the display. */
    bar: { x: COLUMN.left, y: HOOK.y + HOOK.h + 12, w: COLUMN.width, h: 4 },
    /** The top of this box is the top of the cards. */
    hand: { x: COLUMN.left, y: HAND.y, w: COLUMN.width, h: HAND.h },
    /** Exactly the capitals of the name, in the middle of the band under the hand. */
    watermark: { x: 290, y: Math.round(FRAME.h - BAND / 2 - NAME.h / 2), w: 500, h: NAME.h },
  } as Record<'mark' | 'hook' | 'bar' | 'watermark' | 'hand', Rect>,
});

/**
 * How far a point is from the board's big hexagon (negative inside it): the glow behind the board
 * follows this outline (the studio's `boardDistance`, src/studio/cover.ts).
 */
export const boardDistance = (x: number, y: number, dy = 0): number => {
  const r = LAYOUT.board.w * 0.468;
  let px = Math.abs(y - (LAYOUT.board.cy + dy));
  let py = Math.abs(x - LAYOUT.board.cx);
  const dot = Math.min(-0.8660254 * px + 0.5 * py, 0);
  px -= 2 * dot * -0.8660254;
  py -= 2 * dot * 0.5;
  px -= Math.max(-0.57735027 * r, Math.min(0.57735027 * r, px));
  py -= r;
  return py <= 0 ? -Math.hypot(px, py) : Math.hypot(px, py);
};

// ---- the hand ---------------------------------------------------------------------------------

/** A card's own proportions (the game's card art). */
export const CARD_ASPECT = 256 / 356;

export type Seat = { x: number; y: number; rot: number };

/**
 * THE FAN AT REST (the studio's `fanOf` with nothing moving): symmetric about the centre line and
 * wholly inside the hand's slot, its highest point the slot's top and its lowest the slot's bottom,
 * whatever the number of cards.
 */
export const fanSeats = (n: number): { w: number; h: number; seats: Seat[] } => {
  const slot = LAYOUT.slots.hand;
  const turn = (off: number): number => (off * Math.min(3.2, 20 / Math.max(1, n)) * Math.PI) / 180;
  const half = (w: number, h: number, rot: number): number => (h / 2) * Math.cos(rot) + (w / 2) * Math.abs(Math.sin(rot));
  const edge = turn((n - 1) / 2);
  const dip = (off: number): number => off * off * 1.3;
  const fit = (h: number): boolean => {
    const w = h * CARD_ASPECT;
    const top = slot.y + half(w, h, 0);
    return top + dip((n - 1) / 2) + half(w, h, edge) <= slot.y + slot.h;
  };
  let h = slot.h;
  while (h > 40 && !fit(h)) h -= 1;
  const w = h * CARD_ASPECT;
  const cy = slot.y + half(w, h, 0);
  const span = slot.w - w * Math.cos(edge) - h * Math.abs(Math.sin(edge));
  const gap = n > 1 ? Math.min(w * 0.94, span / (n - 1)) : 0;
  const seats = Array.from({ length: n }, (_, i): Seat => {
    const off = i - (n - 1) / 2;
    return { x: COLUMN.centre + off * gap, y: cy + dip(off), rot: (off * Math.min(3.2, 20 / Math.max(1, n)) * Math.PI) / 180 };
  });
  return { w, h, seats };
};

/** The hand reads from the smallest number to the biggest; equal numbers keep their colours together. */
export const sortHand = (cards: readonly Card[]): Card[] => [...cards].sort((a, b) => a.rank - b.rank || (a.suit ?? 9) - (b.suit ?? 9) || a.id - b.id);

// ---- timing ---------------------------------------------------------------------------------------

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));
export const easeOut = (p: number): number => 1 - (1 - clamp01(p)) ** 3;
export const easeInOut = (p: number): number => {
  const x = clamp01(p);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};

/** The display's lights (the studio's `Tone`). */
export type Tone = 'ivory' | 'amber' | 'green' | 'red' | 'cyan' | 'pink';
