// JUICE PASS 13: THE LEAD CHANGE LANDS ON THE NUMBER (owner, 2026-12-15; docs/look/JUICE-PLUS.md). Taking
// the lead raised the display and chimed, but the score that took it just counted up like any other.
// On /test, the number that takes the lead pops once as its count lands: yours when you take it,
// theirs when they do. Like the chime, the first point of a match (1-0) is not a lead "taken from"
// anyone and does not pop. Reduce motion keeps the numbers still.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LEAD_POP, leadPopFrames, leadPopTarget } from '../src/juice-plus/lead-pop.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

describe('which number pops', () => {
  it('yours when you take the lead from them, theirs when they take it from you', () => {
    expect(leadPopTarget('taken', [3, 4])).toBe('score-you');
    expect(leadPopTarget('lost', [5, 4])).toBe('score-bot');
  });
  it('the first point of a match takes the lead from nobody: no pop', () => {
    expect(leadPopTarget('taken', [0, 0])).toBeNull();
    expect(leadPopTarget('lost', [0, 0])).toBeNull();
  });
  it('no lead change, no pop', () => {
    expect(leadPopTarget(null, [3, 4])).toBeNull();
  });
});

describe('the pop', () => {
  it('one swell and back, small and short', () => {
    const f = leadPopFrames();
    expect(f[0]!.transform).toBe('scale(1)');
    expect(f.at(-1)!.transform).toBe('scale(1)');
    expect(LEAD_POP.scale).toBeGreaterThan(1.05);
    expect(LEAD_POP.scale).toBeLessThanOrEqual(1.3);
    expect(LEAD_POP.ms).toBeLessThanOrEqual(320);
  });
});

describe('wiring', () => {
  it('the score count asks the switch and Reduce motion, and pops as the count lands', () => {
    const src = read('../src/app/step-player.ts');
    expect(src).toMatch(/leadPopTarget\(/);
    expect(src).toMatch(/juicePlusOn\(\) && motion\(\) !== 0 && !app\.settings\.reduceMotion/);
  });
});
