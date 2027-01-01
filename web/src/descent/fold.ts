// THE BOARD GOES HOME (owner, 2026-12-23: "similar at the end with what we had that board transfers like it was
// into the planet like in the content studio"). Leaving a match, the board just played draws itself together
// into my home tile, the tile takes its place on my land, and the camera rises with it still in sight. The keys
// of the menu are live from the first frame: all of this is paint beneath them.
import { SLAB } from '../ui/depth/data.js';
import { SQ3 } from '../ui/geom.js';
import { TILE_FLAT, boardOutline, foldEdge, foldPicture, type Fold, type Outline } from '../ui/board-fold.js';
import type { FinalPosition } from '../final-board/mount.js';
import { placeHome, type HomeTile } from './home-tile.js';
import type { Berth, Rise } from './pad.js';
import { FOLD, RIDE, foldAt, homeLift, homeSunk } from './ride.js';

type Box = { x: number; y: number; w: number; h: number };
/** Where the board's own zero is on screen, and how many px a board unit is. */
export type Unit = { k: number; x: number; y: number };
type Painter = typeof import('../replay/board-canvas.js');
/** The board as one still picture, with what is needed to fold it. */
type Sheet = { img: HTMLCanvasElement; /** Room round the board for what stands up out of it, CSS px. */ pad: number; box: Box; outline: Outline };

/** Where the light sits in the slab (ui/depth/edge-light.ts, which draws the board's own). */
const STRIP_AT = SLAB - 1.9;
const GLOW = [[13, 'rgba(255,190,116,.05)'], [7, 'rgba(255,190,116,.1)'], [3, 'rgba(255,190,116,.32)']] as const;

let painter: Painter | null = null;
/** Have the painter and its pictures at hand before the match is left (a few kB, mostly there already). */
export const warmFold = async (): Promise<void> => {
  const m = await import('../replay/board-canvas.js');
  await m.warmBoardPictures(await m.loadBoardArtUrls());
  painter = m;
};

const DPR = (): number => Math.min(2, window.devicePixelRatio || 1);
const sheetOf = (p: FinalPosition, box: Box, unit: Unit): Sheet | null => {
  if (!painter || !(box.w > 40)) return null;
  const dpr = DPR(), pad = Math.ceil(box.w * .12);
  const img = document.createElement('canvas');
  img.width = Math.round((box.w + pad * 2) * dpr);
  img.height = Math.round((box.h + pad * 2) * dpr);
  const g = img.getContext('2d');
  if (!g) return null;
  g.scale(dpr, dpr);
  const L = painter.matchLayout({ board: p.board, coords: p.coords, terrain: p.terrain, me: p.me }, { k: unit.k, x: unit.x - box.x + pad, y: unit.y - box.y + pad });
  const outline = boardOutline(L.cells.map((c) => ({ cx: c.x, cy: c.y, r: (L.hex * (c.size ?? 1)) / 1.035 })), TILE_FLAT, 1);
  if (!outline) return null;
  painter.paintBoard(g, L, { me: p.me, line: 'rgba(233, 216, 173, .16)', font: 'serif', slate: true });
  return { img, pad, box, outline };
};

/** `lit`: the light in the board's edge is on already (in a match); on the result card it comes on as the board gathers. */
export type Leaving = { board: Box; unit: Unit; lit: boolean; home: Berth; position: FinalPosition | null; tile: HomeTile; to: { x: number; y: number }; /** Over the result card, into the Planet on it. */ onCard?: boolean };

/** Starts at once; what it returns is for the globe that will rise behind the menu. */
export function foldHome(o: Leaving): { rise: Rise; drop: (soft?: boolean) => void } {
  const { tile } = o;
  const sheet = o.position ? sheetOf(o.position, o.board, o.unit) : null;
  const high = o.home.tilePx, at: Berth = { ...o.to, tilePx: high };
  const layer = document.createElement('div');
  layer.className = o.onCard ? 'home-fold on-card' : 'home-fold';
  layer.setAttribute('aria-hidden', 'true');
  tile.canvas.className = 'descent-home';
  const canvas = document.createElement('canvas'), dpr = DPR();
  // Only as large as the way the board takes, never the whole of a big screen.
  const edge = sheet ? sheet.pad : 0;
  const x0 = Math.floor(Math.min(o.board.x - edge, at.x - high)), y0 = Math.floor(Math.min(o.board.y - edge, at.y - high));
  const x1 = Math.ceil(Math.max(o.board.x + o.board.w + edge, at.x + high)), y1 = Math.ceil(Math.max(o.board.y + o.board.h + edge, at.y + high));
  const g = sheet ? canvas.getContext('2d') : null;
  if (sheet) {
    canvas.width = Math.round((x1 - x0) * dpr);
    canvas.height = Math.round((y1 - y0) * dpr);
    canvas.style.cssText = `left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px`;
    layer.append(canvas);
  }
  document.body.append(layer);
  // THE STAGE IS THE BOARD'S until its tile is nearly there: then the name comes back. The globe is built while
  // the tile lies still (that holds the page for a moment), and its ground comes up under it.
  // (Only the light of them waits. Every key of the menu is there and works from the first frame.)
  const root = document.documentElement;
  root.dataset.homeFold = 'folding';
  const meet = window.setTimeout(() => { root.dataset.homeFold = 'seating'; }, FOLD.ms * FOLD.nameAt);

  const paint = (u: number): void => {
    if (!sheet || !g) { // no picture of the board to be had: the home tile alone lifts off and goes
      const { go } = foldAt(u);
      placeHome(tile, o.home.x + (at.x - o.home.x) * go, o.home.y + (at.y - o.home.y) * go, high);
      return;
    }
    const f = foldAt(u), k = sheet.box;
    // (the outline is measured on its picture; that point of it is here on screen)
    const c = { x: k.x - sheet.pad + sheet.outline.cx, y: k.y - sheet.pad + sheet.outline.cy };
    const from = { x: sheet.outline.cx, y: sheet.outline.cy, r: sheet.outline.reach };
    const to = { x: c.x + (at.x - c.x) * f.go, y: c.y + (at.y - c.y) * f.go, r: from.r + (high / SQ3 - from.r) * f.go };
    const fold: Fold = { from, to, melt: f.melt, lie0: TILE_FLAT };
    const px = to.r * SQ3;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(dpr, 0, 0, dpr, -x0 * dpr, -y0 * dpr);
    const draw = () => g.drawImage(sheet.img, 0, 0, sheet.img.width / dpr, sheet.img.height / dpr);
    // What stood out over the edge (a canopy, smoke, the slab) goes along for the first beat, then is gone.
    const loose = 1 - u / .34;
    if (loose > 0) {
      const q = to.r / from.r;
      g.save();
      g.globalAlpha = loose;
      g.translate(to.x, to.y);
      g.scale(q, q);
      g.translate(-from.x, -from.y);
      draw();
      g.restore();
    }
    if (f.turn > 0) { g.save(); g.globalAlpha = f.turn; tile.wall(g, to.x, to.y, px); g.restore(); }
    if (f.turn < 1) {
      // the light set in the board's edge closes in with it, and goes out as it turns into land
      g.save();
      g.globalAlpha = (1 - f.turn) * .8 * (o.lit ? 1 : Math.min(1, u / .3));
      g.lineJoin = 'round';
      // (it lies in the slab's side, under the land: ui/depth/edge-light.ts. Round the back only its glow comes over)
      foldEdge(g, sheet.outline, fold);
      for (const [width, ink] of GLOW) { g.lineWidth = width; g.strokeStyle = ink; g.stroke(); }
      g.translate(0, STRIP_AT * o.unit.k * (to.r / from.r));
      foldEdge(g, sheet.outline, fold);
      for (const [width, ink] of [...GLOW, [1.7, '#ffe6c4']] as const) { g.lineWidth = width; g.strokeStyle = ink; g.stroke(); }
      g.restore();
      foldPicture(g, sheet.outline, fold, draw);
    }
    if (f.turn > 0) {
      // A LIGHT CROSSES IT, and what it leaves behind is my land.
      const lean = -Math.PI / 5, nx = Math.cos(lean), ny = Math.sin(lean), way = (-1.25 + 2.5 * f.turn) * to.r;
      const X = to.x + nx * way, Y = to.y + ny * way;
      g.save();
      foldEdge(g, sheet.outline, fold);
      g.clip();
      g.save();
      g.translate(X, Y);
      g.rotate(lean);
      g.beginPath();
      g.rect(-3 * to.r, -3 * to.r, 3 * to.r, 6 * to.r);
      g.clip();
      g.rotate(-lean);
      g.translate(-X, -Y);
      tile.face(g, to.x, to.y, px);
      g.restore();
      if (f.turn < 1) {
        const lit = Math.sin(Math.PI * f.turn) * .5;
        const glow = g.createLinearGradient(X - nx * to.r * .5, Y - ny * to.r * .5, X + nx * to.r * .16, Y + ny * to.r * .16);
        glow.addColorStop(0, 'rgba(255,240,205,0)');
        glow.addColorStop(.85, `rgba(255,244,216,${lit})`);
        glow.addColorStop(1, 'rgba(255,240,205,0)');
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = glow;
        g.fillRect(to.x - to.r * 1.2, to.y - to.r * 1.2, to.r * 2.4, to.r * 2.4);
      }
      g.restore();
    }
    if (f.stand > 0) tile.paint(g, to.x, to.y, px, f.stand);
  };

  let raf = 0, gone = false, folded = false, began = -1;
  let still = (): void => undefined;
  const seated = new Promise<void>((done) => { still = done; });
  const seat = (): void => {
    folded = true;
    still();
    placeHome(tile, at.x, at.y, high);
    layer.append(tile.canvas);
    canvas.remove();
    canvas.width = canvas.height = 0;
  };
  /** The ground shows under it, once, and dressed: my land's pictures are up (or were waited for long enough). */
  let grounded = 0, down = false;
  const ground = (): void => { if (!grounded) { grounded = performance.now(); root.dataset.homeFold = 'grounded'; } };
  /** It has sunk in: one breath of light on the ground round it. */
  const land = (): void => {
    if (down) return;
    down = true;
    const light = document.createElement('i');
    light.style.cssText = `left:${at.x}px;top:${at.y}px;--tile:${high}px`;
    layer.prepend(light);
  };
  const tick = (now: number): void => {
    if (gone) return;
    if (began < 0) began = now;
    const u = Math.min(1, (now - began) / FOLD.ms);
    if (u < 1) { paint(u); raf = requestAnimationFrame(tick); } else seat();
  };
  const drop = (soft = true): void => {
    if (gone) return;
    gone = true;
    still();
    cancelAnimationFrame(raf);
    clearTimeout(limit);
    clearTimeout(meet);
    delete root.dataset.homeFold;
    if (!soft) { layer.remove(); return; }
    layer.classList.add('is-leaving');
    window.setTimeout(() => layer.remove(), 200);
  };
  // The globe may be late, or never come: the tile does not hang there for ever.
  let limit = window.setTimeout(() => drop(), FOLD.ms + RIDE.waitMs);
  if (!sheet) layer.append(tile.canvas);
  paint(0);
  raf = requestAnimationFrame(tick);
  const started = performance.now();
  return {
    drop,
    rise: {
      at,
      seated,
      wait: () => {
        // (taken: it has a ride's time from here, whatever becomes of the globe)
        clearTimeout(limit);
        if (!gone) limit = window.setTimeout(() => drop(), RIDE.rideMs);
        return FOLD.restMs + Math.max(0, FOLD.ms - (performance.now() - started));
      },
      restMs: FOLD.restMs,
      // The tile is laid into its land and from there on it IS the globe's: nothing rides over a planet that turns away.
      step: (t, spot, rest) => {
        // (A globe later than the limit finds the tile gone: then there is nothing to hold, and nothing to clean up.)
        if (!folded || gone) return;
        if (spot.home !== 'coming' || t > 0 || rest < FOLD.restMs) ground();
        const mine = spot.home === 'drawn', sunk = homeSunk(rest, t, mine, performance.now() - grounded);
        placeHome(tile, spot.x, spot.y, spot.tilePx * (mine ? homeLift(rest, sunk) : 1), 1 - sunk, spot.lie);
        if (sunk > .55) land();
      },
      end: () => drop(folded),
    },
  };
}
