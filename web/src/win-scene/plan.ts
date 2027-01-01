// THE LAND TAKES THE SCREEN: the plan, pure and fixed (no clock, no chance, no page).
//
// The board's own hex grid goes on past its edge. From the winner's home outward, every hex the screen
// can show becomes the winner's land: first over the board, then over the cockpit and the header, to the
// last corner. Everything here is in the board's own units; mount.ts turns them into pixels.
import { allNeighbors, coordKey, parseKey } from '../../../src/engine/index.js';
import { BOARD_BULGE, boardBulge, cellScale, centerOf, flatCentreOf, S } from '../ui/geom.js';

export const FLOOD = {
  /** From the home to the farthest corner, whatever the screen's size. */
  spreadMs: 1050,
  /** A tile may land up to this much late, so the front is grown and not drawn with a compass. */
  jitterMs: 90,
  /** One tile's own landing. */
  landMs: 300,
  /** The whole screen, still, before the card. */
  holdMs: 320,
  /** After a Surround it sets off this far into the finish's last beat, while the home is still opening. */
  underMs: 140,
} as const;

export type Box = { x0: number; y0: number; x1: number; y1: number };
/** `s` is how large this hex is drawn, 1 on a flat board. */
export type FloodCell = { key: string; x: number; y: number; s: number; at: number };

/**
 * Where a hex of the going-on land sits. On the board it is the board's own place. The board is bent
 * like a small planet (geom.ts); past its rim the bend stops growing, so the land beyond lies flat at
 * the rim's own size and meets the board without a gap.
 */
export const landPlace = (key: string): { x: number; y: number; s: number } => {
  const pose = boardBulge();
  if (!pose) return { ...centerOf(key), s: 1 };
  const flat = flatCentreOf(key);
  const dx = flat.x - pose.cx, dy = flat.y - pose.cy;
  if (Math.hypot(dx, dy) <= pose.radius) return { ...centerOf(key), s: cellScale(key) };
  const rim = 1 - BOARD_BULGE;
  return { x: pose.cx + dx * rim, y: pose.cy + dy * rim, s: rim };
};

/** A fixed 0..1 for a hex (FNV-1a), so a win looks grown and is the same picture every time. */
export const speck = (key: string): number => {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/** Every hex that shows in `box`, spreading from `home`, in the order they are painted (top row first). */
export const floodPlan = (home: string, box: Box): FloodCell[] => {
  const from = landPlace(home);
  const shows = (x: number, y: number) => x > box.x0 - S * 1.2 && x < box.x1 + S * 1.2 && y > box.y0 - S * 1.4 && y < box.y1 + S * 1.2;
  const seen = new Set([home]);
  const cells: { key: string; x: number; y: number; s: number; far: number }[] = [];
  for (let edge = [home]; edge.length;) {
    const next: string[] = [];
    for (const key of edge) {
      const c = landPlace(key);
      cells.push({ key, ...c, far: Math.hypot(c.x - from.x, c.y - from.y) });
      for (const n of allNeighbors(parseKey(key))) {
        const k = coordKey(n);
        if (seen.has(k)) continue;
        seen.add(k);
        const p = landPlace(k);
        if (shows(p.x, p.y)) next.push(k);
      }
    }
    edge = next;
  }
  const farthest = Math.max(1, ...cells.map((c) => c.far));
  return cells
    .map(({ key, x, y, s, far }) => ({
      key, x, y, s,
      // it gathers pace: the first rings are seen one by one, the last ones run
      at: far === 0 ? 0 : FLOOD.spreadMs * (far / farthest) ** 0.78 + speck(key) * FLOOD.jitterMs * Math.min(1, far / (S * 6)),
    }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
};

export type Landing = { alpha: number; scale: number; lift: number };
const REST: Landing = { alpha: 1, scale: 1, lift: 0 };

/**
 * One tile `t` ms after its own moment, or null before it. New land grows up into place and settles; a
 * tile that was already mine only rises a little on the wave, its number gone as it does. `lift` is in
 * board units, upward.
 */
export const landing = (t: number, mine: boolean): Landing | null => {
  if (t < 0) return null;
  const k = t / FLOOD.landMs;
  if (k >= 1) return REST;
  const hop = Math.sin(Math.PI * k);
  if (mine) return { alpha: Math.min(1, k * 3), scale: 1, lift: 3.4 * hop };
  const out = 1 - (1 - k) ** 3;
  return { alpha: Math.min(1, k * 2.6), scale: 0.62 + 0.38 * out + 0.035 * hop, lift: 5 * (1 - out) * hop };
};
