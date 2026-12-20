// A CARD'S CORNER IS HANDED DOWN, NEVER "INHERITED" (performance, 2026-12-20).
//
// Found while timing the Draw tap: with the hand breathing (my turn, nothing moving), every frame
// the page drew restyled 76 elements, 60 of them the seven cards and everything inside them. The
// breath itself only changes a card's `scale`, which the graphics layer runs on its own. The cause
// was three small layers inside each card that said `border-radius: inherit`: when a child takes a
// box property from its parent with that keyword, the browser must restyle the children whenever
// ANY box property of the parent changes, the breath's scale included. Measured on a phone-sized
// screen at 4x slower CPU, 60 frames: 6.3-8.9 ms of style work per frame with `inherit`, 2.9 ms with
// the corner handed down as a custom property (76 -> 41 elements a frame). Those frames are every
// frame of a card pick, a drag, a hover, a Bloom being painted: whenever the page draws on my turn.
//
// So a hand card names its corner once (`--card-r`) and its layers read that. Same pixels: `inherit`
// took the card's computed radius, a percentage included, and so does the property.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { styleSource } from './helpers/style-source.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const SHEETS: Record<string, string> = {
  'style.css': strip(styleSource()),
  'ui/card-light.css': strip(read('../src/ui/card-light.css')),
  'player/smart-cockpit-2.css': strip(read('../src/player/smart-cockpit-2.css')),
  'player/information.css': strip(read('../src/player/information.css')),
  'player/player.css': strip(read('../src/player/player.css')),
  'polish-075.css': strip(read('../src/polish-075.css')),
  'player/cards.ts': strip(read('../src/player/cards.ts')),
};

type Rule = { sheet: string; sel: string; body: string };
const rulesOf = (sheet: string, css: string): Rule[] => {
  const out: Rule[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    const prelude = m[1]!.replace(/@[\w-]+[^{]*\{/g, '').trim();
    for (const sel of prelude.split(/,(?![^()]*\))/)) out.push({ sheet, sel: sel.trim().replace(/\s+/g, ' '), body: m[2]! });
  }
  return out;
};
const ALL = Object.entries(SHEETS).flatMap(([sheet, css]) => rulesOf(sheet, css));

/** A selector whose subject is a card of the hand itself (not something inside it). */
const HAND_CARD = /(?:#hand|\.hand)(?::not\([^)]*\))*(?:\.[\w-]+)* \.card(?:\.[\w-]+|:not\([^)]*\)|:has\([^)]*\)|\[[^\]]*\])*$/;
/** A selector whose subject is a direct layer of a hand card: a child, or the card's own pseudo-element. */
const HAND_CARD_LAYER = /(?:#hand|\.hand)(?::not\([^)]*\))*(?:\.[\w-]+)* \.card(?:\.[\w-]+|:not\([^)]*\)|:has\([^)]*\)|\[[^\]]*\])*(?: ?> ?[.\w-]+(?:\.[\w-]+)*|::(?:before|after))$/;
/** Box properties: taking one of these from the parent with `inherit` ties the child to the parent's every change. */
const BOX_INHERIT = /(?:^|[;{\s])(border-radius|background(?:-[\w-]+)?|transform|scale|translate|rotate|opacity|inset|box-shadow|filter|clip-path|mask(?:-[\w-]+)?|width|height|overflow|display)\s*:\s*inherit\b/;
const declared = (body: string, prop: string): string | null => {
  const m = new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*([^;]+)`).exec(body);
  return m ? m[1]!.trim() : null;
};

describe("a hand card's corner is handed down, never inherited", () => {
  it('no layer of a hand card takes a box property from the card with `inherit`', () => {
    const layers = ALL.filter((r) => HAND_CARD_LAYER.test(r.sel));
    // the scan really sees the layers it is about: the lit edge, the glow under the card, the art
    expect(layers.some((r) => /> ?\.card-light$/.test(r.sel))).toBe(true);
    expect(layers.some((r) => /#hand \.card::before$/.test(r.sel))).toBe(true);
    expect(layers.some((r) => /> ?\.futa04-card-art$/.test(r.sel))).toBe(true);
    const offenders = layers.filter((r) => BOX_INHERIT.test(r.body)).map((r) => `${r.sheet}: ${r.sel}`);
    expect(offenders).toEqual([]);
  });

  it('the four layers read the corner the card names', () => {
    const corner = (re: RegExp) => ALL.filter((r) => re.test(r.sel)).map((r) => declared(r.body, 'border-radius')).filter(Boolean);
    expect(corner(/^html\.v075 \.hand \.card ?> ?\.card-light$/)).toEqual(['var(--card-r)']);
    expect(corner(/^#hand \.card::before$/)).toEqual(['var(--card-r)']);
    // the card's picture: in the hand it never falls back to the general rule's `inherit`
    expect(corner(/^#hand \.card ?> ?\.futa04-card-art$/)).toEqual(['var(--card-r)']);
    // the press shade stays in a card after its first press (logic/press.ts): it reads the corner too
    expect(corner(/^#hand \.card ?> ?\.press-shade$/)).toEqual(['var(--card-r)']);
  });

  it('every rule that shapes a hand card names the same corner beside it', () => {
    const shaping = ALL.filter((r) => HAND_CARD.test(r.sel) && (declared(r.body, 'border-radius') !== null || declared(r.body, '--card-r') !== null));
    // two shapes exist: the plain card, and the printed card's own corner once its picture is in
    expect(shaping.map((r) => r.sel).sort()).toEqual([
      '.hand .card',
      'html.futa04-information.futa04-card-art-ready #hand .card:has(>.futa04-card-art)',
    ]);
    for (const r of shaping) {
      expect(declared(r.body, 'border-radius'), r.sel).toBe('var(--card-r)');
      expect(declared(r.body, '--card-r'), r.sel).not.toBeNull();
    }
    const plain = shaping.find((r) => r.sel === '.hand .card')!;
    const base = ALL.find((r) => r.sheet === 'style.css' && r.sel === '.card')!;
    // the plain corner is the card's own, word for word
    expect(declared(plain.body, '--card-r')).toBe(declared(base.body, 'border-radius'));
    expect(declared(shaping.find((r) => r.sel !== '.hand .card')!.body, '--card-r')).toBe('5.9% / 4.2%');
  });
});
