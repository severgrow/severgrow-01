// The PACT power as A CARD (owner, 2026-12-23): "i like that the pacts/powers look more like cards - lean
// into it and make the texture very close to cards. do same frames as well". This replaces the matte
// plate of 2026-12-18, whose tests asked for no frame. What stays from it: one small lamp from above,
// matt, nothing moving at rest, and no extra contour when chosen.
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

describe('a PACT power is a card', () => {
  it('has the real card for its paper and its frame, cut in nine so the frame keeps its size', () => {
    const paper = decl('.ps-card::before');
    expect(prop(paper, 'border-image')).toMatch(/cards\/back-frame\.webp'\) 34 fill \/ var\(--pp-frame\)/);
    expect(prop(decl(CARD), 'border')).toBe('0'); // the frame is the card's own print, never a second line
    expect(prop(decl(CARD), 'background')).toBe('var(--pact-face-1)');
  });

  it('is named in the face of the card numbers', () => {
    expect(rules.some((r) => r.selectors.includes('.ps-name') && /var\(--font-display/.test(r.body))).toBe(true);
  });

  it('is as thick as the cards in the hand, and casts one short shadow straight down', () => {
    const all = layers(prop(decl(CARD), 'box-shadow')!);
    for (const layer of all) expect(parseFloat(layer), layer).toBe(0);
    const edges = all.filter((l) => l.includes('#'));
    expect(edges.length).toBe(3);
    const hand = strip(readFileSync(new URL('../src/card-objects/card-objects.css', import.meta.url), 'utf8'));
    for (const e of edges) expect(hand, e).toContain(e);
  });

  it('lies under one slight lamp; chosen, it is picked up nearer to it and gets no frame ("never do the contour frame when selected")', () => {
    const rest = alpha(prop(decl(CARD), '--pp-pool')!);
    expect(rest).toBeLessThanOrEqual(0.12);
    const on = decl(".ps-card[aria-checked='true']");
    expect(alpha(prop(on, '--pp-pool')!)).toBeGreaterThan(rest);
    expect(prop(on, 'transform')).toBe('translateY(-3px)');
    expect(on).not.toMatch(/box-shadow|border|outline/);
  });

  it('is handled a little, each in its own place, never over the words or the rim', () => {
    const wear = decl('.ps-card::after');
    expect(prop(wear, 'background')).toContain('plate-wear.webp');
    expect(prop(wear, 'inset')).toContain('--pp-frame');
    expect(prop(wear, 'pointer-events')).toBe('none');
    const words = rules.find((r) => r.selectors.some((x) => x.includes('.ps-name, .ps-does')) && prop(r.body, 'z-index'))!;
    expect(Number(prop(words.body, 'z-index'))).toBeGreaterThan(Number(prop(wear, 'z-index')));
    const spots = ['bridge', 'wall', 'steal', 'hold', 'fresh'].map((id) => prop(decl(`.ps-card[data-pact='${id}']`), '--pp-wear'));
    expect(new Set(spots).size).toBe(5);
    expect(readFileSync(new URL('../src/assets/pact/plate-wear.webp', import.meta.url)).length).toBeLessThan(10 * 1024);
  });

  it('a right guess snaps it in two along one line: both halves share the cut', () => {
    const points = (side: string) => prop(decl(`.ps-lone[data-half='${side}']`), 'clip-path')!.match(/[\d.]+%? [\d.]+%?/g)!;
    const [l, r] = [points('l'), points('r')];
    expect(l.filter((x) => r.includes(x)).length).toBe(7);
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
