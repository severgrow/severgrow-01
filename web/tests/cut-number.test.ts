import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CUT_NUMBER_CSS, CUT_NUMBER_PX } from '../src/ui/cut-number.js';

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), 'utf8');

// OWNER CHANGED THE RULE (2026-12-03): "the number -2, -10 when big cuts ... should never have
// underscore, be smaller". Option B from the options sheet. (Before: 21 px, 27 px for a Big/Huge cut,
// and a hairline rule drawn under the big one.)
describe('the number over a cut', () => {
  it('is the game numerals, smaller than before', () => {
    expect(CUT_NUMBER_CSS).toContain("'Futasaku Numerals'");
    expect(CUT_NUMBER_PX.minor).toBeLessThanOrEqual(16);
    expect(CUT_NUMBER_PX.major).toBeLessThanOrEqual(19);
    expect(CUT_NUMBER_PX.major).toBeGreaterThan(CUT_NUMBER_PX.minor);
  });

  it('never draws a line under itself', () => {
    expect(CUT_NUMBER_CSS).not.toMatch(/::after|::before|underline|border-bottom/);
    const effects = read('../src/ui/effects.ts');
    expect(effects).not.toMatch(/ruled/);
    expect(effects).not.toMatch(/const CUT_NUMBER_CSS/);
  });

  it('is the same size in /content clips as in the game', () => {
    const painter = read('../src/studio/render.ts');
    expect(painter).toContain('CUT_NUMBER_PX');
    expect(painter).not.toMatch(/c\.major \? 27 : 21/);
  });
});
