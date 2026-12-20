import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CARD_WORDS, playerCardLayout } from '../src/logic/player-card.js';
import type { PlayerCardData } from '../src/logic/player-card.js';
import { SHARE_GRID, SHARE_H, SHARE_W, textWidth } from '../src/logic/share.js';
import { styleSource } from './helpers/style-source.js';

const full: PlayerCardData = { name: 'Patryk', skin: 'Sakura', wins: 1234, tiles: 87, achievements: { done: 12, total: 30 } };
const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('the player card picture', () => {
  it('every line sits inside the margins and no two lines overlap', () => {
    const L = playerCardLayout(full);
    for (const t of L.texts) {
      expect(t.x).toBeGreaterThanOrEqual(SHARE_GRID.margin);
      expect(t.x + t.w).toBeLessThanOrEqual(SHARE_W - SHARE_GRID.margin);
      expect(t.y).toBeGreaterThanOrEqual(SHARE_GRID.margin);
      expect(t.y + t.h).toBeLessThanOrEqual(SHARE_H - SHARE_GRID.margin);
    }
    for (let i = 0; i < L.texts.length; i++) for (let j = i + 1; j < L.texts.length; j++) expect(overlap(L.texts[i]!, L.texts[j]!), `${L.texts[i]!.text} / ${L.texts[j]!.text}`).toBe(false);
  });

  it('the hero is seven hexes, home in the middle, painted top first, inside its band', () => {
    const { hero, texts } = playerCardLayout(full);
    expect(hero.cells).toHaveLength(7);
    expect(hero.cells.filter((c) => c.home)).toHaveLength(1);
    const ys = hero.cells.map((c) => c.y);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    const home = hero.cells.find((c) => c.home)!;
    expect(home.x).toBeCloseTo(SHARE_W / 2, 5);
    // The band never touches a line of type.
    for (const t of texts) expect(overlap(hero.box, t)).toBe(false);
    // Big enough to be the picture: the cluster spans more than a third of the card.
    expect(hero.scale * 30 * 5).toBeGreaterThan(SHARE_W / 3);
  });

  it('prints the three numbers it knows, grouped, with their labels', () => {
    const L = playerCardLayout(full);
    expect(L.stats.map((s) => s.value.text)).toEqual(['1,234', '87', '12/30']);
    expect(L.stats.map((s) => s.label.text)).toEqual([CARD_WORDS.wins, CARD_WORDS.tiles, CARD_WORDS.achievements]);
    expect(L.texts.some((t) => t.text === 'SAKURA SET')).toBe(true);
  });

  it('never prints an unknown number: it is left off and the rest re-centre', () => {
    const L = playerCardLayout({ ...full, wins: null, achievements: null });
    expect(L.stats.map((s) => s.value.text)).toEqual(['87']);
    const only = L.stats[0]!.value;
    expect(only.x + only.w / 2).toBeCloseTo(SHARE_W / 2, 5);
    const none = playerCardLayout({ ...full, wins: null, tiles: null, achievements: null });
    expect(none.stats).toHaveLength(0);
    expect(none.texts.some((t) => t.text === '0' || t.text === '—' || t.text === '-')).toBe(false);
  });

  it('a long name shrinks and is cut to its box; an empty one reads Player', () => {
    const long = playerCardLayout({ ...full, name: 'An extremely long display name that never ends' });
    const name = long.texts.find((t) => t.family === 'display' && t.size === 76)!;
    expect(textWidth(name.text, name.min, 'display')).toBeLessThanOrEqual(name.w);
    expect(playerCardLayout({ ...full, name: '   ' }).texts.some((t) => t.text === CARD_WORDS.fallbackName)).toBe(true);
  });

  it('no set line where skins are off', () => {
    expect(playerCardLayout({ ...full, skin: null }).texts.some((t) => t.text.endsWith(' SET'))).toBe(false);
  });

  it('the Profile sheet carries one Share key, own profile only', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(html).toMatch(/<button id="profile-share" class="icon-only sp-share"[^>]*aria-label="Share your player card"[^>]*hidden>/);
    const css = styleSource();
    expect(css).toMatch(/#sheet-profile\[data-mode='visitor'\] \.sp-share/);
  });
});
