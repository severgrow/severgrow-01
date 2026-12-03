// CONTENT STUDIO — the simulated planet behind the end card.
//
// Owner, 2026-12-02: "the planet from the planet view, with simulated taken around 65% of the planet
// by 40 players total. We can make one clip of that and reuse every time."
import { describe, expect, it } from 'vitest';
import { buildSphere, latticeMap } from '../../src/planet/geometry.js';
import { TILE_COLOURS } from '../../src/tile-colours.js';
import { SIM, SIM_SETS, SIM_YOU, landingTile, simulateWorld } from '../../src/studio/world.js';

const sphere = buildSphere();
const map = latticeMap(sphere);
const land = sphere.cells.filter((c) => !c.pentagon && map.flatOf.has(c.index));
const world = simulateWorld({ sphere, map });

describe('the simulated planet', () => {
  it('is about 65% taken, by exactly 40 players', () => {
    expect(SIM.players).toBe(40);
    expect(SIM.share).toBe(0.65);
    const share = world.length / land.length;
    expect(share).toBeGreaterThanOrEqual(0.645);
    expect(share).toBeLessThanOrEqual(0.655);
    expect(new Set(world.map((c) => c.ownerId)).size).toBe(40);
  });

  it('claims only real planet tiles, each once, and never a pentagon', () => {
    const ids = world.map((c) => c.cellId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      const index = map.cellOf.get(id);
      expect(index, id).not.toBeUndefined();
      expect(sphere.cells[index!]!.pentagon, id).toBe(false);
    }
  });

  it('gives every player one land in one piece, of believably different sizes', () => {
    const owner = new Map<number, string>();
    for (const c of world) owner.set(map.cellOf.get(c.cellId)!, c.ownerId);
    const sizes: number[] = [];
    for (const who of new Set(owner.values())) {
      const mine = [...owner.entries()].filter(([, o]) => o === who).map(([i]) => i);
      // walk from one tile over this player's own tiles: every one of them is reached
      const seen = new Set([mine[0]!]);
      const queue = [mine[0]!];
      for (let head = 0; head < queue.length; head++) {
        for (const nb of sphere.cells[queue[head]!]!.neighbours) {
          if (owner.get(nb) === who && !seen.has(nb)) {
            seen.add(nb);
            queue.push(nb);
          }
        }
      }
      expect(seen.size, who).toBe(mine.length);
      sizes.push(mine.length);
    }
    // a few big lands, many middling, some small: never forty equal slices
    expect(Math.max(...sizes) / Math.min(...sizes)).toBeGreaterThanOrEqual(3);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(8);
  });

  it('wears picture sets on about 35% of the taken tiles, and plain colours on the rest', () => {
    // OWNER CHANGED THE RULE (2026-12-02): "use more skins, roughly 35% of taken tiles, the rest
    // different colors". (It was a smaller share.)
    // OWNER CHANGED THE RULE AGAIN (2026-12-03): "Don't use the pixel art skins with castles, I don't
    // like those 2". Kingdom and Dungeon were in for one version (all six sets) and are out again.
    expect(SIM.skinned).toBe(0.35);
    expect([...SIM_SETS]).toEqual(['forest', 'ash', 'water', 'toxic']);
    expect(world.some((c) => (c.skin as string) === 'kingdom' || (c.skin as string) === 'dungeon')).toBe(false);
    const skinned = world.filter((c) => c.skin !== null).length / world.length;
    expect(skinned).toBeGreaterThanOrEqual(0.32);
    expect(skinned).toBeLessThanOrEqual(0.38);
    expect(new Set(world.filter((c) => c.skin).map((c) => c.skin))).toEqual(new Set(SIM_SETS));
    // one look per player, in the game's own palette
    const colours = new Set(TILE_COLOURS.map((c) => c.css));
    const looks = new Map<string, string>();
    for (const c of world) {
      expect(colours.has(c.colour), c.colour).toBe(true);
      const look = `${c.colour}|${c.skin}`;
      expect(looks.get(c.ownerId) ?? look, c.ownerId).toBe(look);
      looks.set(c.ownerId, look);
    }
    // "different colors": many of them, and two plain lands that touch never wear the same one
    expect(new Set(world.filter((c) => !c.skin).map((c) => c.colour)).size).toBeGreaterThanOrEqual(15);
    const at = new Map<number, (typeof world)[number]>();
    for (const c of world) at.set(map.cellOf.get(c.cellId)!, c);
    for (const [index, c] of at) {
      for (const nb of sphere.cells[index]!.neighbours) {
        const other = at.get(nb);
        if (other && other.ownerId !== c.ownerId && !c.skin && !other.skin) expect(other.colour, `${c.ownerId} beside ${other.ownerId}`).not.toBe(c.colour);
      }
    }
  });

  it('gives a won game a place to land: a free tile on the frontier, among other players\' land', () => {
    const landing = landingTile(world, { sphere, map });
    expect(landingTile(world)).toBe(landing);
    const index = map.cellOf.get(landing)!;
    expect(world.some((c) => c.cellId === landing)).toBe(false);
    expect(sphere.cells[index]!.pentagon).toBe(false);
    const owners = new Map<number, string>();
    for (const c of world) owners.set(map.cellOf.get(c.cellId)!, c.ownerId);
    const beside = sphere.cells[index]!.neighbours.map((nb) => owners.get(nb)).filter((x): x is string => !!x);
    expect(beside.length).toBeGreaterThanOrEqual(3);
    expect(new Set(beside).size).toBeGreaterThanOrEqual(2);
    expect(sphere.cells[index]!.neighbours.some((nb) => !owners.has(nb))).toBe(true);
    // the player's own tile wears the board's own side, Forest, and a colour of the palette
    expect(SIM_YOU.skin).toBe('forest');
    expect(TILE_COLOURS.some((c) => c.css === SIM_YOU.colour)).toBe(true);
  });

  it('is the same planet every time (one made, reused by every clip)', () => {
    expect(JSON.stringify(simulateWorld({ sphere, map }))).toBe(JSON.stringify(world));
    expect(JSON.stringify(simulateWorld())).toBe(JSON.stringify(world));
    expect(JSON.stringify(simulateWorld({ sphere, map, seed: 7 }))).not.toBe(JSON.stringify(world));
  });
});
