// THE OVERHANG ON THE PLANET (owner, 2026-12-03: "try to respect the tiles spills even on the
// planet"). Behaviour, not pixels (the pixels are web/e2e/planet-skins.ts):
//  - every ground tile whose art rises over its hex (a traced spill on the board) has a slot in the
//    /test overhang atlas, and no other tile does; the live address gets no overhang at all;
//  - every planet hexagon wears its picture fitted corner on corner, and the overhang grows out of
//    those same corners: on the sphere, facing the way its tile faces, rising toward north;
//  - each tile is drawn after the tiles above its own top sides (the board's "lower rows over upper");
//  - the pass costs nothing until its atlas arrives, and collapses every quad without an overhang.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOREST_ASH_GEOMETRY } from '../src/ui/forestAshData.js';
import { PLANET_SPILL_BOX, PLANET_SPILL_GRID, PLANET_SPILL_MIN_RISE, PLANET_SPILL_SLOTS } from '../src/ui/planetSpillData.js';
import { TERRITORY_IDS, faPlanetSpill } from '../src/ui/forestAsh.js';
import { PLANET_TILE_SETS } from '../src/sphere/ground.js';
import { BOARD_PER_FRAME, OVERHANG_VERTICES_PER_CELL, drawOrder, overhangMesh } from '../src/sphere/overhang.js';
import { latticeAbove, latticePicture, latticeUp, pictureSides, tileFace } from '../src/sphere/tile-face.js';
import { buildSphere, homeQuat, latticeMap, unit, type V3 } from '../src/sphere/geometry.js';
import { inverse, rotate } from '../src/sphere/rotation.js';

const geometry = FOREST_ASH_GEOMETRY as Record<string, { reach: readonly string[] }>;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

describe('the planet overhang atlas', () => {
  it('holds only ground tiles that overhang on the board, and every one that truly rises', () => {
    // Only art reaching PLANET_SPILL_MIN_RISE board units past the side is an overhang on the planet
    // (owner, 2026-12-03: "everything has to look beautiful"): a hairline along a slanted side is not.
    const spilling = TERRITORY_IDS.flatMap((set) => Array.from({ length: 9 }, (_, i) => `${set}-0${i + 1}`))
      .filter((name) => geometry[name]!.reach.length > 0);
    for (const name of Object.keys(PLANET_SPILL_SLOTS)) expect(spilling, name).toContain(name);
    const top = -30 * Math.sqrt(3) / 2;
    for (const name of spilling) {
      if ((geometry[name] as unknown as { y: number }).y < top - PLANET_SPILL_MIN_RISE - 1) expect(PLANET_SPILL_SLOTS, name).toHaveProperty([name]);
    }
    expect(Object.keys(PLANET_SPILL_SLOTS).length).toBeGreaterThan(0);
    const slots = Object.values(PLANET_SPILL_SLOTS);
    expect(new Set(slots).size).toBe(slots.length);
    expect(Math.max(...slots)).toBeLessThan(PLANET_SPILL_GRID[0] * PLANET_SPILL_GRID[1]);
  });

  it('is the 1024 x 512 picture its slots describe', () => {
    const b = readFileSync(new URL('../src/assets/forest-ash/planet-spill-8.webp', import.meta.url));
    const kind = b.toString('ascii', 12, 16);
    const size = kind === 'VP8X' ? [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]
      : kind === 'VP8L' ? (() => { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; })()
        : [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    expect(size).toEqual([1024, 512]);
    // A slot is 256 x 128 px at the ground atlas's scale (80 px per 30 board units).
    expect((PLANET_SPILL_BOX.x1 - PLANET_SPILL_BOX.x0) * 80 / 30).toBeCloseTo(1024 / PLANET_SPILL_GRID[0]);
    expect((PLANET_SPILL_BOX.y1 - PLANET_SPILL_BOX.y0) * 80 / 30).toBeCloseTo(512 / PLANET_SPILL_GRID[1]);
  });

  // OWNER CHANGED THE RULE (2026-12-08, the 0.9 release): skins are live, so the live planet gets the
  // overhang too. Until then this pinned "null on the live address".
  it('is handed to the planet on both addresses, slot by set and picture in the planet\'s own set order', () => {
    expect(faPlanetSpill('/')).not.toBeNull();
    const spill = faPlanetSpill('/test/')!;
    expect(faPlanetSpill('/')!.url).toBe(spill.url);
    expect([...TERRITORY_IDS]).toEqual([...PLANET_TILE_SETS]);
    expect(spill.table).toHaveLength(PLANET_TILE_SETS.length * 9);
    PLANET_TILE_SETS.forEach((set, s) => {
      for (let i = 0; i < 9; i++) expect(spill.table[s * 9 + i], `${set}-0${i + 1}`).toBe(PLANET_SPILL_SLOTS[`${set}-0${i + 1}`] ?? -1);
    });
  });
});

describe('the overhang fans', () => {
  const sphere = buildSphere();
  const map = latticeMap(sphere);
  const north = unit(rotate(inverse(homeQuat(sphere, map, '0,0')), [0, 1, 0]));
  const mesh = overhangMesh(sphere, north);
  const per = OVERHANG_VERTICES_PER_CELL;
  const vertex = (k: number): V3 => [mesh.data[k * 5]!, mesh.data[k * 5 + 1]!, mesh.data[k * 5 + 2]!];
  const frameOf = (k: number) => [mesh.data[k * 5 + 3]!, mesh.data[k * 5 + 4]!] as const;
  const hexagons = sphere.cells.filter((c) => !c.pentagon);

  it('every planet hexagon wears its picture fitted corner on corner, by the flat map', () => {
    for (const c of hexagons) {
      const picture = latticePicture(sphere, map, c.index);
      expect(picture, `cell ${c.index}`).not.toBeNull();
      // Six distinct picture corners, turning the same way round as the tile's own corners.
      expect(new Set(picture!.map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`)).size).toBe(6);
      const face = tileFace(c.centre, c.corners.map((k) => sphere.corners[k]!), north).coords;
      const turning = (f: readonly (readonly [number, number])[]) => Math.sign(f.reduce((a, [x, y], i) => { const [u, v] = f[(i + 1) % 6]!; return a + x * v - y * u; }, 0));
      expect(turning(picture!), `cell ${c.index}`).toBe(turning(face));
    }
  });

  it('names each side of a tile by its picture side, so the territory outline can join round corners', () => {
    // The outline (renderer.ts) is drawn in the picture's own regular hexagon; side i of the tile
    // (corners i, i+1) is picture side j, from picture corner j to j+1. Every hexagon's six sides map
    // to the six picture sides exactly once.
    for (const c of hexagons) {
      const picture = latticePicture(sphere, map, c.index)!;
      const sides = pictureSides(picture)!;
      expect([...sides].sort(), `cell ${c.index}`).toEqual([0, 1, 2, 3, 4, 5]);
      sides.forEach((j, i) => {
        const ends = [picture[i]!, picture[(i + 1) % 6]!].map(([x, y]) => (Math.round(Math.atan2(y, x) / (Math.PI / 3)) + 6) % 6).sort();
        expect(ends, `cell ${c.index} side ${i}`).toEqual([j, (j + 1) % 6].sort());
      });
    }
    // A pentagon (or anything that is not a lattice hexagon) names no side.
    expect(pictureSides(null)).toBeNull();
  });

  it('at home the picture stands exactly as before: its top toward north, its top side flat', () => {
    // Where the lattice and north agree (the flat disc round 0,0) each picture corner is within a few
    // degrees of the measured corner, so the home region looks just as it did.
    for (const c of hexagons) {
      const id = map.flatOf.get(c.index);
      if (!id) continue;
      const [q, r] = id.split(',').map(Number) as [number, number];
      if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) > 4) continue;
      const face = tileFace(c.centre, c.corners.map((k) => sphere.corners[k]!), north).coords;
      latticePicture(sphere, map, c.index)!.forEach(([px, py], i) => {
        const [x, y] = face[i]!;
        expect(Math.abs(Math.atan2(x * py - y * px, x * px + y * py)), `cell ${id}`).toBeLessThan(Math.PI / 18);
      });
    }
  });

  it('are three triangles per cell, every corner on the sphere', () => {
    expect(mesh.vertexCount).toBe(sphere.cells.length * per);
    for (let k = 0; k < mesh.vertexCount; k++) expect(Math.hypot(...vertex(k))).toBeCloseTo(1, 5);
  });

  it('face the way their own tile faces, so the far side is culled with the ground', () => {
    for (const c of hexagons) {
      const a = sphere.corners[c.corners[0]!]!, b = sphere.corners[c.corners[1]!]!;
      const ground = Math.sign(dot(cross(sub(a, c.centre), sub(b, c.centre)), c.centre));
      const s = mesh.start[c.index]!;
      for (const t of [0, 3, 6]) {
        const p = vertex(s + t), q = vertex(s + t + 1), r = vertex(s + t + 2);
        expect(Math.sign(dot(cross(sub(q, p), sub(r, p)), c.centre)), `cell ${c.index}`).toBe(ground);
      }
    }
  });

  it('grow out of the tile\'s own corners: the same fit the ground uses, extended', () => {
    for (const c of hexagons) {
      const s = mesh.start[c.index]!;
      for (let v = 0; v < per; v++) {
        const [fx, fy] = frameOf(s + v);
        const p = vertex(s + v);
        if (fx === 0 && fy === 0) { expect(dot(p, c.centre)).toBeCloseTo(1, 6); continue; }
        // Brought back to the picture's corner (radius 1), it is one of the tile's own corners.
        const r = Math.hypot(fx, fy);
        const back = unit([c.centre[0] + (p[0] - c.centre[0]) / r, c.centre[1] + (p[1] - c.centre[1]) / r, c.centre[2] + (p[2] - c.centre[2]) / r]);
        const nearest = Math.max(...c.corners.map((k) => dot(back, unit(sphere.corners[k]!))));
        expect(nearest, `cell ${c.index}`).toBeGreaterThan(.999999);
        // And only the upper half of the tile: the overhang never reaches below its own centre line.
        expect(fy).toBeGreaterThanOrEqual(-1e-9);
      }
    }
  });

  it('rise toward the tile\'s own up (its picture\'s top), never below its centre line', () => {
    for (const c of hexagons) {
      const up = sphere.cells[latticeUp(sphere, map, c.index)!]!.centre;
      const toward = sub(up, c.centre);
      const s = mesh.start[c.index]!;
      for (let v = 0; v < per; v++) {
        if (frameOf(s + v)[1] < 1) continue;
        expect(dot(sub(vertex(s + v), c.centre), toward), `cell ${c.index}`).toBeGreaterThan(0);
      }
    }
  });

  it('cover the whole slot box above the tile', () => {
    // The box's top corners in the frame (board units / BOARD_PER_FRAME) lie inside the upper half of
    // a hexagon of the fans' reach.
    const x = Math.max(-PLANET_SPILL_BOX.x0, PLANET_SPILL_BOX.x1) / BOARD_PER_FRAME;
    const y = -PLANET_SPILL_BOX.y0 / BOARD_PER_FRAME;
    const reach = Math.hypot(...frameOf(mesh.start[hexagons[0]!.index]! + 1));
    expect(y).toBeLessThanOrEqual(reach * Math.sqrt(3) / 2);
    expect(x).toBeLessThanOrEqual(reach - y / Math.sqrt(3));
  });

  it('draw every tile after the tiles above its picture\'s top sides, so a lower tile\'s art lands over them', () => {
    const order = drawOrder(sphere, north);
    expect([...order].sort((a, b) => a - b)).toEqual(sphere.cells.map((c) => c.index));
    const when = new Int32Array(sphere.cells.length);
    order.forEach((cell, n) => { when[cell] = n; });
    for (const c of sphere.cells) expect(mesh.start[c.index]).toBe(when[c.index]! * per);
    let wrong = 0, pairs = 0;
    for (const c of hexagons) for (const n of latticeAbove(sphere, map, c.index)) {
      pairs++;
      if (when[n]! > when[c.index]!) wrong++;
    }
    expect(pairs).toBe(hexagons.length * 3);
    // Only the lattice's seams round the twelve pentagons can force a cycle.
    expect(wrong / pairs).toBeLessThan(.02);
  });
});

describe('the overhang pass costs nothing it does not need', () => {
  const renderer = readFileSync(new URL('../src/sphere/renderer.ts', import.meta.url), 'utf8');
  const planet = readFileSync(new URL('../src/sphere/planet.ts', import.meta.url), 'utf8');
  const shader = readFileSync(new URL('../src/sphere/overhang.ts', import.meta.url), 'utf8');
  it('is built only when its atlas arrives, and the atlas only exists on /test', () => {
    expect(renderer).toContain('if (!this.spill) {');
    expect(renderer).toMatch(/private spill: \{[\s\S]*?\} \| null = null;/);
    expect(planet).toContain('const spill = faPlanetSpill();\n    if (!spill) return;');
  });
  it('draws only while some tile overhangs, after the ground, inside the same scissor', () => {
    const draw = renderer.slice(renderer.indexOf('// 3. The overhang'), renderer.indexOf('if (clipped) gl.disable(gl.SCISSOR_TEST);'));
    expect(draw).toContain('if (spill?.any && this.tileTexture && tileSide >= OVERHANG_MIN_TILE_PX) {');
    expect(draw).toContain('gl.disable(gl.BLEND);');
  });
  it('collapses every quad without an overhang before a single fragment is shaded', () => {
    expect(shader).toContain('if (aSlot < .5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
  });
  it('carries no owner colour: the overhang is the picture alone', () => {
    expect(shader).not.toMatch(/aLook|vColour|uOwner/);
  });
  it('skips the pass when the tiles are too small on screen for an overhang to read', () => {
    // Zoomed far out a rising mushroom is a few pixels of sparkle over the next tile; the pass is not
    // drawn at all then (one comparison per frame, no state).
    const draw = renderer.slice(renderer.indexOf('// 3. The overhang'), renderer.indexOf('if (clipped) gl.disable(gl.SCISSOR_TEST);'));
    expect(draw).toContain('const tileSide = at.radius * (Math.PI / 5) / this.sphere.frequency;');
    expect(draw).toContain('if (spill?.any && this.tileTexture && tileSide >= OVERHANG_MIN_TILE_PX) {');
    expect(shader).toContain('export const OVERHANG_MIN_TILE_PX = 7;');
  });
  it('wears the ground grain where it lies, so the art carries on from its tile with no change of texture', () => {
    // The ground's grain is fixed to the planet (renderer.ts, vLocal); the overhang applies the very
    // same noise at the very same points.
    const grain = 'float grain = noise3(vLocal * 95.0) * .62 + noise3(vLocal * 330.0) * .38;';
    expect(renderer).toContain(grain);
    expect(shader).toContain(grain);
    expect(shader).toContain('c *= mix(.955, 1.045, grain);');
    const noise = (src: string) => src.slice(src.indexOf('float hash3('), src.indexOf('float noise3(')) ;
    expect(noise(shader)).toBe(noise(renderer));
  });
  it('never covers the selected tile: the tile you tapped always shows whole', () => {
    expect(shader).toContain('uniform vec3 uSelected; uniform float uSelectedReach;');
    expect(shader).toContain('float underSelected = step(.5, uSelectedReach * 1e4) * (1.0 - smoothstep(uSelectedReach * .8, uSelectedReach, distance(normalize(vLocal), uSelected)));');
    expect(shader).toContain('* (1.0 - .8 * underSelected)');
    expect(renderer).toContain('gl.uniform1f(spill.u.uSelectedReach!, reach);');
  });
});
