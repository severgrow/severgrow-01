// HOW TILES MEET. OWNER CHANGED THE RULE (2026-12-23): "do you think the blur looks unnatural? maybe we
// should leave the feeling of separate tiles without fake blur around tiles ... without altering the skins
// ... would be great if works for any future skins too". For one day each skin's ground had been repainted
// into one land (2026-12-22, "no visible line between"); the tests that pinned that are rewritten here.
//
// Now: every tile shows its own painting, whole and as painted, on every board; with depth it also wears
// ONE edge, the same picture for every set, so a new set needs nothing made for it.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { allNeighbors, coordKey, parseKey } from '../../src/engine/index.js';
import { TERRITORIES, TERRITORY_IDS, faSetUrls, faTileSprite, faVariants } from '../src/ui/forestAsh.js';
import { depthUrls, lipPiece } from '../src/ui/depth/pieces.js';
import { S, SQ3 } from '../src/ui/geom.js';

const read = (path: string) => readFileSync(join(__dirname, path), 'utf8');
const cells: string[] = [];
for (let q = -6; q <= 6; q++) for (let r = -6; r <= 6; r++) cells.push(coordKey({ q, r }));

describe("a tile shows its set's own painting", () => {
  const look = faVariants(cells);
  it.each(TERRITORY_IDS)('%s: one of the nine painted tiles, never a repainted copy', (id) => {
    const own = new Set<unknown>(TERRITORIES[id].tiles);
    const seen = new Set(cells.map((k) => faTileSprite(look, k, 0, false, [id, 'ash'])));
    expect([...seen].every((s) => own.has(s))).toBe(true);
    expect(seen.size).toBe(9);
    expect(faSetUrls(id)).toHaveLength(10);
  });
  it('never two equal pictures side by side', () => {
    for (const k of cells) for (const n of allNeighbors(parseKey(k)).map(coordKey)) {
      if (look.tile.has(n)) expect(look.tile.get(n)).not.toBe(look.tile.get(k));
    }
  });
  it('no repainted land is left in the game', () => {
    expect(existsSync(join(__dirname, '../src/assets/land'))).toBe(false);
  });
});

describe('one edge for every tile of every set', () => {
  const lip = lipPiece();
  it('is the hex itself, and never reaches past it', () => {
    expect(lip.x).toBeCloseTo(-S, 0); expect(lip.x + lip.w).toBeCloseTo(S, 0);
    expect(lip.y).toBeCloseTo((-SQ3 / 2) * S, 0); expect(lip.y + lip.h).toBeCloseTo((SQ3 / 2) * S, 0);
  });
  it('is one picture, whatever two sets play', () => {
    for (const a of TERRITORY_IDS) for (const b of TERRITORY_IDS) expect(depthUrls([a, b]).filter((u) => u === lip.url)).toHaveLength(1);
    expect(readdirSync(join(__dirname, '../src/assets/depth')).filter((f) => f.startsWith('lip'))).toEqual(['lip.webp']);
  });
  it('is measured when it is made: soft at the foot, a breath of light at the top, nothing near the number', () => {
    const script = read('../../scripts/build-depth.py');
    expect(script).toContain('assert .25 < foot < .5 and foot_in < .1 and top < .18 and middle == 0');
  });
  it('the board, the replay and the winning scene all wear it; the thick board draws no outline round a land', () => {
    const board = read('../src/ui/defaultArtBoard.ts');
    expect(board).toContain("if (this.depth) this.art(group, lipPiece()");
    expect(read('../src/replay/board-canvas.ts')).toContain('if (DEPTH_ON) sprite(cell, lipPiece());');
    expect(read('../src/win-scene/mount.ts')).toContain('drawImage(edge, lip.x');
    expect(board).toMatch(/protected override drawTerritoryContour\([^)]*\) \{\s*if \(!this\.depth\) super\.drawTerritoryContour\(board\);\s*\}/);
  });
});
