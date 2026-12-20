// HOVER IS FOR MICE (0.9 polish pass, 2026-12-04).
//
// On a phone, a tap leaves the tapped element in `:hover` until the next tap somewhere else (iOS
// Safari keeps it; so do many Android browsers). A `:hover` rule that paints the same cream text and
// amber glow as a key's ON state therefore left in-game keys looking switched on after a single tap.
// Every hover look in the stylesheets the game loads sits inside `@media (hover: hover)`, so it only
// ever shows under a real pointer; what a key shows when it is focused or on stays as it was.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { styleParts } from './helpers/style-source.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SRC = join(ROOT, 'web/src');
/** Pages that are not the game a player holds: the art lab, the Content Studio, /test-only experiments. */
const NOT_THE_GAME = ['web/src/art-lab/', 'web/src/studio/', 'web/src/experimental/'];

/**
 * Hover rules that only CANCEL a look (they set it back to nothing), so a sticky hover on a phone
 * shows nothing. Each is kept where it is on purpose; anything new must go inside the media block.
 */
const CANCELS_ONLY = new Set([
  // the cockpit's move kinds: the shared key glow is switched off for hover, focus and ON alike
  'html.futa04-information .dock #futa04-box #moves > .kind:is(:hover,:focus-visible,.on)',
  // a resting card in hand keeps its own tilt under the pointer (cancels the generic card lift)
  'html[data-thumb] .dock .hand-row > .hand .card:not(.lifted):hover',
]);
/** Board targets and replay notches: a touch leaves them highlighted on purpose, as the aim/scrub mark. */
const TOUCH_MARKS = new Set([
  "html.futa04-information #board .l-over .target:is(.kind-strengthen,.kind-bloom,.kind-replace,.kind-fruit):hover",
  'html.futa04-information #board .l-over .target.kind-grow:hover',
  "#replay .rp-notch[data-at='1']::before, #replay .rp-moment[data-at='1']::before, #replay .rp-notch:hover::before, #replay .rp-moment:hover::before",
]);

const cssFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? cssFiles(join(dir, entry.name)) : entry.name.endsWith('.css') ? [join(dir, entry.name)] : []);

/** Every style rule whose selector mentions :hover and is NOT inside an `@media … (hover: hover)` block. */
const unguardedHover = (css: string): string[] => {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => ' '.repeat(c.length));
  const stack: string[] = [];
  const found: string[] = [];
  let last = 0;
  for (const match of text.matchAll(/[{}]/g)) {
    if (match[0] === '{') {
      const prelude = text.slice(last, match.index).trim().replace(/\s+/g, ' ');
      if (prelude.includes(':hover') && !prelude.startsWith('@')
        && !stack.some((p) => p.startsWith('@media') && /\(\s*hover\s*:\s*hover\s*\)/.test(p))) found.push(prelude);
      stack.push(prelude);
    } else stack.pop();
    last = (match.index ?? 0) + 1;
  }
  return found;
};

describe('hover looks show only under a real pointer', () => {
  const files = cssFiles(SRC).map((file) => relative(ROOT, file)).filter((file) => !NOT_THE_GAME.some((p) => file.startsWith(p)));

  it('reads the game’s stylesheets', () => {
    expect(files).toContain('web/src/style.css');
    for (const part of styleParts()) expect(files).toContain(`web/src/${part}`);
    expect(files).toContain('web/src/player/information.css');
    expect(files.length).toBeGreaterThan(15);
  });

  it('every other :hover rule is inside @media (hover: hover)', () => {
    const offenders = files.flatMap((file) => unguardedHover(readFileSync(join(ROOT, file), 'utf8'))
      .filter((selector) => !CANCELS_ONLY.has(selector) && !TOUCH_MARKS.has(selector))
      .map((selector) => `${file}: ${selector}`));
    expect(offenders).toEqual([]);
  });

  it('CSS written inside TypeScript follows the same rule', () => {
    const tsFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? tsFiles(join(dir, entry.name)) : entry.name.endsWith('.ts') ? [join(dir, entry.name)] : []);
    const sources = tsFiles(SRC).map((file) => relative(ROOT, file)).filter((file) => !NOT_THE_GAME.some((p) => file.startsWith(p)));
    expect(sources.length).toBeGreaterThan(100);
    const offenders = sources.flatMap((file) => [...readFileSync(join(ROOT, file), 'utf8').matchAll(/`([^`]*)`/g)]
      .map((m) => m[1]!.replace(/\$\{[^}]*\}/g, 'x'))
      .filter((css) => css.includes(':hover') && css.includes('{'))
      .flatMap((css) => unguardedHover(css).map((selector) => `${file}: ${selector}`)));
    expect(offenders).toEqual([]);
  });

  it('the named exceptions still exist (a stale entry would hide a new rule)', () => {
    const all = new Set(files.flatMap((file) => unguardedHover(readFileSync(join(ROOT, file), 'utf8'))));
    for (const selector of [...CANCELS_ONLY, ...TOUCH_MARKS]) expect(all.has(selector), selector).toBe(true);
  });

  it('the scan sees through nesting and recognises the guard', () => {
    expect(unguardedHover('.a:hover{color:red}')).toEqual(['.a:hover']);
    expect(unguardedHover('@media (hover: hover) { .a:hover{color:red} }')).toEqual([]);
    expect(unguardedHover('@media (hover:hover) and (pointer:fine){.a:hover{x:1}}')).toEqual([]);
    expect(unguardedHover('@media (min-width: 9px) { .a:hover{x:1} }')).toEqual(['.a:hover']);
    expect(unguardedHover('/* .a:hover{} */ .b{x:1}')).toEqual([]);
  });
});
