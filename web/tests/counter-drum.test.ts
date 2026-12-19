// ONE COUNTER FOR THE WHOLE GAME (owner, 2026-12-13: "Do all 8 of the ideas", detail 7 of the
// "Eight details"). The pile counter in a match is a rolling mechanical drum, but the Seeds balance
// just swapped its text. Now a number that changes rolls on the same drum, with the carry wheel a
// beat late. This is the arithmetic of that roll, as plain data (web/e2e/eight-details.ts checks it
// on screen; web/tests/pile-meter.test.ts still pins the pile counter itself).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRUM, drumPlan } from '../src/ui/counter-drum.js';

describe('the shared counter drum', () => {
  it('uses the pile counter\'s own beat', () => {
    expect(DRUM).toEqual({ ms: 620, carryMs: 720, carryDelay: 95, ease: 'cubic-bezier(.23,.55,.35,1)' });
    const pile = readFileSync(new URL('../src/player/pile-meter.ts', import.meta.url), 'utf8');
    expect(pile).toMatch(/DRUM\.carryDelay/);
    expect(pile).toMatch(/DRUM\.carryMs/);
    expect(pile).toMatch(/DRUM\.ms/);
    expect(pile).toMatch(/DRUM\.ease/);
  });

  // THE NUMBER STAYS ON ITS WORD'S LINE (owner screenshot, 2026-12-19: on an iPhone the Planet's
  // "9678" rode a whole line above "SEEDS"). WebKit took the drum's baseline from the zero-height
  // screen-reader copy, its first child, so the digits were lifted by a line. That copy is now out of
  // the row entirely (absolutely placed, clipped), so only the digit windows can set the baseline.
  // web/e2e/eight-details.ts (and -ios) checks the row on screen in both engines.
  it('the spoken copy of the number takes no part in the row, so it can never set its baseline', () => {
    const source = readFileSync(new URL('../src/ui/counter-drum.ts', import.meta.url), 'utf8');
    const rule = (name: string) => source.match(new RegExp(`\\.${name} \\{([^}]*)\\}`))?.[1] ?? '';
    expect(rule('count-drum-sr')).toMatch(/position:absolute/);
    expect(rule('count-drum-sr')).toMatch(/clip-path:inset\(50%\)/);
    expect(rule('count-drum-sr')).not.toMatch(/inline-block/);
    expect(rule('count-drum')).toMatch(/position:relative/);
  });

  it('turns only the wheels whose digit changed', () => {
    const plan = drumPlan(120, 125);
    expect(plan.faces).toEqual(['1', '2', '5']);
    expect(plan.turns).toEqual([{ index: 2, from: '0', to: '5', delay: 0, duration: 620 }]);
    expect(plan.decreasing).toBe(false);
  });

  it('the carry wheel follows a beat late, and each further wheel another beat', () => {
    const plan = drumPlan(120, 135); // +15 Seeds: units, then tens
    expect(plan.turns).toEqual([
      { index: 2, from: '0', to: '5', delay: 0, duration: 620 },
      { index: 1, from: '2', to: '3', delay: 95, duration: 720 },
    ]);
    expect(drumPlan(199, 200).turns.map((t) => [t.index, t.delay])).toEqual([[2, 0], [1, 95], [0, 190]]);
  });

  it('a wheel that appears rolls in from a blank face', () => {
    const plan = drumPlan(95, 110);
    expect(plan.faces).toEqual(['1', '1', '0']);
    expect(plan.turns.find((t) => t.index === 0)).toMatchObject({ from: '', to: '1' });
  });

  it('spending rolls the other way', () => {
    const plan = drumPlan(135, 92);
    expect(plan.decreasing).toBe(true);
    expect(plan.faces).toEqual(['9', '2']); // the hundreds wheel is simply gone
    expect(plan.turns.map((t) => t.index)).toEqual([1, 0]);
    expect(drumPlan(135, 95).turns.map((t) => t.index)).toEqual([0]); // the 5 never moved
  });

  it('nothing turns when the number has not changed, and negatives or fractions are never drawn', () => {
    expect(drumPlan(120, 120).turns).toEqual([]);
    expect(drumPlan(0, -4).faces).toEqual(['0']);
    expect(drumPlan(0, 12.9).faces).toEqual(['1', '2']);
  });

  it('never rolls for longer than a second, however many wheels turn', () => {
    const plan = drumPlan(0, 99999);
    const longest = Math.max(...plan.turns.map((t) => t.delay + t.duration));
    expect(longest).toBeLessThanOrEqual(1100);
    expect(plan.turns.every((t) => t.delay <= DRUM.carryDelay * 4)).toBe(true);
  });

  it('is finite: no timers, no layout reads, no filter', () => {
    const source = readFileSync(new URL('../src/ui/counter-drum.ts', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(source).not.toMatch(/setInterval|setTimeout|requestAnimationFrame/);
    expect(source).not.toMatch(/getBoundingClientRect|offsetWidth|offsetHeight|getComputedStyle/);
    expect(source).not.toMatch(/filter:|iterations/);
  });
});
