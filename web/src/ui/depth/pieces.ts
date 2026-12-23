// THE BOARD WITH DEPTH (owner, 2026-12-22). The painted board seen from very slightly above: every tile
// is a thick piece of its land, rocks have bulk, homes stand on their tile. The pictures are sculpted
// from the painted ones by scripts/build-depth.py; this file only says which one goes where.
//
// THE TOPS NEVER MOVE. A tile's face stays exactly on its cell, so taps, targets, focus rings, stones
// and effects need to know nothing about depth. The thickness hangs BELOW the face, over the ground of
// the cells beneath it, and disappears under any tile standing there: the board draws its rows from top
// to bottom, so the painter's order does all the hiding.
import { S, SQ3 } from '../geom.js';
import type { TerritoryId } from '../forestAsh.js';
import { depthOnRoute } from '../../test-route.js';
import { DEPTH, DEPTH_PLACES, HOME_SPILLS, SLAB, STANDING_HOMES, type DepthName, type DepthPlace } from './data.js';

export { DEPTH, SLAB };

const FILES = import.meta.glob<string>('../../assets/depth/*.webp', { eager: true, query: '?url', import: 'default' });
const URLS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(FILES).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1).replace(/\.webp$/, ''), url]),
);

/** Whether this page draws its boards with depth (decided once: a board never changes its look mid-game). */
export const DEPTH_ON: boolean = typeof location !== 'undefined' && depthOnRoute();

export type DepthPiece = DepthPlace & { url: string; name: DepthName };
const piece = (name: DepthName): DepthPiece => ({ ...DEPTH_PLACES[name], name, url: URLS[name] ?? '' });

/** The three faces of a tile that look at the player, with its shadow on the ground. */
export const wallOf = (set: TerritoryId): DepthPiece => piece(`wall-${set}`);
/** The edge every tile wears over its own painting, whatever the set (scripts/build-depth.py `lip`). */
export const lipPiece = (): DepthPiece => piece('lip');
/** The board's own near edge. */
export const slabPiece = (): DepthPiece => piece('block');
/** A sculpted rock for one of the five painted ones (0..4). */
export const rockPiece = (variant: number): DepthPiece => piece(`rock-0${(variant % 5) + 1}` as DepthName);
export const homePiece = (set: TerritoryId): DepthPiece => piece(`home-${set}`);
/** A home that stands up from its tile. The others (a whirlpool, a reactor, a black hole) lie in it and melt into the same land. */
export const homeStands = (set: TerritoryId): boolean => STANDING_HOMES.includes(set);
/** What of a home rises out of its hex, as an outline about the hex's centre ('' for none). */
export const homeSpill = (set: TerritoryId): string => HOME_SPILLS[set] ?? '';

/** Every sculpted picture a board of these two sets draws. */
export const depthUrls = (sets: readonly TerritoryId[]): string[] => [
  ...new Set([...sets.flatMap((s) => [wallOf(s).url, homePiece(s).url]), ...[0, 1, 2, 3, 4].map((i) => rockPiece(i).url), slabPiece().url, lipPiece().url]),
];

/** The sides of a hex that look at the player. */
export type NearSide = 's' | 'se' | 'sw';
export const NEAR_SIDES: readonly NearSide[] = ['sw', 's', 'se'];

const H = (SQ3 / 2) * S;
const LIP: Readonly<Record<NearSide, readonly [readonly [number, number], readonly [number, number]]>> = {
  sw: [[-S, 0], [-S / 2, H]], s: [[-S / 2, H], [S / 2, H]], se: [[S / 2, H], [S, 0]],
};
const n = (v: number) => v.toFixed(2);

/** One near face of a tile at (x, y) drawn at scale k: its four corners, clockwise from the top left. */
export const faceCorners = (side: NearSide, x: number, y: number, k: number, depth: number = DEPTH): Array<{ x: number; y: number }> => {
  const [a, b] = LIP[side];
  return [[a, 0], [b, 0], [b, depth], [a, depth]].map(([q, d]) => {
    const [qx, qy] = q as readonly [number, number];
    return { x: x + qx * k, y: y + (qy + (d as number)) * k };
  });
};
/** The same face as an SVG path: what a thick tile hides of the cell below it. */
export const facePath = (side: NearSide, x: number, y: number, k: number, depth: number = DEPTH): string =>
  `M${faceCorners(side, x, y, k, depth).map((p) => `${n(p.x)} ${n(p.y)}`).join('L')}Z`;
