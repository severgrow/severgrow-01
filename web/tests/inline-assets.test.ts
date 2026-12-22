// WHICH PICTURES THE BUILD MAY BAKE INTO CODE (first-visit pass, 2026-12-14; web/build/inline-assets.ts).
//
// The bundler turns any file under 4 kB into text inside the script that names it. Seven of the
// board's eighteen ground pictures sit just under that line (3.8-4.0 kB), so they travelled as text
// inside a script the menu waits for: 28 kB of a first visit's first download, for pictures no menu
// shows. The other eleven were real files all along. The rule is a function with a test.
import { describe, expect, it } from 'vitest';
import { readdirSync, statSync } from 'node:fs';
import { sep } from 'node:path';
import { inlineAsset } from '../build/inline-assets.js';

const at = (...parts: string[]): string => ['', 'repo', 'web', 'src', ...parts].join(sep);

describe('which pictures the build may bake into code', () => {
  it('never the board\'s pictures, whatever their size', () => {
    for (const name of ['ash-01.webp', 'ash-09.webp', 'forest-01.webp', 'rock-03.webp', 'home-tree.webp']) {
      expect(inlineAsset(at('assets', 'forest-ash', name), 'futa05')).toBe(false);
      expect(inlineAsset(at('assets', 'forest-ash', name), 'futa04')).toBe(false);
    }
  });
  it('nor the thick board\'s pieces, nor the cards\' foil', () => {
    for (const file of [['depth', 'block.webp'], ['land', 'ash-0.webp'], ['card-foil', 'bomb.webp']] as const)
      for (const channel of ['futa04', 'futa05']) expect(inlineAsset(at('assets', ...file), channel), file[1]).toBe(false);
  });
  it('the rules that were already there: brand marks never, fonts never on the live game', () => {
    expect(inlineAsset(at('assets', 'brand', 'plain-wordmark.svg'), 'futa04')).toBe(false);
    expect(inlineAsset(at('fonts', 'besley.woff2'), 'futa05')).toBe(false);
    expect(inlineAsset(at('fonts', 'besley.woff2'), 'futa04')).toBeUndefined();
  });
  it('everything else is left to the bundler', () => {
    expect(inlineAsset(at('assets', 'suits', 'ink.svg'), 'futa05')).toBeUndefined();
    expect(inlineAsset(at('assets', 'cards', 'small.webp'), 'futa05')).toBeUndefined();
  });
  it('the reason is still true: some of those pictures are under the bundler\'s 4 kB line', () => {
    const dir = new URL('../src/assets/forest-ash/', import.meta.url);
    const small = readdirSync(dir).filter((name) => /\.webp$/.test(name) && statSync(new URL(name, dir)).size < 4096);
    expect(small.length).toBeGreaterThan(0);
  });
});
