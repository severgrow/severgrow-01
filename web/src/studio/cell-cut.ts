/**
 * THE PIECE OF A BOARD PHOTOGRAPH THAT BELONGS TO ONE TILE. A clip shows a tile coming or going by
 * laying that piece of one photograph over another (render.ts `drawTile`). On the flat board it is the
 * hexagon. On the board with depth (ui/depth/) a tile also has a side, hanging `lip` below its three
 * near edges; without it a cut tile's top went and its side stayed behind. Where a tile or a rock
 * stands in front, that side is hidden and the same pixels are the neighbour's own: those are left out.
 */
import type { HexBox } from './capture.js';

export type CellCut = { cx: number; cy: number; r: number; lip: number; holes: HexBox[] };

export const cellCut = (key: string, hexes: Readonly<Record<string, HexBox>>, lip: number, standing: (key: string) => boolean): CellCut | null => {
  const at = hexes[key];
  if (!at) return null;
  if (!(lip > 0)) return { ...at, lip: 0, holes: [] };
  const holes = Object.entries(hexes)
    .filter(([k, h]) => k !== key && h.cy > at.cy + at.r * 0.1 && Math.hypot(h.cx - at.cx, h.cy - at.cy) < at.r * 2 && standing(k))
    .map(([, h]) => h);
  return { ...at, lip, holes };
};

/** Flat side up; `grow` widens the hexagon a little so no seam shows, never the holes. */
export const cutPath = (g: Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'rect' | 'clip'>, cut: CellCut, grow = 1): void => {
  const corner = (h: HexBox, i: number, k: number): [number, number] => [h.cx + Math.cos((Math.PI / 3) * i) * h.r * k, h.cy + Math.sin((Math.PI / 3) * i) * h.r * k];
  // corners 0..3 are the right point, the two bottom ones and the left point: the side hangs from them
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const [x, y] = corner(cut, i, grow);
    if (i === 0) g.moveTo(x, y);
    if (i <= 3) g.lineTo(x, y + cut.lip);
    if (i >= 3) g.lineTo(x, y);
  }
  g.closePath();
  g.clip();
  if (!cut.holes.length) return;
  g.beginPath();
  g.rect(cut.cx - cut.r * 4, cut.cy - cut.r * 4, cut.r * 8, cut.r * 8);
  for (const h of cut.holes) {
    for (let i = 0; i < 6; i++) { const [x, y] = corner(h, i, 1); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.closePath();
  }
  g.clip('evenodd');
};
