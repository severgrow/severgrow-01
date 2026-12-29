// JUICE PASS 12: GROWING A TILE ON THE PLANET IS FELT (owner, 2026-12-15; docs/look/JUICE-PLUS.md). Your
// own grow on the Planet showed rings and a spark, in silence, with no buzz (the sound table's
// `planet.grow` row was written and never wired). On /test it plays the landing wood, a bright note,
// with a light buzz, both on the Planet screen and on a finish card's planet (after its flight lands).
// The camera does not move for it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CUE_BUZZ, PLANET_GROW } from '../src/juice-plus/planet-grow.js';
import { SOUND_MOMENTS } from '../src/ui/sound-moments.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

describe('the grow', () => {
  it('a bright landing note, and a light buzz paired with the cue', () => {
    expect(PLANET_GROW.step).toBeGreaterThanOrEqual(5);
    expect(PLANET_GROW.step).toBeLessThanOrEqual(8);
    expect(CUE_BUZZ.planetGrow).toBeGreaterThan(0);
    expect(CUE_BUZZ.planetGrow).toBeLessThanOrEqual(24);
  });
});

describe('wiring', () => {
  it('both places a tile is grown ask the switch and play the cue', () => {
    for (const file of ['../src/online/world/tile-bar.ts', '../src/online/endgame-planet.ts']) {
      const src = read(file);
      expect(src, file).toMatch(/juicePlusOn\(\)/);
      expect(src, file).toMatch(/cue\??\.?\(?'planetGrow'\)/);
    }
  });
  it('the page\'s cue hook pairs the buzz, through the one buzz door', () => {
    const src = read('../src/app/online-boot.ts');
    expect(src).toMatch(/CUE_BUZZ\[/);
    expect(src).toMatch(/vibrate\(app\.settings\.vibration/);
  });
  it('the sound table row is wired now (test only)', () => {
    const row = SOUND_MOMENTS.find((m) => m.id === 'planet.grow');
    expect(row?.voice).toBe('land');
    expect(row?.wired).not.toBe(false);
    expect(row?.where).toMatch(/test/);
  });
});
