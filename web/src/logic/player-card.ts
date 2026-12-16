// THE PLAYER CARD (final-20 pass, item 12, owner 2026-12-16): a 1080x1350 picture of YOU, shared
// from the Profile sheet. The result card (`logic/share.ts`) is a match; this is the player: the set
// you wear as seven real tiles (your home in the middle, six of its grounds around it), your name,
// and the three numbers you earned. Same grid, same two faces, same sky and the same brand words as
// the result card, so the two read as one family.
//
// HONEST NUMBERS: a stat the sheet does not know yet (null) is left OFF the card, never printed as 0
// or a dash; the remaining ones re-centre. With none known, the card is name and set alone.
//
// Pure: no DOM, no canvas. Every box is a test (`web/tests/player-card.test.ts`); the painter
// (`ui/player-card.ts`) only draws what this returns.
import { REPLAY, GAME_TITLE } from '../../../src/strings.js';
import { SHARE_H, SHARE_W, cell, colSpan, fitName, rowY } from './share.js';
import type { Box, ShareText } from './share.js';

export type PlayerCardData = {
  name: string;
  /** The set's display name ("Sakura"); null where skins are off. */
  skin: string | null;
  wins: number | null;
  /** Tiles this player owns on the Planet. */
  tiles: number | null;
  achievements: { done: number; total: number } | null;
};

/** One hex of the hero cluster: its centre on the card and which picture it wears. */
export type HeroCell = { x: number; y: number; home: boolean; variant: number };
export type PlayerCardLayout = {
  texts: ShareText[];
  /** The seven hexes, already in painting order (top first, so overhangs fall on what is below). */
  hero: { box: Box; scale: number; cells: HeroCell[] };
  stats: { value: ShareText; label: ShareText }[];
};

export const CARD_WORDS = Object.freeze({
  wins: 'WINS',
  tiles: 'PLANET TILES',
  achievements: 'ACHIEVEMENTS',
  set: (skin: string) => `${skin.toUpperCase()} SET`,
  fallbackName: 'Player',
});

/** The board's own hex radius, in sprite units (`ui/geom.ts` S): the pictures are cut to it. */
export const HERO_HEX = 30;
/** The grass that spills past a ground tile's edge, and the widest reach past the outer columns. */
const HERO_SPILL = 4;
const HERO_REACH_SIDE = 38;

const group = (n: number): string => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const known = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

const text = (o: Omit<ShareText, 'h'> & { h?: number }): ShareText => ({ ...o, h: o.h ?? Math.round(o.size * 1.3) });
const LABEL = { min: 16, weight: 400 as const, family: 'ui' as const };
const DISPLAY = { min: 28, weight: 600 as const, family: 'display' as const };

/**
 * THE HERO: a flat-top flower of seven hexes (the board's own orientation), sized to its band so
 * the tallest home's overhang and the grass at the sides stay inside it.
 */
const heroOf = (band: Box): PlayerCardLayout['hero'] => {
  const s = HERO_HEX;
  const sq3 = Math.sqrt(3);
  // Flat-top neighbours: up, up-right, down-right, down, down-left, up-left.
  const ring: [number, number][] = [
    [0, -sq3 * s], [1.5 * s, (-sq3 / 2) * s], [1.5 * s, (sq3 / 2) * s],
    [0, sq3 * s], [-1.5 * s, (sq3 / 2) * s], [-1.5 * s, (-sq3 / 2) * s],
  ];
  // The top tile's own edge (plus its grass) is the cluster's top: the tallest home (Sakura's tree)
  // reaches 20 units above its own hex, well inside the tile above it.
  const top = -sq3 * s - (sq3 / 2) * s - HERO_SPILL;
  const bottom = sq3 * s + (sq3 / 2) * s;
  const half = 1.5 * s + HERO_REACH_SIDE;
  const scale = Math.min(band.w / (2 * half), band.h / (bottom - top));
  const cx = band.x + band.w / 2;
  // Centre the cluster's own reach (not the home's centre) in the band.
  const cy = band.y + band.h / 2 - ((top + bottom) / 2) * scale;
  const cells: HeroCell[] = [
    { x: cx, y: cy, home: true, variant: 0 },
    ...ring.map(([dx, dy], i) => ({ x: cx + dx * scale, y: cy + dy * scale, home: false, variant: i })),
  ].sort((a, b) => a.y - b.y || a.x - b.x);
  return { box: band, scale, cells };
};

export const playerCardLayout = (d: PlayerCardData): PlayerCardLayout => {
  const texts: ShareText[] = [];
  //   row 0        the wordmark (the result card's own line)
  //   rows 1–4     the hero: your set as seven real tiles
  //   row 5        your name, then the set's name under it
  //   row 6        up to three numbers, each with its label under it
  //   row 7        the tagline
  //   row 8        the address
  texts.push(text({ ...LABEL, ...cell(0, 12, 0, 1), size: 46, min: 30, align: 'center', tracking: 0.34, tone: 'bright', text: GAME_TITLE.toUpperCase() }));

  const name = (d.name ?? '').trim() || CARD_WORDS.fallbackName;
  const nameBox = colSpan(0, 12);
  texts.push(text({ ...DISPLAY, x: nameBox.x, y: rowY(5) + 2, w: nameBox.w, h: 92, size: 76, align: 'center', tracking: 0, tone: 'bright', text: fitName(name, nameBox.w, 76, 'display') }));
  if (d.skin) texts.push(text({ ...LABEL, x: nameBox.x, y: rowY(5) + 96, w: nameBox.w, h: 26, size: 20, align: 'center', tracking: 0.34, tone: 'muted', text: CARD_WORDS.set(d.skin) }));

  const facts: { value: string; label: string }[] = [];
  if (known(d.wins)) facts.push({ value: group(d.wins), label: CARD_WORDS.wins });
  if (known(d.tiles)) facts.push({ value: group(d.tiles), label: CARD_WORDS.tiles });
  if (d.achievements && known(d.achievements.done) && known(d.achievements.total) && d.achievements.total > 0) {
    facts.push({ value: `${Math.min(d.achievements.done, d.achievements.total)}/${d.achievements.total}`, label: CARD_WORDS.achievements });
  }
  // Each fact takes four columns; one or two facts are centred on the same 12-column grid.
  const start = (12 - facts.length * 4) / 2;
  const stats = facts.map((f, i) => {
    const span = colSpan(start + i * 4, 4);
    return {
      value: text({ ...DISPLAY, x: span.x, y: rowY(6) + 2, w: span.w, h: 80, size: 64, align: 'center', tracking: 0, tone: 'bright', text: f.value }),
      label: text({ ...LABEL, x: span.x, y: rowY(6) + 84, w: span.w, h: 24, size: 18, min: 13, align: 'center', tracking: 0.24, tone: 'muted', text: f.label }),
    };
  });
  for (const s of stats) texts.push(s.value, s.label);

  texts.push(text({ ...DISPLAY, ...cell(0, 12, 7, 1), size: 34, min: 20, align: 'center', tracking: 0, tone: 'cream', text: REPLAY.tagline }));
  texts.push(text({ ...LABEL, ...cell(0, 12, 8, 1), size: 20, align: 'center', tracking: 0.32, tone: 'muted', text: REPLAY.mark }));

  return { texts, hero: heroOf(cell(0, 12, 1, 4)), stats };
};

export const PLAYER_CARD_SIZE = Object.freeze({ w: SHARE_W, h: SHARE_H });
