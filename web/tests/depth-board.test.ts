// THE BOARD WITH DEPTH (owner, 2026-12-22: "some thickness to the tiles ... the rock tiles done as well,
// and the home tiles should look more 3d (but static) etc. less tilt (barely noticable)").
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { S, SQ3 } from '../src/ui/geom.js';
import { DEPTH, DEPTH_PLACES, HOME_SPILLS, SLAB, STANDING_HOMES } from '../src/ui/depth/data.js';
import { DEPTH_ON, NEAR_SIDES, depthUrls, faceCorners, facePath, homeStands, rockPiece, slabPiece, wallOf } from '../src/ui/depth/pieces.js';
import { ROCK_ART_SCALE } from '../src/ui/forestAsh.js';

const SETS = ['forest', 'ash', 'water', 'toxic', 'sakura', 'cap', 'dune', 'void'] as const;
const DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../src/assets/depth');
const HALF = (SQ3 / 2) * S;

describe('the sculpted pictures', () => {
  it('has a wall and a home for every set, five rocks, the slab and the one edge, and nothing left over', () => {
    const want = [...SETS.flatMap((s) => [`wall-${s}`, `home-${s}`]), 'rock-01', 'rock-02', 'rock-03', 'rock-04', 'rock-05', 'block', 'lip'].sort();
    expect(Object.keys(DEPTH_PLACES).sort()).toEqual(want);
    expect(readdirSync(DIR).map((f) => f.replace(/\.webp$/, '')).sort()).toEqual(want);
    for (const name of want) expect(existsSync(resolve(DIR, `${name}.webp`)), name).toBe(true);
  });

  it('stays light: a match asks for two walls, two homes, five rocks, the slab and the edge, and under 200 KB', () => {
    const size = (url: string) => statSync(resolve(DIR, url.slice(url.lastIndexOf('/') + 1).replace(/\?.*$/, ''))).size;
    let worst = 0;
    for (const a of SETS) for (const b of SETS) {
      const urls = depthUrls([a, b]);
      expect(urls.length).toBe(a === b ? 9 : 11);
      worst = Math.max(worst, urls.reduce((sum, u) => sum + size(u), 0));
    }
    expect(worst).toBeLessThan(200 * 1024);
  });

  it('never lets a home reach the number on the tile behind it', () => {
    // The tile behind has its centre 51.96 units up and a round stone of 7 units there. A pipe or an
    // arm may pass beside it, never over it.
    for (const s of SETS) {
      const nums = ((HOME_SPILLS as Record<string, string>)[s] ?? '').match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        expect(Math.hypot(nums[i]!, nums[i + 1]! + 2 * HALF), `${s} at ${nums[i]}, ${nums[i + 1]}`).toBeGreaterThan(7);
      }
    }
  });

  it('never lets a rock reach a neighbour\'s number', () => {
    for (let i = 0; i < 5; i++) {
      const r = rockPiece(i);
      expect(-r.y * ROCK_ART_SCALE).toBeLessThan(2 * HALF - 8);
      expect((r.y + r.h) * ROCK_ART_SCALE).toBeLessThan(HALF + DEPTH);
    }
  });

  it('lists an outline only for what really rises out of its own hex', () => {
    for (const s of SETS) {
      const spill = HOME_SPILLS[s];
      if (!spill) continue;
      const nums = spill.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      expect(Math.max(...nums.map(Math.abs)), s).toBeLessThan(62);
    }
    expect(HOME_SPILLS['water'], 'a whirlpool sinks').toBeUndefined();
    for (const s of STANDING_HOMES) expect(HOME_SPILLS[s], s).toBeTruthy();
  });
});

describe('the faces that look at the player', () => {
  it('start exactly on the tile\'s own edge, so the top never moves', () => {
    const [a, b] = faceCorners('s', 100, 50, 1);
    expect(a!.x).toBeCloseTo(100 - S / 2); expect(a!.y).toBeCloseTo(50 + HALF);
    expect(b!.x).toBeCloseTo(100 + S / 2); expect(b!.y).toBeCloseTo(50 + HALF);
  });
  it('hang straight down by the tile\'s thickness, and scale with the tile', () => {
    for (const side of NEAR_SIDES) {
      const [a, b, c, d] = faceCorners(side, 0, 0, .8);
      expect(d!.x).toBeCloseTo(a!.x); expect(c!.x).toBeCloseTo(b!.x);
      expect(d!.y - a!.y).toBeCloseTo(DEPTH * .8);
      expect(facePath(side, 0, 0, .8)).toMatch(/^M[-\d.]+ [-\d.]+(L[-\d.]+ [-\d.]+){3}Z$/);
    }
  });
  it('are thin enough to leave an empty hex below readable, and the board is a thicker slab', () => {
    expect(DEPTH).toBeGreaterThan(5);
    expect(DEPTH).toBeLessThan(HALF / 2.5);
    expect(SLAB).toBeGreaterThan(DEPTH);
  });
});

describe('which piece goes where', () => {
  it('stands a tree, a volcano, a mushroom, a storm and a cherry on their own land; the rest are their land', () => {
    expect(SETS.filter(homeStands).sort()).toEqual(['ash', 'cap', 'dune', 'forest', 'sakura']);
  });
  it('repeats the five rocks for any variant', () => { expect(rockPiece(7).name).toBe('rock-03'); });
  it('hands out the slab and the walls by name', () => {
    expect(slabPiece().name).toBe('block');
    expect(wallOf('void').name).toBe('wall-void');
  });
  it('is off where there is no /test address', () => { expect(DEPTH_ON).toBe(false); });
});
