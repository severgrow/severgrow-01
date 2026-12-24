// The test copy's smart camera and the thumb layout's smart overlap: `feedCamera` (what the camera
// needs on every render) and `checkOverlap` (how far the board may reach under the fan, re-laid with
// a short crossfade when it changes). Moved out of main.ts unchanged and mounted where it used to
// run. `app` carries main.ts's functions and getters (setters where these write) for its live state;
// nothing here keeps a copy.
import { coordKey, hexDistance, parseKey, viewFor } from '../../../src/engine/index.js';
import type { View } from '../../../src/engine/index.js';
import type { AnimQueue } from '../logic/anim.js';
import { targetHexes } from '../logic/interaction.js';
import { boardUnits, computeLayout, fanSlots, THUMB } from '../logic/layout.js';
import type { Thumb } from '../logic/layout.js';
import { getOrient } from '../logic/orient.js';
import type { Session } from '../logic/session.js';
import { readAppViewport } from '../ui/app-viewport.js';
import { measureAtRest } from '../ui/at-rest.js';
import { boardAtRest } from '../ui/board-step.js';
import { centerOf, S } from '../ui/board.js';
import type { BoardView } from '../ui/board.js';
import { $, HUMAN } from './shared.js';
import type { DrawUi } from './shared.js';

export type CameraFitHooks = {
  readonly board: BoardView;
  readonly busy: () => boolean;
  readonly camera: ReturnType<typeof import('../player/camera.js').installCamera> | null;
  readonly draw: DrawUi;
  layoutKey: string;
  overlapFor: unknown;
  readonly queue: AnimQueue;
  readonly render: () => void;
  readonly safeArea: () => { safeTop: number; safeBottom: number; safeLeft: number; safeRight: number; };
  readonly session: Session | null;
  readonly thumbLayout: Thumb | null;
  thumbOverlap: number;
};

export function mountCameraFit(app: CameraFitHooks) {
  const {
    board, busy, render, safeArea,
  } = app;

  /**
   * Thumb layout v2, smart overlap (test copy only): the board may reach under the fan's band by
   * up to 15% of its height, but only where every hex under a card is empty or rock, far from
   * anything that could be played there this turn (my network: 4 hexes, a Bloom's reach; the
   * opponent's: 1), with no tile, home, gold hex, target highlight or Bloom painting under a card.
   * Worked out when the board changes (not every frame); a change re-lays the page with a short
   * crossfade. Anything that would end up under a card cancels it at once.
   */
  /**
   * The test copy's smart camera (lab-mode/camera.ts): what it needs on every render. DEFAULT_TILE
   * is the classic board's tile (hexagon radius 3) on this screen with the current layout.
   */
  function feedCamera(v: View) {
    if (!app.session || !app.camera) return;
    // At REST (owner, 2026-12-23: "alligned nicely ... super smooth"): read in the middle of the board's entrance,
    // the tile came out 5% small and the board then grew under the player's eyes a second into every match.
    const r = boardAtRest() ?? measureAtRest($('board-wrap'), () => board.svg.getBoundingClientRect());
    if (r.width === 0) return;
    // the classic board's drawing area (board units, logic/layout.ts boardUnits for radius 3)
    const halfLong = Math.sqrt(3) * S * 3 + (Math.sqrt(3) / 2) * S + 2;
    const halfShort = 1.5 * S * 3 + S + 2;
    const flat = getOrient() === 'flat';
    const cw = 2 * (flat ? halfShort : halfLong);
    const chh = 2 * (flat ? halfLong : halfShort);
    // (on phones the map runs on under the cards: the window above them is what counts)
    const winH = r.height - (parseFloat(getComputedStyle($('board-wrap')).getPropertyValue('--cam-under')) || 0);
    const defaultTile = Math.sqrt(3) * S * Math.min(r.width / cw, winH / chh);
    const shown = app.queue.board;
    const tiles = Object.entries(shown).flatMap(([k, t]) => (t ? [{ key: k, owner: t.owner, ...centerOf(k) }] : []));
    const last = app.session.state.history?.at(-1);
    const recent = !last ? [] : last.t === 'Bloom' ? last.hexes.map((c) => centerOf(coordKey(c))) : 'coord' in last && last.coord ? [centerOf(coordKey(last.coord as { q: number; r: number }))] : [];
    const centres = new Map(Object.keys(v.board).map((k) => [k, centerOf(k)] as const));
    app.camera.update(
      {
        tiles,
        me: HUMAN,
        recent,
        turnKey: `${app.session.state.turnNumber}`,
        defaultTile,
        canMove: !busy() && !app.draw.shape.length && !app.draw.ptr && app.draw.desk.phase === 'idle',
      },
      centres,
    );
  }

  function checkOverlap(v: View) {
    if (!app.session || !app.thumbLayout) return;
    const { w, h } = readAppViewport();
    const cfg = app.session.state.config;
    const maxHand = cfg.handSize + 1;
    const side = app.thumbLayout.side;
    // things under a card right now (highlights, a Bloom being painted) cancel it whatever the board
    const live = new Set<string>([...(app.session.sel.card !== null || app.session.sel.kind !== null ? targetHexes(v, app.session.legal, app.session.sel) : []), ...app.draw.shape]);
    const key = app.session.state;
    if (app.overlapFor === key && live.size === 0) return;
    app.overlapFor = key;
    const st = app.session.state;
    const mine: { q: number; r: number }[] = [];
    const theirs: { q: number; r: number }[] = [];
    for (const [k, t] of Object.entries(st.board)) if (t) (t.owner === HUMAN ? mine : theirs).push(parseKey(k));
    const forbidden = (k: string) => {
      const c = parseKey(k);
      if (st.board[k] || st.terrain[k] === 'rich' || live.has(k)) return true;
      return mine.some((m) => hexDistance(m, c) <= 4) || theirs.some((m) => hexDistance(m, c) <= 1);
    };
    const base = computeLayout({ w, h, ...safeArea() }, cfg.boardRadius, maxHand, side, 0);
    // only worth it when the board is held back by the height (else it can't grow)
    let pick = 0;
    // (while the camera is zoomed in, the fan stays below the board: the visible window decides)
    const camWhole = !app.camera || app.camera.isWhole();
    if (camWhole && base.board.w < base.zone.w - 1) {
      const most = Math.floor(base.board.h * THUMB.overlapMax);
      for (const f of [1, 0.75, 0.5, 0.25]) {
        const o = Math.floor(most * f);
        if (o < 8) continue;
        const l = computeLayout({ w, h, ...safeArea() }, cfg.boardRadius, maxHand, side, o);
        if (l.orient !== getOrient()) continue;
        const u = boardUnits(cfg.boardRadius, l.orient);
        const t = l.thumb!;
        const cards = fanSlots(t, maxHand).map((p) => ({ x: l.dock.x + p.x, y: l.dock.y + p.y, a: (-p.rot * Math.PI) / 180 }));
        const R = S * 0.95 * l.scale;
        const hw = t.card.w / 2 + R;
        const hh = t.card.h / 2 + R + THUMB.lift;
        const under = (k: string) => {
          const c = centerOf(k);
          const x = l.board.x + (c.x - u.x0) * l.scale;
          const y = l.board.y + (c.y - u.y0) * l.scale;
          return cards.some((cd) => {
            const dx = x - cd.x;
            const dy = y - cd.y;
            const rx = dx * Math.cos(cd.a) - dy * Math.sin(cd.a);
            const ry = dx * Math.sin(cd.a) + dy * Math.cos(cd.a);
            return Math.abs(rx) <= hw && Math.abs(ry) <= hh;
          });
        };
        // the piles sit at the dock's top left: they may lie over the map only where the cards may
        const pl = { x: l.dock.x + t.piles.x, y: l.dock.y + t.piles.y, w: t.piles.w, h: t.piles.h };
        const underPiles = (k: string) => {
          const c = centerOf(k);
          const x = l.board.x + (c.x - u.x0) * l.scale;
          const y = l.board.y + (c.y - u.y0) * l.scale;
          return x > pl.x - R && x < pl.x + pl.w + R && y > pl.y - R && y < pl.y + pl.h + R;
        };
        if (Object.keys(st.board).every((k) => !forbidden(k) || (!under(k) && !underPiles(k)))) {
          pick = o;
          break;
        }
      }
    }
    if (pick !== app.thumbOverlap) {
      app.thumbOverlap = pick;
      app.layoutKey = '';
      // a short crossfade while the board takes its new size
      const wrap = $('board-wrap');
      wrap.classList.remove('relayout-fade');
      void wrap.offsetWidth;
      wrap.classList.add('relayout-fade');
      requestAnimationFrame(() => render());
    }
  }
  /** The screen changed shape: frame the board for it now, without waiting for the next render. */
  const fitBoard = () => { if (app.session) feedCamera(viewFor(app.session.state, HUMAN)); };
  return { feedCamera, fitBoard, checkOverlap };
}
