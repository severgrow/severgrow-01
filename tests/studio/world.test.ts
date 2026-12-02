// CONTENT STUDIO — the simulated planet behind the end card.
//
// Owner, 2026-12-02: "the planet from the planet view, with simulated taken around 65% of the planet
// by 40 players total. We can make one clip of that and reuse every time."
import { describe, expect, it } from 'vitest';
import { buildSphere, latticeMap } from '../../src/planet/geometry.js';
import { TILE_COLOURS } from '../../src/tile-colours.js';
import { SIM, SIM_SETS, simulateWorld } from '../../src/studio/world.js';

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

  it('wears only what every player has: the game\'s palette, and the four released tile sets', () => {
    const colours = new Set(TILE_COLOURS.map((c) => c.css));
    for (const c of world) {
      expect(colours.has(c.colour), c.colour).toBe(true);
      expect(c.skin === null || (SIM_SETS as readonly string[]).includes(c.skin), String(c.skin)).toBe(true);
    }
    expect([...SIM_SETS]).toEqual(['forest', 'ash', 'water', 'toxic']);
    // one look per player, and a mix of picture sets and plain colours across the planet
    const looks = new Map<string, string>();
    for (const c of world) {
      const look = `${c.colour}|${c.skin}`;
      expect(looks.get(c.ownerId) ?? look, c.ownerId).toBe(look);
      looks.set(c.ownerId, look);
    }
    const skins = new Set(world.map((c) => c.skin));
    expect(skins.has(null)).toBe(true);
    expect(skins.size).toBeGreaterThanOrEqual(4);
  });

  it('is the same planet every time (one made, reused by every clip)', () => {
    expect(JSON.stringify(simulateWorld({ sphere, map }))).toBe(JSON.stringify(world));
    expect(JSON.stringify(simulateWorld())).toBe(JSON.stringify(world));
    expect(JSON.stringify(simulateWorld({ sphere, map, seed: 7 }))).not.toBe(JSON.stringify(world));
  });
});
