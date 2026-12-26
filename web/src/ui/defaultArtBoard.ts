// The fast default board: the FOREST & ASH skin (owner, 2026-11-13). Upright sprites cut from the
// supplied sheets (ui/forestAsh.ts) for both territories, both homes, rocks and gold frames, over the
// existing empty ground, with the physical number stones. BoardView's hitboxes, overlays and game
// interactions are unchanged: the hex stays the only hit area, art never takes a tap.
//
// ART THAT SPILLS (owner, 2026-11-13): grass tips, the fruit tree, the volcano's smoke and rock bumps
// reach past their own hex and cover what is behind them. Drawing order decides who covers whom:
//   empty ground and empty gold frames  <  Forest/Ash tiles, lower rows over upper rows
//   <  rocks  <  homes (owner: "home tile covers anything, rock tiles cover anything else but home")
//   <  the fringe of a tile below a home, over the home's lower edge (the one exception).
// So grass tips lie over the empty ground or grass above them, and under a rock or a home.
//
// HIGHLIGHTS ARE PLAIN HEXES (owner, 2026-11-14: "the selected tile should just be hex, but part
// of it that goes under the spill is not shown"). A highlight on a cell that a neighbouring tree,
// smoke or grass reaches is masked by the traced spill shapes, so the covered part of its own hex
// line is simply hidden. Nothing traces the artwork's ragged edge and nothing is drawn twice: the
// outline is always the hex, only occluded. The mask is rebuilt only when which tiles stand where
// changes; nothing is traced at runtime.
import { allCoords, allNeighbors, coordKey, hexDistance, parseKey } from '../../../src/engine/index.js';
import type { Player, Terrain, Tile } from '../../../src/engine/index.js';
import { BoardView } from './board.js';
import { S, SQ3, cellScale, centerOf, el, flatCentreOf, getPixelGrid, hash, hexPath, latticeCentre } from './geom.js';
import { drawLandmark } from './landmarks.js';
import { getOrient } from '../logic/orient.js';
import { materialsOf } from '../logic/materials.js';
import { SEED_STONE_ATLAS, drawSeedStone } from './seedstone.js';
import { kindUnder } from '../../../src/facedown/index.js';
import { noteGoldFrameArtFailure } from './goldframes.js';
import { DEFAULT_ART_SPRITES } from './defaultArtSprites.js';
import { ROCK_ART_SCALE, FA_ALL_URLS, FA_ROCKS, faBaseColour, faGroundUrl, faRockSprite, faSetUrls, faSides, faTileSprite, faVariants, neighbourToward } from './forestAsh.js';
import type { FaSprite, FaVariants } from './forestAsh.js';
import type { TerritoryId } from './forestAsh.js';
import { warmBoardArt } from './art-warm.js';
import { DEPTH_ON, NEAR_SIDES, depthUrls, facePath, homePiece, homeSpill, homeStands, lipPiece, rockPiece, slabPiece, wallOf } from './depth/pieces.js';
import type { DepthPiece } from './depth/pieces.js';
import { drawEdgeLight } from './depth/edge-light.js';
// The replay's canvas pictures paint the same faces; they read this list from the module the board
// already loaded, so neither the poster nor the video pulls a second copy of the sprite URLs.
export { DEFAULT_ART_SPRITES };
// Board ground lives with the game assets.
import groundUrl from '../assets/board/empty_ground_01.webp';

// The replay's canvas pictures paint the same board; they read these URLs from the module the board
// already loaded, so neither the poster nor the video pulls a second copy of them.
export const BOARD_GROUND = groundUrl;
export const BOARD_ROCKS: readonly string[] = FA_ROCKS.map((r) => r.url);
// A bonus hex's gold frame (its only marker in Futasaku) rides the same hand-over, so the
// replay's canvas pictures draw the same gold the board does.
export { GOLD_FRAME_ATLAS, goldFrameCrop } from './goldframes.js';

/**
 * Board pictures that could not be loaded, so the board never asks for them again.
 *
 * WebKit (iPhone Safari) paints its OWN "broken image" placeholder over an `<image>` whose file
 * failed to load: a light-blue tile with a white question mark, drawn at the image's box — so a
 * dropped connection, a 404 or a stale cache put a row of blue "?" tiles on the board, rotated
 * with the tile they replaced (owner's iPhone screenshot, 2026-10-14: three of them).
 *
 * This loader follows the same rule as the skin loader in `ui/skin/assets.ts`: a file that fails
 * to load is dropped and the renderer falls back. Here the fallback is the look the board already
 * has before its art arrives — the tile keeps its flat territory colour, the home keeps its
 * landmark, the rock simply is not there — so no browser placeholder can ever be painted.
 */
const missingArt = new Set<string>();

/** True when this picture failed to load and must not be drawn (unknown URLs may still arrive). */
export const artUnavailable = (url: string | undefined): boolean => !!url && missingArt.has(url);

/** Take `<image>`s for this URL back out of the board: a picture that failed must not be shown. */
const dropArt = (url: string): void => {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  for (const node of Array.from(document.querySelectorAll('svg image'))) {
    if (node.getAttribute('href') === url) node.remove();
  }
};

/** One picture failed: remember it, and remove it if a cell already drew it. */
const noteArtFailure = (url: string): void => {
  // The gold atlas draws through its own module (ui/goldframes.ts), so it is told here as well:
  // one failure signal, one place it is raised, no second registry.
  noteGoldFrameArtFailure(url);
  if (missingArt.has(url)) return;
  missingArt.add(url);
  dropArt(url);
};

// The small sprites download once the menu is up (see `preloadBoardArt` below). Once decoded, every
// repeat of a variant shares the browser's image cache (one decode per file, however many tiles use it).
const artDecodes: Promise<unknown>[] = [];

/** The files this board has already asked the browser for (one request per picture). */
const requestedArt = new Set<string>();

/**
 * Ask for one picture, and remember a failure for as long as the page lives: the same `Image` +
 * `error` path as the sprites below, so `artUnavailable()` is truthful for EVERY picture the board
 * can draw — including the selected board background and a territory set chosen on /test/.
 *
 * Nothing is requested that this board will not draw: the live root draws Forest against Ash on one
 * background, so the other sets are only fetched when a side really wears them.
 */
const requestArt = (url: string | null | undefined): void => {
  if (!url || requestedArt.has(url) || typeof Image === 'undefined') return;
  requestedArt.add(url);
  const img = new Image();
  img.decoding = 'async';
  // The `error` event is the failure signal (a rejected `decode()` alone is not: it can reject
  // for an intact file too, and dropping good art would be worse than the placeholder).
  img.addEventListener('error', () => noteArtFailure(url));
  img.src = url;
  artDecodes.push(img.decode().catch(() => undefined));
};

/**
 * NOT ON THE MENU'S PATH (2026-11-16 release pass). The 0.86 board asks for ~1 MB of pictures; asked
 * for when this module loaded, they shared the link with the menu's own files. Measured at a 9 Mbps /
 * 85 ms phone link, 4x CPU: time to menu 3.4 s on the live build, 3.85 s on 0.86. They now start the
 * moment the app reports ready (the menu composed: its own files are in), with a safety timer, and
 * anything that draws the board sooner calls `preloadBoardArt()`. Not at the next idle moment, as the
 * card faces do: a board drawn right after the menu appeared (an instant Continue) then met pictures
 * still on their way, and its moves measured ~5% more main-thread work (motion-cost, four actions,
 * 3 runs, four sessions); starting on ready keeps them level (-0.8%).
 */
let startPreload: (() => void) | null = null;

/**
 * Resolves when every picture the first board composes is decoded (or has failed): the ground,
 * both homes, the territory faces, the rocks and the gold frames. It waits for the pictures, so it
 * settles only after they have been asked for (`preloadBoardArt`, or the menu's idle start). Never
 * rejects.
 */
export const boardArtReady: Promise<void> = typeof Image === 'undefined'
  ? Promise.resolve()
  : new Promise<void>((resolve) => {
    startPreload = () => {
      startPreload = null;
      // The look the first board draws: both default sides, the rocks, the gold frames, the empty
      // ground and the ground copy of the background this browser has chosen (its colour strength
      // is baked in — no filter is drawn on the board). And the strength stones' atlas: nothing asked
      // for it ahead of time, so on a slow link the first stone of a game stood on the board ~0.6 s
      // before its picture arrived (performance pass, 2026-12-05).
      for (const url of [...FA_ALL_URLS, groundUrl, faGroundUrl(), SEED_STONE_ATLAS]) requestArt(url);
      void Promise.all(artDecodes).then(() => resolve());
    };
  });

/** Ask for the board's pictures now (a board or replay is about to be drawn). Idempotent. */
export const preloadBoardArt = (): void => { startPreload?.(); };

if (startPreload && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('severor-ready', preloadBoardArt, { once: true });
  // A boot that never reports ready still gets its pictures.
  if (typeof window.setTimeout === 'function') window.setTimeout(preloadBoardArt, 5000);
}

/**
 * A territory set about to be drawn (Water/Toxic on /test/): fetched once, lazily, so a failure is
 * remembered and the cell falls back to its flat colour instead of a placeholder.
 */
const requestSet = (id: TerritoryId): void => {
  for (const url of faSetUrls(id)) requestArt(url);
};

// ---- NO BROWSER PLACEHOLDER, EVER (owner, 2026-11-15: "should never ever happen") ----
//
// `artUnavailable()` protects the pictures a module REMEMBERS to ask about before drawing them (the
// board's sprites, sets, ground and background). The page has more painters than that, and every one
// of them can be handed a file that is not there: the gold-frame atlas, the strength-stone atlas, a
// card laid over a Blast (`ui/live-strike.ts`), a marked material's photo, a menu mark. One picture
// nobody asked about is one browser placeholder; on a stale shell — its build's files gone with the
// deploy — that is every picture at once, which is exactly the owner's screenshot (2026-11-15).
//
// Asking about each one in each module would be the same rule written many times and lost again the
// next time a painter is added, so the rule is enforced where the failure actually lands: a picture
// that fails fires `error` on its own element, and that element is taken out of the page in the same
// task, before anything can be painted. Resource errors do not bubble, but they always travel the
// capture path, so one listener on `window` sees every `<image>` and every `<img>` in the document.
//
//   <image>  removed. The fallback under it is already drawn — the tile's flat territory colour, the
//            home's landmark, the rock simply not being there, an empty gold frame.
//   <img>    loses its `src`/`srcset`, so the box stays where the layout put it and nothing is drawn.
//            (It is also recorded, so a module that asks `artUnavailable()` now gets the truth.)
//
// Both are recorded, so `artUnavailable()` is truthful for every picture the page has drawn, not only
// the ones the board preloads.
const pictureUrl = (node: Element): string | null => {
  if (node.localName === 'image') return node.getAttribute('href') ?? node.getAttribute('xlink:href');
  if (node.localName === 'img') return node.getAttribute('src');
  return null;
};

/** Nothing left for the browser to draw a placeholder over. */
const discardPicture = (node: Element): void => {
  if (node.localName === 'img') {
    node.removeAttribute('src');
    node.removeAttribute('srcset');
    node.setAttribute('data-art-missing', '');
    return;
  }
  node.remove();
};

/** A picture failed to load: remember it, and take its element out of the page. */
const onPictureError = (event: Event): void => {
  const target = event.target as Element | null;
  if (!target || target.nodeType !== 1) return;
  const url = pictureUrl(target);
  if (!url) return;
  noteArtFailure(url);
  discardPicture(target);
};

/** A picture that failed BEFORE this module loaded (the menu is drawn before the board's module). */
const sweepFailedPictures = (): void => {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  for (const node of Array.from(document.querySelectorAll('img, image'))) {
    if (node.localName === 'img') {
      const img = node as HTMLImageElement;
      const url = img.getAttribute('src');
      if (url && img.complete && img.naturalWidth === 0) { noteArtFailure(url); discardPicture(img); }
    } else {
      // An `<image>` has no "did it fail" flag to read. Asking for the file is the same probe every
      // other picture uses: on failure it removes this element and remembers the URL.
      requestArt(node.getAttribute('href') ?? undefined);
    }
  }
};

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('error', onPictureError, true);
  sweepFailedPictures();
}


const f = (n: number) => n.toFixed(2);
/**
 * THE PAINTED BOARD'S TWO NUMBERS (owner, 2026-11-14: "slate, 85%, colour at 40%").
 *
 * The default ground is a painted `slate` board (ui/forestAsh.ts). These are its only knobs, and
 * they apply to that picture alone — never to tile art, gold frames or the numbered stones.
 *
 *   FA_BACKGROUND_OPACITY     how much of the picture covers the cell's own flat ground colour.
 *   FA_BACKGROUND_INTENSITY   the picture's colour strength: 0.4 keeps 40% of its original chroma,
 *                             so slate reads as a quiet ground and the strength numbers and gold
 *                             badges stay the thing you look at.
 *
 * THE STRENGTH IS BAKED INTO THE PICTURE, NOT A RUNTIME FILTER (2026-11-15). It used to be one
 * `feColorMatrix type="saturate"` on each cell's `<image>`, and the board paid for it on WebKit:
 * a filter is applied BEFORE the clip, so each of the 37 cells built a full-picture filter surface
 * (default filter region 120%, ~444x490 CSS px → 1,332x1,470 device px at DPR 3 × 4 bytes ≈ 7.8 MB
 * × 37 ≈ 290 MB) and every board repaint ran 37 saturate passes over ~72 M pixels. Sustained play at
 * iPhone pixel density collapsed to 3.6 fps (mean) with 1.36 s full-board repaints; the same board
 * with those pictures hidden repaints in 17 ms. Chromium composites the same page at 60 fps, which is
 * why four earlier perf passes missed it. So `bg-<name>-ground.webp` carries the same matrix in its
 * pixels (scripts/build-forest-ash.py, `--grounds`) and the board draws it with NO filter at all.
 *
 * DO NOT reach for a substitute for that filter. All three were tried and all three are wrong:
 *   - CSS `filter` on the `<image>`: WebKit paints the picture UNFILTERED (the approved art changes).
 *   - a filter on the parent `<g>`: the same, the ground is painted unfiltered.
 *   - `ctx.filter` (2D canvas): the same again, and it is not this picture's path.
 * Baking is the only form that keeps the owner's colour on WebKit.
 */
export const FA_BACKGROUND_OPACITY = 0.85;
export const FA_BACKGROUND_INTENSITY = 0.4;

/** A traced spill outline moved onto a cell: scaled about the hex centre, then placed. */
const placePath = (d: string, x: number, y: number, k: number) =>
  d.replace(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g, (_, a: string, b: string) => `${f(x + Number(a) * k)},${f(y + Number(b) * k)}`);

/** What stands on a cell, for the drawing order: later kinds cover earlier ones. */
const enum Kind { Empty = 0, Ground = 1, Rock = 2, Home = 3 }

export class DefaultArtBoardView extends BoardView {
  protected override usesWorldLayer() { return false; }

  private fa: FaVariants = { tile: new Map(), rock: new Map() };
  /**
   * THE PAIR THIS BOARD WEARS, taken once at setup (web/tests/board-one-set.test.ts). The current
   * sides can change while a board is up (an account's owned sets arriving, another tab's choice);
   * drawing homes from one pair and later tiles from another mixed two choices on one board.
   */
  private sides: readonly [TerritoryId, TerritoryId] = faSides();
  private rockKeys = new Set<string>();
  private rockLayer: SVGGElement | null = null;
  /** Cells a visible spill (grass, canopy, smoke) reaches: their hex highlights are cut by it. */
  private spillOn = new Set<string>();
  private spillSignature = '';

  /** Thick tiles, sculpted rocks and standing homes (ui/depth/, /test only). */
  protected readonly depth: boolean = DEPTH_ON;
  /** The gold frames of empty cells: on the ground, under the tiles that stand over it (depth only). */
  private groundGold: SVGGElement | null = null;

  /** Rows top to bottom (then left to right): a lower tile's grass lies over the tile above. */
  protected override orderKeys(keys: string[]) {
    // Fetch the sets this board is about to draw (any set but Forest/Ash only when /test/ picked it).
    this.sides = faSides();
    for (const side of [0, 1] as const) requestSet(this.sides[side]);
    if (this.depth) for (const url of depthUrls(this.sides)) requestArt(url);
    this.groundGold = null;
    this.fa = faVariants(keys);
    this.rockKeys.clear();
    this.rockLayer = null;
    this.centreKey = null;
    this.spillSignature = '';
    this.spillOn.clear();
    const at = new Map(keys.map((k) => [k, centerOf(k)] as const));
    return [...keys].sort((a, b) => at.get(a)!.y - at.get(b)!.y || at.get(a)!.x - at.get(b)!.x);
  }

  /** One upright sprite, its hex centre on the cell's centre (art never takes a tap). */
  private art(parent: SVGElement, sprite: FaSprite | DepthPiece, x: number, y: number, k: number, cls: string) {
    // A picture that failed to load is never drawn: the browser would paint its own placeholder.
    if (artUnavailable(sprite.url)) return null;
    return el('image', {
      href: sprite.url, x: f(x + sprite.x * k), y: f(y + sprite.y * k),
      // Stretched onto its placement: a sharp twin (ui/sharp-art.ts) can differ from its shipped
      // picture's shape by a fraction of a pixel, and must still land exactly where it lies.
      width: f(sprite.w * k), height: f(sprite.h * k), preserveAspectRatio: 'none', class: `fa-art ${cls}`,
    }, parent);
  }

  protected override drawCell(g: SVGGElement, key: string, terrain: Terrain) {
    // A board being drawn needs its pictures now, whatever the menu's idle start is doing.
    preloadBoardArt();
    const defs = this.svg.querySelector('defs')!;
    const id = this.id('default-ground');
    // The ground PICTURE (the board background with its colour strength baked in, ui/forestAsh.ts).
    const bg = faGroundUrl();
    // The background the board paints is a picture like any other: ask for it (once) so a file that
    // cannot load is remembered and the cell keeps its flat look instead of a broken-image tile.
    requestArt(bg);
    // THE PAINTED GROUND IS NOT THE CELL'S GEOMETRY. Its picture is a painted board, 330x364 board
    // units against a 60-unit hex, and a clip is paint-time only: kept inside the cell group it made
    // `getBoundingClientRect()` on `.hex-cell` return the whole board, which is exactly what the
    // guidance plates build their avoidance boxes from (player/guide.ts, player/thumb.ts). So the
    // ground lives in a group of its own, painted straight after the cell in the same order as
    // before: the flat hex, then the ground, then a rock's own edge.
    let ground: SVGGElement | null = null;
    const groundLayer = (): SVGGElement => {
      if (!ground) {
        ground = el('g', { class: 'fa-cell-ground', 'aria-hidden': 'true', 'pointer-events': 'none' });
        g.after(ground);
      }
      return ground;
    };
    if (bg && !artUnavailable(bg)) this.paintedGround(groundLayer(), key, bg);
    // A failed ground picture is dropped: the cell keeps the flat look and no placeholder is drawn.
    else if (!artUnavailable(groundUrl)) {
      if (!defs.querySelector(`#${id}`)) {
        const pattern = el('pattern', { id, x: 0, y: 0, width: 360, height: 360, patternUnits: 'userSpaceOnUse' }, defs);
        el('image', { href: groundUrl, x: 0, y: 0, width: 360, height: 360 }, pattern);
      }
      el('path', { d: hexPath(key, S * 1.015, 'flat'), fill: this.url('default-ground'), class: 'default-ground-art' }, g);
    }
    if (terrain === 'rock') {
      // Only rocks keep their edge; empty ground has no contour (fix/blast-input-planet-login).
      el('path', { d: hexPath(key, S - 1.1, 'flat'), fill: 'none',
        stroke: 'rgba(178,174,163,0.18)', 'stroke-width': 0.75, class: 'default-cell-rim' }, groundLayer());
      this.rockKeys.add(key);
      // Rocks have their own layer above the tiles (their bumps lie over any neighbour), in row order.
      if (!this.rockLayer) {
        this.rockLayer = el('g', { class: 'l-fa-rocks', 'aria-hidden': 'true', 'pointer-events': 'none' });
        this.svg.insertBefore(this.rockLayer, this.layers.glow);
      }
      const { x, y } = centerOf(key);
      this.art(this.rockLayer, this.depth ? rockPiece(this.fa.rock.get(key) ?? 0) : faRockSprite(this.fa, key), x, y, cellScale(key) * ROCK_ART_SCALE, 'default-rock-art');
    }
  }

  /** The board's centre cell (the painted background's middle hex sits on it). */
  private centreKey: string | null = null;

  /**
   * One cell of a painted background (owner, 2026-11-14): the background is a painted radius-3
   * board, 11 radii wide and 7 sqrt(3) tall, each hex with its own tone. The cell shows the painted
   * hex at its own offset from the board's centre cell, placed on the cell as drawn (so the curved
   * board keeps every painted hex on its cell). A cell beyond the painted 37 borrows one of them,
   * fixed by its key. Drawn once per setup with the static ground.
   */
  private paintedGround(g: SVGGElement, key: string, url: string) {
    if (!this.centreKey) {
      const flats = this.keys.map((k) => flatCentreOf(k));
      const mx = flats.reduce((a, p) => a + p.x, 0) / flats.length, my = flats.reduce((a, p) => a + p.y, 0) / flats.length;
      let best = Infinity;
      this.keys.forEach((k, i) => { const d = Math.hypot(flats[i]!.x - mx, flats[i]!.y - my); if (d < best) { best = d; this.centreKey = k; } });
    }
    const c0 = parseKey(this.centreKey!), c = parseKey(key);
    let rel = { q: c.q - c0.q, r: c.r - c0.r };
    if (hexDistance(rel, { q: 0, r: 0 }) > 3) {
      const inner = allCoords(3);
      rel = inner[Math.floor(hash(`${key}:fa-bg`) * inner.length)]!;
    }
    const o = latticeCentre(0, 0), p = latticeCentre(rel.q, rel.r);
    const fx = p.x - o.x, fy = p.y - o.y;
    const { x, y } = centerOf(key);
    const k = cellScale(key);
    const W = 11 * S, H = 7 * SQ3 * S;
    const clipId = this.id(`fa-bg-${key.replace(',', '_')}`);
    const defs = this.svg.querySelector('defs')!;
    if (!defs.querySelector(`#${clipId}`)) el('path', { d: hexPath(key, S * 1.015, 'flat') }, el('clipPath', { id: clipId, clipPathUnits: 'userSpaceOnUse' }, defs));
    el('image', {
      href: url, x: f(x - k * (fx + W / 2)), y: f(y - k * (fy + H / 2)), width: f(k * W), height: f(k * H),
      // The painted board fills the hexes. Its colour strength is IN THE PICTURE (url is the
      // -ground copy, ui/forestAsh.ts) and there is deliberately NO filter here: a filter on this
      // element is applied before the clip and costs WebKit a full-picture surface per cell (see the
      // constants above). Opacity is a separate knob and stays as the owner set it.
      preserveAspectRatio: 'none', 'clip-path': `url(#${clipId})`, opacity: FA_BACKGROUND_OPACITY,
      class: 'default-ground-art fa-painted-ground',
    }, g);
  }

  protected override drawHome(player: Player, key: string) {
    const home = drawLandmark(this.layers.homes, player === 0 ? 'tree' : 'volcano', key,
      centerOf(key), getOrient(), materialsOf(this.paletteId).colors, this.look);
    home.querySelector('.lm-body')?.remove();
    // The landmark is translated onto the hex centre: the art sits around (0, 0), and the home's
    // breath (style.css: scale about the art's centre) is pinned to the hex centre instead.
    // The art goes INSIDE the landmark's own `.lm-art` wrapper: that wrapper is what the
    // constriction animates (the home reacting as it is hemmed in), so the movement has to carry
    // this skin's picture and not only the procedural drawing the body held.
    let host = home.querySelector<SVGGElement>('.lm-art') ?? home;
    if (this.depth) {
      // two empty wrappers for its character (homes/): the pose it holds, and its reactions
      if (!homeStands(this.sides[player])) host.classList.add('hm-flat');
      host = el('g', { class: 'hm-beat' }, el('g', { class: 'hm-pose' }, host));
    }
    const art = el('g', { class: 'default-home-art fa-home-art' }, host);
    // With depth the ground stays with the tiles (drawTile), so its thickness goes under the row below;
    // only what stands, or sinks, is the home's own picture, and only that ever moves.
    if (!this.depth) el('path', { d: hexPath('0,0', S, 'flat'), fill: faBaseColour(player, this.sides), class: 'fa-home-base' }, art);
    this.art(art, this.depth ? homePiece(this.sides[player]) : faTileSprite(this.fa, key, player, true, this.sides), 0, 0, cellScale(key), 'default-art-sprite');
    return home;
  }

  protected override afterSetup(_terrain: Record<string, Terrain>) {
    this.svg.classList.add('fa-board');
    // EVERY PICTURE THE BOARD CAN DRAW IS DECODED NOW, AT THE SIZE IT IS DRAWN (ui/art-warm.ts):
    // a tile that grows onto a variant the page has not rasterised yet would otherwise pay its
    // image decode (~62-68 ms on a 390x844 profile, measured) in the very frame the player waits
    // for. Once the board exists — never on the menu — and once per page.
    void warmBoardArt(this.warmUrls(), this.drawnTileSize());
    // The gold frames' place is decided at the end of this method, once every layer that must sit
    // under them has been placed (see "THE GOLD FRAME ABOVE THE GROUND" below).
    // The territory's outline runs under the homes: the canopy and the smoke cover it.
    this.svg.insertBefore(this.layers.contour, this.layers.homes);
    // Keep the fine network line beneath every visible art fringe, including grass and rocks.
    // The existing spill mask cuts only those overhang shapes, so the line inside the hex stays.
    this.layers.contour.setAttribute('mask', this.url('fa-spill'));
    // Rock silhouettes are opaque physical pieces. Put them in front of the fine line too,
    // while leaving both home artworks above the rocks.
    if (this.rockLayer) this.svg.insertBefore(this.rockLayer, this.layers.homes);
    // The board rim is a ground treatment. Keep it beneath the connected contour and the
    // tree/smoke overhangs, which must remain physically in front of the board light.
    const planetSkin = this.svg.querySelector<SVGGElement>('.l-planet-skin');
    if (planetSkin) this.svg.insertBefore(planetSkin, this.depth ? this.layers.tiles : this.layers.contour);
    // THE BOARD'S EDGE READS ABOVE THE LAND (owner, 2026-11-14: "the outer rim should be above the
    // grass and ash tiles"). It sat under `l-tiles` while the board carried its heavy smoked-metal
    // bezel; that bezel is gone and the rim is one thin amber hairline, so the same order let grass
    // and ash paint the board's silhouette into land shapes and the board lost its edge exactly
    // where the land met it. The rim now sits just under the homes: above every tile picture (and
    // the rocks, the territory contour and the planet skin, which are all ground treatments), and
    // still under the tree canopy and the volcano smoke (owner: "the frame around board when it's my
    // turn shouldn't cover the smoke / tree"). `l-fa-front`, which redraws a lower tile's fringe over
    // a home, is placed after the homes and therefore stays above the rim too. Path, stroke, colour
    // and blur are untouched: this is layering only.
    const turnRim = this.svg.querySelector<SVGGElement>('.planet-turn-rim');
    if (turnRim) this.svg.insertBefore(turnRim, this.layers.homes);
    // THE GOLD FRAME SITS ABOVE THE GROUND, UNDER THE HOMES (owner, 2026-11-16: "gold tiles still an
    // issue"; "every 'gold tile' is getting one of the gold tile frames ... and that's it").
    //
    // Every bonus hex wears its frame, the centre included, so a frame can never again be a rare
    // object on the rim: it is part of the board's furniture. It used to be drawn under the tile art
    // and, on the bent 0.5 board, under the planet skin's limb shade and the rocks — all of which
    // paint OVER it. Measured on the /test/ build (per-side metal warmth, 1280x800, seed 11), an
    // outer-ring frame read 32-68 as shipped and 165-181 with the planet skin hidden: the limb shade
    // alone cost the metal three quarters of its strength, most of it at the board's edge, which is
    // exactly where he saw the rim "broken". The rock pass cost more on the sides a rock leans over.
    //
    // So the single frame layer is placed above every ground treatment (tiles, glow, veins, planet
    // skin, territory contour and the opaque rock pieces) and just under the turn rim and the homes:
    // the board's edge still reads as the board's edge, and the canopy and smoke still stand in front
    // of the metal, as he asked for the rim. One layer, one frame per gold tile, nothing to double.
    this.svg.insertBefore(this.layers.rich, turnRim ?? this.layers.homes);
    // With depth an empty bonus hex lies lower than the land beside it, so its frame lies on the ground
    // and the thickness of the tile above hangs over it. Still one frame per bonus hex (goldParent).
    if (this.depth) {
      this.groundGold = el('g', { class: 'l-rich-frames l-rich-ground', 'aria-hidden': 'true', 'pointer-events': 'none' });
      this.svg.insertBefore(this.groundGold, this.layers.tiles);
      this.drawSlab(turnRim);
    }
    // THE ONE EXCEPTION (owner, 2026-11-14: "the tile below the home tile still covers the home
    // tile with its top fringe"): a tile below a home lays its grass fringe over the home's lower
    // edge. Its picture is drawn again just above the homes, clipped to the home's hex, so only the
    // fringe shows there. Two homes, at most three neighbours each: redrawn when those change.
    this.frontLayer = el('g', { class: 'l-fa-front', 'aria-hidden': 'true', 'pointer-events': 'none' });
    this.layers.homes.after(this.frontLayer);
    this.frontSignature = '';
    const defs = this.svg.querySelector('defs')!;
    for (const p of [0, 1] as const) {
      const home = this.rootKey(p);
      el('path', { d: hexPath(home, S, 'flat') }, el('clipPath', { id: this.id(`fa-home-clip-${p}`), clipPathUnits: 'userSpaceOnUse' }, defs));
    }
  }

  /** The board's own thickness: under every cell that has nothing below it. */
  private drawSlab(turnRim: SVGGElement | null) {
    const on = new Set(this.keys);
    const layer = el('g', { class: 'l-depth-slab', 'aria-hidden': 'true', 'pointer-events': 'none' });
    this.svg.insertBefore(layer, this.layers.base);
    for (const key of this.keys) {
      if (NEAR_SIDES.every((side) => { const k = neighbourToward(key, side, centerOf); return k !== null && on.has(k); })) continue;
      const { x, y } = centerOf(key);
      this.art(layer, slabPiece(), x, y, cellScale(key), 'fa-slab');
    }
    // THE TURN LIGHT IS PART OF THE SLAB (depth/edge-light.ts): on its side, under every cell, so
    // land, rocks and homes at the edge stand in front of it without being told to.
    const glow = this.svg.querySelector<SVGGElement>('.planet-turn-glow');
    if (!turnRim || !glow) return;
    this.svg.insertBefore(turnRim, this.layers.base);
    const lip = el('g', { class: 'l-depth-lip', 'aria-hidden': 'true', 'pointer-events': 'none' });
    this.svg.insertBefore(lip, this.layers.tiles);
    drawEdgeLight(this.outline, Math.max(.15, getPixelGrid() * 1.5), { glow, rim: turnRim, lip, slab: layer });
  }

  /**
   * NO LINE ROUND THE LAND (owner, 2026-12-22: "the black thin frames around tiles now look off ... we can
   * remove them"). On the flat board a dark line is what ends a land. Here the land ends in its own
   * thickness, and where it does not, two materials meet: a line over that is a frame.
   */
  protected override drawTerritoryContour(board: Record<string, Tile | null>) {
    if (!this.depth) super.drawTerritoryContour(board);
  }

  protected override goldParent(occupied: boolean): SVGGElement {
    return !occupied && this.groundGold ? this.groundGold : this.layers.rich;
  }

  private frontLayer: SVGGElement | null = null;
  private frontSignature = '';

  /** The fringe of the tiles below each home, over the home's lower edge. */
  private updateFront(board: Record<string, Tile | null>) {
    const layer = this.frontLayer;
    if (!layer) return;
    const below = ([0, 1] as const).map((p) => {
      const home = this.rootKey(p);
      const at = centerOf(home);
      return {
        p,
        keys: allNeighbors(parseKey(home)).map(coordKey)
          .filter((k) => centerOf(k).y > at.y + 1 && board[k] && !board[k]!.root),
      };
    });
    const signature = below.map(({ keys }) => keys.map((k) => `${k}:${board[k]!.owner}`).join(',')).join('|');
    if (signature === this.frontSignature) return;
    this.frontSignature = signature;
    layer.replaceChildren();
    for (const { p, keys } of below) {
      if (!keys.length) continue;
      const g = el('g', { 'clip-path': this.url(`fa-home-clip-${p}`) }, layer);
      for (const k of keys) {
        const { x, y } = centerOf(k);
        this.art(g, faTileSprite(this.fa, k, board[k]!.owner, false, this.sides), x, y, cellScale(k), 'default-art-sprite');
      }
    }
  }

  protected override drawTile(parent: SVGGElement, key: string, tile: Tile, _maxRank: number) {
    const owner = tile.owner;
    const { x, y } = centerOf(key);
    const group = el('g', { class: `tile ${owner === 0 ? 'you' : 'bot'}${tile.root ? ' root' : ''} default-art-tile`, 'data-key': key }, parent);
    if (this.depth) {
      this.art(group, wallOf(this.sides[owner]), x, y, cellScale(key), 'fa-wall');
      if (tile.root) {
        el('path', { d: hexPath(key, S, 'flat'), fill: faBaseColour(owner, this.sides), class: 'fa-tile-base' }, group);
        this.art(group, faTileSprite(this.fa, key, owner, false, this.sides), x, y, cellScale(key), 'default-art-sprite');
        this.art(group, lipPiece(), x, y, cellScale(key), 'fa-lip');
      }
    }
    // The home's art lives on the home layer, above every tile.
    if (tile.root) return group;
    // The territory colour under the art fills its softened corners; the art itself is unclipped.
    el('path', { d: hexPath(key, S, 'flat'), fill: faBaseColour(owner, this.sides), class: 'fa-tile-base' }, group);
    this.art(group, faTileSprite(this.fa, key, owner, false, this.sides), x, y, cellScale(key), 'default-art-sprite');
    // With depth the tiles lie over one another, row on row: the edge that says so is the same for every set.
    if (this.depth) this.art(group, lipPiece(), x, y, cellScale(key), 'fa-lip');
    // NO GOLD FRAME HERE. There is exactly ONE frame per bonus hex, in the single `l-rich-frames`
    // layer above every ground treatment (`afterSetup`), whether the hex is empty or occupied
    // (owner, 2026-11-16). A second copy inside the tile used to be the "occupied" half of a
    // two-layer scheme: it sat under the limb shade and the rocks, so an occupied gold hex wore a
    // dimmer rim than an empty one, and any future offset between the two copies read as doubled
    // metal. The stone is drawn last and the rim is a ring, so the two cannot collide.
    drawSeedStone(group, key, x, y, tile.strength, owner, !!kindUnder(tile));
    return group;
  }

  // ---- spills: the mask and rims that let highlights go around the art ----

  /** Every picture this board may paint: its two sides' sets, the homes, rocks, gold and ground. */
  private warmUrls(): string[] {
    const urls = new Set<string>([...FA_ALL_URLS, groundUrl]);
    const bg = faGroundUrl();
    if (bg) urls.add(bg);
    for (const side of [0, 1] as const) for (const url of faSetUrls(this.sides[side])) urls.add(url);
    if (this.depth) for (const url of depthUrls(this.sides)) urls.add(url);
    return [...urls];
  }

  /**
   * The box one tile's picture is rasterised into, in CSS px: the cell as the page draws it. Falls
   * back to the hex geometry when the board has not been laid out yet (a hidden or zero-height
   * game screen), so a warm pass never asks for a 0x0 canvas.
   */
  private drawnTileSize(): { width: number; height: number } {
    const cell = this.svg.querySelector<SVGGElement>('.hex-cell');
    const box = cell?.getBoundingClientRect();
    if (box && box.width > 1 && box.height > 1) return { width: box.width, height: box.height };
    return { width: S * 2, height: SQ3 * S };
  }

  override render(board: Record<string, Tile | null>, o: Parameters<BoardView['render']>[1]) {
    this.updateSpills(board);
    super.render(board, o);
    this.updateFront(board);
  }

  /** What covers a cell, as a drawing rank: a spill is visible on a cell drawn before it. */
  private rank(board: Record<string, Tile | null>, key: string, order: Map<string, number>): number {
    const t = board[key];
    const kind = t?.root ? Kind.Home : this.rockKeys.has(key) ? Kind.Rock : t ? Kind.Ground : Kind.Empty;
    return kind * 10_000 + (order.get(key) ?? 0);
  }

  private updateSpills(board: Record<string, Tile | null>) {
    const signature = this.keys.map((k) => { const t = board[k]; return t ? `${t.owner}${t.root ? 'r' : ''}` : '-'; }).join('');
    if (signature === this.spillSignature) return;
    this.spillSignature = signature;
    this.spillOn.clear();
    const order = new Map(this.keys.map((k, i) => [k, i] as const));
    const masks: string[] = [];
    for (const key of this.keys) {
      const t = board[key];
      const rock = this.rockKeys.has(key);
      if (!t && !rock) continue;
      const sprite = t ? faTileSprite(this.fa, key, t.owner, !!t.root, this.sides) : faRockSprite(this.fa, key);
      const { x, y } = centerOf(key);
      const k = cellScale(key);
      if (this.depth && t) {
        // The thickness of this tile hides the top of an empty cell below it, highlight and all.
        for (const side of NEAR_SIDES) {
          const n = neighbourToward(key, side, centerOf);
          if (!n || !order.has(n) || board[n] || this.rockKeys.has(n)) continue;
          masks.push(facePath(side, x, y, k));
          this.spillOn.add(n);
        }
      }
      const spill = this.depth && t?.root ? homeSpill(this.sides[t.owner]) : sprite.spill;
      if (!spill || artUnavailable(sprite.url)) continue;
      const mine = this.rank(board, key, order);
      const covers: string[] = [];
      for (const dir of sprite.reach) {
        const n = neighbourToward(key, dir, centerOf);
        if (!n || !order.has(n)) continue;
        // Hidden under what stands there when that is drawn later (grass under a rock or a home).
        if (mine > this.rank(board, n, order)) covers.push(n);
      }
      if (!covers.length) continue;
      masks.push(placePath(spill, x, y, k));
      for (const n of covers) this.spillOn.add(n);
    }
    const defs = this.svg.querySelector('defs')!;
    const id = this.id('fa-spill');
    defs.querySelector(`#${id}`)?.remove();
    const vb = this.svg.viewBox.baseVal;
    const pad = S * 2;
    const box = { x: vb.x - pad, y: vb.y - pad, width: vb.width + pad * 2, height: vb.height + pad * 2 };
    const mask = el('mask', { id, maskUnits: 'userSpaceOnUse', maskContentUnits: 'userSpaceOnUse', ...box }, defs);
    el('rect', { ...box, fill: '#fff' }, mask);
    // One path for every spill: the union is black, so overlapping spills never cancel out.
    if (masks.length) el('path', { d: masks.join(''), fill: '#000' }, mask);
  }

  protected override hl<T extends SVGElement>(node: T, key: string): T {
    const cls = node.getAttribute('class') ?? '';
    // No hex-shaped overlay on a home (owner, 2026-11-14): the tree and the volcano stand whole,
    // never cut into a lit or dimmed hexagon. Only the keyboard focus ring stays (accessibility).
    if ((key === this.rootKey(0) || key === this.rootKey(1)) && !/(^|\s)focus(\s|$)/.test(cls)) {
      node.setAttribute('display', 'none');
      return node;
    }
    const on = this.spillOn.has(key);
    if (on) {
      // The plain hex outline only: the part under a neighbouring spill is cut away by the mask,
      // so an overhang hides it exactly as it hides the ground behind (no traced art edge).
      node.setAttribute('mask', this.url('fa-spill'));
    }
    return node;
  }
}
