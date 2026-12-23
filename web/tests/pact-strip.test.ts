// THE PACT STRIP on the page (docs/PACT.md section 13): where it stands, what it draws, and one
// picture for every pact (owner, 2026-12-23: "the best 9, each with a picture and a few words").
import { describe, expect, it } from 'vitest';
import { PACTS } from '../../src/pact/index.js';
import { PICTURES, pictureSvg } from '../src/pact-mode/pictures.js';
import { plateLook, stripView } from '../src/pact-mode/look.js';
import { STRIP, stripBox } from '../src/pact-mode/strip-box.js';
import { helpMarkup, lonePact, stripMarkup } from '../src/pact-mode/strip.js';

describe('where the strip stands: over the cockpit, between the board and the cards', () => {
  // measured in the real game, 2026-12-23: [screen width, dock left, dock top, dock width, dock height, board bottom, cards' top]
  const SIZES: [string, number, { left: number; top: number; width: number; height: number }, number | null, number][] = [
    ['390 x 844', 390, { left: 0, top: 557, width: 390, height: 287 }, 545, 684],
    ['320 x 568', 320, { left: 0, top: 340, width: 320, height: 228 }, 332, 459],
    ['844 x 390 (sideways)', 844, { left: 461, top: 107, width: 340, height: 218 }, null, 239],
  ];
  it.each(SIZES)('%s: clear of the cards, inside the screen, and tall enough for its words', (_name, vw, dock, board, cards) => {
    const b = stripBox(dock, cards, board, vw);
    expect(b.top + b.height).toBeLessThanOrEqual(cards);
    expect(b.left).toBeGreaterThanOrEqual(STRIP.edge);
    expect(b.left + b.width).toBeLessThanOrEqual(vw - STRIP.edge);
    expect(b.height).toBeGreaterThanOrEqual(STRIP.min);
    expect(b.height).toBeLessThanOrEqual(STRIP.max);
    expect(b.top).toBeGreaterThanOrEqual(STRIP.edge);
  });

  it('never lies on a tile while the screen has the room (owner, 2026-12-19: "covers the board")', () => {
    const [, vw, dock, board, cards] = SIZES[0]!;
    expect(stripBox(dock, cards, board, vw).top).toBeGreaterThanOrEqual(board!);
    // fractions of a pixel too (360 x 640: it once stood 2.6 px over the lowest tile)
    for (let f = 0; f < 1; f += 0.1) expect(stripBox({ left: 0, top: 372, width: 360, height: 268 }, 507.6 + f, 367.6, 360).top, String(f)).toBeGreaterThanOrEqual(367.6);
  });

  it('stays a strip on a wide dock, centred over it', () => {
    const b = stripBox({ left: 100, top: 500, width: 900, height: 300 }, 700, 480, 1100);
    expect(b.width).toBe(STRIP.widest);
    expect(b.left + b.width / 2).toBeCloseTo(550, 0);
  });
});

describe('the pictures', () => {
  it('every pact on the table has its own drawing, and nothing else does', () => {
    expect(Object.keys(PICTURES).sort()).toEqual(PACTS.map((p) => p.id).sort());
    expect(new Set(Object.values(PICTURES)).size).toBe(PACTS.length);
  });
  it('is decoration: the words beside it name the pact, so it is hidden from a reader', () => {
    for (const p of PACTS) expect(pictureSvg(p.id)).toMatch(/^<svg [^>]*aria-hidden="true"/);
  });
  it('INVADER shows as many tiles as it asks for', () => {
    expect(PICTURES.invader!.match(/px-mine/g)).toHaveLength(Number(/\d+/.exec(PACTS.find((p) => p.id === 'invader')!.goal)![0]));
  });
});

describe('what it draws', () => {
  const facts = { mode: 'pick', offer: ['topple', 'doorstep', 'modest'], mine: null, calledWrong: [], call: 'early', raise: false, theyRaised: false, note: '', chosen: 'doorstep', armed: false } as const;

  it('choosing is a radio group with a name for every pact; looking is a plain list', () => {
    const pick = stripMarkup(stripView(facts));
    expect(pick).toContain('role="radiogroup"');
    expect(pick.match(/role="radio"/g)).toHaveLength(3);
    expect(pick.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(pick).toContain('aria-label="doorstep: end beside their home, at the end +');
    expect(pick).not.toContain('ps-close');
    const soon = stripMarkup(stripView({ ...facts, mode: 'soon', chosen: null }));
    expect(soon).toContain('role="list"');
    expect(soon).not.toContain('role="radio"');
    expect(soon).toContain('aria-label="Close"');
  });

  it('a pact alone: face down it gives nothing away; settled it says what became of it', () => {
    const down = lonePact(plateLook({ face: 'down', gold: true }), true);
    expect(down).toContain('RAISED');
    for (const p of PACTS) expect(down).not.toContain(p.name);
    expect(lonePact(plateLook({ face: 'up', pact: 'topple', gold: true, status: 'failed' }), true)).toContain('RAISED \u00b7 FAILED');
    expect(lonePact(plateLook({ face: 'up', pact: 'topple', gold: false, status: 'kept' }), true)).toContain('>KEPT<');
    expect(lonePact(null)).toBe('');
  });

  it('the help is three short lines, shown once and on the "?" key', () => {
    const lines = [...helpMarkup().matchAll(/<li>([^<]*)<\/li>/g)].map((m) => m[1]!);
    expect(lines).toHaveLength(3);
    for (const l of lines) expect(l.split(' ').length, l).toBeLessThanOrEqual(12);
  });
});
