// THE SHARE CARD (owner redesign, 2026-11-12): a 1080x1350 picture of the result, made to be
// downloaded into a phone's gallery / Instagram 4:5. The card carries MINIMAL text — the result, the
// score and the two names — plus the product's own brand words. Everything geometric is pure, so
// each layout is checked against a win, a loss, a draw, a very long name and a three-digit score
// before any picture is rendered.
//
// The owner's four corrections (2026-11-12) are pinned here, not just in the picture:
//   · the page is an explicit GRID, and every box is a span of it (sums re-derived below);
//   · each name's centre x EQUALS its own score's centre x (layout A);
//   · layout A draws NO circle round the board (`planet.ring === false`, and the painter's disc/rim
//     are guarded by `ring`);
//   · only the product's two approved faces, with Fragment Mono at its one shipped weight.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RESULT } from '../../src/strings.js';
import {
  SHARE_CONTENT, SHARE_FONTS, SHARE_FONT_WEIGHTS, SHARE_GRID, SHARE_H, SHARE_LAYOUT, SHARE_LAYOUTS, SHARE_W,
  colSpan, colX, fittedSize, fit, fitName, namesOf, resultOf, rowSpan, rowY, shareLayout, textWidth,
} from '../src/logic/share.js';
import type { Box, ShareData, ShareText } from '../src/logic/share.js';
import { drawShareCard, ensureShareFonts, families, paintPlanet, paintText } from '../src/ui/sharecard.js';
import { overlaps } from '../src/logic/layout.js';
import { playGame } from './ui-helpers.js';

/** One real finished game, shared by every case (the layout copes with any board). */
const BASE = playGame(4);

const data = (o: Partial<ShareData> = {}): ShareData => ({
  game: 'Futasaku',
  title: RESULT.won,
  sub: 'vs WillowBirch',
  score: [24, 17],
  highlights: [],
  board: BASE.board,
  radius: BASE.config.boardRadius,
  me: 0,
  names: ['You', 'WillowBirch'],
  ...o,
});

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

/**
 * A 2D context that draws nothing and remembers everything: each call with its arguments, each
 * property written. Enough to say WHAT the painter asked the canvas for, never how it looks.
 */
const recordingContext = () => {
  const calls: { name: string; args: unknown[] }[] = [];
  const set: Record<string, unknown> = {};
  const gradient = { addColorStop: () => undefined };
  const g = new Proxy(set, {
    get: (target, name: string) => (name in target ? target[name] : (...args: unknown[]) => { calls.push({ name, args }); return gradient; }),
    set: (target, name: string, value) => { target[name] = value; calls.push({ name: `set ${name}`, args: [value] }); return true; },
  });
  return { g: g as unknown as CanvasRenderingContext2D, calls, set, named: (name: string) => calls.filter((c) => c.name === name) };
};

afterEach(() => { vi.unstubAllGlobals(); });
const inside = (b: Box) => b.x >= 0 && b.y >= 0 && b.x + b.w <= SHARE_W && b.y + b.h <= SHARE_H;
const centreX = (b: Box) => b.x + b.w / 2;

describe('the page grid (owner: "create a grid for it first")', () => {
  it('is 12 x 9 of 54 x 110, 84 px margin, 24 px gutter — and it exactly fills 1080 x 1350', () => {
    expect(SHARE_GRID).toEqual({ margin: 84, columns: 12, column: 54, rows: 9, row: 110, gutter: 24 });
    expect(SHARE_GRID.columns * SHARE_GRID.column + (SHARE_GRID.columns - 1) * SHARE_GRID.gutter + 2 * SHARE_GRID.margin).toBe(SHARE_W);
    expect(SHARE_GRID.rows * SHARE_GRID.row + (SHARE_GRID.rows - 1) * SHARE_GRID.gutter + 2 * SHARE_GRID.margin).toBe(SHARE_H);
    expect(SHARE_CONTENT).toEqual({ x: 84, y: 84, w: 912, h: 1182 });
  });

  it('column and row lines step by the column + gutter, and stay inside the content box', () => {
    expect(colX(0)).toBe(84);
    expect(colX(11) + SHARE_GRID.column).toBe(996);
    expect(rowY(0)).toBe(84);
    expect(rowY(8) + SHARE_GRID.row).toBe(1266);
    expect(colSpan(1, 4)).toEqual({ x: 162, w: 288 });
    expect(rowSpan(2, 2)).toEqual({ y: 352, h: 244 });
  });
});

describe('the share card layouts', () => {
  it('ships a pick, and the pick is one of the three', () => {
    expect(SHARE_LAYOUTS).toEqual(['a', 'b', 'c']);
    expect(SHARE_LAYOUTS).toContain(SHARE_LAYOUT);
    expect(SHARE_LAYOUT).toBe('a'); // the owner's pick, 2026-11-12
  });

  for (const id of SHARE_LAYOUTS) {
    for (const [name, d] of [
      ['a win', data()],
      ['a loss', data({ title: RESULT.lost })],
      ['a draw', data({ title: RESULT.draw, score: [18, 18] })],
      ['a very long name', data({ names: ['RYKTHEMAGNIFICENT', 'BartholomewQuicksilver'] })],
      ['a three-digit score', data({ score: [123, 99] })],
      ['an empty board', data({ board: {}, radius: 4 })],
    ] as const) {
      it(`${id}: ${name} — every piece fits inside 1080x1350 and nothing overlaps`, () => {
        const L = shareLayout(d, id);
        const boxes: Box[] = [...L.texts, L.planet];
        for (const b of boxes) expect(inside(b), JSON.stringify(b)).toBe(true);
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            expect(overlaps(boxes[i]!, boxes[j]!), `${i} ${j}: ${JSON.stringify(boxes[i])} / ${JSON.stringify(boxes[j])}`).toBe(false);
          }
        }
        for (const rule of L.rules) expect(inside(rule)).toBe(true);
        if (L.frame) expect(inside(L.frame)).toBe(true);
        // Nothing spills out of its own box either: the painted size fits the box's width.
        for (const t of L.texts) {
          const size = fittedSize(t.text, t.w, t.size, t.min, t.family, t.tracking);
          expect(textWidth(t.text, size, t.family, t.tracking)).toBeLessThanOrEqual(t.w + 1);
        }
      });
    }

    it(`${id}: the two names never spill out of their boxes, even at RYKTHEMAGNIFICENT length`, () => {
      const long = data({ names: ['RYKTHEMAGNIFICENT', 'BartholomewQuicksilver'] });
      const L = shareLayout(long, id);
      for (const t of [L.names.you, L.names.opp]) {
        const size = fittedSize(t.text, t.w, t.size, t.min, t.family, t.tracking);
        expect(size).toBeGreaterThanOrEqual(t.min);
        expect(textWidth(t.text, size, t.family, t.tracking)).toBeLessThanOrEqual(t.w + 1);
      }
      expect(fitName('You', 400, 30, 'ui')).toBe('You');
    });

    it(`${id}: the planet is a real board, small enough to sit inside its fit radius`, () => {
      const d = data();
      const L = shareLayout(d, id);
      expect(L.planet.cells.length).toBeGreaterThan(10);
      expect(L.planet.hex).toBeGreaterThan(4);
      for (const cell of L.planet.cells) {
        expect(Math.hypot(cell.x - L.planet.cx, cell.y - L.planet.cy) + L.planet.hex).toBeLessThanOrEqual(L.planet.r + 2);
      }
      expect(L.planet.y).toBeGreaterThanOrEqual(0);
      expect(L.planet.y + L.planet.h).toBeLessThanOrEqual(SHARE_H);
    });
  }

  it('each layout is a different composition, not a recolour', () => {
    const d = data();
    const centres = SHARE_LAYOUTS.map((id) => shareLayout(d, id).planet.cy);
    expect(new Set(centres).size).toBe(centres.length);
  });
});

describe('layout A: each name sits directly under its own score', () => {
  // The owner's most important correction (2026-11-12): the score reads 9 – 4, so the reader's own
  // name is centred under the 9 and the opponent's under the 4 — same column, same centre line.
  for (const [name, d] of [
    ['a win', data()],
    ['a loss', data({ title: RESULT.lost, score: [9, 21] })],
    ['a draw', data({ title: RESULT.draw, score: [16, 16] })],
    ['the longest name', data({ names: ['RYKTHEMAGNIFICENT', 'BartholomewQuicksilver'] })],
    ['a three-digit score', data({ score: [123, 99] })],
  ] as const) {
    it(`${name}: name centre x === own score centre x, on both sides`, () => {
      const L = shareLayout(d, 'a');
      expect(centreX(L.names.you)).toBe(centreX(L.score.you));
      expect(centreX(L.names.opp)).toBe(centreX(L.score.opp));
      // …and they really are different columns, i.e. the two sides are the two sides.
      expect(centreX(L.names.you)).toBeLessThan(centreX(L.score.dash));
      expect(centreX(L.names.opp)).toBeGreaterThan(centreX(L.score.dash));
      // The lockup is symmetric about the page's centre line.
      expect(Math.round(centreX(L.score.you) + centreX(L.score.opp))).toBe(SHARE_W);
    });
  }

  it('the scorecard uses the grid: 4 | 2 | 4 columns, one gutter under the number', () => {
    const L = shareLayout(data(), 'a');
    expect(L.score.you.x).toBe(colX(1));
    expect(L.score.you.w).toBe(colSpan(1, 4).w);
    expect(L.score.opp.x).toBe(colX(7));
    expect(L.score.dash.x).toBe(colX(5));
    // The name box is one grid gutter below the number's box, on the same columns.
    expect(L.names.you.y).toBe(L.score.you.y + L.score.you.h + SHARE_GRID.gutter);
    expect(L.names.you.x).toBe(L.score.you.x);
    expect(L.names.opp.x).toBe(L.score.opp.x);
  });
});

describe('layout A: no circle round the board (owner, 2026-11-12)', () => {
  it('the layout asks for no ring; B and C keep the disc they shipped with', () => {
    const d = data();
    expect(shareLayout(d, 'a').planet.ring).toBe(false);
    expect(shareLayout(d, 'b').planet.ring).toBe(true);
    expect(shareLayout(d, 'c').planet.ring).toBe(true);
  });

  it('the painter draws a circle round the board only for a layout that asks for the ring', () => {
    const d = data();
    /** Every arc the painter asks for at the planet's own centre: a drawn circle round the board. */
    const circles = (id: 'a' | 'b' | 'c') => {
      const p = shareLayout(d, id).planet;
      const ctx = recordingContext();
      paintPlanet(ctx.g, p, d.me);
      const round = ctx.named('arc').filter((c) => c.args[0] === p.cx && c.args[1] === p.cy);
      return { p, ctx, radii: round.map((c) => c.args[2]) };
    };
    // Layout A: no disc, no clipped disc edge (the thing that read as a line), no rim, no halo, no
    // sphere shading. The board itself is all there (every tile is a filled path).
    const a = circles('a');
    expect(a.radii).toEqual([]);
    expect(a.ctx.named('clip')).toEqual([]);
    expect(a.ctx.named('createRadialGradient')).toEqual([]);
    expect(a.ctx.named('fillRect')).toEqual([]);
    expect(a.ctx.named('fill').length).toBeGreaterThanOrEqual(a.p.cells.length);
    // B and C keep the four circles they shipped with: the disc, its clip, the rim and the halo.
    for (const id of ['b', 'c'] as const) {
      const ring = circles(id);
      expect(ring.radii, id).toEqual([ring.p.r, ring.p.r - 1.5, ring.p.r - 0.75, ring.p.r + 2.5]);
      expect(ring.ctx.named('clip'), id).toHaveLength(1);
      expect(ring.ctx.named('createRadialGradient'), id).toHaveLength(2);
    }
    // Either way the painter leaves the canvas as it found it.
    expect(a.ctx.named('save').length).toBe(a.ctx.named('restore').length);
  });
});

describe('the approved faces only (owner, 2026-11-12)', () => {
  const tokens = read('../src/fonts-futa04.css');

  it('the fallback stacks are the product’s own tokens, verbatim', () => {
    expect(tokens).toContain('--font-display: \'Besley\', Georgia, serif;');
    expect(tokens).toContain('--font-ui: \'Fragment Mono\', ui-monospace, monospace;');
    expect(SHARE_FONTS.display).toBe("'Besley', Georgia, serif");
    expect(SHARE_FONTS.ui).toBe("'Fragment Mono', ui-monospace, monospace");
  });

  it('every text asks for one of the two families, and Fragment Mono only at its shipped weight', () => {
    for (const id of SHARE_LAYOUTS) {
      for (const t of shareLayout(data(), id).texts) {
        expect(['display', 'ui']).toContain(t.family);
        if (t.family === 'ui') expect(SHARE_FONT_WEIGHTS.ui).toContain(t.weight);
        else expect(SHARE_FONT_WEIGHTS.display).toContain(t.weight);
      }
    }
  });

  it('the painter enforces it: a layout cannot smuggle in a synthesized bold', () => {
    const fonts = { display: 'DISPLAY-STACK', ui: 'UI-STACK' };
    const line = (o: Partial<ShareText>): ShareText => ({
      text: 'YOU WON', x: 100, y: 200, w: 600, h: 80, size: 40, min: 20, weight: 700, align: 'left',
      family: 'ui', tracking: 0, tone: 'bright', ...o,
    } as ShareText);
    const painted = (t: ShareText) => { const ctx = recordingContext(); paintText(ctx.g, t, fonts); return ctx; };
    // Fragment Mono ships 400 only: whatever a layout asks, a UI line is set at 400.
    for (const weight of [400, 600, 700, 800] as const) {
      expect(painted(line({ family: 'ui', weight })).set.font, `ui ${weight}`).toBe('400 40px UI-STACK');
    }
    // Besley's real ladder is passed through as asked.
    for (const weight of SHARE_FONT_WEIGHTS.display) {
      expect(painted(line({ family: 'display', weight })).set.font, `display ${weight}`).toBe(`${weight} 40px DISPLAY-STACK`);
    }
    // One line, inside its own box: anchored by its alignment, on the box's middle, no wider than it.
    const at = (align: ShareText['align']) => painted(line({ align })).named('fillText')[0]!.args;
    expect(at('left')).toEqual(['YOU WON', 100, 240, 600]);
    expect(at('center')).toEqual(['YOU WON', 400, 240, 600]);
    expect(at('right')).toEqual(['YOU WON', 700, 240, 600]);
    const one = painted(line({}));
    expect(one.named('fillText')).toHaveLength(1);
    expect(one.calls[0]!.name).toBe('save');
    expect(one.calls.at(-1)!.name).toBe('restore');
  });

  /** The page's font set: which faces answer, and when the set says it is ready. */
  const fontSet = (has: (probe: string) => boolean | 'reject') => {
    const asked: string[] = [];
    let settle!: () => void;
    const ready = new Promise<void>((resolve) => { settle = resolve; });
    const created: string[] = [];
    vi.stubGlobal('document', {
      documentElement: {},
      createElement: (tag: string) => { created.push(tag); throw new Error('the card must not be drawn'); },
      fonts: {
        ready,
        load: (probe: string) => {
          asked.push(probe);
          const answer = has(probe);
          return answer === 'reject' ? Promise.reject(new Error('network')) : Promise.resolve(answer ? [{}] : []);
        },
      },
    });
    return { asked, settle, created };
  };

  it('the card awaits the real faces before painting, and fails loudly if one never loads', async () => {
    // Every face is there: each of the two families is asked for by name at a real weight, and the
    // card still waits for the page's font set to settle.
    const all = fontSet(() => true);
    let done = false;
    const waiting = ensureShareFonts().then(() => { done = true; });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(done).toBe(false);
    all.settle();
    await waiting;
    expect(done).toBe(true);
    expect(all.asked.length).toBeGreaterThanOrEqual(2);
    for (const probe of all.asked) expect(probe).toMatch(/^(600|700|800) \d+px "Besley"$|^400 \d+px "Fragment Mono"$/);
    expect(all.asked.some((probe) => probe.includes('"Besley"'))).toBe(true);
    expect(all.asked.some((probe) => probe.includes('"Fragment Mono"'))).toBe(true);

    // A face that never arrives (an empty answer, or a failed download) stops the card, by name.
    const noMono = fontSet((probe) => !probe.includes('Fragment Mono'));
    noMono.settle();
    await expect(ensureShareFonts()).rejects.toThrow(/faces did not load \(.*Fragment Mono 400/);
    const offline = fontSet((probe) => (probe.includes('Besley') ? 'reject' : true));
    offline.settle();
    await expect(ensureShareFonts()).rejects.toThrow(/Besley 600/);

    // …and the picture is never started in a fallback face: no canvas is even created.
    const none = fontSet(() => false);
    none.settle();
    await expect(drawShareCard(data())).rejects.toThrow(/faces did not load/);
    expect(none.created).toEqual([]);
  });

  it('the families come from the product’s tokens, never from a string typed into the painter', () => {
    const tokensOf = (values: Record<string, string>) => {
      vi.stubGlobal('document', { documentElement: {} });
      vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => values[name] ?? '' }));
      return families();
    };
    expect(tokensOf({ '--font-display': " 'Besley', Georgia, serif ", '--font-ui': "'Fragment Mono', ui-monospace, monospace" }))
      .toEqual({ display: "'Besley', Georgia, serif", ui: "'Fragment Mono', ui-monospace, monospace" });
    expect(tokensOf({ '--font-display': 'A', '--font-ui': 'B' })).toEqual({ display: 'A', ui: 'B' });
    // A page without the tokens falls back to the declared stacks.
    expect(tokensOf({})).toEqual({ display: SHARE_FONTS.display, ui: SHARE_FONTS.ui });
  });
});

describe('what the card says', () => {
  it('reads the result from the product’s own three titles', () => {
    expect(resultOf(data({ title: RESULT.won }))).toBe('win');
    expect(resultOf(data({ title: RESULT.lost }))).toBe('loss');
    expect(resultOf(data({ title: RESULT.draw }))).toBe('draw');
    expect(resultOf(data({ title: RESULT.won, result: 'loss' }))).toBe('loss');
  });

  it('prints the real score and the two names, never a highlight', () => {
    const L = shareLayout(data(), 'a');
    expect(L.score.you.text).toBe('24');
    expect(L.score.opp.text).toBe('17');
    expect(L.texts.some((t) => t.text === 'YOU WON')).toBe(true);
    expect(L.texts.some((t) => t.text === 'You')).toBe(true);
    expect(L.texts.some((t) => /Biggest cut/.test(t.text))).toBe(false);
  });

  it('falls back to the product’s words when no names are passed', () => {
    const none = data();
    delete (none as { names?: unknown }).names;
    expect(namesOf(none)).toEqual(['You', 'Opponent']);
    expect(namesOf(data({ names: ['  ', '  '] }))).toEqual(['You', 'Opponent']);
    expect(namesOf(data({ names: ['Me', 'Them'] }))).toEqual(['Me', 'Them']);
  });

  it('cuts long lines cleanly', () => {
    expect(fit('short', 10)).toBe('short');
    expect(fit('a very long line of words', 10)).toBe('a very lo…');
    expect(fit('a very long line', 10).length).toBeLessThanOrEqual(10);
  });
});
