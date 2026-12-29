// NO ORPHAN MODULES (0.9 foundation pass, 2026-12-04).
//
// The 0.9 pass removed modules that nothing loaded: features built and never wired in, an old skins
// file, a level picker nobody showed. Each was kept alive only by its own test, so it still looked
// maintained. This keeps it from happening again: every TypeScript file under web/src must be
// reachable from a page entry (the game, the art lab, the Content Studio, the clip maker), through
// any kind of import a bundle follows — static or type imports, `import()`, and workers or assets
// loaded with `new URL('…', import.meta.url)`.
//
// A file that only tests use is an orphan here. Delete it, wire it in, or (rarely, for a tool) add
// it to ALLOWED below with the reason.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * The pages' own scripts (web/index.html, web/art/index.html, web/content/index.html, web/clip/index.html),
 * and the live game's starter: an entry of its own in the build, whose code is written into the end
 * of the game's document (web/vite.config.ts, web/build/launch-preload.ts). The game never imports it.
 */
const ENTRIES = ['web/src/main.ts', 'web/src/art-lab/main.ts', 'web/content/entry.ts', 'web/src/clip/main.ts', 'web/src/sphere/warm-entry.ts'];

/** Files that may stay unreachable from a page, each with its reason. */
const ALLOWED: Record<string, string> = {
  // The sound table the audio audit (docs/look/audio/SOUND-AUDIT-2026-12.md) is written against; read by
  // web/tests/sound-table.test.ts to keep the audit and the recorded sounds in step.
  'web/src/ui/sound-moments.ts': 'audit reference',
  // Palette rules the tests enforce across the whole game (no pure black, no pure white, colours
  // that stay apart for colour-blind players). The game writes the values; these name them.
  'web/src/logic/charcoal.ts': 'palette rule (web/tests/charcoal.test.ts)',
  'web/src/logic/off-white.ts': 'palette rule (web/tests/off-white.test.ts)',
  'web/src/logic/colorcheck.ts': 'palette checks (materials, themes, vigour tests; palette-report)',
};

const walk = (dir: string, out: string[] = []): string[] => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.ts$/.test(name) && !/\.d\.ts$/.test(name)) out.push(p);
  }
  return out;
};

/** Every module a file pulls in, by any route a bundler follows, as absolute paths that exist. */
export const reachedFrom = (file: string, text: string): string[] => {
  const specs: string[] = [];
  for (const m of text.matchAll(/(?:^|\n)\s*(?:import|export)\s+[\s\S]*?\s+from\s+['"]([^'"]+)['"]/g)) specs.push(m[1]!);
  for (const m of text.matchAll(/(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g)) specs.push(m[1]!);
  for (const m of text.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) specs.push(m[1]!);
  for (const m of text.matchAll(/new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g)) specs.push(m[1]!);
  const out: string[] = [];
  for (const spec of specs) {
    if (!spec.startsWith('.')) continue;
    const bare = resolve(dirname(file), spec.replace(/\?.*$/, ''));
    for (const candidate of [bare.replace(/\.js$/, '.ts'), bare, `${bare}.ts`, join(bare, 'index.ts')]) {
      if (existsSync(candidate) && statSync(candidate).isFile()) { out.push(candidate); break; }
    }
  }
  return out;
};

const reachable = (): Set<string> => {
  const seen = new Set<string>();
  const queue = ENTRIES.map((e) => resolve(ROOT, e));
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!file.endsWith('.ts')) continue;
    for (const next of reachedFrom(file, readFileSync(file, 'utf8'))) if (!seen.has(next)) queue.push(next);
  }
  return seen;
};

describe('every module under web/src is loaded by a page', () => {
  it('the entries exist', () => {
    for (const e of ENTRIES) expect(existsSync(resolve(ROOT, e)), e).toBe(true);
  });

  it('the starter is an entry because the build makes it one, not because this list says so', () => {
    const config = readFileSync(resolve(ROOT, 'web/vite.config.ts'), 'utf8');
    expect(config).toMatch(/'sphere-warm': fileURLToPath\(new URL\('src\/sphere\/warm-entry\.ts', import\.meta\.url\)\)/);
    expect(config).toMatch(/inlineStarter\(html, starter\.code\)/);
  });

  it('no file is kept alive only by its tests', () => {
    const seen = reachable();
    const orphans = walk(resolve(ROOT, 'web/src'))
      .filter((f) => !seen.has(f))
      .map((f) => relative(ROOT, f))
      .filter((f) => !(f in ALLOWED))
      .sort();
    expect(orphans).toEqual([]);
  });

  it('every allowed exception still exists (the list cannot rot)', () => {
    for (const f of Object.keys(ALLOWED)) expect(existsSync(resolve(ROOT, f)), f).toBe(true);
  });

  it('follows dynamic imports, workers and type imports', () => {
    const file = resolve(ROOT, 'web/src/ui/botClient.ts');
    expect(reachedFrom(file, "new Worker(new URL('../bot.worker.ts', import.meta.url))")).toEqual([resolve(ROOT, 'web/src/bot.worker.ts')]);
    expect(reachedFrom(file, "const m = await import('./sound.js');")).toEqual([resolve(ROOT, 'web/src/ui/sound.ts')]);
    expect(reachedFrom(file, "import type { X } from './sound.js';")).toEqual([resolve(ROOT, 'web/src/ui/sound.ts')]);
    // a worker whose code rides inside the file that starts it
    const starter = resolve(ROOT, 'web/src/sphere/warm-entry.ts');
    expect(reachedFrom(starter, "import SphereWorker from './sphere.worker.ts?worker&inline';")).toEqual([resolve(ROOT, 'web/src/sphere/sphere.worker.ts')]);
  });
});
