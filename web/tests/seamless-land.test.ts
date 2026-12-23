// ONE LAND PER SKIN (owner, 2026-12-22: "a smart way to make tiles from each skins connect to each
// other better, more seamless on the board"). ui/depth/land.ts and scripts/build-land.py.
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { allNeighbors, coordKey, parseKey } from '../../src/engine/index.js';
import { landPlace, landTiles } from '../src/ui/depth/land.js';
import { TERRITORY_IDS } from '../src/ui/forestAsh.js';
import { S, SQ3, latticeCentre } from '../src/ui/geom.js';
import { getOrient, getRotation, setOrient, setRotation } from '../src/logic/orient.js';

const cells: string[] = [];
for (let q = -9; q <= 9; q++) for (let r = -9; r <= 9; r++) cells.push(coordKey({ q, r }));
const where = (key: string) => { const c = parseKey(key); return latticeCentre(c.q, c.r); };
const started = [getOrient(), getRotation()] as const;
afterEach(() => { setOrient(started[0]); setRotation(started[1]); });

/** Every way the painted board can be turned. */
const poses = [0, 1, 2, 3, 4, 5];

describe('which picture lies where', () => {
  it.each(poses)('repeats every three columns and every three rows on screen (turned %i sixths)', (turn) => {
    setOrient('flat'); setRotation(turn);
    const at = new Map(cells.map((k) => { const p = where(k); return [`${Math.round(p.x)},${Math.round(p.y)}`, landPlace(k)] as const; }));
    let met = 0;
    for (const k of cells) {
      const p = where(k);
      // The patch the pictures were cut from: place = column + 3 rows, so the neighbours on screen are always the painted ones.
      for (const [dx, dy, step] of [[0, SQ3 * S, 3], [0, 3 * SQ3 * S, 0], [3 * 1.5 * S, 1.5 * SQ3 * S, 0]] as const) {
        const there = at.get(`${Math.round(p.x + dx)},${Math.round(p.y + dy)}`);
        if (there === undefined) continue;
        met++;
        const here = landPlace(k);
        expect(there).toBe(step ? (here + step) % 9 : here);
      }
      const right = at.get(`${Math.round(p.x + 1.5 * S)},${Math.round(p.y + SQ3 / 2 * S)}`);
      if (right !== undefined) { met++; const here = landPlace(k); expect(right).toBe(((here % 3) + 1) % 3 + 3 * Math.floor(here / 3)); }
    }
    expect(met).toBeGreaterThan(400);
  });

  it.each(poses)('never lays two equal pictures side by side (turned %i sixths)', (turn) => {
    setOrient('flat'); setRotation(turn);
    for (const k of cells) for (const n of allNeighbors(parseKey(k))) expect(landPlace(coordKey(n))).not.toBe(landPlace(k));
  });
});

describe('the pictures', () => {
  const dir = join(__dirname, '../src/assets/land');
  it.each(TERRITORY_IDS)('%s has nine, each a different painted tile, each covering its whole hex', (id) => {
    const tiles = landTiles(id);
    expect(tiles).toHaveLength(9);
    expect(new Set(tiles.map((t) => t.of)).size).toBe(9);
    for (const t of tiles) {
      expect(t.url).toBeTruthy();
      expect(t.x).toBeLessThanOrEqual(-S); expect(t.x + t.w).toBeGreaterThanOrEqual(S);
      expect(t.y).toBeLessThanOrEqual(-SQ3 / 2 * S); expect(t.y + t.h).toBeGreaterThanOrEqual(SQ3 / 2 * S);
    }
  });

  // Five Toxic tiles once carried a dark fishtail past the right corner: a sliver of the next tile on the
  // painted sheet (2026-12-23). What rises, rises over the upper sides; the side corners are the hex's own.
  it.each(TERRITORY_IDS)('%s never stands out past its side corners', (id) => {
    for (const t of landTiles(id)) { expect(t.x).toBeGreaterThan(-S - 0.9); expect(t.x + t.w).toBeLessThan(S + 0.9); }
  });

  it('weigh no more than the tiles they stand in for', () => {
    const size = (path: string) => (existsSync(path) ? statSync(path).size : 0);
    let land = 0, old = 0;
    for (const id of TERRITORY_IDS) for (let i = 0; i < 9; i++) {
      land += size(join(dir, `${id}-${i}.webp`));
      old += size(join(__dirname, `../src/assets/forest-ash/${id}-0${i + 1}.webp`));
      expect(size(join(dir, `sharp/${id}-${i}.webp`))).toBeGreaterThan(0);
    }
    expect(land).toBeGreaterThan(100_000);
    expect(land).toBeLessThan(old * 1.03);
  });
});

// OWNER CHANGED THE RULE (2026-12-22, later the same day): "the black thin frames around tiles now look
// off ... so the tiles are connected with no visible line between". The painted fold between tiles and
// the dark outline round a land are both gone wherever the board has thickness.
describe('no line between tiles', () => {
  const read = (path: string) => readFileSync(join(__dirname, path), 'utf8');
  it('nothing darkens a border when the pictures are made', () => {
    const script = read('../../scripts/build-land.py');
    expect(script).not.toMatch(/CREASE|fold =/);
  });
  it('the thick board draws no outline round a land; the flat one keeps its own', () => {
    const src = read('../src/ui/defaultArtBoard.ts');
    expect(src).toMatch(/protected override drawTerritoryContour\([^)]*\) \{\s*if \(!this\.depth\) super\.drawTerritoryContour\(board\);\s*\}/);
  });
});

it('the board, the replay and the winning scene all take it from the one tile chooser', () => {
  const src = readFileSync(join(__dirname, '../src/ui/forestAsh.ts'), 'utf8');
  expect(src).toContain('if (LAND) return LAND[pair[owner]][landPlace(key)]!;');
});
