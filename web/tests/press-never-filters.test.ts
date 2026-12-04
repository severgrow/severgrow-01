// A PRESSED KEY NEVER DIMS ITSELF WITH A `filter` (0.9 polish pass, 2026-12-04).
//
// docs/VISUAL-CONVENTIONS.md: never a filter on an animating node. Every key animates on press
// (logic/press.ts moves it; most rules ease transform), and a `filter` there makes the browser
// repaint the key, and everything it holds, on every press. style.css already answers a pressed
// primary key with 5% opacity instead; two rules still dimmed with `brightness(.96)`: the Planet's
// row keys (whose press is already answered by the shared press, so the filter is simply gone) and
// the account, corner and chat keys in ui/instrument.css (now the same 5% opacity).
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const NOT_THE_GAME = ['web/src/art-lab/', 'web/src/studio/', 'web/src/experimental/'];
const cssFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? cssFiles(join(dir, entry.name)) : entry.name.endsWith('.css') ? [join(dir, entry.name)] : []);

/** Every rule whose selector mentions :active and whose body sets a filter other than `none`. */
const pressFilters = (css: string): string[] => {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => ' '.repeat(c.length));
  return [...text.matchAll(/([^{}]*)\{([^{}]*)\}/g)]
    .filter(([, selector, body]) => selector!.includes(':active') && /(?:^|[;\s])(?:-webkit-)?filter\s*:(?!\s*none\b)/.test(body!))
    .map(([, selector]) => selector!.trim().replace(/\s+/g, ' '));
};

describe('a pressed key never dims itself with a filter', () => {
  const files = cssFiles(join(ROOT, 'web/src')).map((file) => relative(ROOT, file)).filter((file) => !NOT_THE_GAME.some((p) => file.startsWith(p)));

  it('no :active rule in the game\'s stylesheets sets a filter', () => {
    const offenders = files.flatMap((file) => pressFilters(readFileSync(join(ROOT, file), 'utf8')).map((s) => `${file}: ${s}`));
    expect(offenders).toEqual([]);
  });

  it('the instrument keys answer a press with 5% opacity, and no longer transition a filter', () => {
    const css = readFileSync(join(ROOT, 'web/src/ui/instrument.css'), 'utf8');
    expect(css).toMatch(/\.match-chat button\):active:not\(:disabled\):not\(\[data-pressed="true"\]\) \{\s*opacity: \.95;\s*\}/);
    expect(css).not.toMatch(/transition:[^;]*\bfilter\b/);
  });

  it('the scan finds a press filter and ignores the rest', () => {
    expect(pressFilters('.a:active { filter: brightness(.9); }')).toEqual(['.a:active']);
    expect(pressFilters('.a:active { -webkit-filter: blur(1px) }')).toEqual(['.a:active']);
    expect(pressFilters('.a:active { filter: none; } .b:hover { filter: blur(1px) } .c:active { opacity: .95 }')).toEqual([]);
    expect(pressFilters('/* .a:active { filter: x } */ .b { color: red }')).toEqual([]);
  });
});
