// THE WINDOW LOOK, WITHOUT THE LESSON HIGHLIGHT (first-visit pass, 2026-12-14; player/glass-base.ts).
//
// The lobby, the sign-in window, Report a problem and the live-duel window wear the same dark glass
// as the lesson highlight. They took it by importing one small function from the highlight's own
// module, so the menu's first download carried the whole highlight (63 kB, 17 kB over the wire) for
// one rule of its stylesheet. The rule's function now lives beside the stylesheet, on its own.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (path: string): string => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const imports = (source: string): string[] => [...source.matchAll(/^import\s[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]!);

describe('the window look, without the lesson highlight', () => {
  it('no window borrows the look from the highlight\'s module', () => {
    for (const file of ['feedback/mount.ts', 'accounts/mount.ts', 'online/rematch-confirm.ts', 'online/live/ui.ts']) {
      const from = imports(read(file));
      expect(from.filter((path) => /glass-surface\.js$/.test(path)), file).toEqual([]);
      expect(from.some((path) => /glass-base\.js$/.test(path)), file).toBe(true);
    }
  });
  it('the look\'s module brings the stylesheet and nothing else', () => {
    expect(imports(read('player/glass-base.ts'))).toEqual(['./glass-surface.css?inline']);
  });
  it('the highlight still draws from the same sheet (one copy, one source)', () => {
    const highlight = read('player/glass-surface.ts');
    expect(highlight).toMatch(/from '\.\/glass-base\.js'/);
    expect(highlight).not.toMatch(/glass-surface\.css\?inline/);
  });
  it('the base rule is everything before the hidden rule, under the borrower\'s own name', () => {
    const base = read('player/glass-base.ts');
    expect(base).toMatch(/GLASS_CSS\.slice\(0, GLASS_CSS\.indexOf\('#futasaku-glass\[hidden\]'\)\)\.split\('#futasaku-glass'\)\.join\(selector\)/);
    const sheet = read('player/glass-surface.css');
    const cut = sheet.indexOf('#futasaku-glass[hidden]');
    expect(cut).toBeGreaterThan(0);
    expect(sheet.slice(0, cut)).toMatch(/#futasaku-glass\s*\{/);
  });
});
