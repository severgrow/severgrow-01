// JUICE PASS 8: A PAINTED BLOOM RESOLVES (owner, 2026-12-15; docs/look/JUICE-PLUS.md). Painting a Bloom
// already hums its tune, one glass note up per hex (`bloom.paint`). What it lacked was the moment the
// shape is COMPLETE: the last hex sounded like any other, so the finger could not feel "done". On
// /test the hex that completes the shape is followed by a note a third above it and the light
// Bloom-finish buzz. An unfinished shape is unchanged.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PAINT_RESOLVE, paintResolve } from '../src/juice-plus/paint-resolve.js';
import { HAPTICS } from '../src/logic/feedback.js';
import { SOUND_MOMENTS } from '../src/ui/sound-moments.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

describe('when the shape resolves', () => {
  const tune = [0, 2, 4, 5];
  it('only the hex that completes the shape resolves it', () => {
    expect(paintResolve(0, 4, tune)).toBeNull();
    expect(paintResolve(2, 4, tune)).toBeNull();
    expect(paintResolve(3, 4, tune)).not.toBeNull();
  });
  it('the resolve is a third above the last note, inside the nine notes', () => {
    expect(paintResolve(3, 4, tune)!.step).toBe(7);
    expect(paintResolve(2, 3, [4, 6, 8])!.step).toBe(8);
  });
  it('a missing tune falls back to the hex count', () => {
    expect(paintResolve(2, 3, [])!.step).toBe(4);
  });
  it('it comes just after the last note, and buzzes the Bloom-finish pattern', () => {
    expect(PAINT_RESOLVE.delayS).toBeGreaterThan(0);
    expect(PAINT_RESOLVE.delayS).toBeLessThanOrEqual(0.12);
    expect(PAINT_RESOLVE.buzz).toEqual(HAPTICS.bloomFinish);
  });
});

describe('wiring', () => {
  it('drawTick asks the switch and plays the resolve', () => {
    const src = read('../src/app/bloom-paint.ts');
    expect(src).toMatch(/juicePlusOn\(\)/);
    expect(src).toMatch(/paintResolve\(/);
    expect(src).toMatch(/sound\.paintDone\(/);
  });
  it('the sound table names it, /test only', () => {
    const row = SOUND_MOMENTS.find((m) => m.id === 'bloom.paint-done');
    expect(row?.voice).toBe('paint');
    expect(row?.where).toMatch(/test/);
  });
});
