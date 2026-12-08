// EACH PLAYER'S HOME ON THE PLANET (owner, 2026-12-03: "13 okay let's do it": the set's home picture
// on its owner's home tile, reversing the earlier "no home on the planet"). Guard:
//   - one home per SKINNED player, on the middle of their largest connected holding; plain-colour
//     land has none; ties never depend on list order;
//   - a home covers its tile (six sectors) and rises over the tiles above it, in its picture's warp;
//   - the atlas is /test only and holds one slot per set in the planet's set order;
//   - the renderer uploads it once, draws it with the overhang's program at every zoom, and a home
//     tile does not also lay its ground picture's overhang; the live planet builds none of it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WORLD_CELLS } from '../../server/src/world.js';
import { PLANET_TILE_SETS, groundOf } from '../src/sphere/ground.js';
import { HOME_VERTICES, homeMesh } from '../src/sphere/overhang.js';
import { buildSphere, latticeMap } from '../src/sphere/geometry.js';
import { PLANET_HOME_BOX, PLANET_HOME_GRID } from '../src/ui/planetHomeData.js';
import { TERRITORY_IDS, faPlanetHomes } from '../src/ui/forestAsh.js';

const sphere = buildSphere();
const map = latticeMap(sphere);
const at = (id: string) => map.cellOf.get(id)!;
const line = (from: number, to: number, ownerId: string, skin?: 'forest' | 'sakura' | null) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ cellId: `${from + i},0`, ownerId, colour: '#336644', ...(skin === undefined ? {} : { skin }) }));

describe('where the homes stand', () => {
  it('one per skinned player, in the middle of their largest holding; plain land has none', () => {
    const ground = groundOf(sphere, map, {
      cells: WORLD_CELLS, me: 'me',
      claims: [
        ...line(0, 4, 'me', 'sakura'), // five in a row: the middle is 2,0
        ...line(8, 9, 'me', 'sakura'), // a smaller island: not the home
        ...line(12, 14, 'rival', 'forest'),
        ...line(-6, -4, 'plain', null),
      ],
    });
    expect(ground.homes).toEqual([
      { cell: at('2,0'), set: PLANET_TILE_SETS.indexOf('sakura') },
      { cell: at('13,0'), set: PLANET_TILE_SETS.indexOf('forest') },
    ].sort((a, b) => a.cell - b.cell));
  });
  it('your own land wears your skin (ownSkin) and gets its home too', () => {
    const ground = groundOf(sphere, map, { cells: WORLD_CELLS, me: 'me', ownSkin: 'void', claims: line(0, 2, 'me') });
    expect(ground.homes).toEqual([{ cell: at('1,0'), set: PLANET_TILE_SETS.indexOf('void') }]);
  });
  it('never depends on the order the claims arrive in', () => {
    const claims = [...line(0, 1, 'me', 'sakura'), ...line(5, 6, 'me', 'sakura')];
    const a = groundOf(sphere, map, { cells: WORLD_CELLS, me: 'me', claims }).homes;
    const b = groundOf(sphere, map, { cells: WORLD_CELLS, me: 'me', claims: [...claims].reverse() }).homes;
    expect(a).toEqual(b);
  });
});

describe('how a home is drawn', () => {
  it('six sectors per home: the hexagon itself and its rising art above', () => {
    const built = homeMesh(sphere, [{ cell: at('0,0'), set: 6 }, { cell: at('3,0'), set: 0 }]);
    expect(HOME_VERTICES).toBe(18);
    expect(built.vertexCount).toBe(36);
    expect([...built.slots.slice(0, 18)].every((s) => s === 7)).toBe(true);
    expect([...built.slots.slice(18)].every((s) => s === 1)).toBe(true);
    // The lower three sectors stop at the hexagon (frame radius 1); the upper three reach beyond it.
    const frame = (v: number) => Math.hypot(built.data[v * 5 + 3]!, built.data[v * 5 + 4]!);
    const reach = Array.from({ length: 18 }, (_, v) => frame(v));
    expect(Math.max(...reach.slice(0, 9))).toBeGreaterThan(2);
    expect(Math.max(...reach.slice(9, 18))).toBeCloseTo(1, 6);
  });
  // OWNER CHANGED THE RULE (2026-12-08, the 0.9 release): skins are live, so the live planet shows
  // the homes too. Until then this pinned "null on the live address".
  it('the atlas serves both addresses, one slot per set, covering the hex and the art above it', () => {
    expect(faPlanetHomes('/')).not.toBeNull();
    expect(faPlanetHomes('/test/')).not.toBeNull();
    expect(PLANET_HOME_GRID[0] * PLANET_HOME_GRID[1]).toBe(TERRITORY_IDS.length);
    expect([...TERRITORY_IDS]).toEqual([...PLANET_TILE_SETS]);
    expect(PLANET_HOME_BOX.y1).toBeGreaterThanOrEqual(30 * Math.sqrt(3) / 2); // the whole hexagon
    expect(PLANET_HOME_BOX.y0).toBeLessThanOrEqual(-50); // the tallest home's art
  });
  it('the renderer uploads it once, draws it at every zoom, and a home tile drops its own overhang', () => {
    const renderer = readFileSync(new URL('../src/sphere/renderer.ts', import.meta.url), 'utf8');
    const draw = renderer.slice(renderer.indexOf('// 4. The homes'), renderer.indexOf('if (clipped) gl.disable(gl.SCISSOR_TEST);'));
    expect(draw).toContain('if (homes && homes.vertexCount > 0 && this.tileTexture) {');
    expect(draw).not.toContain('OVERHANG_MIN_TILE_PX');
    expect(draw).not.toMatch(/texImage2D|bufferData/);
    expect(renderer).toContain('const slot = set >= 0 && owned(kind[i]!) && !home ? (spill.table[set * 9 + this.variant[i]!] ?? -1) : -1;');
    const planet = readFileSync(new URL('../src/sphere/planet.ts', import.meta.url), 'utf8');
    expect(planet).toContain('const homes = faPlanetHomes();\n    if (!homes) return;');
  });
});
