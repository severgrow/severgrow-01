// CONTENT STUDIO — the simulated planet behind the end card.
//
// Owner, 2026-12-02: "the planet from the planet view, with simulated taken around 65% of the planet
// by 40 players total. We can make one clip of that and reuse every time."
import { describe, expect, it } from 'vitest';
import { buildSphere, latticeMap } from '../../src/planet/geometry.js';
import { TILE_COLOURS } from '../../src/tile-colours.js';
import { SIM, SIM_YOU, landingTile, simulateWorld, takerOf } from '../../src/studio/world.js';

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

  it('wears plain colours only: no picture set anywhere', () => {
    // OWNER CHANGED THE RULE (2026-12-03): "on the planet, don't show skins, just do the colours,
    // it'll look cleaner." (Before: about 35% of the taken tiles wore Forest, Ash, Water and Toxic;
    // before that Kingdom and Dungeon too.)
    expect(world.every((c) => c.skin === null)).toBe(true);
    expect('skinned' in SIM).toBe(false);
    // one colour per player, in the game's own palette
    const colours = new Set(TILE_COLOURS.map((c) => c.css));
    const looks = new Map<string, string>();
    for (const c of world) {
      expect(colours.has(c.colour), c.colour).toBe(true);
      expect(looks.get(c.ownerId) ?? c.colour, c.ownerId).toBe(c.colour);
      looks.set(c.ownerId, c.colour);
    }
    // "different colors": every colour but the player's is worn, none far more than another, and
    // two lands that touch never wear the same one
    const worn = new Map<string, number>();
    for (const colour of looks.values()) worn.set(colour, (worn.get(colour) ?? 0) + 1);
    expect(worn.size).toBe(TILE_COLOURS.length - 1);
    expect(Math.max(...worn.values())).toBeLessThanOrEqual(3);
    const at = new Map<number, (typeof world)[number]>();
    for (const c of world) at.set(map.cellOf.get(c.cellId)!, c);
    for (const [index, c] of at) {
      for (const nb of sphere.cells[index]!.neighbours) {
        const other = at.get(nb);
        if (other && other.ownerId !== c.ownerId) expect(other.colour, `${c.ownerId} beside ${other.ownerId}`).not.toBe(c.colour);
      }
    }
  });

  it("keeps one colour for the player of the clip, so their tile is the only one of its colour", () => {
    expect(SIM_YOU.skin).toBeNull();
    expect(TILE_COLOURS.some((c) => c.css === SIM_YOU.colour)).toBe(true);
    expect(world.some((c) => c.colour === SIM_YOU.colour)).toBe(false);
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
  });

  it('knows who takes that tile when a game is lost: the land with the most sides on it', () => {
    // owner, 2026-12-03: "make it loose a tile rather than grow ... loosing the tile on the planet"
    const landing = landingTile(world, { sphere, map });
    const taker = takerOf(world, landing, { sphere, map });
    expect(takerOf(world, landing)).toEqual(taker);
    const owners = new Map<number, string>();
    for (const c of world) owners.set(map.cellOf.get(c.cellId)!, c.ownerId);
    const beside = sphere.cells[map.cellOf.get(landing)!]!.neighbours.map((nb) => owners.get(nb)).filter((x): x is string => !!x);
    const sides = (id: string): number => beside.filter((x) => x === id).length;
    expect(sides(taker.ownerId)).toBeGreaterThanOrEqual(1);
    for (const id of new Set(beside)) expect(sides(taker.ownerId)).toBeGreaterThanOrEqual(sides(id));
    // it wears that land's own colour, never the player's
    expect(world.find((c) => c.ownerId === taker.ownerId)!.colour).toBe(taker.colour);
    expect(taker.colour).not.toBe(SIM_YOU.colour);
    expect(taker.skin).toBeNull();
  });

  it('is the same planet every time (one made, reused by every clip)', () => {
    expect(JSON.stringify(simulateWorld({ sphere, map }))).toBe(JSON.stringify(world));
    expect(JSON.stringify(simulateWorld())).toBe(JSON.stringify(world));
    expect(JSON.stringify(simulateWorld({ sphere, map, seed: 7 }))).not.toBe(JSON.stringify(world));
  });
});
