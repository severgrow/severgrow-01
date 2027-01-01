// BIG SCREENS (owner, 2026-12-16: "do the rest ... FUTASAKU as fuck - stylish, clean, readable,
// elegant, modern, cool"). The desktop quarters were the owner's of 2026-11-08, until 2027-01-01
// ("Build all of it", docs/look/PLAN-2027-01.md E): now the board and the instrument are one table, side by side on the
// screen's middle line, the board first. What this pins is what broke the quarters on laptops:
//   1. the board was sized for everything left of the cards (about 1,014 px at 1440 wide), then slid
//      left until its right edge met the middle, so it ran off the screen's left edge;
//   2. the cockpit kept its phone size up to 1499 px and jumped to the big one at 1500.
// Now the board keeps an even air around it inside its half, and the cockpit and the hand grow as
// ONE instrument, smoothly, with the screen.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeLayout, desktopInstrument } from '../src/logic/layout.js';
import { polishLayout } from '../src/player/branding.js';
import { styleSource } from './helpers/style-source.js';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const LAPTOPS = [[1024, 768], [1180, 820], [1280, 720], [1280, 800], [1366, 768], [1440, 900], [1536, 864],
  [1600, 900], [1680, 1050], [1920, 1080], [1920, 1200], [2560, 1440], [1366, 1024], [3440, 1440]] as const;

describe('desktop instrument: one scale for the cockpit and the hand', () => {
  it('grows with the screen and never jumps (no 1500 px step any more)', () => {
    for (const aspect of [16 / 10, 16 / 9, 4 / 3, 21 / 9]) {
      let prev: ReturnType<typeof desktopInstrument> | null = null;
      for (let w = 1000; w <= 2600; w += 10) {
        const h = Math.round(w / aspect);
        if (h < 650) continue;
        const k = desktopInstrument({ w, h });
        expect(k.control).toBeGreaterThanOrEqual(48);
        expect(k.control).toBeLessThanOrEqual(84);
        if (prev) {
          expect(k.control).toBeGreaterThanOrEqual(prev.control);
          expect(k.control - prev.control).toBeLessThanOrEqual(2);
          expect(k.card - prev.card).toBeLessThanOrEqual(4);
          expect(k.air).toBeGreaterThanOrEqual(prev.air);
        }
        prev = k;
      }
    }
  });
  it('keeps the proportions of the two instruments the owner already signed off (44 and 72 px keys)', () => {
    for (const [w, h] of LAPTOPS) {
      const k = desktopInstrument({ w, h });
      // the hand's card stays the same size against the keys as on both existing instruments (84/44, 137/72); on a
      // tablet on its side the board comes first, and the card gives a tenth
      expect(k.card / k.control).toBeGreaterThan(w / h < 1.5 ? 1.65 : 1.75);
      expect(k.card / k.control).toBeLessThan(2.0);
      // the pile on the line between the phone instrument (44 -> 50) and the desktop one (72 -> 88)
      expect(Math.abs(k.pile - (50 + ((k.control - 44) * 38) / 28))).toBeLessThanOrEqual(1);
      // the Draw swell's reservation keeps the desktop's own 21 px clear of the middle column
      expect(k.pilesDraw - k.pile - 18 + 6 - k.pile * 1.2532).toBeGreaterThanOrEqual(21);
      expect(k.ledScale).toBeCloseTo(1 + ((k.control - 44) * 0.32) / 28, 3);
    }
  });
});

describe('desktop quarters on laptops: nothing off the screen, an even air round the board', () => {
  for (const [w, h] of LAPTOPS) {
    it(`${w}x${h}`, () => {
      const raw = computeLayout({ w, h });
      expect(raw.mode).toBe('side');
      expect(raw.quad).toBe(true);
      // the page applies the brand polish on top: it must keep the quarters, not refit the board
      // to everything left of the dock (the bug that pushed it off the left edge)
      const l = polishLayout(raw, { w, h }, 3);
      const { air } = desktopInstrument({ w, h });
      expect(air).toBeGreaterThanOrEqual(24);
      expect(l.board.x).toBeGreaterThanOrEqual(air - 0.5);
      expect(l.board.y).toBeGreaterThanOrEqual(air - 0.5);
      expect(l.board.y + l.board.h).toBeLessThanOrEqual(h - air + 0.5);
      // THE BOARD FIRST: it has the screen's height, or the instrument is already at a phone's own proportions
      expect(l.board.h >= h - 2 * air - 1 || l.dock.w <= desktopInstrument({ w, h }).control * 1.9 * 4.1 + 2).toBe(true);
      // one table: the same space left and right of it, one air between its halves, both on the screen's middle line
      expect(Math.abs(l.board.x - (w - l.dock.x - l.dock.w))).toBeLessThanOrEqual(1.5);
      expect(Math.abs(l.dock.x - l.board.x - l.board.w - air)).toBeLessThanOrEqual(1);
      expect(Math.abs(l.board.y + l.board.h / 2 - h / 2)).toBeLessThanOrEqual(1);
      expect(Math.abs(l.dock.y + l.dock.h / 2 - h / 2)).toBeLessThanOrEqual(1);
      // the hand is the instrument's: its cards follow the same scale
      expect(Math.abs(l.card.w - desktopInstrument({ w, h }).card)).toBeLessThanOrEqual(1);
    });
  }
  it('a tablet on its side shows a board a fifth bigger than half a screen allowed', () => {
    const l = computeLayout({ w: 1024, h: 768 });
    expect(l.board.w / (1024 / 2 - 36)).toBeGreaterThanOrEqual(1.2);
  });
  it('phones and short landscape windows are untouched (no quarters, no instrument)', () => {
    for (const v of [{ w: 390, h: 844 }, { w: 844, h: 390 }, { w: 1000, h: 620 }, { w: 768, h: 1024 }]) {
      expect(computeLayout(v).quad ?? false).toBe(false);
    }
  });
});

describe('the page and the styles follow the instrument', () => {
  it('applyLayout publishes the instrument on the root only for the quarters', () => {
    const src = read('../src/app/layout.ts');
    for (const name of ['--q-air', '--q-control', '--q-pile', '--q-piles-draw', '--q-led-scale']) expect(src).toContain(`'${name}'`);
    expect(src).toMatch(/desktopInstrument\(/);
  });
  it('the board wrap keeps the air inside its half', () => {
    const css = styleSource();
    expect(css).toMatch(/\[data-quad='1'\] \.board-wrap \{[^}]*margin: var\(--q-air[^}]*\}/);
  });
  it('the cockpit reads the instrument, and the old 1500 px step is gone', () => {
    const a = read('../src/player/smart-cockpit.css');
    const b = read('../src/player/smart-cockpit-2.css');
    expect(a + b).not.toMatch(/@media \(min-width:\s*1500px\)/);
    expect(b).toMatch(/\[data-quad='1'\][^{]*#futa04-box \{[^}]*--control-size:\s*var\(--q-control/);
    expect(b).toMatch(/--box-pile:\s*var\(--q-pile/);
    expect(a).toMatch(/\[data-quad='1'\][^{]*#smart-led-cells \{[^}]*scale:\s*var\(--q-led-scale/);
  });
});
