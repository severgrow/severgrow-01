// The PACT plate (owner, 2026-12-18): "The silver buttons of pacts the hearth hardwood humble - I like
// the design. But put more time into it, make it quietly special. Like light and glow or shadows but
// matt and flattish or so. Memorable simplicity."
//
// So a plate is a MATTE SLAB UNDER ONE SMALL LAMP (the game's own lamp, docs/VISUAL-CONVENTIONS.md,
// "Shadow and light"): no brushed grain and no bevel; the light pools at the top centre and the top
// edge catches it, fading out to the corners; the plate casts a short shadow straight down. Since the
// fresher PACT (owner, 2026-12-23) the plate also carries its pact's picture; the slab is the same.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(readFileSync(new URL('../src/pact-mode/pact-mode.css', import.meta.url), 'utf8'));
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  selectors: m[1]!.split(/,(?![^(]*\))/).map((s) => s.trim().replace(/\s+/g, ' ')),
  body: m[2]!,
}));
/** The declarations of every rule that names this exact selector, joined. */
const decl = (selector: string): string => rules.filter((r) => r.selectors.includes(selector)).map((r) => r.body).join('\n');
const prop = (body: string, name: string): string | null => {
  const m = new RegExp(`(?:^|[;\\s])${name.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+);`).exec(body);
  return m ? m[1]!.trim() : null;
};
/** Split a list of layers on its top-level commas (a layer can hold rgba() inside a gradient). */
const layers = (value: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of value) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  return [...out, cur.trim()];
};
const alpha = (value: string): number => Number(/rgba\(\s*[\d\s,]+,\s*([\d.]+)\s*\)/.exec(value)?.[1] ?? NaN);

const CARD = '.ps-card';

describe('the PACT plate: a matte slab under one small lamp', () => {
  it('is matte and flat: no brushed grain, no bevel, one still face', () => {
    const body = decl(CARD);
    expect(body).not.toMatch(/repeating-linear-gradient/);
    const bg = prop(body, 'background')!;
    // the edge that catches the lamp, the lamp's pool from above, the slab itself
    expect(layers(bg)).toHaveLength(3);
    expect(bg).toMatch(/radial-gradient\([^,]*at 50% -\d+%/);
    expect(bg).toMatch(/var\(--pp-catch\)[^)]*\) top \/ 100% 1px no-repeat/);
    expect(prop(body, 'border')).toBe('0');
  });

  it('keeps the light slight: the edge catches at most 12% of the off-white, the pool at most 9%', () => {
    const plate = decl(CARD);
    expect(prop(plate, '--pp-catch')).toMatch(/^rgba\(242, 237, 228, /);
    expect(alpha(prop(plate, '--pp-catch')!)).toBeLessThanOrEqual(0.12);
    expect(prop(plate, '--pp-pool')).toMatch(/^rgba\(242, 237, 228, /);
    expect(alpha(prop(plate, '--pp-pool')!)).toBeLessThanOrEqual(0.09);
  });

  it('casts its shadow straight down and tight; its only inner line is the shade on its bottom lip', () => {
    for (const layer of layers(prop(decl(CARD), 'box-shadow')!)) {
      const nums = layer.replace(/rgba\([^)]*\)/, '').replace('inset', '').trim().split(/\s+/).map(parseFloat);
      expect(nums[0], layer).toBe(0);
      if (layer.startsWith('inset')) expect(nums[1], layer).toBeLessThan(0);
      else expect(nums[1], layer).toBeGreaterThan(0);
      expect(nums[2] ?? 0, layer).toBeLessThanOrEqual(12);
    }
  });

  it('chosen: the lamp comes down to it, no frame ("never do the contour frame when selected")', () => {
    const on = decl(".ps-card[aria-checked='true']");
    expect(alpha(prop(on, '--pp-pool')!)).toBeGreaterThan(0.09);
    expect(on).not.toMatch(/box-shadow|border|outline/);
  });

  it('raised is an inlay, not a frame, and never colour alone: the pay line changes with it', () => {
    const gold = decl(".ps-card[data-mine='gold']");
    expect(prop(gold, '--pp-catch')).toMatch(/^rgba\(217, 180, 94, /);
    expect(gold).not.toMatch(/box-shadow|border|outline/);
  });

  it('the lamp is out on a broken, failed or burned plate', () => {
    for (const st of ['broken', 'failed', 'burned']) {
      const r = rules.find((x) => /^\.ps-lone:is\(/.test(x.selectors[0]!) && x.selectors[0]!.includes(`[data-status='${st}']`) && prop(x.body, '--pp-pool'));
      expect(r && prop(r.body, '--pp-pool'), st).toBe('transparent');
    }
  });

  it('nothing moves at rest: a hover only brightens the lamp, a press sinks the plate 1px', () => {
    const plateRules = rules.filter((r) => r.selectors.some((x) => /\.ps-(card|lone)\b/.test(x)));
    for (const r of plateRules) expect(r.body, r.selectors.join(', ')).not.toMatch(/\banimation\s*:/);
    const hover = plateRules.filter((r) => r.selectors.some((x) => x.includes(':hover')));
    expect(hover.length).toBeGreaterThan(0);
    for (const r of hover) expect(r.body.split(';').map((d) => d.split(':')[0]!.trim()).filter(Boolean)).toEqual(['--pp-pool']);
    expect(prop(decl('button.ps-card:active'), 'transform')).toBe('translateY(1px)');
  });
});
