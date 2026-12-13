// REPLAYS LOOK LIKE THE CLIPS (owner, 2026-12-13: "start making replays look like current content
// clips"). The game may never import the Content Studio (web/tests/studio-route.test.ts), so the
// clip's frame lives a second time in a neutral place both can use: `src/cliplook/layout.ts` (the
// numbers) and `web/src/cliplook/paint.ts` (the painters). Until the studio imports them itself,
// this suite holds the two copies equal, so a replay can never drift from a clip.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as shared from '../../src/cliplook/layout.js';
import * as studio from '../../src/studio/script.js';
import { boardDistance } from '../../src/studio/cover.js';
import { CARD_ASPECT, fanOf } from '../../src/studio/fan.js';
import type { Card } from '../../src/engine/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string): string => readFileSync(resolve(here, '../..', path), 'utf8');

describe("the clip's frame, shared with the replays", () => {
  it('has the same page as the studio: frame, column, bands, board and slots', () => {
    expect(shared.FRAME).toEqual(studio.FRAME);
    expect(shared.COLUMN).toEqual(studio.COLUMN);
    expect(shared.TEXT_COLUMN).toEqual(studio.TEXT_COLUMN);
    expect(shared.BOARD_UNITS).toEqual(studio.BOARD_UNITS);
    expect(shared.NAME_GAP).toBe(studio.NAME_GAP);
    expect(shared.BAND).toBe(studio.BAND);
    expect(shared.BOARD_MARGIN).toBe(studio.BOARD_MARGIN);
    expect(shared.BOARD_HEAD).toBe(studio.BOARD_HEAD);
    expect(shared.BOARD_FOOT).toBe(studio.BOARD_FOOT);
    expect(shared.LAYOUT).toEqual(studio.LAYOUT);
  });

  it('lights the same glow: the distance to the board is the same everywhere on the frame', () => {
    for (let y = 0; y <= shared.FRAME.h; y += 97) {
      for (let x = 0; x <= shared.FRAME.w; x += 53) {
        expect(shared.boardDistance(x, y)).toBe(boardDistance(x, y));
        expect(shared.boardDistance(x, y, 40)).toBe(boardDistance(x, y, 40));
      }
    }
  });

  it('fans the hand the way a clip does, for every hand size', () => {
    expect(shared.CARD_ASPECT).toBe(CARD_ASPECT);
    for (let n = 1; n <= 9; n++) {
      const cards: Card[] = Array.from({ length: n }, (_, i) => ({ id: i, suit: 0, rank: i + 1 }) as Card);
      const fan = fanOf({ cards, plays: [], lit: [] });
      const mine = shared.fanSeats(n);
      expect([mine.w, mine.h]).toEqual([fan.w, fan.h]);
      for (let i = 0; i < n; i++) expect(mine.seats[i]).toEqual(fan.seat(i, 0));
    }
  });

  it('sorts the hand as a clip does: smallest number first, one number keeps its colours together', () => {
    const cards = [
      { id: 7, suit: 2, rank: 5 },
      { id: 3, suit: 0, rank: 5 },
      { id: 9, suit: null, rank: 0 },
      { id: 1, suit: 1, rank: 9 },
      { id: 2, suit: 0, rank: 2 },
    ] as Card[];
    expect(shared.sortHand(cards).map((c) => c.id)).toEqual([9, 2, 3, 7, 1]);
  });
});

/** The text of one top-level `const name = …` in a file, up to the next top-level statement. */
const body = (text: string, name: string): string => {
  const start = text.search(new RegExp(`^(export )?const ${name}\\b`, 'm'));
  if (start < 0) throw new Error(`${name} not found`);
  const rest = text.slice(start);
  const end = rest.slice(1).search(/^(export |const |let |type |\/\/|\/\*\*)/m);
  return (end < 0 ? rest : rest.slice(0, end + 1)).replace(/^export /, '').trim();
};

describe("the clip's painters, shared with the replays", () => {
  const theirs = read('web/src/studio/render.ts');
  const ours = read('web/src/cliplook/paint.ts');
  // the same words, letter for letter: the dot lettering and its glass, the site's name, the mark's
  // ink, the background with its glow and stars, and the light behind the board
  for (const name of ['NEUTRAL_INK', 'DOT', 'ledSprite', 'roundRect', 'plateSprite', 'fitScale', 'drawLedLines', 'drawPlate', 'drawSiteName', 'markInk', 'rng', 'BASE', 'glowAt', 'GLOW_TINT', 'drawBackdrop', 'drawFlare', 'drawSheen', 'drawWatermark', 'COUNT_INK', 'NAME_FACE', 'POINTS_FACE']) {
    it(`${name} is the studio's own, letter for letter`, () => {
      expect(body(ours, name)).toBe(body(theirs, name));
    });
  }
});
