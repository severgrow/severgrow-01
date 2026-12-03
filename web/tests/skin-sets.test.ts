// THE EIGHT PICTURE SETS (owner, 2026-12-03): Garden, Volcano, Ocean and Toxic, then Cap, Dune,
// Sakura and Void, cut from their sheets by scripts/build-forest-ash.py. Behaviour, not pixels:
//  - every set is nine grounds and a home, each with a placement, and every picture is on disk;
//  - the overhang ("some of it spills out on top - we need to trace it, so legal tiles around") is
//    traced for every tile of the new sets that rises above its hex, and only ever onto the three
//    cells ABOVE it (owner, 2026-11-14: "bottom 3 stay untouched");
//  - every set uses all nine grounds and never puts two alike next to each other (same rules as
//    grass, ash, water and toxic: no plain-first weighting any more);
//  - the planet atlas for /test holds all eight sets, plain tiles only.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOREST_ASH_GEOMETRY } from '../src/ui/forestAshData.js';
import { TERRITORY_IDS, faVariants, faTileSprite, setFaSides } from '../src/ui/forestAsh.js';
import { allCoords, allNeighbors, coordKey } from '../../src/engine/index.js';

const ASSETS = new URL('../src/assets/forest-ash/', import.meta.url);
const NEW_SETS = ['cap', 'dune', 'sakura', 'void'] as const;
const HOMES: Record<(typeof TERRITORY_IDS)[number], string> = {
  forest: 'home-tree', ash: 'home-volcano', water: 'home-whirlpool', toxic: 'home-reactor',
  cap: 'home-cap', dune: 'home-dune', sakura: 'home-sakura', void: 'home-void',
};
const geometry = FOREST_ASH_GEOMETRY as Record<string, { x: number; y: number; w: number; h: number; spill: string; reach: readonly string[] }>;
/** The top of a flat-top hex of radius 30 (board units), relative to its centre. */
const HEX_TOP = -30 * Math.sqrt(3) / 2;

describe('the eight picture sets', () => {
  it('are nine grounds and a home each, every picture placed and on disk', () => {
    for (const set of TERRITORY_IDS) {
      const names = [...Array.from({ length: 9 }, (_, i) => `${set}-0${i + 1}`), HOMES[set]];
      for (const name of names) {
        expect(geometry[name], `${name} has a placement`).toBeDefined();
        expect(existsSync(new URL(`${name}.webp`, ASSETS)), `${name}.webp exists`).toBe(true);
      }
    }
  });

  it('left nothing of Kingdom and Dungeon behind', () => {
    for (const name of Object.keys(geometry)) expect(name).not.toMatch(/kingdom|dungeon|home-keep|home-fort/);
    for (const name of ['kingdom-01', 'dungeon-01', 'home-keep', 'home-fort', 'planet-all-6']) {
      expect(existsSync(new URL(`${name}.webp`, ASSETS)), name).toBe(false);
    }
  });

  it('traces every new-set tile that rises over its hex, and only onto the three cells above', () => {
    for (const set of NEW_SETS) {
      for (const name of [...Array.from({ length: 9 }, (_, i) => `${set}-0${i + 1}`), HOMES[set]]) {
        const g = geometry[name]!;
        for (const dir of g.reach) expect(['n', 'ne', 'nw'], `${name} reaches ${dir}`).toContain(dir);
        // Art that rises more than 2.5 board units (~8% of a hex) above the hex is a real overhang.
        if (g.y < HEX_TOP - 2.5) {
          expect(g.spill, `${name} rises above its hex but has no traced outline`).not.toBe('');
          expect(g.reach.length, `${name} rises above its hex but reaches no cell`).toBeGreaterThan(0);
        }
        // A traced outline and the cells it reaches always come together.
        expect(g.spill === '', `${name}: outline and reach agree`).toBe(g.reach.length === 0);
      }
    }
  });

  it('traces every new home, which all rise well above their hex', () => {
    for (const set of NEW_SETS) {
      const g = geometry[HOMES[set]]!;
      expect(g.y, HOMES[set]).toBeLessThan(HEX_TOP - 10);
      expect(g.spill).not.toBe('');
      expect([...g.reach].sort()).toEqual(['n', 'ne', 'nw']);
    }
  });

  it('every set wears all nine grounds and never two alike next door', () => {
    const coords = allCoords(5);
    const keys = coords.map(coordKey);
    const v = faVariants(keys);
    for (const set of TERRITORY_IDS) {
      setFaSides(set, 'ash');
      const seen = new Set<string>();
      for (const c of coords) {
        const mine = faTileSprite(v, coordKey(c), 0, false);
        seen.add(mine.name);
        for (const n of allNeighbors(c)) {
          const k = coordKey(n);
          if (!keys.includes(k)) continue;
          expect(faTileSprite(v, k, 0, false).name, `${set} at ${coordKey(c)}`).not.toBe(mine.name);
        }
      }
      expect(seen.size, `${set} uses all nine grounds`).toBe(9);
      expect(faTileSprite(v, keys[0]!, 0, true).name).toBe(HOMES[set]);
    }
    setFaSides('forest', 'ash');
  });

  it('the /test planet atlas holds all eight sets in a 4 x 2 grid; the live one keeps four', () => {
    const size = (file: string) => {
      // A WebP's canvas size, read from its VP8X / VP8L / VP8 header.
      const b = readFileSync(new URL(file, ASSETS));
      const kind = b.toString('ascii', 12, 16);
      if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
      if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
      return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    };
    expect(size('planet-all-8.webp')).toEqual([2048, 1024]);
    expect(size('planet-all.webp')).toEqual([1024, 1024]);
    for (const set of TERRITORY_IDS) expect(existsSync(new URL(`planet-${set}.webp`, ASSETS)), set).toBe(true);
  });
});
