// THE SCORE BAR IS RE-FITTED ONLY WHEN ITS WIDTH CAN CHANGE (performance pass, 2026-12-05). Fitting
// the names ("You" / "Opponent") forces a layout read of the bar. It ran again whenever any class on
// <html> changed, and three of them flip on everyday taps: the move-in-progress flag, the idle nudge
// and the tired-guide flag. Measured at 4x CPU, that re-fit cost 20-47 ms of forced layout per tap.
// Those three only start or stop animations and fade the guide; they never change the bar's width,
// so the fit ignores them. Every other class (layout, text size, slim bar, ...) still re-fits.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MOTION_ONLY_FLAGS, scoreFitKey } from '../src/logic/score-fit-key';

describe('the score bar fit key', () => {
  it('changes with either score', () => {
    expect(scoreFitKey([3, 4], 'futa04-information')).not.toBe(scoreFitKey([13, 4], 'futa04-information'));
    expect(scoreFitKey([3, 4], 'futa04-information')).not.toBe(scoreFitKey([3, 14], 'futa04-information'));
  });

  it('changes with any class that can resize the bar', () => {
    const base = scoreFitKey([3, 4], 'futa04-information');
    expect(scoreFitKey([3, 4], 'futa04-information slim-hud')).not.toBe(base);
    expect(scoreFitKey([3, 4], 'futa04-information hud-rail-busy')).not.toBe(base);
    expect(scoreFitKey([3, 4], 'futa04-information large-text')).not.toBe(base);
  });

  it('ignores the flags that only switch animations', () => {
    const base = scoreFitKey([3, 4], 'futa04-information slim-hud');
    for (const flag of MOTION_ONLY_FLAGS) {
      expect(scoreFitKey([3, 4], `futa04-information ${flag} slim-hud`)).toBe(base);
      expect(scoreFitKey([3, 4], `${flag} futa04-information slim-hud`)).toBe(base);
    }
    expect(scoreFitKey([3, 4], `futa04-information ${MOTION_ONLY_FLAGS.join(' ')} slim-hud`)).toBe(base);
  });

  it('does not ignore a class that merely starts with one of those names', () => {
    expect(scoreFitKey([3, 4], 'idle-urgency-big')).not.toBe(scoreFitKey([3, 4], ''));
  });

  it('is the key the score bar uses', () => {
    const src = readFileSync(new URL('../src/app/lessons.ts', import.meta.url), 'utf8');
    expect(src).toContain('const scoreKey = scoreFitKey(app.shownScores, document.documentElement.className);');
  });
});

describe('the ignored flags really only switch animations', () => {
  // Each stylesheet rule that reads one of the ignored flags may only set animation, opacity or
  // pointer-events: nothing that can move or resize the score bar. A new rule that does must take
  // its flag off MOTION_ONLY_FLAGS.
  const root = new URL('../src/', import.meta.url).pathname;
  const cssFiles = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? cssFiles(path) : name.endsWith('.css') ? [path] : [];
    });
  const rules = cssFiles(root).flatMap((file) => {
    const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const out: { file: string; selector: string; body: string }[] = [];
    const rule = /([^{}]+)\{([^{}]*)\}/g;
    for (let m = rule.exec(text); m; m = rule.exec(text)) out.push({ file: file.slice(root.length), selector: m[1]!.trim(), body: m[2]! });
    return out;
  });

  it('the stylesheets were read', () => {
    expect(rules.length).toBeGreaterThan(1000);
  });

  for (const flag of MOTION_ONLY_FLAGS) {
    it(`.${flag}`, () => {
      const reading = rules.filter((r) => new RegExp(`\\.${flag}(?![\\w-])`).test(r.selector));
      expect(reading.length).toBeGreaterThan(0);
      const props = reading.flatMap((r) => r.body.split(';').map((d) => d.split(':')[0]!.trim()).filter(Boolean).map((p) => `${r.file}: ${p}`));
      const allowed = /: (animation(-[a-z-]+)?|opacity|pointer-events)$/;
      expect(props.filter((p) => !allowed.test(p))).toEqual([]);
    });
  }
});
