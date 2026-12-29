// AN EMPTY HEX IS LIFTED 15% BY ITS COLOUR, NOT BY A FILTER (2026-12-24). Each of up to 19 empty cells carried its own
// `filter: brightness(1.15)` over one flat fill: an effect layer per hex on every board repaint, and together with the
// stones' hex clips the Android emulator's graphics lost a whole strip of the board (docs/publish/APPS.md). Same light, no layer.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEMES, cssVars } from '../src/logic/themes.js';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe('the light on an empty hex', () => {
  it('is the hex colour times 1.15, as the filter painted it, for every theme', () => {
    for (const t of Object.values(THEMES)) {
      const v = cssVars(t);
      expect(rgb(v['--c-hexFillLit']!)).toEqual(rgb(v['--c-hexFill']!).map((c) => Math.min(255, Math.round(c * 1.15))));
    }
  });
  it('is worn by the match and the replay alike, and neither filters a hex', () => {
    for (const [file, root] of [['../src/player/atmosphere.ts', '#board'], ['../src/replay/replay.css', '#replay .rp-board svg']] as const) {
      expect(read(file)).toContain(`${root} .hex-cell.normal.futa04-empty > .hex { fill: var(--c-hexFillLit, var(--c-hexFill)); }`);
      expect(read(file)).not.toMatch(/\.hex-cell[^{]*\{[^}]*filter/);
    }
  });
});
