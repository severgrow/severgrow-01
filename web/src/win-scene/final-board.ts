// THE FINAL BOARD IS THE BOARD (2026-12-22, /test only with the winning scene). The result card drew the
// finished match as a flat diagram; after the land has filled the screen that read as a different game.
// The same place now holds one still picture of the real board: both skins, the stones, the gold, the
// homes, painted once by the painter the shared replay picture uses, and never again.
//
// The diagram stays in the page: it is what a screen reader reads, what the live address shows, and what
// comes back if a picture cannot be made. It is only kept out of sight, so nobody sees one turn into the other.
import './final-board.css';
import type { Player, Terrain, Tile } from '../../../src/engine/index.js';
import { S } from '../ui/geom.js';
import { SLAB } from '../ui/depth/data.js';
import { DEPTH_ON } from '../ui/depth/pieces.js';
import { winSceneOnRoute } from '../test-route.js';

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

export function mountFinalBoard(position: () => FinalPosition | null) {
  const on = (): boolean => DEPTH_ON && winSceneOnRoute();
  const painter = () => import('../replay/board-canvas.js');
  return {
    on,
    /** Decode the pictures while the scene is on, so the card opens on a finished picture. */
    warm: (): void => { if (on()) void painter().then(async (m) => m.warmBoardPictures(await m.loadBoardArtUrls())).catch(() => undefined); },
    /** Puts the real board over the diagram in `host`. True when it will (so the diagram plays no moment of its own). */
    wear(host: HTMLElement): boolean {
      const p = on() ? position() : null;
      const figure = host.querySelector('svg');
      if (!p || !figure) return false;
      host.dataset.land = 'coming';
      const late = window.setTimeout(() => { if (host.dataset.land === 'coming') delete host.dataset.land; }, PATIENCE_MS);
      void (async () => {
        const m = await painter();
        await m.warmBoardPictures(await m.loadBoardArtUrls());
        const w = host.clientWidth, h = host.clientHeight;
        // Another card, a closed window or a second paint has taken the place meanwhile.
        if (!figure.isConnected || w < 40 || h < 40) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const canvas = document.createElement('canvas');
        canvas.className = 'final-land';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        const g = canvas.getContext('2d');
        if (!g) return;
        const data = { board: p.board, coords: p.coords, terrain: p.terrain, me: p.me };
        const unit = m.layoutBoard(data, { w: 1e4, h: 1e4, cx: 0, cy: 0 });
        const q = S / unit.hex;
        const xs = unit.cells.map((c) => c.x * q), ys = unit.cells.map((c) => c.y * q);
        const span = (v: number[], edge: number) => Math.max(...v) - Math.min(...v) + edge;
        const area = finalBoardArea(canvas.width, canvas.height, span(xs, 2 * S), span(ys, Math.sqrt(3) * S));
        m.paintBoard(g, m.layoutBoard(data, area), { me: p.me, line: 'rgba(233, 216, 173, .16)', font: 'serif' });
        host.append(canvas);
        host.dataset.land = 'here';
      })().catch(() => undefined).finally(() => { clearTimeout(late); if (host.dataset.land === 'coming') delete host.dataset.land; });
      return true;
    },
    /** The place is given back to the diagram's own markup. */
    clear(host: HTMLElement): void { delete host.dataset.land; },
  };
}
