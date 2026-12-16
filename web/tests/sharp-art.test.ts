// THE SHARP SET (Steam pass D5, 2026-12-16): web/src/ui/sharp-art.ts, scripts/build-forest-ash.py
// --sharp. Big, dense screens draw the board's pictures from a 1.5x cut of the original sheets;
// phones keep the shipped set. Each sharp picture is its shipped twin's exact source box, bigger.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOREST_ASH_GEOMETRY, BACKGROUND_NAMES } from '../src/ui/forestAshData.js';
import { SHARP_ART, SHARP_SHORT_SIDE, SHARP_URLS, sharpOr, wantsSharpArt } from '../src/ui/sharp-art.js';
import { FA_ALL_URLS, TERRITORIES, TERRITORY_IDS, BACKGROUNDS } from '../src/ui/forestAsh.js';

const dir = new URL('../src/assets/forest-ash/', import.meta.url);
const sharpDir = new URL('sharp/', dir);

/** A WebP's pixel size from its header (VP8X, VP8 and VP8L). */
const webpSize = (url: URL): [number, number] => {
  const b = readFileSync(url);
  expect(b.toString('ascii', 0, 4)).toBe('RIFF');
  expect(b.toString('ascii', 8, 12)).toBe('WEBP');
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  const bits = b.readUInt32LE(21);
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
};

describe('which screens draw the sharp set', () => {
  it.each([
    ['an iPhone', 390, 844, 3, false],
    ['the biggest iPhone', 440, 956, 3, false],
    ['a 1920 x 1080 monitor', 1920, 1080, 1, false],
    ['a 2560 x 1440 monitor', 2560, 1440, 1, false],
    ['a 14" Retina laptop', 1440, 900, 2, true],
    ['a 16" Retina laptop', 1728, 1117, 2, true],
    ['a 4K monitor', 3840, 2160, 1, true],
    ['a 4K monitor at 150%', 2560, 1440, 1.5, true],
    ['an iPad', 1024, 1366, 2, true],
  ])('%s (%ix%i at %fx): %s', (_name, w, h, dpr, sharp) => {
    expect(wantsSharpArt(w, h, dpr)).toBe(sharp);
    expect(wantsSharpArt(h, w, dpr)).toBe(sharp);
  });

  it('the line sits between the largest phone and the smallest dense laptop', () => {
    expect(SHARP_SHORT_SIDE).toBeGreaterThan(440 * 3);
    expect(SHARP_SHORT_SIDE).toBeLessThanOrEqual(900 * 2);
  });

  it('nonsense sizes never ask for it', () => {
    expect(wantsSharpArt(Number.NaN, 900, 2)).toBe(false);
    expect(wantsSharpArt(1440, 900, Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('a page without a screen (tests, workers) keeps the shipped set', () => {
    expect(SHARP_ART).toBe(false);
    for (const url of FA_ALL_URLS) expect(url).not.toContain('/sharp/');
    for (const id of TERRITORY_IDS) for (const s of [...TERRITORIES[id].tiles, TERRITORIES[id].home]) expect(s.url).not.toContain('/sharp/');
    for (const bg of BACKGROUNDS) if (bg.groundUrl) expect(bg.groundUrl).not.toContain('/sharp/');
  });
});

describe('the sharp pictures', () => {
  const names = Object.keys(FOREST_ASH_GEOMETRY);
  const grounds = BACKGROUND_NAMES.map((n) => `bg-${n}-ground`);

  it('every tile, home, rock and board ground has a sharp twin, and nothing else does', () => {
    const files = readdirSync(sharpDir).filter((f) => f.endsWith('.webp')).map((f) => f.replace(/\.webp$/, '')).sort();
    expect(files).toEqual([...names, ...grounds].sort());
    expect(Object.keys(SHARP_URLS).sort()).toEqual(files);
  });

  it('each sprite twin is its shipped picture at 1.4x-1.5x, both sides the same factor (it lands on the same placement)', () => {
    for (const name of names) {
      const [w, h] = webpSize(new URL(`${name}.webp`, dir));
      const [sw, sh] = webpSize(new URL(`${name}.webp`, sharpDir));
      const f = sw / w;
      expect(f, name).toBeGreaterThanOrEqual(1.4);
      expect(f, name).toBeLessThanOrEqual(1.5 + 0.5 / w);
      // the same factor on both sides, to rounding: one pixel of the sharp picture at most
      expect(Math.abs(sh - h * f), name).toBeLessThanOrEqual(1);
    }
  });

  it('each ground twin is never smaller than the shipped ground and keeps its shape', () => {
    for (const g of grounds) {
      const [w, h] = webpSize(new URL(`${g}.webp`, dir));
      const [sw, sh] = webpSize(new URL(`${g}.webp`, sharpDir));
      expect(sw, g).toBeGreaterThanOrEqual(w);
      expect(sw / w, g).toBeLessThanOrEqual(1.5);
      expect(Math.abs(sh - h * (sw / w)), g).toBeLessThanOrEqual(1);
    }
  });

  it('sharpOr picks the twin only when asked and only when one exists', () => {
    expect(sharpOr('forest-01', 'shipped.webp', false)).toBe('shipped.webp');
    expect(sharpOr('forest-01', 'shipped.webp', true)).toBe(SHARP_URLS['forest-01']);
    expect(sharpOr('gold-frames', 'gold.webp', true)).toBe('gold.webp');
  });
});

describe('the cut', () => {
  const script = readFileSync(new URL('../../scripts/build-forest-ash.py', import.meta.url), 'utf8');
  it('the sharp mode writes only the sharp folder (the shipped set and its data are not touched)', () => {
    expect(script).toMatch(/if "--sharp" in args:\s+print\([^\n]+\)\s+main\(None, sharp=True\)\s+raise SystemExit\(0\)/);
    expect(script).toMatch(/if sharp:\s+if edge:[\s\S]{0,200}SHARP_OUT\.mkdir[\s\S]{0,200}return None, out/);
  });
  it('never upscales: the factor is the sheet\'s own size where that is under 1.5x', () => {
    expect(script).toMatch(/return min\(SHARP_R, math\.floor\(R\)\) \/ OUT_R/);
    expect(script).toMatch(/SHARP_R = 144/);
  });
});

describe('the board draws a twin exactly where its shipped picture lies', () => {
  const board = readFileSync(new URL('../src/ui/defaultArtBoard.ts', import.meta.url), 'utf8');
  it('a sprite is stretched onto its placement, never letterboxed by a sub-pixel aspect difference', () => {
    expect(board).toMatch(/href: sprite\.url,[\s\S]{0,420}preserveAspectRatio: 'none'/);
  });
  it('the module picks the twins in one place', () => {
    const fa = readFileSync(new URL('../src/ui/forestAsh.ts', import.meta.url), 'utf8');
    expect(fa).toMatch(/import \{ sharpOr \} from '\.\/sharp-art\.js'/);
    expect(fa).toMatch(/url: sharpOr\(name, url\)/);
    expect(fa).toMatch(/sharpOr\(`bg-\$\{id\}-ground`, BG_GROUND_URLS\[id\]\)/);
  });
});
