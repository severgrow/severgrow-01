// CARDS UNDER THE ONE LAMP (AAA pass items 3, 4 and 5; owner 2026-12-16: "queue those yeah").
//
//  3. One light: the light kit says the game has one lamp, above (light-kit.test.ts). The cards were
//     the one part still lit from the top-left (a light catch on the top AND left edges, shade on the
//     right, a shadow cast down and to the right), and even that changed with the card's state: a
//     playable card's glow cast straight down, a resting one down-right. In the live game they now
//     sit under the same lamp: light on the top edge, shade on the bottom edge, shadows straight down.
//  4. A picked card lifts with a real shadow: a second, softer shadow that falls further below the
//     card, sized by how high that card actually rises (a light card rises 22px, a heavy one 16px,
//     the phone fan less), fading in on the lift's own beat.
//  5. Light moves over a card under the mouse: a soft band of the lamp's light that follows the
//     pointer across the card face. Mouse only, never on touch, never with Reduce motion.
//
// Cheap by construction: both are one pre-drawn layer per card (`.card-light`), and only their
// opacity changes; the sheen's place is the same pointer handler that already tilts the card.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CARD_LIFT } from '../src/logic/card-weight.js';
import { THUMB } from '../src/logic/layout.js';
import { addCardLight } from '../src/ui/card-light.js';
import { makeEl } from './helpers/fake-dom.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const sheet = read('../src/ui/card-light.css');
/** What the browser reads: the sheet without its comments. */
const code = sheet.replace(/\/\*[\s\S]*?\*\//g, '');
const polish = read('../src/polish-075.css');
const hand = read('../src/app/hand.ts');
const keys = read('../src/app/menu-keys.ts');

/** Every rule of the sheet: its selector and its body (top level and inside @media). */
const rules = (css: string): { sel: string; body: string }[] => {
  const out: { sel: string; body: string }[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) out.push({ sel: m[1]!.replace(/@media[^{]*\{/g, '').trim(), body: m[2]! });
  return out;
};
/** Shadow layers of a box-shadow value, split on the commas that are not inside brackets. */
const layers = (value: string): string[] => {
  const parts: string[] = [];
  let depth = 0, cur = '';
  for (const ch of value) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
};
/** The first two lengths of a layer (x, y): a plain length or a calc() of the lift height. */
const offsets = (l: string): [string, string] => {
  const bare = l.replace(/\binset\b/, '').replace(/color-mix\((?:[^()]|\([^()]*\))*\)|rgba?\([^)]*\)|var\(--cl-(rim|lip)\)|transparent/g, '').trim();
  const tokens: string[] = [];
  let depth = 0, cur = '';
  for (const ch of bare) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (/\s/.test(ch) && depth === 0) { if (cur) tokens.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) tokens.push(cur);
  return [tokens[0] ?? '0', tokens[1] ?? '0'];
};
const shadows = rules(code).flatMap((r) => [...r.body.matchAll(/box-shadow:\s*([^;]+);/g)].map((m) => ({ sel: r.sel, value: m[1]!.trim() })));

describe('one lamp: the cards sit under the same light as every key', () => {
  it('is the live game\'s alone: loaded by the 0.75 sheet, and every rule is scoped to html.v075', () => {
    expect(polish).toMatch(/^@import "\.\/ui\/card-light\.css";/m);
    for (const r of rules(code)) {
      for (const sel of r.sel.split(',').map((s) => s.trim()).filter(Boolean)) expect(sel, sel).toMatch(/^html\.v075\b/);
    }
  });

  it('no shadow and no light catch is sideways: every layer is straight up or down', () => {
    expect(shadows.length).toBeGreaterThan(4);
    for (const { sel, value } of shadows) {
      for (const l of layers(value)) expect(offsets(l)[0], `${sel}: ${l}`).toBe('0');
    }
  });

  it('a card catches the light on its top edge and is in shade on its bottom edge', () => {
    for (const { sel, value } of shadows.filter((s) => /var\(--cl-rim\)/.test(s.value))) {
      const all = layers(value);
      const rim = all.find((l) => l.includes('var(--cl-rim)'))!;
      const lip = all.find((l) => l.includes('var(--cl-lip)'));
      expect(rim, sel).toMatch(/^inset 0 1px 0 /);
      if (lip) expect(lip, sel).toMatch(/^inset 0 -1\.5px 0 /);
    }
    // the hand, a picked card, the Bomb that has a target and the lesson's card are all covered
    for (const sel of ['html.v075 .card', 'html.v075 .hand .card', 'html.v075 .hand .card.lifted', 'html.v075 .hand .card.fruit.fruit-ready']) {
      expect(shadows.some((s) => s.sel.split(',').map((x) => x.trim()).includes(sel)), sel).toBe(true);
    }
    expect(shadows.some((s) => s.sel.includes('.tutorial-target-card'))).toBe(true);
  });

  it('the light is the off-white the material already uses, never a new colour', () => {
    expect(code).toMatch(/--cl-rim:\s*color-mix\(in srgb, var\(--m-rimLight, #f2ede4\)/);
    expect(code).toMatch(/--cl-lip:\s*color-mix\(in srgb, #000 /);
  });
});

describe('a picked card lifts with a real shadow', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('every hand card carries one pre-drawn light layer, built once with the card (live game only)', () => {
    const page = (live: boolean) => {
      const root = makeEl('html');
      if (live) root.classList.add('v075');
      vi.stubGlobal('document', { documentElement: root, createElement: makeEl });
    };
    // the live game: one layer, the card's last child, hidden from a screen reader, the sheet's class
    page(true);
    const card = makeEl('button');
    card.append(makeEl('svg'));
    addCardLight(card as unknown as HTMLElement);
    expect(card.children.map((c) => c.tag)).toEqual(['svg', 'span']);
    const light = card.children[1]!;
    expect(light.className).toBe('card-light');
    expect(light.getAttribute('aria-hidden')).toBe('true');
    expect(light.children).toEqual([]);
    // the sheet's selectors reach it: a direct child of the card with that class
    expect(code).toContain(`> .${light.className}::before`);
    // the 0.4 line has neither the sheet nor the layer
    page(false);
    const plain = makeEl('button');
    addCardLight(plain as unknown as HTMLElement);
    expect(plain.children).toEqual([]);
    // in the hand's card builder, once, when the button is made (never on a re-render)
    expect(hand).toMatch(/b\.innerHTML = cardFace\(c\);\n\s*addCardLight\(b\);/);
  });

  it('the far shadow is sized by how high the card really rises', () => {
    const far = rules(code).find((r) => /\.card-light::before$/.test(r.sel.split(',')[0]!.trim()))!;
    expect(far, 'the shadow layer').toBeDefined();
    expect(far.body).toMatch(/box-shadow:[^;]*calc\(var\(--cl-h\) \* [\d.]+\)/);
    expect(far.body).toMatch(/opacity:\s*0;/);
    // the height is the card's own lift; the phone fan's lift is THUMB.lift for the 22px sheet lift
    expect(code).toMatch(/--cl-h:\s*var\(--lift, 18px\)/);
    const thumb = /html\.v075\[data-thumb\][^{]*\{[^}]*--cl-h:\s*calc\(var\(--lift, 18px\) \* ([\d.]+)\)/.exec(code);
    expect(thumb, 'the phone fan scales the height').not.toBeNull();
    expect(Number(thumb![1])).toBeCloseTo(THUMB.lift / CARD_LIFT.light, 2);
    // shown only while the card is up
    expect(code).toMatch(/html\.v075 \.hand \.card\.lifted > \.card-light::before\s*\{\s*opacity:\s*1;/);
  });

  it('it fades in on the lift\'s own beat, by opacity alone, and not at all with Reduce motion', () => {
    const fade = rules(code).filter((r) => /\.card-light::before/.test(r.sel) && /transition:(?!\s*none)/.test(r.body));
    expect(fade.length).toBeGreaterThan(0);
    // one property only: commas appear inside the easing curve's brackets and nowhere else
    for (const r of fade) expect(r.body, r.sel).toMatch(/transition:\s*opacity (?:[^;,(]|\([^)]*\))+;/);
    // dock: the card's own lift (cards.ts: transform .18s cubic-bezier(.22,.72,.24,1)); phone fan: --ix-open
    expect(code).toMatch(/transition:\s*opacity \.18s cubic-bezier\(\.22, ?\.72, ?\.24, ?1\);/);
    expect(code).toMatch(/transition:\s*opacity var\(--ix-open\) var\(--ix-ease-open\);/);
    expect(code).toMatch(/html\.v075\.reduce-motion \.hand \.card-light::(before|after)[^{]*\{[^}]*transition:\s*none/);
    expect(sheet).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    // nothing on the card's own box moves: no box-shadow, filter or transform transition here
    expect(code).not.toMatch(/transition:[^;]*(box-shadow|filter|transform)/);
    expect(code).not.toMatch(/animation|@keyframes|will-change/);
  });
});

describe('light moves over a card under the mouse', () => {
  it('the sheen is a mouse look only: inside a fine-pointer hover block', () => {
    const blocks = [...sheet.matchAll(/@media \(hover: hover\) and \(pointer: fine\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]!);
    expect(blocks.length).toBeGreaterThan(0);
    const inBlocks = blocks.join('\n');
    expect(inBlocks).toMatch(/\.card:hover > \.card-light::after\s*\{[^}]*opacity:/);
    // nowhere else does a hover show it
    const outside = code.replace(/@media \(hover: hover\) and \(pointer: fine\) \{[\s\S]*?\n\}/g, '');
    expect(outside).not.toMatch(/:hover/);
    // and a touch screen never even builds it: the band's box (its `content`) is made only for a
    // real mouse, so a phone's hand has one pseudo-element per card (the shadow), not two
    expect(rules(inBlocks).some((r) => /\.card-light::after$/.test(r.sel) && /content:/.test(r.body))).toBe(true);
    expect(rules(outside).some((r) => /\.card-light::after/.test(r.sel) && /content:/.test(r.body))).toBe(false);
  });

  it('it is the lamp\'s off-white, faint, and placed by the pointer the card already follows', () => {
    const after = rules(code).find((r) => /\.card-light::after$/.test(r.sel.split(',')[0]!.trim()) && /content:/.test(r.body))!;
    expect(after.body).toMatch(/opacity:\s*0;/);
    expect(after.body).toMatch(/background-position:\s*calc\(/);
    expect(after.body).toMatch(/var\(--sheen-x, ?\.5\)/);
    const alphas = [...after.body.matchAll(/rgba\(242, 237, 228, ([\d.]+)\)/g)].map((m) => Number(m[1]));
    expect(alphas.length).toBeGreaterThan(0);
    expect(Math.max(...alphas)).toBeLessThanOrEqual(0.16);
    expect(after.body).not.toMatch(/mix-blend-mode|filter|backdrop/);
    // the hand's existing mouse-only tilt handler places it; the pointer leaving takes it away
    expect(keys).toMatch(/if \(e\.pointerType !== 'mouse' \|\| app\.settings\.reduceMotion\) return;[\s\S]{0,800}--sheen-x/);
    expect(keys).toMatch(/removeProperty\('--sheen-x'\)/);
    expect(keys).toMatch(/removeProperty\('--sheen-y'\)/);
  });

  it('Reduce motion: no light moves at all', () => {
    expect(code).toMatch(/html\.v075\.reduce-motion \.hand \.card-light::after\s*\{[^}]*display:\s*none/);
  });

  it("the Bloom recipe's glow is centred: it was the cockpit's last glow nudged sideways", () => {
    const cockpit = read('../src/player/smart-cockpit-2.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...cockpit.matchAll(/#smart-bloom-button \.futa04-combination\s*\{([^}]*)\}/g)].map((m) => m[1] ?? '');
    const glows = rules.flatMap((r) => [...r.matchAll(/drop-shadow\(([^)]*\))\)/g)].map((m) => m[1] ?? ''));
    expect(glows).toContain('0 0 1.2px rgba(244,227,186,.38)');
    for (const g of glows) expect(g).toMatch(/^0 /);
  });
});
