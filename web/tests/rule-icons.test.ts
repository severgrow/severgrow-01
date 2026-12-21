// The Rules list wears the game's own drawings, not characters from the reader's fonts.
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../src/lessons/lessons.js';
import { ruleIcon } from '../src/ui/rule-icons.js';

describe('rule icons', () => {
  it('every lesson has a drawing of its own', () => {
    const drawn = LESSONS.map((l) => ruleIcon(l.level));
    expect(drawn.every((d) => d?.startsWith('<svg'))).toBe(true);
    expect(new Set(drawn).size).toBe(LESSONS.length);
  });
  it('they are one family: the 24 grid, line-drawn in the text colour, silent to a screen reader', () => {
    for (const { level } of LESSONS) {
      const svg = ruleIcon(level)!;
      expect(svg, String(level)).toMatch(/viewBox="0 0 24 24"/);
      expect(svg, String(level)).toContain('stroke="currentColor"');
      expect(svg, String(level)).toContain('aria-hidden="true"');
      expect(svg, String(level)).not.toMatch(/#[0-9a-f]{3,6}|NaN|undefined/i);
    }
  });
  it('stays inside its square', () => {
    for (const { level } of LESSONS) {
      for (const [, x, y] of ruleIcon(level)!.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) {
        for (const v of [Number(x), Number(y)]) { expect(v).toBeGreaterThanOrEqual(0.5); expect(v).toBeLessThanOrEqual(23.5); }
      }
    }
  });
  it('a level with no lesson has none, so the caller keeps its own mark', () => expect(ruleIcon(11)).toBeNull());
});
