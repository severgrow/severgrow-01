import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SKIN_INK, finishInks } from '../src/ui/skin-ink.js';
import { TERRITORY_IDS } from '../src/ui/forestAsh.js';
import { mainSource } from './helpers/main-source.js';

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
    const main = mainSource();
    const at = main.indexOf('function applyFinishWindow');
    const body = main.slice(at, main.indexOf('\n}\n', at));
    expect(body).toContain('finishInks(faSides())');
    expect(body).toContain('skinPickerVisible()');
    expect(body).toMatch(/style\.setProperty\('--c-you'/);
    expect(body).toMatch(/style\.removeProperty\('--c-you'\)/);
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
