// CONTENT STUDIO — is a board photograph whole?
//
// Owner, 2026-12-10: "not all the skin tile actually load - sometimes the board is empty and only
// the tiles that grew show up on clips". The cause was two photographs at once (web/src/studio/
// lane.ts). This is the belt to that pair of braces: every photograph is looked at before a clip
// may use it. A tile the game placed must really be in the picture, which is told by comparing its
// middle with the same spot on the bare board; and every cell must have a place and a size, since
// that is what a clip animates by. Pure arithmetic: the page supplies the pixels.

/**
 * How different (mean per colour channel, 0..255) a patch of a tile must be from the bare cell under
 * it. A sprite that never arrived leaves the bare cell exactly (0); the faintest real tile measured
 * over every format and set is 16 (2026-12-10), so 6 keeps both well apart.
 */
export const TILE_SHOWS_AT = 6;

/** Mean absolute difference of two RGBA patches of the same size, over the three colours. */
export const patchDifference = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  const n = Math.min(a.length, b.length) - (Math.min(a.length, b.length) % 4);
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i += 4) sum += Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!);
  return sum / ((n / 4) * 3);
};

export const tileShows = (shot: ArrayLike<number>, bare: ArrayLike<number>): boolean => patchDifference(shot, bare) >= TILE_SHOWS_AT;

export type ShotCount = { /** tiles the game placed on this board (the two homes apart) */ tiles: number; /** how many of them are not in the picture */ missing: number };

export type ShotsVerdict = { ok: boolean; why: string | null; tiles: number; shots: number };

/**
 * A set of photographs passes when every cell has a place and a size, and no placed tile is missing
 * from any picture. `cells` is how many cells the board has; `hexes` what was measured.
 */
export const shotsVerdict = (o: { cells: number; hexes: readonly { r: number }[]; counts: readonly ShotCount[] }): ShotsVerdict => {
  const tiles = o.counts.reduce((n, c) => n + c.tiles, 0);
  const done = { tiles, shots: o.counts.length };
  if (o.cells === 0 || o.hexes.length !== o.cells) return { ok: false, why: `the board has ${o.cells} cells but ${o.hexes.length} were measured`, ...done };
  if (o.hexes.some((h) => !(h.r > 0))) return { ok: false, why: 'a cell of the board has no size', ...done };
  const missing = o.counts.reduce((n, c) => n + c.missing, 0);
  if (missing > 0) return { ok: false, why: `${missing} of ${tiles} tiles are not in the picture`, ...done };
  return { ok: true, why: null, ...done };
};

// ---- WAS EVERY PICTURE PAINTED? ---------------------------------------------------------------
// A board photograph is the game's drawing handed to the browser as one picture, with the tile
// sheets, stones and homes inside it. A browser may paint that picture before the pictures inside
// it are ready (the iPhone's does this with a freshly made one), and it says nothing: the cells keep
// their flat colour and the tiles are simply not there. So each photograph carries, under the board
// and cut off afterwards, one small cell per picture it is made of; a picture that was not painted
// leaves its cell empty, and the photograph is painted again (web/src/studio/raster.ts).

/** A picture is looked for only if this much of its cell would be ink (a blank one shows nothing). */
export const PROBE_MIN_INK = 0.02;
/** ...and it counts as painted when its cell shows at least this share of that ink. */
export const PROBE_SHOWS = 0.3;

/** How solid a patch of RGBA is: its mean alpha, 0 (nothing) to 1 (all ink). */
export const inkOf = (rgba: ArrayLike<number>): number => {
  const n = rgba.length - (rgba.length % 4);
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 3; i < n; i += 4) sum += rgba[i]!;
  return sum / ((n / 4) * 255);
};

/**
 * How many of a photograph's pictures were not painted. `strip` is the RGBA of the cells under the
 * board (`width` px wide, square cells of `cell` px, row after row), `inks[i]` the ink picture `i`
 * has when it is painted.
 */
export const picturesUnpainted = (strip: ArrayLike<number>, width: number, cell: number, inks: readonly number[]): number => {
  const perRow = Math.max(1, Math.floor(width / cell));
  const rows = Math.floor(strip.length / 4 / width / cell);
  let unpainted = 0;
  inks.forEach((ink, i) => {
    if (!(ink >= PROBE_MIN_INK)) return;
    const row = Math.floor(i / perRow);
    if (row >= rows) {
      unpainted++;
      return;
    }
    const x0 = (i % perRow) * cell;
    const y0 = row * cell;
    let sum = 0;
    for (let y = y0; y < y0 + cell; y++) for (let x = x0; x < x0 + cell; x++) sum += strip[(y * width + x) * 4 + 3]!;
    if (sum / (cell * cell * 255) < ink * PROBE_SHOWS) unpainted++;
  });
  return unpainted;
};
