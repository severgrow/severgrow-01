// THE TEN RULES, DRAWN (2026-12-21). The Rules list used to borrow ten characters from the reader's
// own fonts (✦ ↑ ◆ ✂ ✿ ◎ ● ✹ ↦ ★): a different set of shapes on every phone, some of them a font's
// idea of an emoji, none of them the game's. These are the game's own: tiles, seen as line drawings,
// one weight, on the shared 24 grid. Each shows what its lesson does to a tile.
const n = (v: number): string => String(Math.round(v * 100) / 100);
/** A tile, standing on its point like the board's, at (x, y) with radius r. */
const hex = (x: number, y: number, r: number): string =>
  `M${[0, 1, 2, 3, 4, 5].map((i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${n(x + r * Math.cos(a))} ${n(y + r * Math.sin(a))}`;
  }).join('L')}Z`;
const line = (d: string): string => `<path d="${d}"/>`;
const lit = (d: string): string => `<path d="${d}" fill="currentColor" fill-opacity=".28"/>`;
const wrap = (inner: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
/** The six directions out of a tile's sides, from r0 to r1. */
const rays = (r0: number, r1: number): string => [0, 1, 2, 3, 4, 5].map((i) => {
  const a = (Math.PI / 3) * i;
  return `M${n(12 + r0 * Math.cos(a))} ${n(12 + r0 * Math.sin(a))}L${n(12 + r1 * Math.cos(a))} ${n(12 + r1 * Math.sin(a))}`;
}).join('');
/** The six neighbours' centres round a middle tile, d away. */
const round = (d: number): readonly (readonly [number, number])[] => [0, 1, 2, 3, 4, 5].map((i) => {
  const a = (Math.PI / 3) * i;
  return [12 + d * Math.cos(a), 12 + d * Math.sin(a)] as const;
});

const ICONS: Readonly<Record<number, string>> = {
  // Draw, Grow, Throw: a shoot coming up out of a tile.
  1: wrap(line(hex(12, 12, 10)) + line('M12 17v-5.5M12 12.5c0-2.6-1.7-4-4.2-4 0 2.6 1.6 4 4.2 4ZM12 11.2c0-2.3 1.5-3.6 3.8-3.6 0 2.3-1.4 3.6-3.8 3.6Z')),
  // Stronger tiles win: one tile, on its way up.
  2: wrap(line(hex(12, 12, 10)) + line('M8.4 13.6 12 10l3.6 3.6')),
  // Gold counts double: the same tile twice.
  3: wrap(line('M10.2 4.2 14.6 1.7 21 5.4v7.4l-2.7 1.6') + lit(hex(9.6, 14.2, 7.4))),
  // Cut their root: two joined tiles and the line that parts them.
  4: wrap(line(hex(6.7, 12, 5.1)) + lit(hex(17.3, 12, 5.1)) + line('M12 3.4v3.2M12 17.4v3.2')),
  // Bloom three at once: three tiles, open.
  5: wrap(lit(hex(12, 6.7, 5)) + lit(hex(7.4, 15.4, 5)) + lit(hex(16.6, 15.4, 5))),
  // Surround their home: every side taken.
  6: wrap(lit(hex(12, 12, 4.4)) + round(8.8).map(([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="1.5" fill="currentColor" stroke="none"/>`).join('')),
  // Bomb one tile.
  7: wrap('<circle cx="10.2" cy="14" r="7" fill="currentColor" fill-opacity=".28"/>' + line('m12.6 7.4 1-2.9 3 1-1 2.9M15.2 5c1.9-2.9 3.8-2.9 4.8-1')),
  // Blast a hole: the tile gone, everything thrown out from it.
  8: wrap(`<path d="${hex(12, 12, 4.6)}" stroke-dasharray="1.6 2.6"/>` + line(rays(7, 10.4))),
  // Throw pile: a card landing on the ones before it.
  9: wrap(line('M7.5 7.5h-1a2 2 0 0 0-2 2v9.5a2 2 0 0 0 2 2H13a2 2 0 0 0 2-2v-1') + '<rect x="9.5" y="3" width="10" height="13.5" rx="2" fill="currentColor" fill-opacity=".28"/>'),
  // The whole game: a board.
  10: wrap(lit(hex(12, 12, 3.4)) + round(6.6).map(([x, y]) => line(hex(x, y, 3.4))).join('')),
};

/** The drawing for a lesson's rule, or null for a level that has none (the caller keeps the character). */
export const ruleIcon = (level: number): string | null => ICONS[level] ?? null;
