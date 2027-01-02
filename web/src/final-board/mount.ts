// THE FINAL BOARD IS THE BOARD (2026-12-22). The result card drew the
// finished match as a flat diagram; after a board with depth that read as a different game.
// The same place now holds one still picture of the real board: both skins, the stones, the gold, the
// homes, painted once by the painter the shared replay picture uses, and again only when the window it
// lies in changes shape (a turned phone).
//
// The diagram stays in the page: it is what a screen reader reads, what the live address shows, and what
// comes back if a picture cannot be made. It is only kept out of sight, so nobody sees one turn into the other.
import './final-board.css';
import type { Player, Terrain, Tile } from '../../../src/engine/index.js';
import { SLAB } from '../ui/depth/data.js';
import { DEPTH_ON } from '../ui/depth/pieces.js';
import { measureAtRestWithin } from '../ui/at-rest.js';
import { SETTLE, settle, type Settling } from './settle.js';

export type FinalPosition = { board: Record<string, Tile | null>; terrain: Record<string, Terrain>; coords: readonly string[]; me: Player };
/** How long the place may stay empty before the diagram is shown after all. */
const PATIENCE_MS = 1500;
/** The land's room above its highest hex (a crown, the smoke) and below its lowest (the board's thickness), in board units. */
const ROOM = { side: 6, top: 26, foot: SLAB + 4 };

/** Where the board goes in a box: as large as it can be with room for what stands on it. Pure. */
export const finalBoardArea = (w: number, h: number, unitW: number, unitH: number): { w: number; h: number; cx: number; cy: number } => {
  const k = Math.min(w / (unitW + ROOM.side * 2), h / (unitH + ROOM.top + ROOM.foot));
  return { w: unitW * k, h: unitH * k, cx: w / 2, cy: h / 2 + ((ROOM.top - ROOM.foot) / 2) * k };
};

/** Where a painted board is on screen: its box, its own zero and the px of one board unit. */
export type BoardPlace = { board: { x: number; y: number; w: number; h: number }; unit: { k: number; x: number; y: number }; /** It has been picked up from here: this one is not shown any more. */ taken: () => void };

/** `table`: where the board of the match lies on screen now; null when it is not to be seen moving (Reduce motion, light effects). */
export function mountFinalBoard(position: () => FinalPosition | null, table: () => BoardPlace['board'] | null = () => null) {
  const on = (): boolean => DEPTH_ON;
  const painter = () => import('../replay/board-canvas.js');
  /** The picture on the card, and where the board lies in it (CSS px). */
  let shown: { canvas: HTMLCanvasElement } & Pick<BoardPlace, 'board' | 'unit'> | null = null;
  /** Its way from the table into the card, while it is on it. */
  let air: (Settling & { of: HTMLCanvasElement }) | null = null;
  /** One painting of `p` at the size `host` has now; null when there is no room for it. */
  const paint = (m: Awaited<ReturnType<typeof painter>>, host: HTMLElement, p: FinalPosition, size = 1): typeof shown => {
    const w = host.clientWidth * size, h = host.clientHeight * size;
    if (w < 40 || h < 40) return null;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const canvas = document.createElement('canvas');
    canvas.className = 'final-land';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const g = canvas.getContext('2d');
    if (!g) return null;
    const data = { board: p.board, coords: p.coords, terrain: p.terrain, me: p.me };
    const b = m.boardBounds(p.coords), area = finalBoardArea(canvas.width, canvas.height, b.w, b.h), k = area.w / b.w;
    const x = area.cx - k * (b.x + b.w / 2), y = area.cy - k * (b.y + b.h / 2);
    m.paintBoard(g, m.matchLayout(data, { k, x, y }), { me: p.me, line: 'rgba(233, 216, 173, .16)', font: 'serif', slate: true });
    return { canvas, unit: { k: k / dpr, x: x / dpr, y: y / dpr }, board: { x: (x + b.x * k) / dpr, y: (y + b.y * k) / dpr, w: area.w / dpr, h: area.h / dpr } };
  };
  /** The window changed shape: the picture is painted again for it, in place. */
  const watches = new WeakMap<HTMLElement, ResizeObserver>();
  const unwatch = (host: HTMLElement): void => { watches.get(host)?.disconnect(); watches.delete(host); };
  const watch = (host: HTMLElement, first: HTMLCanvasElement, again: () => typeof shown): void => {
    if (typeof ResizeObserver !== 'function') return;
    let canvas = first, size = `${host.clientWidth}x${host.clientHeight}`, asked = 0;
    const seen = new ResizeObserver(() => {
      // A frame later: painting here would change what is being watched in the same pass.
      if (!asked) asked = requestAnimationFrame(() => {
        asked = 0;
        if (!canvas.isConnected) { if (watches.get(host) === seen) unwatch(host); return; }
        const now = `${host.clientWidth}x${host.clientHeight}`;
        if (now === size) return;
        const next = again();
        if (!next) return;
        size = now;
        if (air?.of === canvas) air.end(); // (a page turned while the board was on its way: it has arrived)
        next.canvas.classList.add('is-still');
        next.canvas.style.visibility = canvas.style.visibility;
        canvas.replaceWith(next.canvas);
        if (shown?.canvas === canvas) shown = next;
        canvas = next.canvas;
      });
    });
    unwatch(host);
    watches.set(host, seen);
    seen.observe(host);
  };
  /** From the table into the card's window, if both can be seen. */
  const fly = (m: Awaited<ReturnType<typeof painter>>, host: HTMLElement, p: FinalPosition, from: BoardPlace['board']): void => {
    const canvas = shown?.canvas;
    measureAtRestWithin(document.getElementById('gameover'), () => {
      const to = place();
      if (!canvas || !to || to.board.y < 0 || to.board.y + to.board.h > window.innerHeight) return;
      const q = Math.min(SETTLE.most, from.w / to.board.w);
      let copy = q > SETTLE.sharpFrom ? paint(m, host, p, q)?.canvas ?? null : null;
      if (!copy) { copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height; copy.getContext('2d')?.drawImage(canvas, 0, 0); }
      air = { ...settle(from, to, canvas, copy), of: canvas };
    });
  };
  /** Where the player sees the final board right now, or null when it is not on screen. */
  const place = (): BoardPlace | null => {
    // (still on its way into the card: it is where it is in the air)
    const flying = air && air.of === shown?.canvas && air.picture.isConnected ? air : null;
    const r = shown?.canvas.isConnected ? (flying?.picture ?? shown.canvas).getBoundingClientRect() : null;
    if (!r || !shown || r.width < 40 || shown.canvas.parentElement?.dataset.land !== 'here') return null;
    const { canvas, board: b, unit: u } = shown, q = r.width / (shown.canvas.clientWidth || r.width);
    return { board: { x: r.x + b.x * q, y: r.y + b.y * q, w: b.w * q, h: b.h * q }, unit: { k: u.k * q, x: r.x + u.x * q, y: r.y + u.y * q }, taken: () => { flying?.end(); canvas.style.visibility = 'hidden'; } };
  };
  return {
    on,
    /** Where the player sees the final board right now, or null when it is not on screen. */
    place,
    /** Decode the pictures while the match ends, so the card opens on a finished picture. */
    warm: (): void => { if (on()) void painter().then(async (m) => m.warmBoardPictures(await m.loadBoardArtUrls())).catch(() => undefined); },
    /** `arrives`: the card is only now coming up, so the board on the table goes into it.
     *  Puts the real board over the diagram in `host`. True when it will (so the diagram plays no moment of its own). */
    wear(host: HTMLElement, arrives = false): boolean {
      const p = on() ? position() : null;
      const figure = host.querySelector('svg');
      if (!p || !figure) return false;
      host.dataset.land = 'coming';
      const late = window.setTimeout(() => { if (host.dataset.land === 'coming') delete host.dataset.land; }, PATIENCE_MS);
      void (async () => {
        const m = await painter();
        await m.warmBoardPictures(await m.loadBoardArtUrls());
        // Another card, a closed window or a second paint has taken the place meanwhile.
        const made = figure.isConnected ? paint(m, host, p) : null;
        if (!made) return;
        host.append(made.canvas);
        shown = made;
        watch(host, made.canvas, () => paint(m, host, p));
        host.dataset.land = 'here';
        const from = arrives ? table() : null;
        if (from) fly(m, host, p, from);
      })().catch(() => undefined).finally(() => { clearTimeout(late); if (host.dataset.land === 'coming') delete host.dataset.land; });
      return true;
    },
    /** The place is given back to the diagram's own markup. */
    clear(host: HTMLElement): void { unwatch(host); delete host.dataset.land; shown = null; },
  };
}
