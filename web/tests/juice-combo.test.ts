// JUICE PASS 7: GOOD MOVES IN A ROW BUILD UP (owner, 2026-12-15; docs/look/JUICE-PLUS.md). Nothing carried
// from one good turn to the next. On /test, a turn of yours with a cut, a take or a Bloom is a good
// turn; from the second good turn IN A ROW a small glass note follows it, one step higher each time,
// capped. A quiet turn of yours (no cut, take or Bloom) starts the count again. The landing's own
// note is never moved: its pitch is the card's value (docs/look/audio/SOUND-AUDIT-2026-12.md); this note's
// pitch is a count, which the sound rules allow.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COMBO, comboStep, comboTracker, goodStep } from '../src/juice-plus/combo.js';
import { SOUND_MOMENTS } from '../src/ui/sound-moments.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

describe('counting good turns in a row', () => {
  it('my turns are every other turn number; good ones in a row climb', () => {
    const c = comboTracker();
    expect(c.good(3)).toBe(1);
    expect(c.good(5)).toBe(2);
    expect(c.good(7)).toBe(3);
  });
  it('a second good action in the same turn adds nothing', () => {
    const c = comboTracker();
    expect(c.good(3)).toBe(1);
    expect(c.good(3)).toBe(0);
    expect(c.good(5)).toBe(2);
  });
  it('a quiet turn between resets the count', () => {
    const c = comboTracker();
    c.good(3);
    c.good(5);
    expect(c.good(9)).toBe(1);
  });
  it('a new match (the turn number goes back) starts again', () => {
    const c = comboTracker();
    c.good(21);
    c.good(23);
    expect(c.good(1)).toBe(1);
  });
  it('the level is capped', () => {
    const c = comboTracker();
    let last = 0;
    for (let t = 1; t < 40; t += 2) last = c.good(t);
    expect(last).toBe(COMBO.maxLevel);
  });
});

describe('the note', () => {
  it('silent on the first good turn, then one step up each time, inside the nine notes', () => {
    expect(comboStep(0)).toBeNull();
    expect(comboStep(1)).toBeNull();
    const steps = [2, 3, 4].map((l) => comboStep(l)!);
    expect(steps[1]! - steps[0]!).toBe(1);
    expect(steps[2]! - steps[1]!).toBe(1);
    expect(Math.max(...steps)).toBeLessThanOrEqual(8);
    expect(comboStep(99)).toBe(comboStep(COMBO.maxLevel));
  });
});

describe('which steps are good', () => {
  const tile = (replaced = false) => ({ key: '0,0', strength: 3, replaced });
  it('my Bloom, my take, my cut', () => {
    expect(goodStep({ k: 'grow', style: 'bloom', player: 0, tiles: [tile(), tile()] } as never, 0)).toBe(true);
    expect(goodStep({ k: 'grow', style: 'sprout', player: 0, tiles: [tile(true)] } as never, 0)).toBe(true);
    expect(goodStep({ k: 'sever', player: 1, by: 0, keys: ['1,1'], origin: '1,1' } as never, 0)).toBe(true);
  });
  it('a plain Grow, or anything the opponent does, is not', () => {
    expect(goodStep({ k: 'grow', style: 'sprout', player: 0, tiles: [tile()] } as never, 0)).toBe(false);
    expect(goodStep({ k: 'grow', style: 'bloom', player: 1, tiles: [tile(), tile()] } as never, 0)).toBe(false);
    expect(goodStep({ k: 'sever', player: 0, by: 1, keys: ['1,1'], origin: '1,1' } as never, 0)).toBe(false);
    expect(goodStep({ k: 'draw', player: 0, from: 'deck' } as never, 0)).toBe(false);
  });
});

describe('wiring', () => {
  it('the step player asks the switch and plays the combo note', () => {
    const src = read('../src/app/step-player.ts');
    expect(src).toMatch(/juicePlusOn\(\)/);
    expect(src).toMatch(/comboTracker\(\)/);
    expect(src).toMatch(/sound\.combo\(/);
  });
  it('the sound table names it, /test only', () => {
    const row = SOUND_MOMENTS.find((m) => m.id === 'combo.step');
    expect(row?.voice).toBe('paint');
    expect(row?.where).toMatch(/test/);
  });
});
