// The PACT plate (owner, 2026-12-18): "The silver buttons of pacts the hearth hardwood humble - I like
// the design. But put more time into it, make it quietly special. Like light and glow or shadows but
// matt and flattish or so. Memorable simplicity."
//
// So a plate is a MATTE SLAB UNDER ONE SMALL LAMP (the game's own lamp, docs/VISUAL-CONVENTIONS.md,
// "Shadow and light"): no brushed grain and no bevel; the light pools at the top centre and the top
// edge catches it, fading out to the corners; the plate casts a short shadow straight down. Its
// engraving is itself a light (the kit's lamp): lit while the pact is live, out when the plate is
// face down to you, broken, failed or burned. A punched plate lets the lamp through its hole.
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

const BODY = '.pact-plate .pp-body';

describe('the PACT plate: a matte slab under one small lamp', () => {
  it('is matte and flat: no brushed grain, no bevel, one still face', () => {
    const body = decl(BODY);
    expect(body).not.toMatch(/repeating-linear-gradient/);
    expect(css).not.toMatch(/--pact-metal-/);
    // the face: the lamp's pool from above, the edge it catches, the slab itself
    const bg = prop(body, 'background')!;
    expect(layers(bg)).toHaveLength(3);
    expect(bg).toMatch(/radial-gradient\([^,]*at 50% -\d+%/);
    expect(bg).toMatch(/var\(--pp-catch\)[^)]*\) top \/ 100% 1px no-repeat/);
  });

  it('keeps the light slight: the edge catches at most 12% of the off-white, the pool at most 9%', () => {
    const plate = decl('.pact-plate');
    expect(prop(plate, '--pp-catch')).toMatch(/^rgba\(242, 237, 228, /);
    expect(alpha(prop(plate, '--pp-catch')!)).toBeLessThanOrEqual(0.12);
    expect(prop(plate, '--pp-pool')).toMatch(/^rgba\(242, 237, 228, /);
    expect(alpha(prop(plate, '--pp-pool')!)).toBeLessThanOrEqual(0.09);
  });

  it('casts its shadow straight down and tight; its only inner line is the shade on its bottom lip', () => {
    for (const layer of layers(prop(decl(BODY), 'box-shadow')!)) {
      const nums = layer.replace(/rgba\([^)]*\)/, '').replace('inset', '').trim().split(/\s+/).map(parseFloat);
      expect(nums[0], layer).toBe(0);
      if (layer.startsWith('inset')) expect(nums[1], layer).toBeLessThan(0);
      else expect(nums[1], layer).toBeGreaterThan(0);
      expect(nums[2] ?? 0, layer).toBeLessThanOrEqual(12);
    }
  });

  it('the engraving is a lamp: the leaf and the name glow softly in their own colour', () => {
    expect(prop(decl('.pact-plate .pp-name'), 'text-shadow')).toMatch(/^var\(--lk-lamp, /);
    expect(prop(decl('.pact-plate .pact-leaf'), 'filter')).toMatch(/drop-shadow\(0 0 [\d.]+px color-mix\(in srgb, currentColor/);
  });

  it('the lamp is out on a plate face down to you, and on a broken, failed or burned one', () => {
    const out = ["[data-face='sealed']", "[data-status='broken']", "[data-status='failed']", "[data-status='burned']"];
    const name = rules.find((r) => r.selectors.some((s) => s.endsWith('.pp-name') && out.every((o) => s.includes(o))));
    const leaf = rules.find((r) => r.selectors.some((s) => s.endsWith('.pact-leaf') && out.every((o) => s.includes(o))));
    expect(name && prop(name.body, 'text-shadow')).toBe('none');
    expect(leaf && prop(leaf.body, 'filter')).toBe('none');
  });

  it('screws are matte wells, not polished heads', () => {
    const screw = decl('.pact-plate .pp-screw');
    expect(prop(screw, 'background')).not.toMatch(/gradient/);
    expect(prop(screw, 'box-shadow')).toMatch(/^inset /);
  });

  it('a punched or kept plate lets the lamp through its hole', () => {
    const hole = decl(".pact-plate[data-status='punched'] .pp-hole");
    expect(hole).toBe(decl(".pact-plate[data-status='kept'] .pp-hole"));
    expect(prop(hole, 'background')).toMatch(/radial-gradient\(circle, #[0-9a-f]{6} 0 \d+%, currentColor/);
    expect(prop(hole, 'box-shadow')).toMatch(/0 0 \d+px[^,]*color-mix\(in srgb, currentColor/);
  });

  it('gold is an inlay, not a frame: a gold catch on the top edge, a faint rim, the ring round the mark', () => {
    const gold = decl(".pact-plate[data-gold='1']");
    expect(prop(gold, '--pp-catch')).toMatch(/^rgba\(217, 180, 94, /);
    const rim = layers(prop(decl(".pact-plate[data-gold='1'] .pp-body"), 'box-shadow')!)[0]!;
    expect(rim).toMatch(/^inset 0 0 0 1px rgba\(217, 180, 94, /);
    expect(alpha(rim)).toBeLessThanOrEqual(0.2);
    // the ring keeps gold from resting on colour alone
    expect(prop(decl(".pact-plate[data-gold='1'] .pp-mark::after"), 'box-shadow')).toBe('inset 0 0 0 1px currentColor');
  });

  it('a burned plate goes dark without a filter, so its red line burns clean', () => {
    expect(prop(decl(".pact-plate[data-status='burned'] .pp-body"), 'filter')).toBeNull();
    expect(prop(decl(".pact-plate[data-status='burned'] .pp-burn"), 'filter')).toBeNull();
    expect(prop(decl(".pact-plate[data-status='burned'] .pp-burn"), 'box-shadow')).toMatch(/var\(--pact-burn\)/);
  });

  it('nothing moves at rest: a hover only brightens the lamp, a press sinks the plate 1px', () => {
    const plateRules = rules.filter((r) => r.selectors.some((s) => /\.pact-plate\b/.test(s)));
    for (const r of plateRules) expect(r.body, r.selectors.join(', ')).not.toMatch(/\banimation\s*:/);
    const hover = plateRules.filter((r) => r.selectors.some((s) => s.includes(':hover')));
    expect(hover.length).toBeGreaterThan(0);
    for (const r of hover) expect(r.body.split(';').map((d) => d.split(':')[0]!.trim()).filter(Boolean)).toEqual(['--pp-pool']);
    expect(prop(decl('button.pact-plate:active .pp-body'), 'transform')).toBe('translateY(1px)');
  });
});
