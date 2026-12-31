// THE SHADOW AND LIGHT PASS (owner, 2026-12-13: "slight shadow to quite a lot things, slight light on
// some elements to make it feel more hardware like ... Smart cheap").
//
// One small kit (web/src/ui/light-kit.css) says how a part sits on the game's dark hardware:
// raised, pressed in, recessed, printed, or lit. This test keeps the kit honest:
//   - ONE lamp: the light always comes from above (light on a top edge, shade on a bottom edge);
//   - only the lamp's warm off-white (logic/room.ts) and plain shade, never a new colour;
//   - cheap: still pictures only. No filter, no blur layer, no animation or transition, no `:has()`,
//     and no wide soft shadows;
//   - a window never gets an edge from it (docs/VISUAL-CONVENTIONS.md, "No frame contour").
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LAMP_RGB } from '../src/logic/room.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const kit = read('../src/ui/light-kit.css');
const polish = read('../src/polish-075.css');
/** The kit without its comments: what the browser reads. */
const code = kit.replace(/\/\*[\s\S]*?\*\//g, '');
const token = (name: string): string => {
  const found = new RegExp(`${name}:\\s*([^;]+);`).exec(code);
  expect(found, `${name} is defined`).not.toBeNull();
  return found![1]!.replace(/\s+/g, ' ').trim();
};
/** Shadow layers of a token, split on the commas that are not inside brackets. */
const layers = (value: string): string[] => value.split(/,(?![^(]*\))/).map((l) => l.trim());
type Layer = { inset: boolean; x: number; y: number; blur: number; spread: number; light: boolean; alpha: number };
const COLOUR = /rgba\((var\(--lk-light\)|0, 0, 0), ([\d.]+)\)/;
const parse = (layer: string): Layer => {
  const colour = COLOUR.exec(layer);
  expect(colour, `a kit colour in "${layer}"`).not.toBeNull();
  const nums = layer.replace(colour![0], '').replace('inset', '').trim().split(/\s+/).map((n) => parseFloat(n));
  return { inset: /\binset\b/.test(layer), x: nums[0] ?? 0, y: nums[1] ?? 0, blur: nums[2] ?? 0, spread: nums[3] ?? 0, light: colour![1] !== '0, 0, 0', alpha: parseFloat(colour![2]!) };
};
const RAISED = ['--lk-raise-1', '--lk-raise-2'];
const BOX = [...RAISED, '--lk-pressed', '--lk-well'];
const TEXT = ['--lk-ink', '--lk-ink-title'];

describe('the light kit: one lamp, above', () => {
  it('its light is the room\'s one warm lamp (owner, 2026-12-31; it was the plain off-white) and its shade is plain black', () => {
    expect(token('--lk-light')).toBe(LAMP_RGB);
    for (const name of [...BOX, ...TEXT]) {
      for (const layer of layers(token(name))) {
        expect(layer, `${name}: ${layer}`).toMatch(/rgba\((var\(--lk-light\)|0, 0, 0), [\d.]+\)/);
      }
    }
  });
  it('a raised part is lit on its top edge, shaded on its bottom edge, and casts downwards', () => {
    for (const name of RAISED) {
      const all = layers(token(name)).map(parse);
      const top = all.find((l) => l.inset && l.light)!;
      expect(top, `${name} has a top light`).toBeDefined();
      expect([top.x, top.y, top.blur]).toEqual([0, 1, 0]);
      const lip = all.find((l) => l.inset && !l.light)!;
      expect(lip.y, `${name}: the shaded lip is the bottom edge`).toBeLessThan(0);
      const cast = all.filter((l) => !l.inset);
      expect(cast.length).toBeGreaterThan(0);
      for (const l of cast) { expect(l.light).toBe(false); expect(l.x).toBe(0); expect(l.y).toBeGreaterThan(0); }
    }
    // A full key is a small part that stands further off: one more, longer cast. Its body is the
    // sheen gradient, never a blurred inner shadow (a gradient costs no blur).
    const small = layers(token('--lk-raise-1')).map(parse), key = layers(token('--lk-raise-2')).map(parse);
    expect(small.length).toBe(3);
    expect(key.length).toBe(small.length + 1);
    expect(key.filter((l) => !l.inset).length, 'a full key casts twice').toBe(2);
    for (const l of [...small, ...key]) if (l.inset) expect(l.blur, 'an edge line is crisp: no blurred inner shadow on a raised part').toBe(0);
  });
  it('a recessed part is the reverse: shade under its top edge, a catch of light on its lower lip', () => {
    const all = layers(token('--lk-well')).map(parse);
    const shade = all.find((l) => l.inset && !l.light)!;
    expect(shade.y).toBeGreaterThan(0);
    const lit = all.filter((l) => l.light);
    expect(lit.length).toBeGreaterThan(0);
    for (const l of lit) expect(l.inset ? l.y < 0 : l.y > 0, 'the light sits on the lower lip').toBe(true);
    const pressed = layers(token('--lk-pressed')).map(parse);
    expect(pressed.every((l) => l.inset && !l.light), 'a pressed key is only shade, inside').toBe(true);
  });
  it('printed type carries a shade below it, never a light above', () => {
    for (const name of TEXT) {
      for (const l of layers(token(name)).map(parse)) { expect(l.light).toBe(false); expect(l.x).toBe(0); expect(l.y).toBeGreaterThan(0); }
    }
  });
  it('the light is slight: an edge catches at most 12% of it', () => {
    for (const name of BOX) for (const l of layers(token(name)).map(parse)) if (l.light) expect(l.alpha, name).toBeLessThanOrEqual(0.12);
  });
});

describe('the light kit is cheap', () => {
  it('is a still picture: no filter, no blur layer, no animation, no transition', () => {
    for (const banned of [/(^|[\s;{])filter\s*:/, /backdrop-filter/, /animation/, /transition/, /@keyframes/, /will-change/]) {
      expect(code, String(banned)).not.toMatch(banned);
    }
  });
  it('has no page-wide :has() rule and adds no element, picture or pseudo-element', () => {
    expect(code).not.toMatch(/:has\(/);
    expect(code).not.toMatch(/url\(/);
    expect(code).not.toMatch(/content\s*:/);
  });
  it('keeps every shadow tight: nothing softer than 12px', () => {
    for (const name of [...BOX, ...TEXT]) for (const l of layers(token(name)).map(parse)) expect(l.blur, `${name}`).toBeLessThanOrEqual(12);
    for (const m of code.matchAll(/(?:box|text)-shadow:\s*([^;]+);/g)) {
      for (const px of m[1]!.matchAll(/(\d+(?:\.\d+)?)px/g)) expect(parseFloat(px[1]!), m[1]).toBeLessThanOrEqual(12);
    }
  });
  it('only sets shadow, text shadow and the key sheen: it never moves or resizes a thing', () => {
    const props = new Set([...code.matchAll(/[{;]\s*([a-z-]+)\s*:/g)].map((m) => m[1]!).filter((p) => !p.startsWith('-')));
    expect([...props].sort()).toEqual(['box-shadow', 'text-shadow']);
  });
});

describe('where the kit is used', () => {
  it('every matte key in the game wears the raised key, through the one existing token', () => {
    expect(polish).toMatch(/^@import "\.\/ui\/light-kit\.css";/m);
    expect(polish).toMatch(/--matte-key-shadow:\s*var\(--lk-raise-2\);/);
    expect(polish).toMatch(/--matte-key:\s*var\(--lk-sheen\) var\(--dark-glass\);/);
    // The pressed key and the suggested key keep their own, existing rules.
    expect(polish).toContain('box-shadow: var(--lk-pressed) !important;');
    expect(polish).toContain('box-shadow: var(--matte-key-shadow), 0 0 15px');
  });
  it('the sheen is the key\'s body: a still gradient, light spilling down from the top, shade gathering at the bottom', () => {
    const sheen = token('--lk-sheen');
    expect(sheen).toMatch(/^linear-gradient\(180deg, .*\)$/);
    const stops = sheen.replace(/^linear-gradient\(180deg, /, '').replace(/\)$/, '').split(/,(?![^(]*\))/).map((x) => x.trim());
    const lights = stops.filter((x) => x.includes('--lk-light')).map((x) => parseFloat(/--lk-light\), ([\d.]+)/.exec(x)![1]!));
    const shades = stops.filter((x) => x.startsWith('rgba(0, 0, 0')).map((x) => parseFloat(/0, 0, 0, ([\d.]+)/.exec(x)![1]!));
    expect(stops[0], 'it starts lit').toContain('--lk-light');
    expect(stops[stops.length - 1], 'it ends in shade').toMatch(/^rgba\(0, 0, 0/);
    expect(stops.some((x) => x.startsWith('transparent')), 'the middle of the key is its own colour').toBe(true);
    expect(lights[0]).toBeLessThanOrEqual(0.09);
    expect([...lights].sort((a, b) => b - a), 'the light only falls off downwards').toEqual(lights);
    expect([...shades].sort((a, b) => a - b), 'the shade only deepens downwards').toEqual(shades);
  });
  it('text fields are recessed, small flat keys are raised, key words and titles are printed', () => {
    const rule = (uses: string) => [...code.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[2]!.includes(uses)).map((m) => m[1]!.replace(/\s+/g, ' ').trim()).join(' | ');
    const well = rule('var(--lk-well)');
    for (const field of ['.online-field input', '.acct-input', '.acct-email-form input', '.match-chat input', '.world-chat-input', '.fb-glass textarea']) expect(well, field).toContain(field);
    const raised = rule('var(--lk-raise-1)');
    for (const part of ['.online-matches-toggle', '.online-code', '#keep-progress button']) expect(raised, part).toContain(part);
    expect(rule('var(--lk-ink)')).toContain('.btn:not(.link)');
    const titles = rule('var(--lk-ink-title)');
    for (const title of ['.sheet-head h2', '#gm-title']) expect(titles, title).toContain(title);
  });
  it('every rule is scoped to the live game (html.v075), as the rest of that sheet is', () => {
    for (const m of code.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
      for (const selector of m[1]!.split(/,(?![^(]*\))/)) expect(selector.trim(), selector).toMatch(/^html\.v075\b/);
    }
  });
  it('a window gets nothing from it: no edge light, no extra shadow (the one-glass rule)', () => {
    for (const windowSelector of ['.sheet,', '.sheet ', '.sheet{', '.levels-inner', '#futasaku-glass', '.world-panel ', '.world-panel,', '.go-card', '.acct-glass', '.fb-glass,', '.fb-glass {', '.live-glass']) {
      const selectors = [...code.matchAll(/([^{}]+)\{/g)].map((m) => m[1]!.replace(/\s+/g, ' ').trim() + ' {').join('\n');
      const asTarget = selectors.split('\n').some((s) => s.split(/,(?![^(]*\))/).some((one) => one.trim().replace(/ \{$/, '').endsWith(windowSelector.trim().replace(/[,{]$/, ''))));
      expect(asTarget, `${windowSelector} is never the thing a kit rule styles`).toBe(false);
    }
  });
});
