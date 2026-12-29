// JUICE PASS 9: THE RESULT SCORE COUNTS WITH SOFT TICKS (owner, 2026-12-15; docs/look/JUICE-PLUS.md).
// The two numbers on the result card race up in silence on the live game (the sound audit's
// decided silence: "the motif owns that second"). On /test a soft wood tick follows the count,
// thinned so it never rattles, stepping up the key as the count goes, under the motif.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COUNT_TICK, countTicker } from '../src/juice-plus/count-ticks.js';
import { SOUND_MOMENTS } from '../src/ui/sound-moments.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

/** Drive a ticker through a 900 ms count of `total` points at 60 frames a second. */
function run(total: number, ms = 900, frame = 1000 / 60) {
  const tick = countTicker();
  const out: { at: number; step: number }[] = [];
  for (let at = 0; at <= ms + frame; at += frame) {
    const k = Math.min(1, at / ms);
    const step = tick(at, Math.round(total * k), k);
    if (step !== null) out.push({ at, step });
  }
  return out;
}

describe('the count ticker', () => {
  it('ticks only when the number shown changes', () => {
    expect(run(0)).toEqual([]);
    const tick = countTicker();
    expect(tick(0, 0, 0)).toBeNull();
    expect(tick(100, 3, 0.1)).not.toBeNull();
    expect(tick(300, 3, 0.3)).toBeNull();
  });

  it('is thinned: never two ticks closer than the gap, and never more than the cap', () => {
    for (const total of [5, 40, 120, 400]) {
      const ticks = run(total);
      expect(ticks.length, String(total)).toBeLessThanOrEqual(COUNT_TICK.maxTicks);
      for (let i = 1; i < ticks.length; i++) expect(ticks[i]!.at - ticks[i - 1]!.at).toBeGreaterThanOrEqual(COUNT_TICK.gapMs);
    }
    expect(run(400).length).toBeGreaterThanOrEqual(6);
  });

  it('steps up the key as the count goes, within the nine notes', () => {
    const steps = run(120).map((t) => t.step);
    for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeGreaterThanOrEqual(steps[i - 1]!);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps)).toBeLessThanOrEqual(8);
    expect(steps.at(-1)!).toBeGreaterThan(steps[0]!);
  });

  it('is soft: well under a normal sound', () => {
    expect(COUNT_TICK.gain).toBeGreaterThan(0);
    expect(COUNT_TICK.gain).toBeLessThanOrEqual(0.5);
  });
});

describe('wiring', () => {
  const finish = read('../src/app/finish.ts');
  const sound = read('../src/ui/sound.ts');

  it('the result count plays the tick on /test only, with sound on', () => {
    expect(finish).toMatch(/juicePlusOn\(\)/);
    expect(finish).toMatch(/countTicker\(\)/);
    expect(finish).toMatch(/sound\.scoreTick\(/);
  });

  it('the sound plays the wood voice, so it is not mistaken for the glass Seeds count', () => {
    expect(sound).toMatch(/scoreTick\([^)]*\)\s*\{[\s\S]{0,200}'land'/);
  });

  it('the sound table names the moment; the live game keeps its silence', () => {
    const row = SOUND_MOMENTS.find((m) => m.id === 'result.score-tick');
    expect(row?.voice).toBe('land');
    expect(row?.where).toMatch(/test/);
    expect(SOUND_MOMENTS.find((m) => m.id === 'result.score-count')?.voice).toBeNull();
  });
});
