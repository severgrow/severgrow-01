// ONE LAND PER SKIN (owner, 2026-12-22). Tiles of one skin used to be nine separate paintings laid in a
// shuffled order, so every border showed two paintings that did not know each other. Now each skin's
// nine tiles are one painting: a patch of 3 x 3 that repeats, its borders healed once by
// scripts/build-land.py, then cut up again. Here each cell only has to pick the piece that belongs
// where it lies, and its neighbours always fit, whoever grows first.
//
// Nothing is computed while playing, and it is the same number of pictures, at the same weight, as before.
// THE PLACE IS READ ON SCREEN, not from the cell's name: the board can be shown turned or from the other
// side, and the paintings stay upright.
import { parseKey } from '../../../../src/engine/index.js';
import { S, SQ3, latticeCentre } from '../geom.js';
import type { TerritoryId } from '../forestAsh.js';
import { SHARP_ART } from '../sharp-art.js';
import { LAND_TILES } from './land-data.js';

const FILES = import.meta.glob<string>('../../assets/land/**/*.webp', { eager: true, query: '?url', import: 'default' });
const fileOf = (name: string): string => FILES[`../../assets/land/${SHARP_ART ? 'sharp/' : ''}${name}.webp`] ?? '';

/** One piece of a skin's land: its picture about the hex's centre, and which painted tile (1-9) it is. */
export type LandTile = { x: number; y: number; w: number; h: number; url: string; of: number };

export const landTiles = (id: TerritoryId): LandTile[] =>
  LAND_TILES[id].map(([of, x, y, w, h], i) => ({ of, x, y, w, h, url: fileOf(`${id}-${i}`) }));

const mod3 = (v: number) => ((v % 3) + 3) % 3;
/** The screen's columns and rows that one step along the lattice crosses (whole numbers in every pose). */
const steps = (q: number, r: number) => {
  const p = latticeCentre(q, r);
  const col = Math.round(p.x / (1.5 * S));
  return { col, row: Math.round(p.y / (SQ3 * S) - col / 2) };
};

/** Which of the nine pieces lies on this cell. */
export const landPlace = (key: string): number => {
  const c = parseKey(key);
  const a = steps(1, 0), b = steps(0, 1);
  return mod3(c.q * a.col + c.r * b.col) + 3 * mod3(c.q * a.row + c.r * b.row);
};
