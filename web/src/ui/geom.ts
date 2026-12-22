// Shared hex geometry and SVG helpers for the board, the materials and the lab.
import { parseKey } from '../../../src/engine/index.js';
import { getOrient, getRotation, toScreen } from '../logic/orient.js';
import { snapBasis } from '../logic/pixelgrid.js';
import type { ThemeStyle } from '../logic/themes.js';
import type { MaterialLook } from '../logic/materials.js';
import { globePoint, globePoseAt, globeRadialScale, globeUnpoint, type GlobePose } from '../online/map-globe.js';

/** Used when no look is given (tests, the lab): full material detail. */
export const FULL_LOOK: MaterialLook = { intensity: 1, textures: true, facets: true, cracks: true, motion: true, depth: 3, rim: 0.4, shadow: 0.5 };

let noiseUrl: string | null = null;
/**
 * A small grey noise tile (64x64), drawn once on a canvas and reused by every textured
 * thing (rock grain, moss and fire). Deterministic: the same specks every time.
 */
export const noiseTile = (): string => {
  if (noiseUrl !== null) return noiseUrl;
  noiseUrl = '';
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    // a CPU canvas: it is only ever read back, and a GPU one costs a graphics start-up on that first
    // read (measured 2026-11-11: 1.3 s of frozen page at board entry on software graphics)
    const x = c.getContext('2d', { willReadFrequently: true });
    if (!x) return noiseUrl;
    const img = x.createImageData(64, 64);
    let seed = 20261002;
    for (let i = 0; i < 64 * 64; i++) {
      seed = (seed * 16807) % 2147483647;
      const v = seed / 2147483647;
      const light = v > 0.5;
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = light ? 255 : 0;
      img.data[i * 4 + 3] = Math.round(Math.abs(v - 0.5) * 2 * 110);
    }
    x.putImageData(img, 0, 0);
    noiseUrl = c.toDataURL();
  } catch {
    /* no canvas (tests): no grain */
  }
  return noiseUrl;
};

export const NS = 'http://www.w3.org/2000/svg';
export const S = 30; // hex radius in board units
export const SQ3 = Math.sqrt(3);

export type Attrs = Record<string, string | number>;
export const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}, parent?: Element): SVGElementTagNameMap[K] => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.appendChild(e);
  return e;
};

let quantum = 0;
let basis: ReturnType<typeof snapBasis> | null = null;
let basisFor = '';
/**
 * Positioning pass: one device pixel in screen units (0: no rounding). Tile centres then sit on
 * device pixels with every gap the same (logic/pixelgrid.ts). The page sets it from the layout.
 */
export const setPixelGrid = (q: number) => {
  quantum = q > 0 ? q : 0;
  basis = null;
};
export const getPixelGrid = () => quantum;

/**
 * THE BOARD AS A SMALL PLANET (0.75, owner 2026-11-04: "A 5% bulge on the board, using the spread
 * curve from the flat Territory globe ... Must never make the board harder to read or to tap").
 * Every point of the board is drawn on the Territory globe's own spread curve (web/src/online/map-globe.ts,
 * `k(u) = 1 - f * u^1.25`) at 5% for the board's outer corner: tile centres (`centerOf`) and every
 * hex corner (`cornerPts`) are bent, so neighbours keep sharing their corners and the board stays one
 * seamless surface. Everything that places anything on the board reads `centerOf`/`cornerPts`, so
 * the art, the overlays, the effects and the hit test all bend together. Off (null) everywhere but
 * the live game's board.
 */
export const BOARD_BULGE = 0.05;
let bulgeKeys: readonly string[] | null = null;
let bulge: GlobePose | null = null;
let bulgeFor = '';
/** Bend this board (its cell keys), or switch the bend off (null). */
export const setBoardBulge = (keys: readonly string[] | null) => {
  bulgeKeys = keys && keys.length ? [...keys] : null;
  bulge = null;
  bulgeFor = '';
};
/** The bend's pose for the current orientation (recomputed when the lattice basis changes). */
export const boardBulge = (): GlobePose | null => {
  if (!bulgeKeys) return null;
  const tag = `${getOrient()}:${getRotation()}:${quantum}`;
  if (bulgeFor === tag) return bulge;
  bulgeFor = tag;
  const pts = bulgeKeys.map((k) => { const c = parseKey(k); return latticeCentre(c.q, c.r); });
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  // The rim is the outer CORNER of the last tile, as on the Territory globe.
  const radius = Math.max(...pts.map((p) => Math.hypot(p.x - cx, p.y - cy))) + S;
  bulge = globePoseAt(cx, cy, radius, BOARD_BULGE);
  return bulge;
};
/** How much smaller a tile is drawn at `key` (1 off the bend). */
export const tileBulge = (key: string): number => {
  const pose = boardBulge();
  if (!pose) return 1;
  const c = parseKey(key), flat = latticeCentre(c.q, c.r);
  return globeRadialScale(pose, flat.x, flat.y);
};
/** A hex's centre on the FLAT lattice (before any bend): the hit test and the bent corners read it. */
export const flatCentreOf = (key: string) => {
  const c = parseKey(key);
  return latticeCentre(c.q, c.r);
};
/** The flat (unbent) screen point under a drawn one: the hit test's way back to the lattice. */
export const unbend = (x: number, y: number): { x: number; y: number } => {
  const pose = boardBulge();
  return pose ? globeUnpoint(pose, x, y) : { x, y };
};

/** A hex's centre on screen (board orientation and rotation applied: logic/orient.ts). */
export const centerOf = (key: string) => {
  const c = parseKey(key);
  const flat = latticeCentre(c.q, c.r);
  const pose = boardBulge();
  if (!pose) return flat;
  const at = globePoint(pose, flat.x, flat.y);
  return quantum > 0 ? { x: Math.round(at.x / quantum) * quantum, y: Math.round(at.y / quantum) * quantum } : at;
};
/** The same, from axial q, r (the painted world uses it per hex: no key parsing). */
export const latticeCentre = (q: number, r: number) => {
  const tag = `${getOrient()}:${getRotation()}:${quantum}`;
  if (!basis || basisFor !== tag) {
    basis = snapBasis(quantum);
    basisFor = tag;
  }
  return { x: q * basis.a.x + r * basis.b.x + 0, y: q * basis.a.y + r * basis.b.y + 0 };
};

export const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
};

/** How much an ordinary hex AT `key` is drawn at (1 off the bend). A cell picture's own size is
 *  `S`; on the bent board an outer cell's hex is smaller, so every piece of per-cell art scales by
 *  this, and the art, the gold rim and the hex stay one shape. */
export const cellScale = (key: string): number => {
  const { x, y } = centerOf(key);
  const pts = cornerPts(key, S);
  return pts.reduce((sum, [px, py]) => sum + Math.hypot(px - x, py - y), 0) / pts.length / S;
};

export const cornerPts = (key: string, size: number, jitter = 0) => {
  const pose = boardBulge();
  // On the bent board every CORNER is bent (not the tile about its centre), exactly as the Territory
  // globe does it: two neighbours share a corner, so both draw it at the same bent point and no gap
  // can open between them (owner, 2026-11-04: "gaps in the map ... should never happen").
  const { x, y } = pose ? flatCentreOf(key) : centerOf(key);
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    const r = size * (1 + (jitter ? (hash(`${key}:${i}`) - 0.5) * jitter : 0));
    const o = toScreen(r * Math.cos(a), r * Math.sin(a));
    if (!pose) return [x + o.x, y + o.y] as const;
    const at = globePoint(pose, x + o.x, y + o.y);
    return [at.x, at.y] as const;
  });
};
export const polyPoints = (pts: readonly (readonly [number, number])[]) => pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

/** How far a home's art stands over its hex, board units (the tallest crown and the volcano's smoke). */
export const HOME_RISE = 30;
/** A hex together with everything up to `rise` straight above it: the outline of a thing standing on it. */
export const raisedHexPath = (key: string, size: number, rise: number): string => {
  const pts = cornerPts(key, size);
  const left = Math.min(...pts.map((p) => p[0])), right = Math.max(...pts.map((p) => p[0]));
  const side = (p: readonly [number, number], edge: number) => Math.abs(p[0] - edge) < 0.5;
  const mid = (pts.reduce((sum, p) => sum + p[1], 0)) / pts.length;
  const low = pts.filter((p) => p[1] > mid && !side(p, left) && !side(p, right)).sort((a, b) => b[0] - a[0]);
  const high = pts.filter((p) => p[1] <= mid && !side(p, left) && !side(p, right)).sort((a, b) => a[0] - b[0]);
  const at = (edge: number, y: 'min' | 'max') => { const ys = pts.filter((p) => side(p, edge)).map((p) => p[1]); return Math[y](...ys); };
  const round = [[right, at(right, 'max')], ...low, [left, at(left, 'max')], [left, at(left, 'min') - rise],
    ...high.map((p) => [p[0], p[1] - rise]), [right, at(right, 'min') - rise]] as (readonly [number, number])[];
  return `M${polyPoints(round).replace(/ /g, 'L')}Z`;
};

/** A hex outline as a path: straight (flat, chunky) or soft and slightly uneven (organic). */
export const hexPath = (key: string, size: number, shape: ThemeStyle['tileShape']) => {
  if (shape !== 'organic') return `M${polyPoints(cornerPts(key, size)).replace(/ /g, 'L')}Z`;
  const pts = cornerPts(key, size, 0.12);
  const mid = (a: readonly [number, number], b: readonly [number, number], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  let d = '';
  for (let i = 0; i < 6; i++) {
    const p = pts[i]!;
    const prev = pts[(i + 5) % 6]!;
    const next = pts[(i + 1) % 6]!;
    const [ax, ay] = mid(prev, p, 0.78);
    const [bx, by] = mid(p, next, 0.22);
    d += `${i === 0 ? 'M' : 'L'}${ax!.toFixed(1)},${ay!.toFixed(1)}Q${p[0].toFixed(1)},${p[1].toFixed(1)} ${bx!.toFixed(1)},${by!.toFixed(1)}`;
  }
  return `${d}Z`;
};


/** A small four-point spark. */
export const star = (x: number, y: number, r: number) =>
  `M${x},${y - r}L${x + r * 0.28},${y - r * 0.28}L${x + r},${y}L${x + r * 0.28},${y + r * 0.28}L${x},${y + r}L${x - r * 0.28},${y + r * 0.28}L${x - r},${y}L${x - r * 0.28},${y - r * 0.28}Z`;
