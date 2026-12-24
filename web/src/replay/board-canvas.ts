// THE REPLAY'S BOARD, PAINTED ON A CANVAS (owner brief, 2026-10-26).
//
// One painter for both canvas pictures the replay makes: the shared poster (a still of the finished
// match) and the exported video (the same board at every beat of the match). They must not drift,
// so neither of them draws a hex: this module owns the geometry, the palette, the sprite faces, the
// seed stones and the rim, and `poster.ts` / `frames.ts` only put text around it.
//
// It is a canvas port of `ui/defaultArtBoard.ts`, the board the match itself paints: the same
// ground picture at 360 board units, the same Forest & Ash sprites placed by `ui/forestAsh.ts` (same
// variants, same overhang, same drawing order: tiles row by row, then rocks, then homes), the same
// gold frames, carved strength stones and quiet rim. A video that showed a different board than
// the game would be worse than no video.
//
// The artwork is the game's own, handed over as URLs by the module the board already loaded: every
// picture is already decoded by the time a match ends, so this is a cache hit, never a download.
// A picture that is missing leaves the board's own flat territory colour underneath, exactly as
// `defaultArtBoard` does — so painting can never fail or stall.
import { WORDMARK_URL } from '../player/branding.js';
import { ledFrameUrl } from './led-plate.js';
import { BOMB_FACE, cardArtUrl } from '../ui/card-art.js';
import { warmReplayUI } from './typography.js';
import { allCoords, allNeighbors, coordKey, hexDistance, mirror, parseKey } from '../../../src/engine/index.js';
import type { Player, Terrain, Tile } from '../../../src/engine/index.js';
import { getOrient, toScreen } from '../logic/orient.js';
import { S, SQ3, cellScale, centerOf, cornerPts, hash } from '../ui/geom.js';
import { GOLD_FRAME_ATLAS, goldFrameCrop, goldFrameKeys } from '../ui/goldframes.js';
import { goldFrameFit, goldFrameSize } from '../ui/goldframe-geometry.js';
import { DEPTH_ON, NEAR_SIDES, SLAB, depthUrls, faceCorners, homePiece, lipPiece, rockPiece, slabPiece, wallOf } from '../ui/depth/pieces.js';
import { ROCK_ART_SCALE, faBaseColour, faGoldLooks, faGroundUrl, faSetUrls, faSides, goldLookId, faRockSprite, faTileSprite, faVariants } from '../ui/forestAsh.js';
import type { FaSprite, FaVariants, GoldLook } from '../ui/forestAsh.js';
import { SEED_STONE_ATLAS, STONE_CONTACT, STONE_UNITS, seedStoneCrop } from '../ui/seedstone.js';
import type { ReplayModel } from './timeline.js';

/** The 双サク wordmark (the HUD's own asset): the video's sign-off carries the same mark. */
const WORDMARK = WORDMARK_URL;
const tinted = new Map<string, HTMLCanvasElement>();
/**
 * The wordmark as one flat colour (the HUD tints the same silhouette with a filter), at a size, or
 * null before it is decoded. Cached per colour and size: a video asks for it on every picture.
 */
export const brandWordmark = (color: string, height: number): HTMLCanvasElement | null => {
  const img = decoded.get(WORDMARK);
  if (!img || typeof document === 'undefined') return null;
  const h = Math.max(1, Math.round(height));
  // PLAIN SVG viewBox is 2106×662; fall back to that aspect before decode reports sizes.
  const aspect = (img.naturalWidth > 0 && img.naturalHeight > 0)
    ? img.naturalWidth / img.naturalHeight
    : 2106 / 662;
  const w = Math.max(1, Math.round(aspect * h));
  const key = `${color}|${w}x${h}`;
  const hit = tinted.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(img, 0, 0, w, h);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  tinted.set(key, c);
  return c;
};

/** The board's own pictures, as URLs (the game decodes these before a match ends). */
export type BoardArt = {
  sprites: readonly string[];
  ground: string;
  rocks: readonly string[];
  /** The bonus hexes' metal-frame atlas (the only thing that marks a bonus hex in Futasaku). */
  gold?: string;
  /** How strongly the match's painted slate covers a cell. */
  slate?: number;
};

/** The board's quiet rim, drawn over the art (never a bright seam). */
export const CELL_RIM = 'rgba(178,174,163,0.18)';
/** The carved counter's shadow (the board's `--seed-stone-shadow` fallback). */
export const STONE_SHADOW = 'rgba(8,9,6,.23)';

const decoded = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<void>>();
let source: BoardArt | null = null;

/**
 * Decode the board's pictures once for the canvas painters (idempotent, cached, never rejects).
 * Called with the URLs the on-screen board already used; the images are a browser-cache hit.
 */
export const warmBoardArt = (art: BoardArt | null = null): Promise<void> =>
  Promise.all([warmBoardPictures(art), ...[WORDMARK, ledFrameUrl(), cardArtUrl(BOMB_FACE)].filter((url): url is string => !!url).map(decode), loadSignatureFont(), warmReplayUI()]).then(() => undefined);

/** The board's pictures alone (win-scene/final-board.ts paints a board and nothing round it). */
export const warmBoardPictures = (art: BoardArt | null = null): Promise<void> => {
  if (art) source = art;
  const urls = [
    // THE MATCH'S OWN SKINS (2026-12-22): the hand-over list is the two first sets only, and a picture
    // that was never decoded is painted as a flat tile.
    ...(source ? faSides().flatMap((set) => faSetUrls(set)) : []),
    source?.ground ?? '',
    ...(source?.rocks ?? []),
    source?.gold ?? GOLD_FRAME_ATLAS,
    SEED_STONE_ATLAS,
    ...(DEPTH_ON ? [...depthUrls(faSides()), faGroundUrl() ?? ''] : []),
  ].filter(
    (url): url is string => !!url,
  );
  return Promise.all([...new Set(urls)].map(decode)).then(() => undefined);
};

/**
 * The canvas sign-off is set in Besley (the menu title's face). A canvas only draws a web font once
 * it is loaded, so the warm-up asks for it; it never rejects, and a miss falls back to Georgia.
 */
export const SIGNATURE_FONT = "'Besley', 'Besley Fallback', Georgia, serif";
const loadSignatureFont = (): Promise<void> => {
  try {
    const fonts = (globalThis.document as Document | undefined)?.fonts;
    return fonts ? fonts.load(`800 30px ${SIGNATURE_FONT}`).then(() => undefined, () => undefined) : Promise.resolve();
  } catch {
    return Promise.resolve();
  }
};

const decode = (url: string): Promise<void> => {
  const had = pending.get(url);
  if (had) return had;
  if (typeof Image === 'undefined') {
    const done = Promise.resolve();
    pending.set(url, done);
    return done;
  }
  const one = new Promise<void>((done) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth > 0) decoded.set(url, img);
      done();
    };
    img.onerror = () => done();
    img.src = url;
  });
  pending.set(url, one);
  return one;
};

let artUrls: Promise<BoardArt | null> | null = null;

/**
 * The pictures the on-screen board already loaded, or null when this channel has no art. The import
 * is the module `main.ts` used for the game, so it resolves from memory: no second download and no
 * second copy of the sprite URLs in a second chunk.
 */
export const loadBoardArtUrls = (): Promise<BoardArt | null> => {
  artUrls ??= import('../ui/defaultArtBoard.js')
    .then((mod) => ({ sprites: mod.DEFAULT_ART_SPRITES, ground: mod.BOARD_GROUND, rocks: mod.BOARD_ROCKS, gold: GOLD_FRAME_ATLAS, slate: mod.FA_BACKGROUND_OPACITY }))
    .catch(() => null);
  return artUrls;
};

/** A picture the warm-up decoded (or null), for the other canvas painters (the score plate). */
export const decodedPicture = (url: string): HTMLImageElement | null => decoded.get(url) ?? null;

/** What the painter has to work with (a test can ask; the share path uses it to report). */
export const boardArtSource = (): BoardArt | null => source;

const picture = (url: string | undefined): HTMLImageElement | null => (url ? decoded.get(url) ?? null : null);


export type BoardData = {
  /** The position's tiles, by screen key. */
  board: Record<string, Tile | null>;
  /** Every cell of the match's board shape, empty or not (screen keys). */
  coords: readonly string[];
  terrain: Record<string, Terrain>;
  /** Whose phone this is: the seat whose ink the picture speaks in. */
  me: Player;
};

export type BoardCell = {
  key: string;
  x: number;
  y: number;
  owner: Player | null;
  strength: number;
  root: boolean;
  terrain: Terrain;
  /** On the match's own curved board a hex is drawn smaller towards the rim (ui/geom.ts `cellScale`); 1 when not said. */
  size?: number;
};

export type BoardLayout = {
  /** The hex radius in pixels (the board's own S = 30 units). */
  hex: number;
  cells: BoardCell[];
};

export type BoardArea = {
  /** The box the board must fit, in canvas pixels. */
  w: number;
  h: number;
  /** Where the board's middle goes, in canvas pixels. */
  cx: number;
  cy: number;
};

/** Every cell of the model's board shape, in the viewer's own screen coordinates. */
export const screenCoordsOf = (model: Pick<ReplayModel, 'me' | 'config'>): string[] => {
  const toScreenKey = (key: string) => (model.me === 0 ? key : coordKey(mirror(parseKey(key))));
  // A set board's cell list comes from the engine, so it gets the same turn; the classic hexagon is
  // symmetric but is mapped anyway, through the one rule.
  return model.config.board?.cells?.length
    ? model.config.board.cells.map(toScreenKey)
    : allCoords(model.config.boardRadius).map((c) => toScreenKey(coordKey(c)));
};

/**
 * The one layout: the SAME screen mapping the match uses (`centerOf`), so the picture carries the
 * board's real orientation (flat on the product channel) and rotation, not a second hex convention.
 */
export const layoutBoard = (d: BoardData, area: BoardArea): BoardLayout => {
  if (d.coords.length === 0) return { hex: 1, cells: [] };
  const centres = d.coords.map((key) => centerOf(key));
  const px = centres.map((p) => p.x);
  const py = centres.map((p) => p.y);
  const midX = (Math.min(...px) + Math.max(...px)) / 2;
  const midY = (Math.min(...py) + Math.max(...py)) / 2;
  const flat = getOrient() === 'flat';
  const unitW = Math.max(...px) - Math.min(...px) + (flat ? 2 : Math.sqrt(3)) * S;
  const unitH = Math.max(...py) - Math.min(...py) + (flat ? Math.sqrt(3) : 2) * S;
  const hex = Math.min(area.w / unitW, area.h / unitH) * S;
  const cells = d.coords.map((key, i) => {
    const tile = d.board[key] ?? null;
    return {
      key,
      x: area.cx + hex * ((centres[i]!.x - midX) / S),
      y: area.cy + hex * ((centres[i]!.y - midY) / S),
      owner: tile ? tile.owner : null,
      strength: tile ? tile.strength : 0,
      root: !!tile?.root,
      terrain: d.terrain[key] ?? ('normal' as const),
    };
  });
  return { hex, cells };
};

/** How much room the match's own board takes, in board units, curve and all. */
export const boardBounds = (coords: readonly string[]): { x: number; y: number; w: number; h: number } => {
  const pts = coords.flatMap((key) => cornerPts(key, S));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};
/**
 * THE MATCH'S BOARD TO THE PIXEL (2026-12-23): every hex where the live board has it and as large as it is
 * there, `k` pixels to a board unit with the board's own zero at (x, y). `layoutBoard` above keeps every hex
 * one size, which on the curved board lets the outer ones run into each other.
 */
export const matchLayout = (d: BoardData, at: { k: number; x: number; y: number }): BoardLayout => {
  const flat = layoutBoard(d, { w: 1, h: 1, cx: 0, cy: 0 });
  return { hex: S * at.k, cells: flat.cells.map((cell) => {
    const c = centerOf(cell.key);
    return { ...cell, x: at.x + c.x * at.k, y: at.y + c.y * at.k, size: cellScale(cell.key) };
  }) };
};

/** Corner `i` of the hex at (x, y) with radius r, in the board's own orientation. */
export const hexCorner = (x: number, y: number, r: number, i: number): { x: number; y: number } => {
  const a = (Math.PI / 180) * (60 * i - 30);
  const o = toScreen(r * Math.cos(a), r * Math.sin(a));
  return { x: x + o.x, y: y + o.y };
};

/** One hex outline, in the board's own screen units (the same six corners `cornerPts` uses). */
const hexAt = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    const o = toScreen(r * Math.cos(a), r * Math.sin(a));
    if (i === 0) g.moveTo(x + o.x, y + o.y);
    else g.lineTo(x + o.x, y + o.y);
  }
  g.closePath();
};

/** The highest drawn point of the board (its highest hex corner), in canvas pixels. */
export const boardTop = (L: BoardLayout): number => {
  let high = Infinity;
  for (const cell of L.cells) {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 30);
      high = Math.min(high, cell.y + toScreen(L.hex * Math.cos(a), L.hex * Math.sin(a)).y);
    }
  }
  return high;
};

/** The lowest drawn point of the board (its lowest hex corner), in canvas pixels. */
export const boardBottom = (L: BoardLayout): number => {
  let low = -Infinity;
  for (const cell of L.cells) {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 30);
      low = Math.max(low, cell.y + toScreen(L.hex * Math.cos(a), L.hex * Math.sin(a)).y);
    }
  }
  if (DEPTH_ON) low += (SLAB * L.hex) / S; // the board's own thickness hangs below its last corner
  return low;
};

/** The live board's frame padding inside its atlas crop (`drawGoldFrame`'s `pad`). */
export const GOLD_FRAME_PAD = 6;

export type GoldFramePlacement = {
  key: string;
  /** The hex centre the frame sits on, in canvas pixels. */
  x: number;
  y: number;
  /** The frame's box, in canvas pixels (the live board's centred, 5% trimmed hex box). */
  w: number;
  h: number;
  /** The atlas rectangle, padded exactly as the live board's viewBox. */
  crop: { x: number; y: number; w: number; h: number };
  /** Pointy boards turn the flat-top art by -30 degrees, as the live board does. */
  rotate: number;
  /** The look's own 60-degree turn (radians), added to `rotate`. */
  turn: number;
  /** The look is mirrored about the cell's vertical axis. */
  mirror: boolean;
  /** The look as the live board numbers it (design + 2*mirror + 4*rotation), for tests and parity. */
  variant: number;
  occupied: boolean;
};

/**
 * The layout's bonus hexes: EVERY one of them wears a frame (`goldFrameKeys`, ui/goldframes.ts —
 * owner, 2026-11-16: "every 'gold tile' is getting one of the gold tile frames"). The live board
 * asks the same resolver with its own cells, so a replay and the game agree, the centre included.
 */
export const goldFrameCells = (L: BoardLayout): typeof L.cells =>
  goldFrameKeys(L.cells.map((c) => c.key), L.cells.filter((c) => c.terrain === 'rich').map((c) => c.key))
    .map((key) => L.cells.find((c) => c.key === key)!);

/**
 * Which gold frame LOOK each framed hex of THIS layout wears: the live board's own assignment
 * (`faGoldLooks`), built from the layout's own framed keys. The poster and the video call this, so a
 * shared picture shows exactly the frames the game showed. Pure and cached per board shape.
 */
let goldLooksKey = '';
let goldLooksMemo: Map<string, GoldLook> = new Map();
export const goldVariantsOf = (L: BoardLayout): ReadonlyMap<string, GoldLook> => {
  const gold = goldFrameCells(L).map((c) => c.key);
  const key = gold.join(' ');
  if (key !== goldLooksKey) { goldLooksKey = key; goldLooksMemo = faGoldLooks(gold); }
  return goldLooksMemo;
};

/**
 * Where the metal frames go: one per framed cell (every bonus hex), with the same size, crop and
 * turn as `ui/goldframes.ts` draws on the live board. Pure, so a test can hold it to the board's
 * geometry. The look only turns or mirrors the same hex-shaped box, so this placement never
 * depends on it.
 */
export const goldFramePlacements = (L: BoardLayout): GoldFramePlacement[] => {
  const k = L.hex / S;
  const size = goldFrameSize();
  const rotate = getOrient() === 'pointy' ? (-30 * Math.PI) / 180 : 0;
  const looks = goldVariantsOf(L);
  return goldFrameCells(L)
    .map((cell) => {
      const crop = goldFrameCrop(looks, cell.key);
      const w = size.width * k, h = size.height * k;
      // THE LIVE BOARD'S RULE, ON THE CANVAS TOO: a frame is trimmed to its own hexagon so that no
      // look can paint past the seam (`goldFrameFit`, ui/goldframe-geometry.ts). The canvas board is
      // a flat lattice, where the fit is exactly 1 — so the poster keeps the live size — but the two
      // painters now share one rule instead of the poster being allowed to drift.
      const hexPts = Array.from({ length: 6 }, (_, i) => {
        const a = (i * Math.PI) / 3;
        return [cell.x + L.hex * Math.cos(a), cell.y + L.hex * Math.sin(a)] as const;
      });
      const fit = goldFrameFit(hexPts, cell.x, cell.y, (w / 2) * (crop.w / (crop.w + GOLD_FRAME_PAD * 2)));
      return {
        key: cell.key,
        x: cell.x,
        y: cell.y,
        w: w * fit,
        h: h * fit,
        crop: { x: crop.x - GOLD_FRAME_PAD, y: crop.y - GOLD_FRAME_PAD, w: crop.w + GOLD_FRAME_PAD * 2, h: crop.h + GOLD_FRAME_PAD * 2 },
        rotate,
        turn: crop.rotation * (Math.PI / 3),
        mirror: crop.mirror === 1,
        variant: goldLookId(crop),
        occupied: cell.owner !== null,
      };
    });
};

/** The frame's warm glow on the live board (`drop-shadow` on `.gold-frame`), empty and occupied. */
const GOLD_GLOW = { empty: 'rgba(236, 187, 88, .40)', occupied: 'rgba(231, 181, 83, .32)' };

/** One tile caught mid-arrival (or mid-departure) in a video frame: how solid and how big. */
export type TileMotion = { alpha: number; scale: number };

export type BoardPaint = {
  /** Tiles in motion this frame, by screen key (the rest are drawn plainly). */
  motion?: Readonly<Record<string, TileMotion>> | undefined;
  /** Paint only these cells (and their frames) over a picture that already has the rest. */
  only?: ReadonlySet<string> | undefined;
  me: Player;
  /** The rim/edge ink (the surface's `--rp-line`), used for the quiet seam between cells. */
  line: string;
  /** The match's own painted slate under the empty hexes (as strong as there), not the replay's plain ground. */
  slate?: true | undefined;
  /** The font stack for the flat strength number (only when the stone atlas is unavailable). */
  font: string;
};

/** Which hex of the painted slate board lies under a cell: its own offset from the middle one, or a borrowed one beyond those 37. */
const slatePiece = (key: string, cells: readonly BoardCell[]): { x: number; y: number } => {
  const flat = (q: number, r: number) => ({ x: 1.5 * S * q, y: SQ3 * S * (r + q / 2) });
  const all = cells.map((c) => parseKey(c.key));
  const at = all.map((c) => flat(c.q, c.r));
  const mx = at.reduce((a, p) => a + p.x, 0) / at.length, my = at.reduce((a, p) => a + p.y, 0) / at.length;
  let c0 = all[0]!, best = Infinity;
  at.forEach((p, i) => { const d = Math.hypot(p.x - mx, p.y - my); if (d < best) { best = d; c0 = all[i]!; } });
  const c = parseKey(key);
  let rel = { q: c.q - c0.q, r: c.r - c0.r };
  if (hexDistance(rel, { q: 0, r: 0 }) > 3) { const inner = allCoords(3); rel = inner[Math.floor(hash(`${key}:fa-bg`) * inner.length)]!; }
  return flat(rel.q, rel.r);
};

/** Paint the whole board at one position. The caller owns the background. */
export const paintBoard = (g: CanvasRenderingContext2D, L: BoardLayout, o: BoardPaint): void => {
  if (L.cells.length === 0) return;
  const k = L.hex / S;
  const ground = picture(source?.ground);
  let pattern: CanvasPattern | null = null;
  if (ground) {
    pattern = g.createPattern(ground, 'repeat');
    // One ground tile is 360 board units on the live board; keep that scale here.
    pattern?.setTransform?.(new DOMMatrix().scale(k, k));
  }
  const slate = o.slate ? picture(faGroundUrl() ?? undefined) : null;
  const atlas = picture(SEED_STONE_ATLAS);
  const fa = variantsFor(L);
  // Rows top to bottom, as the live board draws them: a lower tile's spill lies over the one above.
  const rows = [...L.cells].sort((a, b) => a.y - b.y || a.x - b.x);
  const byKey = new Map(L.cells.map((c) => [c.key, c] as const));
  // Repainting a few cells (a video frame): only inside their hexes, but with every neighbour's
  // art drawn again there, so a canopy or grass tip reaching into them is not lost.
  const near = o.only ? new Set([...o.only].flatMap((key) => [key, ...allNeighbors(parseKey(key)).map(coordKey)])) : null;
  g.save();
  if (o.only) {
    g.beginPath();
    for (const key of o.only) { const c = byKey.get(key); if (c) hexPath(g, c.x, c.y, L.hex); }
    // A thick tile also changes the strip its near faces hang over.
    if (DEPTH_ON) for (const key of o.only) {
      const c = byKey.get(key);
      if (c) for (const side of NEAR_SIDES) { faceCorners(side, c.x, c.y, k).forEach((p, i) => { if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); }); g.closePath(); }
    }
    g.clip();
  }

  // One upright sprite on a cell, overhang and all; a missing picture leaves the colour beneath.
  const sprite = (cell: BoardCell, s: Pick<FaSprite, 'url' | 'x' | 'y' | 'w' | 'h'>, scale = 1) => {
    const q = k * scale;
    const img = picture(s.url);
    if (img) g.drawImage(img, cell.x + s.x * q, cell.y + s.y * q, s.w * q, s.h * q);
  };

  /** Draw at this cell's own size, about its centre. */
  const sized = (cell: BoardCell, draw: () => void): void => {
    const by = cell.size ?? 1;
    if (by === 1) return draw();
    g.save();
    g.translate(cell.x, cell.y);
    g.scale(by, by);
    g.translate(-cell.x, -cell.y);
    draw();
    g.restore();
  };

  // 0. With depth, the board is itself a slab: its near edge first, under every cell's ground.
  if (DEPTH_ON && !near) for (const cell of rows) sized(cell, () => sprite(cell, slabPiece()));

  // 1. The ground of every cell, with the territory colour under a tile, and the quiet rim.
  for (const cell of rows) {
    if (near && !near.has(cell.key)) continue;
    sized(cell, () => {
    // (a hair over the seam on the curved board, as the match draws it, so no gap opens between two sizes)
    const r = L.hex * (cell.size ? 1.02 : 1);
    g.save();
    hexAt(g, cell.x, cell.y, r);
    g.clip();
    const piece = slate && slatePiece(cell.key, L.cells);
    if (piece) {
      // (ui/defaultArtBoard.ts `paintedGround`: the painted board's own hex for this cell)
      g.fillStyle = '#141618';
      g.fillRect(cell.x - r, cell.y - r, r * 2, r * 2);
      const before = g.globalAlpha;
      g.globalAlpha = before * (source?.slate ?? 1);
      g.drawImage(slate, cell.x - k * (piece.x + 5.5 * S), cell.y - k * (piece.y + 3.5 * SQ3 * S), 11 * S * k, 7 * SQ3 * S * k);
      g.globalAlpha = before;
    } else if (pattern) {
      g.fillStyle = pattern;
      g.fillRect(cell.x - r, cell.y - r, r * 2, r * 2);
    } else {
      // No ground picture: the board's own empty-cell tints, from the poster's palette.
      g.fillStyle = cell.terrain === 'rich' ? 'rgba(233, 216, 173, .12)' : cell.terrain === 'rock' ? 'rgba(242, 237, 228, .045)' : 'rgba(242, 237, 228, .035)';
      g.fillRect(cell.x - r, cell.y - r, r * 2, r * 2);
    }
    g.restore();
    // Only rocks retain their edge. Empty ground matches the live board without a contour.
    if (cell.terrain === 'rock') {
      hexAt(g, cell.x, cell.y, Math.max(1, r - 1.1 * k));
      g.strokeStyle = o.line;
      g.lineWidth = Math.max(1, 0.75 * k);
      g.stroke();
    }
    });
  }

  // 2. The gold frames are prepared here but PAINTED LAST but for the homes (step 4b): one frame per
  //    bonus hex, over the ground, the tile art and the rocks, exactly as the live board's
  //    `l-rich-frames` layer is placed (ui/defaultArtBoard.ts `afterSetup`). Under the rocks they
  //    lost the sides a rock leans over, which read as an open arc (owner, 2026-11-16).
  const gold = picture(source?.gold ?? GOLD_FRAME_ATLAS);
  const frames = new Map(goldFramePlacements(L).map((f) => [f.key, f] as const));
  const frame = (key: string) => {
    const f = frames.get(key);
    if (!gold || !f) return;
    g.save();
    // THE FRAME IS CLIPPED TO ITS OWN HEX, as on the live board (ui/goldframes.ts): the rim and its
    // warm shadow may not paint past the seam, so no look can put gold outside the board. The
    // canvas's cells are a flat lattice (no bend), so the fit above is exactly 1 and this only ever
    // trims the shadow.
    g.beginPath();
    hexAt(g, f.x, f.y, L.hex);
    g.clip();
    g.translate(f.x, f.y);
    if (f.rotate) g.rotate(f.rotate);
    // The look turns the same hexagon a further multiple of 60 degrees and may mirror it about the
    // cell's vertical axis (the live board's `goldLookTransform` is the same composition).
    if (f.turn) g.rotate(f.turn);
    if (f.mirror) g.scale(-1, 1);
    g.globalAlpha = f.occupied ? 0.92 : 1;
    g.shadowColor = f.occupied ? GOLD_GLOW.occupied : GOLD_GLOW.empty;
    g.shadowBlur = (f.occupied ? 1.6 : 2.1) * 2 * k;
    g.drawImage(gold, f.crop.x, f.crop.y, f.crop.w, f.crop.h, -f.w / 2, -f.h / 2, f.w, f.h);
    g.restore();
  };

  const moving = (cell: BoardCell) => {
    const m = cell.owner !== null ? o.motion?.[cell.key] : undefined;
    if (!m) return false;
    // A tile arriving (or leaving) grows from, or shrinks to, its own centre over the bare ground.
    g.save();
    g.globalAlpha = Math.max(0, Math.min(1, m.alpha));
    g.translate(cell.x, cell.y);
    g.scale(m.scale, m.scale);
    g.translate(-cell.x, -cell.y);
    return true;
  };

  // 3. Forest and Ash tiles, row by row, each with its stone. The frame is NOT drawn here: there is
  //    one frame per bonus hex, painted after the rocks (step 4b), so an occupied gold tile and an
  //    empty one wear the same rim in the same place.
  //    With depth each tile first hangs its thickness over the ground below it, an EMPTY bonus hex
  //    wears its frame on the ground under that, and a home's own ground is drawn here with the rest.
  if (DEPTH_ON) for (const cell of rows) if (cell.owner === null && (!near || near.has(cell.key))) sized(cell, () => frame(cell.key));
  for (const cell of rows) {
    const owner = cell.owner;
    if ((near && !near.has(cell.key)) || owner === null || (cell.root && !DEPTH_ON)) continue;
    sized(cell, () => {
    const m = moving(cell);
    if (DEPTH_ON) sprite(cell, wallOf(faSides()[owner]));
    g.save();
    hexAt(g, cell.x, cell.y, L.hex);
    g.fillStyle = faBaseColour(owner);
    g.fill();
    g.restore();
    sprite(cell, faTileSprite(fa, cell.key, owner, false));
    if (DEPTH_ON) sprite(cell, lipPiece());
    if (cell.strength > 0 && !cell.root) {
      if (atlas) {
        // The same carved counter the board places, cropped from the same atlas, at the board's
        // own 0.66 scale and with its own soft shadow.
        const q = 0.66 * k;
        g.beginPath();
        g.ellipse(cell.x + STONE_CONTACT.x * q, cell.y + STONE_CONTACT.y * q,
          STONE_CONTACT.rx * q, STONE_CONTACT.ry * q, 0, 0, Math.PI * 2);
        g.fillStyle = STONE_SHADOW;
        g.fill();
        const crop = seedStoneCrop(owner, cell.strength);
        const stone = 21 * q;
        const scale = stone / crop.size, px = atlas.naturalWidth / STONE_UNITS.width;
        g.drawImage(atlas, crop.x * px, crop.y * px, crop.size * px, crop.height * px,
          cell.x - stone / 2, cell.y - stone / 2 + crop.offsetY * scale, stone, crop.height * scale);
      } else {
        g.font = `700 ${Math.round(L.hex * 0.48)}px ${o.font}`;
        g.fillStyle = 'rgba(7, 9, 8, .84)';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(cell.strength), cell.x, cell.y + 1);
      }
    }
    if (m) g.restore();
    });
  }

  // 4. Rocks cover everything but a home (owner, 2026-11-14).
  for (const cell of rows) if ((!near || near.has(cell.key)) && cell.terrain === 'rock') sized(cell, () => sprite(cell, DEPTH_ON ? rockPiece(fa.rock.get(cell.key) ?? 0) : faRockSprite(fa, cell.key), ROCK_ART_SCALE));

  // 4b. GOLD FRAMES last but for the homes: one per bonus hex, whatever its owner — the live
  //     board's own order (ui/defaultArtBoard.ts `afterSetup`). Over the rocks, under the canopy.
  for (const cell of rows) if ((!near || near.has(cell.key)) && !(DEPTH_ON && cell.owner === null)) sized(cell, () => frame(cell.key));

  // 5. The homes cover everything: the tree's canopy and the volcano's smoke reach over their
  //    neighbours. A ring, never a disc over the home: the root stays identifiable on the picture.
  for (const cell of rows) {
    if ((near && !near.has(cell.key)) || cell.owner === null || !cell.root) continue;
    const land = faSides()[cell.owner];
    if (DEPTH_ON) sized(cell, () => sprite(cell, homePiece(land)));
    else {
      g.save();
      hexAt(g, cell.x, cell.y, L.hex);
      g.fillStyle = faBaseColour(cell.owner);
      g.fill();
      g.restore();
      sprite(cell, faTileSprite(fa, cell.key, cell.owner, true));
    }
    if (DEPTH_ON) continue; // it stands up out of the land: nothing is drawn round a home
    g.beginPath();
    g.arc(cell.x, cell.y, L.hex * 0.27, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(240, 233, 220, .72)';
    g.lineWidth = Math.max(2, L.hex * 0.045);
    g.stroke();
  }
  g.restore();
};

/** A hex's outline added to the current path (no beginPath): several cells make one clip. */
const hexPath = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    const p = toScreen(r * Math.cos(a), r * Math.sin(a));
    if (i === 0) g.moveTo(x + p.x, y + p.y);
    else g.lineTo(x + p.x, y + p.y);
  }
  g.closePath();
};

/** The variants for a layout's cells: the live board's own (ui/forestAsh.ts), cached per board. */
let variantsKey = '';
let variantsMemo: FaVariants | null = null;
const variantsFor = (L: BoardLayout): FaVariants => {
  const key = L.cells.map((c) => c.key).join(' ');
  if (key !== variantsKey || !variantsMemo) { variantsKey = key; variantsMemo = faVariants(L.cells.map((c) => c.key)); }
  return variantsMemo;
};
