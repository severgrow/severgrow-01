// THE ONE TILE THAT IS IN BOTH PLACES (owner, 2026-12-23): my home as the board draws it (its thickness, its
// land, its edge, what stands on it), painted once and then only moved. On the Planet it stands on my land;
// on the board it lies exactly over the board's own home, so handing over is taking this one away.
import { homePiece, lipPiece, wallOf } from '../ui/depth/pieces.js';
import { faBaseColour, faTileSprite, faVariants, type TerritoryId } from '../ui/forestAsh.js';
import { S, SQ3 } from '../ui/geom.js';

type Piece = { url: string; x: number; y: number; w: number; h: number };
type Drawn = { img: HTMLImageElement; at: Piece };
export type HomeTile = {
  canvas: HTMLCanvasElement;
  /** Its hex's height in the picture, CSS px, and the hex's centre from the picture's corner. */
  high: number; cx: number; cy: number;
  /** What stands on it, alone, and the bare tile under that (the fold stands the one up on the other). */
  paint: (g: CanvasRenderingContext2D, x: number, y: number, high: number, stand: number) => void;
  /** The land's face only, to be clipped by the caller. */
  face: (g: CanvasRenderingContext2D, x: number, y: number, high: number) => void;
  wall: (g: CanvasRenderingContext2D, x: number, y: number, high: number) => void;
};

const load = async (at: Piece): Promise<Drawn | null> => {
  const img = new Image();
  img.src = at.url;
  try { await img.decode(); return { img, at }; } catch { return null; }
};
const put = (g: CanvasRenderingContext2D, d: Drawn | null, x: number, y: number, k: number): void => {
  if (d) g.drawImage(d.img, x + d.at.x * k, y + d.at.y * k, d.at.w * k, d.at.h * k);
};

/** `high`: how high the hex is where the tile is largest. Null when a picture could not be had. */
export const paintHomeTile = async (set: TerritoryId, home: string, keys: readonly string[], high: number): Promise<HomeTile | null> => {
  const [wall, land, lip, stands] = await Promise.all([wallOf(set), faTileSprite(faVariants(keys), home, 0, false, [set, set]), lipPiece(), homePiece(set)].map(load));
  if (!land || !stands) return null;
  const parts = [wall, land, lip, stands].flatMap((d) => (d ? [d.at] : []));
  const x0 = Math.min(-S, ...parts.map((p) => p.x)), y0 = Math.min(-S, ...parts.map((p) => p.y));
  const x1 = Math.max(S, ...parts.map((p) => p.x + p.w)), y1 = Math.max(S, ...parts.map((p) => p.y + p.h));
  const unit = (px: number) => px / (SQ3 * S);
  const face: HomeTile['face'] = (g, x, y, px) => {
    const k = unit(px);
    g.beginPath();
    for (let i = 0; i < 6; i++) g.lineTo(x + S * k * Math.cos((i * Math.PI) / 3), y + S * k * Math.sin((i * Math.PI) / 3));
    g.fillStyle = faBaseColour(0, [set, set]);
    g.fill();
    put(g, land, x, y, k);
    put(g, lip ?? null, x, y, k);
  };
  const under: HomeTile['wall'] = (g, x, y, px) => put(g, wall ?? null, x, y, unit(px));
  const paint: HomeTile['paint'] = (g, x, y, px, stand) => {
    under(g, x, y, px);
    face(g, x, y, px);
    if (stand <= 0) return;
    // it grows up out of the tile: from its foot, never from its middle
    const foot = px * .3;
    g.save();
    g.globalAlpha *= Math.min(1, stand * 2);
    g.translate(x, y + foot);
    g.scale(.7 + .3 * stand, .35 + .65 * stand);
    put(g, stands, 0, -foot, unit(px));
    g.restore();
  };
  const dpr = Math.min(3, window.devicePixelRatio || 1), k = unit(high);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((x1 - x0) * k * dpr);
  canvas.height = Math.ceil((y1 - y0) * k * dpr);
  canvas.style.width = `${canvas.width / dpr}px`;
  canvas.style.height = `${canvas.height / dpr}px`;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.scale(dpr, dpr);
  paint(g, -x0 * k, -y0 * k, high, 1);
  return { canvas, high, cx: -x0 * k, cy: -y0 * k, paint, face, wall: under };
};

/** Move it (transform and opacity only): its hex's centre to (x, y), its hex `px` high; `lie`: it lies on ground that leans away (1 = flat on). */
export const placeHome = (tile: HomeTile, x: number, y: number, px: number, light = 1, lie = 1): void => {
  const k = px / tile.high, ky = k * lie;
  tile.canvas.style.transform = `translate(${(x - tile.cx * k).toFixed(2)}px, ${(y - tile.cy * ky).toFixed(2)}px) scale(${k.toFixed(5)}, ${ky.toFixed(5)})`;
  tile.canvas.style.opacity = light.toFixed(3);
};
