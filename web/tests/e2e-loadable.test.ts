// EVERY BROWSER SUITE CAN START. The suites in web/e2e are run by Node itself (`node --import tsx
// web/e2e/<suite>.ts`), and Node cannot load a stylesheet. Several suites borrow the game's own
// rules and words from web/src so a check can never drift from the game; if one of those files
// (or anything it imports at run time) reaches a `.css` import, the suite dies before its first
// check with "Unknown file extension .css". That happened to the result card's Planet suite, which
// nobody noticed because it was run by hand. This walks what each suite really imports.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const walk = (dir: string, out: string[] = []): string[] => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.ts$/.test(name) && !/\.d\.ts$/.test(name)) out.push(p);
  }
  return out;
};

/** What one file loads when Node runs it: every relative import that is not erased as a type. */
export const loadedBy = (text: string): string[] => {
  const found: string[] = [];
  for (const m of text.matchAll(/(?:^|\n)\s*(?:import|export)\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g)) {
    const clause = m[1]!.trim();
    if (/^type\b/.test(clause)) continue;
    const named = clause.match(/\{([\s\S]*)\}/);
    const bare = clause.replace(/\{[\s\S]*\}/, '').replace(/,/g, '').trim();
    if (named && !bare) {
      const names = named[1]!.split(',').map((s) => s.trim()).filter(Boolean);
      if (names.length && names.every((n) => /^type\s/.test(n))) continue;
    }
    found.push(m[2]!);
  }
  for (const m of text.matchAll(/(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g)) found.push(m[1]!);
  return found.filter((spec) => spec.startsWith('.'));
};

/** The first chain of files from `start` to something Node cannot load, or null. */
const chainToUnloadable = (start: string): string[] | null => {
  const seen = new Set<string>();
  const visit = (file: string, trail: string[]): string[] | null => {
    if (seen.has(file)) return null;
    seen.add(file);
    for (const spec of loadedBy(readFileSync(file, 'utf8'))) {
      if (!/\.(js|ts)$/.test(spec)) return [...trail, file, resolve(dirname(file), spec)];
      const next = resolve(dirname(file), spec.replace(/\.js$/, '.ts'));
      if (!existsSync(next)) continue;
      const hit = visit(next, [...trail, file]);
      if (hit) return hit;
    }
    return null;
  };
  return visit(start, []);
};

describe('the browser suites load in Node', () => {
  it('reads type-only imports as erased and stylesheets as loaded', () => {
    expect(loadedBy("import type { A } from './a.js';\nimport { type B } from './b.js';\nimport './c.css';\nimport { d } from './d.js';\nexport { e } from './e.js';")).toEqual(['./d.js', './e.js', './c.css']);
  });

  const suites = walk(join(ROOT, 'web/e2e'));
  it('finds the suites', () => expect(suites.length).toBeGreaterThan(60));

  it('no suite reaches a stylesheet through the game files it borrows', () => {
    const broken = suites
      .map((suite) => chainToUnloadable(suite))
      .filter((chain): chain is string[] => chain !== null)
      .map((chain) => chain.map((f) => relative(ROOT, f)).join(' → '));
    expect(broken).toEqual([]);
  });
});
