// THE STRENGTH STONES' PICTURE: light enough for a first visit on a phone, sharp enough for a 4K screen.
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STONE_UNITS, seedStoneCrop } from '../src/ui/seedstone.js';

const file = join(__dirname, '../src/assets/futasaku-stone-atlas.webp');
/** Width and height from a WebP with alpha (VP8X header: 24-bit sizes, less one). */
const size = (): { width: number; height: number } => {
  const b = readFileSync(file);
  expect(b.toString('latin1', 12, 16)).toBe('VP8X');
  return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
};

describe('the strength stones', () => {
  it('keep the shape their crops are written for', () => {
    const { width, height } = size();
    expect(width / height).toBeCloseTo(STONE_UNITS.width / STONE_UNITS.height, 4);
  });

  it('have at least 120 pixels a stone, and weigh under 200 KB together', () => {
    const px = size().width / STONE_UNITS.width;
    for (const owner of [0, 1] as const) for (let s = 1; s <= 9; s++) expect(seedStoneCrop(owner, s).size * px).toBeGreaterThan(120);
    expect(statSync(file).size).toBeLessThan(200 * 1024);
  });
});
