// SETTINGS CONTROLS ARE HARDWARE (owner, 2026-12-13: "Do all 8 of the ideas", after the "Eight
// details" demo; details 1 and 2).
//
//  1. A switch is a SLIDE SWITCH: a ridged cap snaps across its slot and the lamp in the half it
//     uncovered warms up; switched off, the lamp dies away slowly. It was a phone toggle (a round
//     dot in a pill that changed colour).
//  2. A two-way selector ("Hand side: Right / Left") is ONE PLATE THAT TRAVELS and seats. The lit
//     side used to fade out here and fade in there, because the buttons were rebuilt on every tap.
//
// The look is checked on screen by web/e2e/eight-details.ts. These checks keep the rules that
// cannot drift: the parts exist, the motion uses the shared beat, reduce-motion stops the movement
// (the lamp's answer stays), and nothing here uses a filter or runs for ever.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { segPlan } from '../src/ui/seg.js';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** The body of the LAST rule whose selector list is exactly `selector`. */
const rule = (selector: string): string => {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const all = [...css.matchAll(new RegExp(`(?:^|\\})\\s*${esc}\\s*\\{([^}]*)\\}`, 'g'))];
  return all.length ? all[all.length - 1]![1]! : '';
};

describe('detail 1: a Settings switch is a slide switch with a lamp', () => {
  const face = rule(".row input[type='checkbox']");
  const lamp = rule(".row input[type='checkbox']::before");
  const lampOn = rule(".row input[type='checkbox']:checked::before");
  const cap = rule(".row input[type='checkbox']::after");
  const capOn = rule(".row input[type='checkbox']:checked::after");

  it('has a slot, a lamp and a cap', () => {
    expect(face).toMatch(/width:\s*52px/);
    expect(face).toMatch(/height:\s*28px/);
    expect(lamp).toMatch(/content:\s*''/);
    expect(cap).toMatch(/content:\s*''/);
  });

  it('the cap is a ridged block, not a round dot, and it slides', () => {
    expect(cap).not.toMatch(/border-radius:\s*50%/);
    expect(cap).toMatch(/repeating-linear-gradient/);
    expect(cap).toMatch(/transition:\s*transform var\(--ix-open\)/);
    expect(capOn).toMatch(/transform:\s*translateX\(22px\)/);
  });

  it('the lamp strikes after the cap has left it and dies away slowly', () => {
    expect(lamp).toMatch(/opacity:\s*0?\.06/);
    expect(lamp).toMatch(/transition:\s*opacity 320ms/);
    expect(lampOn).toMatch(/opacity:\s*1\b/);
    // A lamp strike is short: never longer than the game's 60ms flash limit.
    const rise = /transition:\s*opacity (\d+)ms linear (\d+)ms/.exec(lampOn);
    expect(rise).not.toBeNull();
    expect(Number(rise![1])).toBeLessThanOrEqual(60);
  });

  it('the slot no longer changes colour to say "on": the lamp and the cap say it', () => {
    expect(rule(".row input[type='checkbox']:checked")).toBe('');
  });

  it('reduce motion keeps the lamp and stops the slide', () => {
    expect(css).toMatch(/\.reduce-motion \.row input\[type='checkbox'\]::after\s*\{[^}]*transition:\s*none/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.row input\[type='checkbox'\]::after\s*\{[^}]*transition:\s*none/);
  });

  it('uses no filter and no endless animation', () => {
    for (const body of [face, lamp, lampOn, cap, capOn]) {
      expect(body).not.toMatch(/filter\s*:/);
      expect(body).not.toMatch(/animation\s*:/);
    }
  });
});

describe('detail 2: a two-way selector is one plate that travels', () => {
  it('the plate is one part of the selector, moved by the side that is lit', () => {
    const plate = rule('.seg[data-plate]::before');
    expect(plate).toMatch(/content:\s*''/);
    expect(plate).toMatch(/transform:\s*translateX\(calc\(var\(--seg-at, 0\) \* \(100% \+ 2px\)\)\)/);
    expect(plate).toMatch(/transition:\s*transform 170ms/);
    expect(plate).toMatch(/pointer-events:\s*none/);
    expect(plate).not.toMatch(/filter\s*:/);
  });

  it('the lit button no longer paints its own plate', () => {
    expect(rule('.seg[data-plate] .seg-btn.on')).toMatch(/background:\s*transparent/);
  });

  it('reduce motion seats the plate at once', () => {
    expect(css).toMatch(/\.reduce-motion \.seg\[data-plate\]::before\s*\{[^}]*transition:\s*none/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*\.seg\[data-plate\]::before\s*\{[^}]*transition:\s*none/);
  });

  it('keeps the same buttons when the choices have not changed, so the plate can travel and focus stays', () => {
    expect(segPlan(['right', 'left'], [{ value: 'right', on: false }, { value: 'left', on: true }])).toEqual({ reuse: true, plateAt: 1 });
    expect(segPlan(['right', 'left'], [{ value: 'right', on: true }, { value: 'left', on: false }])).toEqual({ reuse: true, plateAt: 0 });
  });

  it('builds the buttons the first time and whenever the choices change', () => {
    expect(segPlan([], [{ value: 'right', on: true }, { value: 'left', on: false }])).toEqual({ reuse: false, plateAt: 0 });
    expect(segPlan(['a', 'b'], [{ value: 'a', on: true }, { value: 'c', on: false }])).toEqual({ reuse: false, plateAt: 0 });
  });

  it('only a two-way selector gets the plate: three or more choices keep their own lit key', () => {
    expect(segPlan(['full', 'subtle', 'off'], [{ value: 'full', on: false }, { value: 'subtle', on: true }, { value: 'off', on: false }])).toEqual({ reuse: true, plateAt: null });
  });
});
