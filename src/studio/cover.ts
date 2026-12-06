// CONTENT STUDIO — THE COVER (pure): the picture a clip wears on a profile grid.
//
// Owner, 2026-12-06 (clip idea 1, "covers that survive the profile grid"). TikTok's and Instagram's
// profile grids show the MIDDLE of a 9:16 cover, full width: 3:4 of it (1080 x 1440; a few places
// show 4:5). The cover used to be the clip's first frame. Its display starts 156 px from the top, so
// the grid cut the hook's first row and the whole mark, and every cover showed a board before
// anything had happened.
//
// The cover is now its own picture, built from the clip's own parts (web/src/studio/render.ts,
// `drawCover`), with four things in the window both apps keep:
//   - the display, a little taller, with the clip's hook in bigger dots;
//   - the board, at its own size, at the clip's biggest moment (never the answer to a question);
//   - the series number, in the empty corner under the board on the left;
//   - the mark, mirrored in the corner on the right.
// Above and below the window there is only the background: nothing a grid can cut.
import { BOARD_FOOT, BOARD_HEAD, COLUMN, FRAME, LAYOUT, NAME_GAP, SAFE, textAlpha } from './script.js';
import type { ClipScript, Rect } from './script.js';

/** What a profile grid keeps of a 1080 x 1920 cover, top and bottom (it keeps the full width). */
export const GRID_WINDOW = Object.freeze({
  /** TikTok's profile grid, and Instagram's since January 2025. */
  threeFour: Object.freeze({ top: (FRAME.h - (FRAME.w * 4) / 3) / 2, bottom: (FRAME.h + (FRAME.w * 4) / 3) / 2 }),
  /** Instagram's feed preview of a Reel. Everything a cover SAYS is inside this one too. */
  fourFive: Object.freeze({ top: (FRAME.h - (FRAME.w * 5) / 4) / 2, bottom: (FRAME.h + (FRAME.w * 5) / 4) / 2 }),
});

const HOOK: Rect = { x: COLUMN.left, y: 290, w: COLUMN.width, h: 216 };
/** How far the board stands lower on a cover than in a clip: the page's own gap under the taller display. */
const SHIFT = HOOK.y + HOOK.h + NAME_GAP - BOARD_HEAD;
/** The two corners under the board's slanted lower edges, as far out as the platforms' safe side. */
const CORNER = { y: 1540, h: 88, w: 276 };

export const COVER = Object.freeze({
  hook: HOOK,
  /** The biggest the display's dots may be (a clip's are 4.4). */
  ledMax: 6.2,
  shift: SHIFT,
  boardHead: BOARD_HEAD + SHIFT,
  boardFoot: BOARD_FOOT + SHIFT,
  /** "No." over the three figures, set against the left and the foot of this box. */
  series: { x: SAFE.left, y: CORNER.y, w: CORNER.w, h: CORNER.h } as Rect,
  /** The mark, set against the right and the foot of this box. */
  mark: { x: FRAME.w - SAFE.left - CORNER.w, y: CORNER.y, w: CORNER.w, h: CORNER.h } as Rect,
  /** The capitals of "No." and the height of the figures, in px. */
  label: 18,
  figures: 62,
});

/**
 * How far a frame pixel is from the board's own outline (0 on it, negative inside it), in px. The
 * board is a hexagon of hexes standing on a point: this is the distance to that big hexagon, whose
 * flat sides are left and right, just inside the tips of the outer tiles. `dy` moves the board down
 * (a cover's board stands `COVER.shift` lower than a clip's).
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

/** The hook as the clip lights it on its first frame, row by row (and its light). */
export const coverHook = (script: ClipScript): { lines: string[]; tone: ClipScript['texts'][number]['tone']; tones?: ClipScript['texts'][number]['tones'] } => {
  const cue = script.texts.find((c) => c.slot === 'hook' && textAlpha(c, 0) === 1);
  if (!cue) return { lines: [script.hookText], tone: 'amber' };
  return { lines: [...cue.lines], tone: cue.tone, ...(cue.tones ? { tones: cue.tones } : {}) };
};
export const coverLines = (script: ClipScript): string[] => coverHook(script).lines;

/** "No. 014": the clip's place in its series, the one thing that tells two covers of a format apart at a glance. */
export const coverSeries = (script: Pick<ClipScript, 'number'>): { label: string; digits: string } => ({ label: 'No.', digits: String(script.number).padStart(3, '0') });

/** The formats that ask the viewer something: their cover is the question, never its answer. */
const ASKS: ReadonlySet<ClipScript['format']> = new Set(['spot', 'emh', 'ab', 'blitz']);
/** How long after its last tile a count is shown on the cover, in ms (fully counted, not yet leaving). */
const SETTLED_MS = 120;

/**
 * WHICH MOMENT OF THE CLIP THE COVER SHOWS, in ms. The biggest moment is the biggest count: the
 * instant the largest number of the clip has finished counting and still stands over its tiles,
 * with the board lit for that move. It is a time of the clip, so the board is a real position of
 * that game. A clip that asks a question keeps its first frame: the cover must not answer it.
 */
export const coverMoment = (script: ClipScript): number => {
  if (ASKS.has(script.format) || script.counts.length === 0) return 0;
  let best = script.counts[0]!;
  for (const c of script.counts) if (Math.abs(c.ticks.at(-1)!.n) > Math.abs(best.ticks.at(-1)!.n)) best = c;
  const full = best.ticks.at(-1)!.at;
  return Math.min(full + SETTLED_MS, Math.max(full, best.leave - 1), script.endCard.from - 1);
};
