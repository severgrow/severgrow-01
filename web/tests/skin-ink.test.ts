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
