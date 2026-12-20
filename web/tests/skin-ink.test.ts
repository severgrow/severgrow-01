import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SKIN_INK, finishInks } from '../src/ui/skin-ink.js';
import { TERRITORY_IDS } from '../src/ui/forestAsh.js';

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), 'utf8');
const light = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
};

describe('the final board wears the sets that were played', () => {
  it('Garden and Volcano are the board colours the game already had', () => {
    const css = read('../src/style.css');
    expect(css).toContain(`--c-you: ${SKIN_INK.forest};`);
    expect(css).toContain(`--c-bot: ${SKIN_INK.ash};`);
    expect(finishInks(['forest', 'ash'])).toEqual({ you: '#7fcf8d', bot: '#ff6b4a' });
  });

  it('every set has an ink light enough for the dark plate, and no two sets share one', () => {
    for (const id of TERRITORY_IDS) {
      expect(SKIN_INK[id]).toMatch(/^#[0-9a-f]{6}$/);
      expect(light(SKIN_INK[id])).toBeGreaterThanOrEqual(0.5);
    }
    expect(new Set(TERRITORY_IDS.map((id) => SKIN_INK[id])).size).toBe(TERRITORY_IDS.length);
  });

  it('is applied only where skins are on, on the finish board alone', () => {
    const src = read('../src/app/finish.ts');
    const at = src.indexOf('function wearFinishInks');
    expect(at).toBeGreaterThan(-1);
    const body = src.slice(at, src.indexOf('\n  }\n', at));
    expect(body).toContain('finishInks(faSides())');
    expect(body).toContain('skinPickerVisible()');
    expect(body).toMatch(/style\.setProperty\('--c-you'/);
    expect(body).toMatch(/style\.removeProperty\('--c-you'\)/);
    expect(body).toMatch(/style\.setProperty\('--hv-them-ink'/);
    expect(body).toMatch(/style\.removeProperty\('--hv-them-ink'\)/);
  });

  // 2026-12-20: the picture is painted in three places (the card's small stamp, the result page and
  // the FINAL BOARD window). Only the window wore the sets, so a Garden-against-Ocean game ended
  // green against ember on the card and green against blue one tap later.
  it('every copy of the picture wears them: the stamp, the result page and the window', () => {
    const src = read('../src/app/finish.ts');
    const painted = [...src.matchAll(/(\w+)\.innerHTML = [^;]*harvestSvg\([^;]*;/g)];
    expect(painted).toHaveLength(3);
    for (const m of painted) {
      const after = src.slice(m.index! + m[0].length, m.index! + m[0].length + 400);
      expect(after, `${m[1]} wears the inks`).toMatch(new RegExp(`^\\s*(?:\\/\\/[^\\n]*\\n\\s*)*wearFinishInks\\(${m[1]}\\);`));
    }
  });
});

// "Final 20" item 19 (2026-12-16): the FINAL BOARD reads apart for colour-blind players with every
// pair of sets, not only Garden against Volcano. The opponent's tiles go darker only where needed.
import { CVD_KINDS, deltaE, simulate } from '../src/logic/colorcheck.js';
import { finishThemInk } from '../src/ui/skin-ink.js';
describe('final board for colour-blind players', () => {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a: string, pa: number, b: string) => '#' + rgb(a).map((v, i) => Math.round(v * pa + rgb(b)[i]! * (1 - pa)).toString(16).padStart(2, '0')).join('');
  const ids = Object.keys(SKIN_INK) as (keyof typeof SKIN_INK)[];
  it('every pair stays at least 12 apart (CIE76) under deuteranopia, protanopia and tritanopia', () => {
    for (const a of ids) for (const b of ids) {
      if (a === b) continue;
      const you = mix(SKIN_INK[a], 0.46, '#28351a');
      const them = mix(SKIN_INK[b], finishThemInk(SKIN_INK[a], SKIN_INK[b]) / 100, '#0e0f10');
      for (const k of CVD_KINDS) expect(deltaE(simulate(you, k), simulate(them, k)), `${a} vs ${b}, ${k}`).toBeGreaterThanOrEqual(12);
    }
  });
  it('Garden against Volcano keeps its signed-off look (58%)', () => {
    expect(finishThemInk(SKIN_INK.forest, SKIN_INK.ash)).toBe(58);
  });
  it('the finish card hands the amount to the board', () => {
    const body = readFileSync(new URL('../src/app/finish.ts', import.meta.url), 'utf8');
    expect(body).toContain("'--hv-them-ink'");
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.hv-them path \{(?:\s*\/\*[\s\S]*?\*\/)?\s*fill: color-mix\(in srgb, var\(--c-bot\) var\(--hv-them-ink, 58%\), #0e0f10\);/);
  });
});

// THE ONE CUE THAT NEVER CHANGES (2026-12-20). Measured over all 56 pairs of sets: in 17 the
// opponent's tiles are the LIGHTER ones and in 22 the two sides are under 6 L* apart, so "theirs is
// the darker side" only holds for Garden against Volcano. What holds for every pair, with no colour
// at all, is the engraved ring inside each of the opponent's tiles, so that ring has to be visible
// on its own tile: at least 12 L* from the fill, for every set, at the lightest fill (58%).
describe('the engraved ring on the opponent\'s tiles', () => {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a: string, pa: number, b: string) => '#' + rgb(a).map((v, i) => Math.round(v * pa + rgb(b)[i]! * (1 - pa)).toString(16).padStart(2, '0')).join('');
  const lstar = (c: string): number => {
    const [r, g, b] = rgb(c).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
  };
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const rule = /\.hv-them-edge path \{([^}]*)\}/.exec(css)?.[1] ?? '';
  it('is drawn from the set\'s own ink towards cream, as a line', () => {
    expect(rule).toMatch(/fill: none;/);
    expect(rule).toMatch(/stroke: color-mix\(in srgb, var\(--c-bot\) 70%, var\(--fu-cream\)\);/);
  });
  it('stands at least 12 L* off its own tile for every set', () => {
    const opacity = Number(/stroke-opacity: ([\d.]+);/.exec(rule)?.[1]);
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThanOrEqual(0.5); // an engraving, never an outline
    for (const [id, ink] of Object.entries(SKIN_INK)) {
      const fill = mix(ink, 0.58, '#0e0f10');
      const ring = mix(mix(ink, 0.7, '#e8ddc5'), opacity, fill);
      expect(lstar(ring) - lstar(fill), id).toBeGreaterThanOrEqual(12);
    }
  });
});
