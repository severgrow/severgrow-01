// THE PLANET'S TILES SIT FLAT SIDE UP, AND EVERY TILE WEARS ITS PICTURE THE SAME WAY UP (owner,
// 2026-11-14: "always show tiles flat side up"; 2026-11-16: "some of the skins tiles are rotated —
// use the og rotation").
//
// A tile's picture is a flat-top hex; the planet's hexes lie at every angle, and the lattice's own
// hexagon reads pointy-top in the frame `north` gives. Turning the picture by exactly HALF A HEX STEP
// is what lays its flat top on one of the lattice's edges — and it is the SAME turn on every tile, so
// no tile can disagree with its neighbours.
//
// It used to be "turn so the edge nearest north is on top". That asks which of six edges is nearest,
// and the lattice's answer drifts across the sphere: on the board's 127 cells it turns 52 of them 60
// degrees away from the rest, which read on screen as tiles rotated against each other. A constant
// turn cannot jump. The reference (`north`) still sets which way the art's up points on the ground,
// and the view still levels the tile at the centre of the screen by the reported `angle`.
import { stampCoordinates } from './challenge-stamp.js';
import type { LatticeMap, Sphere, V3 } from './geometry.js';

export type TileFace = {
  /** Corner coordinates in the levelled tile frame (flat-top hex, circumradius 1). */
  coords: [number, number][];
  /** The turn between `north`'s frame and that tile frame (radians, counter-clockwise); levelling
   *  turns it back by this much. A constant half hex step — see the note above. */
  angle: number;
};

/** Half a hex step: the one turn that sets a flat-top picture on the lattice's hexagon. */
export const HALF_STEP = Math.PI / 6;

export function tileFace(centre: V3, corners: readonly V3[], north: V3 = [0, 1, 0]): TileFace {
  const uv = stampCoordinates(centre, corners, north);
  const turn = -HALF_STEP;
  const c = Math.cos(turn), s = Math.sin(turn);
  return {
    angle: -turn,
    coords: uv.map(([x, y]) => [x * c - y * s, x * s + y * c] as [number, number]),
  };
}

/**
 * THE PICTURE FITS ITS TILE EXACTLY, THE SAME WAY UP AS ITS NEIGHBOURS (owner, 2026-12-03: "everything
 * has to look beautiful ... any type tiles look good on the planet too. it's okay if they need more
 * tile structure"; "the tiles are flat side up ... they be like in the provided art").
 *
 * A planet hexagon is never quite regular, and the planet's lattice turns against geographic north
 * across the sphere (beyond the home region by up to half a turn), so a picture laid by north alone
 * sat crooked in most tiles and sampled past its art. Instead each tile's picture is laid by the flat
 * map's own lattice (geometry.ts latticeMap: every hexagon knows which neighbour lies flat-east): the
 * picture's top side is the side shared with the flat north-west neighbour, exactly as at home, where
 * the picture's top is the screen's top. Corner k of the picture (flat-top, at k x 60 degrees,
 * circumradius 1) is the tile corner shared with its flat neighbours k and k + 1 (E, NE, NW, W, SW,
 * SE). The painted hexagon then lies on the tile edge on edge, two neighbours' pictures meet exactly on
 * their shared side, and neighbours agree on "up" everywhere but along the few seams the lattice walk
 * leaves round the twelve pentagons. Returned per corner of `sphere.cells[index].corners`; null for a
 * pentagon (never skinned) or a tile the walk gave no frame.
 */
export function latticePicture(sphere: Sphere, map: LatticeMap, index: number): [number, number][] | null {
  const c = sphere.cells[index]!, east = map.east[index]!;
  if (c.pentagon || east < 0 || c.corners.length !== 6) return null;
  const out: ([number, number] | undefined)[] = new Array(6);
  for (let k = 0; k < 6; k++) {
    const a = sphere.cells[c.neighbours[(east + k) % 6]!]!.corners, b = sphere.cells[c.neighbours[(east + k + 1) % 6]!]!.corners;
    const shared = c.corners.findIndex((corner) => a.includes(corner) && b.includes(corner));
    if (shared < 0 || out[shared]) return null;
    out[shared] = [Math.cos(k * Math.PI / 3), Math.sin(k * Math.PI / 3)];
  }
  return out as [number, number][];
}

/**
 * Which picture side each of a tile's sides is: side i (from corner i to i+1) runs between picture
 * corners j and j+1, and the answer is j. The territory outline (renderer.ts) is drawn as distances to
 * whole picture sides, so it needs the border sides in picture order. Null for a picture that is not
 * a lattice hexagon.
 */
export function pictureSides(picture: readonly (readonly [number, number])[] | null): number[] | null {
  if (!picture || picture.length !== 6) return null;
  const corner = ([x, y]: readonly [number, number]) => (Math.round(Math.atan2(y, x) / (Math.PI / 3)) + 6) % 6;
  return picture.map((p, i) => {
    const a = corner(p), b = corner(picture[(i + 1) % 6]!);
    return b === (a + 1) % 6 ? a : b;
  });
}

/** The three neighbours across a tile's UPPER sides, as its picture stands (flat NE, NW and W). */
export function latticeAbove(sphere: Sphere, map: LatticeMap, index: number): number[] {
  const c = sphere.cells[index]!, east = map.east[index]!;
  if (c.pentagon || east < 0) return [];
  return [1, 2, 3].map((d) => c.neighbours[(east + d) % 6]!);
}

/** The neighbour straight above a tile's picture (flat north-west): where its picture's top faces. */
export function latticeUp(sphere: Sphere, map: LatticeMap, index: number): number | null {
  const c = sphere.cells[index]!, east = map.east[index]!;
  return c.pentagon || east < 0 ? null : c.neighbours[(east + 2) % 6]!;
}

/**
 * NO TWO NEIGHBOURS ALIKE (owner, 2026-11-14): one of the nine plain tiles per planet cell. Each
 * cell, in index order, takes the first of its own fixed shuffle of the nine that no placed
 * neighbour wears; a cell has at most six neighbours, so one is always free. Deterministic.
 *
 * Since 2026-11-15 this index no longer chooses WHICH picture a skinned planet tile draws — every
 * tile of a set draws the set's default picture, so the art reads as one sheet ("always in default
 * orientation", owner). The index rides on in the tile's seed as its TONE, so neighbouring tiles
 * still catch the light differently, and the board's own nine-variant rule is untouched.
 */
export function tileVariants(cells: readonly { index: number; neighbours: readonly number[] }[], count = 9): Uint8Array {
  const variant = new Uint8Array(cells.length);
  const placed = new Uint8Array(cells.length);
  const order = (index: number) => Array.from({ length: count }, (_, i) => i)
    .sort((a, b) => (Math.sin((index * count + a) * 78.233) * 43758.5453 % 1) - (Math.sin((index * count + b) * 78.233) * 43758.5453 % 1));
  for (const c of cells) {
    const taken = new Set<number>();
    for (const n of c.neighbours) if (placed[n]) taken.add(variant[n]!);
    const prefs = order(c.index);
    variant[c.index] = prefs.find((v) => !taken.has(v)) ?? prefs[0]!;
    placed[c.index] = 1;
  }
  return variant;
}
