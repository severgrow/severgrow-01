// THE MENU'S GLOBE IS FETCHED WITH THE FIRST BATCH (performance pass, 2026-12-06; repaired
// 2026-12-13). The built page asks early for the two lazy modules the menu needs at once: the
// planet and the lobby that draws it. The bundler later began to give a lazy module a tiny file of
// its own that only points at the real code, so the page was asking early for a 75-byte pointer
// and the lobby's real 66 KB arrived with the second batch, after a gap of about half a second in
// which the connection sat idle (measured on a first visit at Slow 4G). Nothing checked it, so
// nobody noticed. The choice is now a function with a test: the wanted modules' files AND
// everything those files import at once.
import { describe, expect, it } from 'vitest';
import { entryFile, inlineStarter, launchPreloads } from '../build/launch-preload.js';

const chunk = (fileName: string, facadeModuleId: string | null, imports: string[] = []) =>
  ({ type: 'chunk' as const, fileName, facadeModuleId, imports });
const WANTED = /\/(?:sphere\/planet|online\/lobby-ui)\.ts$/;

describe('what the built page asks for early', () => {
  const bundle = {
    a: chunk('assets/main-1.js', '/repo/web/src/main.ts', ['assets/strings-1.js']),
    b: chunk('assets/planet-1.js', '/repo/web/src/sphere/planet.ts', ['assets/strings-1.js', 'assets/geom-1.js']),
    // the pointer: the lazy module's own file, which only re-exports from the real code
    c: chunk('assets/lobby-ui-pointer.js', '/repo/web/src/online/lobby-ui.ts', ['assets/lobby-ui-real.js']),
    d: chunk('assets/lobby-ui-real.js', null, ['assets/online-css-1.js', 'assets/strings-1.js', 'assets/lobby-ui-pointer.js']),
    e: chunk('assets/online-css-1.js', null, ['assets/deep-1.js']),
    f: chunk('assets/deep-1.js', null),
    g: chunk('assets/geom-1.js', null),
    h: chunk('assets/strings-1.js', null),
    i: chunk('assets/cards-1.js', '/repo/web/src/player/cards.ts', ['assets/card-art-1.js']),
    j: { type: 'asset' as const, fileName: 'assets/style-1.css' },
  };
  it('the wanted modules, and everything they import at once, however deep', () => {
    expect(launchPreloads(bundle, WANTED, () => false).sort()).toEqual([
      'assets/deep-1.js', 'assets/geom-1.js', 'assets/lobby-ui-pointer.js', 'assets/lobby-ui-real.js',
      'assets/online-css-1.js', 'assets/planet-1.js', 'assets/strings-1.js',
    ]);
  });
  it('never twice: what the page already asks for is left out', () => {
    const already = new Set(['assets/strings-1.js', 'assets/geom-1.js']);
    expect(launchPreloads(bundle, WANTED, (file) => already.has(file)).sort()).toEqual([
      'assets/deep-1.js', 'assets/lobby-ui-pointer.js', 'assets/lobby-ui-real.js', 'assets/online-css-1.js', 'assets/planet-1.js',
    ]);
  });
  it('nothing the menu does not need (other lazy modules stay lazy), and files that import each other end', () => {
    const got = launchPreloads(bundle, WANTED, () => false);
    expect(got).not.toContain('assets/cards-1.js');
    expect(got).not.toContain('assets/card-art-1.js');
    expect(got).not.toContain('assets/main-1.js');
    expect(new Set(got).size).toBe(got.length);
  });
  it('a file named in an import that the bundle does not hold is skipped, not invented', () => {
    const odd = { a: chunk('assets/planet-1.js', '/repo/web/src/sphere/planet.ts', ['assets/gone.js']) };
    expect(launchPreloads(odd, WANTED, () => false)).toEqual(['assets/planet-1.js']);
  });
});

// THE PAGE'S OWN STARTER (first-visit pass, 2026-12-14): on a slow connection the planet's ground is
// worked out in a worker while the game downloads (src/sphere/warm-entry.ts). The build finds that
// entry's code and writes it into the end of the document; it is never one more file to download.
describe('the page\'s own starter: found in the build', () => {
  const WARM = /\/sphere\/warm-entry\.ts$/;
  it('is the chunk that stands for the starter', () => {
    expect(entryFile({
      a: chunk('assets/main-1.js', '/repo/web/src/main.ts'),
      b: chunk('assets/sphere-warm-1.js', '/repo/web/src/sphere/warm-entry.ts', ['assets/geom-1.js']),
      c: chunk('assets/geom-1.js', null),
      d: { type: 'asset' as const, fileName: 'assets/style-1.css' },
    }, WARM)).toBe('assets/sphere-warm-1.js');
  });
  it('is nothing on a build without it', () => {
    expect(entryFile({ a: chunk('assets/main-1.js', '/repo/web/src/main.ts') }, WARM)).toBeNull();
    expect(entryFile({}, WARM)).toBeNull();
  });
});

describe('the page\'s own starter: written into the end of the document', () => {
  const PAGE = '<!doctype html>\n<html>\n  <head>\n    <script type="module" src="./assets/main-1.js"></script>\n  </head>\n  <body>\n    <div id="app"></div>\n  </body>\n</html>\n';
  const CODE = 'const s=`x`;setTimeout(()=>{globalThis.__futasakuGround={}},400);\n';

  it('goes last in the body, as a plain script of its own that leaks no names', () => {
    const page = inlineStarter(PAGE, CODE);
    expect(page).toBe(PAGE.replace('  </body>', '  <script>(function(){"use strict";const s=`x`;setTimeout(()=>{globalThis.__futasakuGround={}},400);})()</script>\n  </body>'));
  });

  it('changes nothing before it: every byte of the page up to the end of the body is as it was', () => {
    const page = inlineStarter(PAGE, CODE);
    const upTo = PAGE.lastIndexOf('</body>');
    expect(page.slice(0, upTo)).toBe(PAGE.slice(0, upTo));
    expect(page.endsWith(PAGE.slice(upTo))).toBe(true);
    // The page still names its build by its one module script.
    expect(page.match(/<script\b[^>]*type="module"/g)).toHaveLength(1);
  });

  it('keeps `$` and backticks in the code as written', () => {
    const code = 'const a=`${1}$&$1`;';
    expect(inlineStarter(PAGE, code)).toContain('"use strict";const a=`${1}$&$1`;})()');
  });

  it('refuses code that could end its own tag, or that does not stand alone', () => {
    expect(() => inlineStarter(PAGE, 'const a="</script>";')).toThrow(/end its own script tag/);
    expect(() => inlineStarter(PAGE, 'const a="</SCRIPT >";')).toThrow(/end its own script tag/);
    expect(() => inlineStarter(PAGE, 'const a="<!--";')).toThrow(/end its own script tag/);
    expect(() => inlineStarter(PAGE, 'import{a}from"./geom-1.js";a()')).toThrow(/stand alone/);
    expect(() => inlineStarter(PAGE, 'import"./geom-1.js";')).toThrow(/stand alone/);
    expect(() => inlineStarter(PAGE, 'const m=import("./x.js");')).toThrow(/stand alone/);
    expect(() => inlineStarter(PAGE, 'const u=import.meta.url;')).toThrow(/stand alone/);
    expect(() => inlineStarter(PAGE, 'const a=1;export{a};')).toThrow(/stand alone/);
    expect(() => inlineStarter(PAGE, 'export default 1;')).toThrow(/stand alone/);
    expect(() => inlineStarter(PAGE, '  \n')).toThrow(/empty/);
  });

  it('refuses a page with nowhere to put it', () => {
    expect(() => inlineStarter('<html><head></head></html>', CODE)).toThrow(/no <\/body>/);
  });

  it('words like "imported" or "exports" inside the code are not imports', () => {
    expect(() => inlineStarter(PAGE, 'const imported=1,exports_=2,important="export";')).not.toThrow();
  });
});
