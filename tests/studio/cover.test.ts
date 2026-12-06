// CONTENT STUDIO — covers that survive the profile grid (owner, 2026-12-06: "do all 1-4").
//
// A profile grid on TikTok and on Instagram shows the MIDDLE of a 9:16 cover: 3:4 of it (a few
// places 4:5). The cover used to be the clip's first frame, whose display starts 156 px from the
// top: the grid cut the hook's first row and the mark. The cover is now its own picture, built from
// the same parts, with everything it says inside the window both apps keep.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Moment } from '../../src/studio/moments.js';
import { BOARD_FOOT, BOARD_HEAD, COLUMN, FORMATS, FRAME, LAYOUT, NAME_GAP, buildScript, hooksFor } from '../../src/studio/script.js';
import { momentsFor } from '../../src/studio/planner.js';
import { COVER, GRID_WINDOW, boardDistance, coverLines, coverMoment, coverSeries } from '../../src/studio/cover.js';

const library = JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[] };
const scripts = FORMATS.map((f) => buildScript(f, momentsFor(f, library.moments, new Set())!, { number: 14 }));

describe('the window a profile grid keeps', () => {
  it('is the middle three quarters of the frame (3:4), and the middle 4:5 inside it', () => {
    expect(GRID_WINDOW.threeFour).toEqual({ top: 240, bottom: 1680 });
    expect((GRID_WINDOW.threeFour.bottom - GRID_WINDOW.threeFour.top) / FRAME.w).toBeCloseTo(4 / 3, 5);
    expect(GRID_WINDOW.fourFive).toEqual({ top: 285, bottom: 1635 });
    expect((GRID_WINDOW.fourFive.bottom - GRID_WINDOW.fourFive.top) / FRAME.w).toBeCloseTo(5 / 4, 5);
  });

  it('the old cover (the first frame) did not fit it: the display began above the window', () => {
    expect(LAYOUT.slots.hook.y).toBeLessThan(GRID_WINDOW.threeFour.top);
    expect(LAYOUT.slots.mark.y + LAYOUT.slots.mark.h).toBeLessThan(GRID_WINDOW.threeFour.top);
  });
});

describe('the cover\'s layout', () => {
  const inside = (r: { y: number; h: number }, w: { top: number; bottom: number }): boolean => r.y >= w.top && r.y + r.h <= w.bottom;

  it('the hook, the number and the mark are inside the 4:5 window, so inside every grid', () => {
    for (const box of [COVER.hook, COVER.series, COVER.mark]) {
      expect(inside(box, GRID_WINDOW.fourFive)).toBe(true);
      expect(inside(box, GRID_WINDOW.threeFour)).toBe(true);
    }
  });

  it('the whole board is inside the 3:4 window', () => {
    expect(COVER.boardHead).toBe(BOARD_HEAD + COVER.shift);
    expect(COVER.boardFoot).toBe(BOARD_FOOT + COVER.shift);
    expect(COVER.boardHead).toBeGreaterThanOrEqual(GRID_WINDOW.threeFour.top);
    expect(COVER.boardFoot).toBeLessThanOrEqual(GRID_WINDOW.threeFour.bottom - 24);
  });

  it('keeps the page\'s own manners: one centre line, the page\'s gap under the display, the board at its own size', () => {
    expect(COVER.hook.x + COVER.hook.w / 2).toBe(COLUMN.centre);
    expect(COVER.hook.w).toBe(LAYOUT.slots.hook.w);
    expect(COVER.boardHead - (COVER.hook.y + COVER.hook.h)).toBe(NAME_GAP);
    // the display is taller than a clip's, so the words on it can be bigger
    expect(COVER.hook.h).toBeGreaterThan(LAYOUT.slots.hook.h);
    expect(COVER.ledMax).toBeGreaterThan(4.4);
  });

  it('the number and the mark mirror each other in the two empty corners under the board', () => {
    expect(COVER.series.y).toBe(COVER.mark.y);
    expect(COVER.series.h).toBe(COVER.mark.h);
    expect(COVER.series.w).toBe(COVER.mark.w);
    expect(COVER.series.x).toBe(FRAME.w - (COVER.mark.x + COVER.mark.w));
    for (const box of [COVER.series, COVER.mark]) {
      for (const [x, y] of [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]] as const) {
        expect(boardDistance(x, y, COVER.shift), `${x},${y}`).toBeGreaterThanOrEqual(12);
      }
    }
  });

  it('boardDistance is 0 or less on the board and grows away from it', () => {
    expect(boardDistance(LAYOUT.board.cx, LAYOUT.board.cy)).toBeLessThan(0);
    expect(boardDistance(LAYOUT.board.cx, LAYOUT.board.cy + 164, 164)).toBeLessThan(0);
    expect(boardDistance(4, 4)).toBeGreaterThan(300);
    expect(boardDistance(4, LAYOUT.board.cy)).toBeGreaterThan(boardDistance(60, LAYOUT.board.cy));
  });
});

describe('what a cover says', () => {
  it('the clip\'s own hook, in its own rows', () => {
    for (const s of scripts) {
      const lines = coverLines(s);
      expect(lines.join(' '), s.id).toBe(s.hookText);
      expect(lines.length, s.id).toBeLessThanOrEqual(2);
      expect(hooksFor(s.format, s.scenes.map((sc) => library.moments.find((m) => m.id === sc.momentId)!)).map((l) => l.join(' ')), s.id).toContain(lines.join(' '));
    }
  });

  it('the series number, three figures', () => {
    expect(coverSeries(scripts[0]!)).toEqual({ label: 'No.', digits: '014' });
    expect(coverSeries({ ...scripts[0]!, number: 7 })).toEqual({ label: 'No.', digits: '007' });
    expect(coverSeries({ ...scripts[0]!, number: 123 })).toEqual({ label: 'No.', digits: '123' });
  });
});

describe('which moment of the clip a cover shows', () => {
  const asks = new Set(['spot', 'emh', 'ab', 'blitz']);

  it('a clip that asks a question shows the question, never the answer', () => {
    for (const s of scripts.filter((x) => asks.has(x.format))) expect(coverMoment(s), s.id).toBe(0);
  });

  it('every other clip shows its biggest count, fully counted and still on the board', () => {
    for (const s of scripts.filter((x) => !asks.has(x.format))) {
      const t = coverMoment(s);
      expect(s.counts.length, s.id).toBeGreaterThan(0);
      const biggest = Math.max(...s.counts.map((c) => Math.abs(c.ticks.at(-1)!.n)));
      const shown = s.counts.filter((c) => t >= c.ticks.at(-1)!.at && t < c.leave);
      expect(shown.length, s.id).toBeGreaterThan(0);
      expect(Math.max(...shown.map((c) => Math.abs(c.ticks.at(-1)!.n))), s.id).toBe(biggest);
      expect(t, s.id).toBeGreaterThan(0);
      expect(t, s.id).toBeLessThan(s.endCard.from);
    }
  });

  it('is a time of the clip itself, so the board on a cover is a real position of that game', () => {
    for (const s of scripts) {
      expect(coverMoment(s)).toBeGreaterThanOrEqual(0);
      expect(coverMoment(s)).toBeLessThanOrEqual(s.durationMs);
    }
  });

  it('a clip with nothing counted keeps its first frame', () => {
    expect(coverMoment({ ...scripts.find((s) => s.format === 'flip')!, counts: [] })).toBe(0);
  });
});
