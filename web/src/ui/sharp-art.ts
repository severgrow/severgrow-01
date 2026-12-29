// THE SHARP SET (Steam pass D5, 2026-12-16; docs/look/DESKTOP-STEAM.md). The board's pictures ship cut
// for a phone: a hex 192 px wide, which a phone shows at ~150 device px. A Retina laptop draws that
// hex at ~215 device px and a 4K monitor at ~300, so there the art was drawn bigger than it was made
// and looked a little soft. `scripts/build-forest-ash.py --sharp` cuts every tile, home, rock and
// board ground again from its original sheet at 1.5x (never past the sheet's own pixels) into
// assets/forest-ash/sharp/. Each sharp picture covers exactly the source box of its shipped twin, so
// every placement and traced spill in forestAshData.ts holds for both.
//
// Only a screen that can draw the board that big loads them, decided once per page from the SCREEN
// (not the window), so a resize never swaps the pictures under a match. Phones keep downloading
// exactly what they did.
const FILES = import.meta.glob<string>('../assets/forest-ash/sharp/*.webp', { eager: true, query: '?url', import: 'default' });

/**
 * A screen whose short side holds at least this many device pixels draws the board's hex past the
 * shipped 192 px: 1440 x 900 at 2x (1800), a 4K monitor (2160), an iPad (2048). A 1920 x 1080 or
 * 2560 x 1440 monitor at 1x (1080, 1440) and every phone (at most ~1300) draw it at or below its size.
 */
export const SHARP_SHORT_SIDE = 1600;

export const wantsSharpArt = (width: number, height: number, dpr: number): boolean =>
  Number.isFinite(width) && Number.isFinite(height) && Number.isFinite(dpr) && Math.min(width, height) * dpr >= SHARP_SHORT_SIDE;

/** This page's choice, made once. */
export const SHARP_ART: boolean = typeof screen !== 'undefined' && typeof devicePixelRatio === 'number'
  && wantsSharpArt(screen.width, screen.height, devicePixelRatio);

/** Every sharp picture by name (`forest-01`, `home-tree`, `bg-slate-ground`, ...). */
export const SHARP_URLS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(FILES).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1).replace(/\.webp$/, ''), url]),
);

/** The picture to draw for `name`: its sharp twin where this screen wants one and it exists. */
export const sharpOr = (name: string, url: string, sharp: boolean = SHARP_ART): string =>
  (sharp && SHARP_URLS[name]) || url;
