// THE PACT STRIP on the page (docs/PACT.md section 13): where it stands, what it draws, and one
// picture for every power (owner, 2026-12-23: "each with a picture and a few words").
import { describe, expect, it } from 'vitest';
import { POWER_IDS, POWER_NUMBERS } from '../../src/pact/index.js';
import { position, table } from '../../tests/pact/helpers.js';
import { POWER_WORDS, factsOf, stripView } from '../src/pact-mode/look.js';
import { PICTURES, pictureSvg } from '../src/pact-mode/pictures.js';
import { STRIP, stripBox } from '../src/pact-mode/strip-box.js';
import { helpMarkup, lonePower, stripMarkup } from '../src/pact-mode/strip.js';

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
  it('every power has its own drawing, and nothing else does', () => {
    expect(Object.keys(PICTURES).sort()).toEqual([...POWER_IDS].sort());
    expect(new Set(Object.values(PICTURES)).size).toBe(POWER_IDS.length);
  });
  it('is decoration: the words beside it name the power, so it is hidden from a reader', () => {
    for (const id of POWER_IDS) expect(pictureSvg(id)).toMatch(/^<svg [^>]*aria-hidden="true"/);
  });
  it('is sound: no number went missing in a path', () => {
    for (const id of POWER_IDS) expect(PICTURES[id]).not.toMatch(/NaN|undefined/);
  });
  it('STEAL shows the strongest tile it takes, DOUBLE two of yours', () => {
    expect(PICTURES.steal).toContain(`>${POWER_NUMBERS.stealMax}<`);
    expect(PICTURES.double.match(/px-mine/g)).toHaveLength(2);
  });
});

describe('what it draws', () => {
  const s = position({ tiles: { '-1,1': [0, 4] }, hand: [3] });
  const draw = (picking: boolean) => stripMarkup(stripView(factsOf(table(['wall', 'steal', 'hold'], null, null), s, 0, { picking, chosen: picking ? 'steal' : null, armed: false })));

  it('choosing is a radio group with a name for every power; looking is a plain list', () => {
    const pick = draw(true);
    expect(pick).toContain('role="radiogroup"');
    expect(pick.match(/role="radio"/g)).toHaveLength(3);
    expect(pick.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(pick).toContain('aria-label="steal: take a tile of 5 or less"');
    expect(pick).not.toContain('ps-close');
    const soon = draw(false);
    expect(soon).toContain('role="list"');
    expect(soon).not.toContain('role="radio"');
    expect(soon).toContain('aria-label="Close"');
  });

  it('a power alone says its name and what it does', () => {
    for (const id of POWER_IDS) expect(lonePower(id)).toContain(POWER_WORDS[id].does);
  });

  it('the help is three short lines, shown once and on the "?" key', () => {
    const lines = [...helpMarkup().matchAll(/<li>([^<]*)<\/li>/g)].map((m) => m[1]!);
    expect(lines).toHaveLength(3);
    for (const l of lines) expect(l.split(' ').length, l).toBeLessThanOrEqual(12);
  });
});
