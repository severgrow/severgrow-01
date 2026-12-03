// THE OVERHANG ON THE PLANET (owner, 2026-12-03: "try to respect the tiles spills even on the
// planet"). Behaviour, not pixels (the pixels are web/e2e/planet-skins.ts):
//  - every ground tile whose art rises over its hex (a traced spill on the board) has a slot in the
//    /test overhang atlas, and no other tile does; the live address gets no overhang at all;
//  - the quads sit on the sphere, face the way their own tile faces (so the far side is culled), rest
//    on their tile's centre line and rise toward the tile frame's "up" (north);
//  - southern tiles are drawn after northern ones (the board's "lower rows over upper rows");
//  - the pass costs nothing until its atlas arrives, and collapses every quad without an overhang.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOREST_ASH_GEOMETRY } from '../src/ui/forestAshData.js';
import { PLANET_SPILL_BOX, PLANET_SPILL_GRID, PLANET_SPILL_SLOTS } from '../src/ui/planetSpillData.js';
import { TERRITORY_IDS, faPlanetSpill } from '../src/ui/forestAsh.js';
import { PLANET_TILE_SETS } from '../src/sphere/ground.js';
import { overhangMesh } from '../src/sphere/overhang.js';
import { buildSphere, homeQuat, latticeMap, unit, type V3 } from '../src/sphere/geometry.js';
import { inverse, rotate } from '../src/sphere/rotation.js';

const geometry = FOREST_ASH_GEOMETRY as Record<string, { reach: readonly string[] }>;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

describe('the planet overhang atlas', () => {
  it('holds exactly the ground tiles that overhang on the board', () => {
    const spilling = TERRITORY_IDS.flatMap((set) => Array.from({ length: 9 }, (_, i) => `${set}-0${i + 1}`))
      .filter((name) => geometry[name]!.reach.length > 0);
    expect(spilling.length).toBeGreaterThan(0);
    expect(Object.keys(PLANET_SPILL_SLOTS).sort()).toEqual([...spilling].sort());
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

  it('is handed to the /test planet only, slot by set and picture in the planet\'s own set order', () => {
    expect(faPlanetSpill('/')).toBeNull();
    expect(faPlanetSpill('/futa0.4/')).toBeNull();
    const spill = faPlanetSpill('/test/')!;
    expect([...TERRITORY_IDS]).toEqual([...PLANET_TILE_SETS]);
    expect(spill.table).toHaveLength(PLANET_TILE_SETS.length * 9);
    PLANET_TILE_SETS.forEach((set, s) => {
      for (let i = 0; i < 9; i++) expect(spill.table[s * 9 + i], `${set}-0${i + 1}`).toBe(PLANET_SPILL_SLOTS[`${set}-0${i + 1}`] ?? -1);
    });
  });
});

describe('the overhang quads', () => {
  const sphere = buildSphere();
  const map = latticeMap(sphere);
  const north = unit(rotate(inverse(homeQuat(sphere, map, '0,0')), [0, 1, 0]));
  const mesh = overhangMesh(sphere, north, PLANET_SPILL_BOX);
  const vertex = (k: number): V3 => [mesh.data[k * 5]!, mesh.data[k * 5 + 1]!, mesh.data[k * 5 + 2]!];
  const frameOf = (k: number) => [mesh.data[k * 5 + 3]!, mesh.data[k * 5 + 4]!] as const;

  it('are one quad per cell, every corner on the sphere', () => {
    expect(mesh.vertexCount).toBe(sphere.cells.length * 6);
    for (let k = 0; k < mesh.vertexCount; k++) expect(Math.hypot(...vertex(k))).toBeCloseTo(1, 5);
  });

  it('face the way their own tile faces, so the far side is culled with the ground', () => {
    for (const c of sphere.cells) {
      const a = sphere.corners[c.corners[0]!]!, b = sphere.corners[c.corners[1]!]!;
      const ground = Math.sign(dot(cross(sub(a, c.centre), sub(b, c.centre)), c.centre));
      const s = mesh.start[c.index]!;
      for (const t of [0, 3]) {
        const p = vertex(s + t), q = vertex(s + t + 1), r = vertex(s + t + 2);
        expect(Math.sign(dot(cross(sub(q, p), sub(r, p)), c.centre)), `cell ${c.index}`).toBe(ground);
      }
    }
  });

  it('rest on their tile\'s centre line and rise toward the tile frame\'s north', () => {
    for (const c of sphere.cells) {
      if (Math.abs(dot(c.centre, north)) > .9) continue; // the frame's fallback axis near the poles
      const s = mesh.start[c.index]!;
      const ks = Array.from({ length: 6 }, (_, i) => s + i);
      // The two bottom corners, once each (the two triangles share a corner).
      const bottom = [...new Map(ks.filter((k) => frameOf(k)[1] === 0).map((k) => [frameOf(k)[0], vertex(k)])).values()];
      expect(bottom).toHaveLength(2);
      const top = ks.filter((k) => frameOf(k)[1] > 0).map(vertex);
      const mid = unit(bottom.reduce((m, p) => [m[0] + p[0], m[1] + p[1], m[2] + p[2]] as V3, [0, 0, 0]));
      expect(dot(mid, c.centre), `cell ${c.index} sits on its centre`).toBeGreaterThan(.99999);
      for (const p of top) expect(dot(p, north), `cell ${c.index} rises north`).toBeGreaterThan(dot(c.centre, north));
    }
  });

  it('are drawn north to south, so a lower tile\'s art lands over an upper one', () => {
    const order = [...sphere.cells].sort((a, b) => mesh.start[a.index]! - mesh.start[b.index]!);
    for (let i = 1; i < order.length; i++) expect(dot(order[i]!.centre, north)).toBeLessThanOrEqual(dot(order[i - 1]!.centre, north) + 1e-12);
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
    expect(draw).toContain('if (spill?.any && this.tileTexture) {');
    expect(draw).toContain('gl.disable(gl.BLEND);');
  });
  it('collapses every quad without an overhang before a single fragment is shaded', () => {
    expect(shader).toContain('if (aSlot < .5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
  });
  it('carries no owner colour: the overhang is the picture alone', () => {
    expect(shader).not.toMatch(/aLook|vColour|uOwner/);
  });
});
