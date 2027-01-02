import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain script (no types): the same file the workflows run
import { STUDIO_PATHS, ciPassed, isStudioPath, scopeOf, workflowsToPass } from '../scripts/ci-scope.mjs';

// WHAT A PUSH CAN BREAK (owner, 2026-12-03: "for studio pushes just studio checks").
// A push that changes only Content Studio files runs the unit tests, the builds and the studio's own
// browser suite, and skips the game's browser suites, the extra regressions and the server deploy:
// none of those can see a studio file. Everything else, and anything in doubt, runs everything.
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHA = (c: string): string => c.repeat(40);
const file = (filename: string, previous?: string) => ({ filename, ...(previous ? { previous_filename: previous } : {}) });
const push = (files: { filename: string; previous_filename?: string }[], more: Record<string, unknown> = {}) =>
  scopeOf({ event: 'push', before: SHA('a'), status: 'ahead', files, baseCiPassed: true, ...more });

describe('which files are the Content Studio', () => {
  it('is the studio\'s own folders and files, and nothing the game is built from', () => {
    for (const path of [
      'src/studio/script.ts', 'src/studio/world.ts', 'web/src/studio/render.ts', 'web/src/studio/studio.css', 'web/content/index.html',
      'web/studio-data/moments.json', 'tests/studio/script.test.ts', 'web/tests/studio-route.test.ts', 'web/e2e/content-studio.ts',
      'web/vite.studio.config.ts', 'scripts/studio-export.ts', 'scripts/studio-find.ts', 'scripts/build-studio.mjs', 'docs/tools/CONTENT-STUDIO.md',
    ]) expect(isStudioPath(path), path).toBe(true);
    for (const path of [
      'src/engine/index.ts', 'src/clip/finder.ts', 'web/src/main.ts', 'web/src/sphere/renderer.ts', 'web/src/replay/poster.ts', 'server/src/index.ts',
      'web/e2e/clip-studio.ts', 'docs/tools/CLIP-STUDIO.md', 'docs/RELEASE-FLOW.md', 'package.json', 'package-lock.json', 'AGENTS.md',
      '.github/workflows/ci.yml', 'scripts/ci-scope.mjs', 'scripts/compose-test-route.mjs', 'scripts/check-channel-assets.mjs',
      // look-alikes: a name that only starts like a studio file or folder
      'src/studio.ts', 'src/studios/x.ts', 'web/src/studio-old/x.ts', 'docs/tools/CONTENT-STUDIO.md.bak', 'web/e2e/content-studio.ts/x', 'x/src/studio/script.ts',
    ]) expect(isStudioPath(path), path).toBe(false);
  });

  it('every listed path exists (a renamed folder would silently turn every studio push into a full run)', () => {
    for (const path of STUDIO_PATHS as string[]) expect(() => statSync(join(repo, path)), path).not.toThrow();
  });

  it('is never imported by the game, the server or the admin page', () => {
    // If the game could import a studio file, a studio-only push could break the game unseen.
    const walk = (dir: string): string[] =>
      readdirSync(join(repo, dir), { withFileTypes: true }).flatMap((e) => {
        const path = `${dir}/${e.name}`;
        if (e.isDirectory()) return e.name === 'node_modules' || e.name === 'dist' ? [] : walk(path);
        return /\.(ts|tsx|mjs|js|html|css)$/.test(e.name) ? [path] : [];
      });
    const outside = ['src', 'web/src', 'server/src', 'admin'].flatMap((dir) => {
      try {
        return walk(dir);
      } catch {
        return [];
      }
    }).filter((path) => !isStudioPath(path));
    expect(outside.length).toBeGreaterThan(300);
    const importers: string[] = [];
    for (const path of outside) {
      const text = readFileSync(join(repo, path), 'utf8');
      for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*|import\s+|url\(\s*)['"]([^'"]+)['"]/g)) {
        const spec = m[1]!;
        if (!spec.startsWith('.')) continue;
        const target = relative(repo, resolve(join(repo, dirname(path)), spec)).replaceAll('\\', '/');
        if ((STUDIO_PATHS as string[]).some((p) => (p.endsWith('/') ? `${target}/`.startsWith(p) || target.startsWith(p) : target.replace(/\.(js|ts|mjs)$/, '') === p.replace(/\.(js|ts|mjs)$/, '')))) importers.push(`${path} -> ${spec}`);
      }
    }
    expect(importers).toEqual([]);
  });
});

describe('a push that changes only studio files', () => {
  it('runs the studio checks only', () => {
    const s = push([file('src/studio/world.ts'), file('web/src/studio/planet.ts'), file('tests/studio/world.test.ts'), file('docs/tools/CONTENT-STUDIO.md')]);
    expect(s.studioOnly).toBe(true);
    expect(s.studioTouched).toBe(true);
    expect(s.reason).toMatch(/only Content Studio files changed \(4\)/);
  });

  it('counts a renamed file by both of its names', () => {
    expect(push([file('src/studio/b.ts', 'src/studio/a.ts')]).studioOnly).toBe(true);
    expect(push([file('src/studio/b.ts', 'src/clip/a.ts')]).studioOnly).toBe(false);
    expect(push([file('web/src/ui/b.ts', 'web/src/studio/a.ts')]).studioOnly).toBe(false);
  });
});

describe('everything else runs everything', () => {
  it('one file of the game, the server, the build or CI itself is enough', () => {
    for (const other of ['src/engine/index.ts', 'web/src/sphere/renderer.ts', 'server/src/index.ts', 'package-lock.json', '.github/workflows/ci.yml', 'scripts/ci-scope.mjs', 'scripts/compose-test-route.mjs', 'AGENTS.md']) {
      const s = push([file('src/studio/world.ts'), file(other)]);
      expect(s.studioOnly, other).toBe(false);
      // (the studio's own suite still runs: its files changed too)
      expect(s.studioTouched, other).toBe(true);
      expect(s.reason, other).toContain(other);
    }
    const game = push([file('web/src/main.ts')]);
    expect(game.studioOnly).toBe(false);
    expect(game.studioTouched).toBe(false);
  });

  it('when the commit before the push has not passed CI (this run then checks both)', () => {
    // Otherwise a studio push made after a failed game push would publish game code no suite passed.
    const s = push([file('src/studio/world.ts')], { baseCiPassed: false });
    expect(s.studioOnly).toBe(false);
    expect(s.studioTouched).toBe(true);
    expect(s.reason).toMatch(/has not passed CI/);
  });

  it('whenever the change cannot be read exactly', () => {
    const studio = [file('src/studio/world.ts')];
    const cases: [string, Record<string, unknown>][] = [
      ['a pull request', { event: 'pull_request' }],
      ['a manual run', { event: 'workflow_dispatch' }],
      ['a new branch', { before: SHA('0') }],
      ['no earlier commit', { before: '' }],
      ['a rewritten history', { status: 'diverged' }],
      ['a push backwards', { status: 'behind' }],
      ['nothing changed', { status: 'identical' }],
      ['a list too long to trust', { truncated: true }],
      ['no list at all', { files: null }],
      ['an empty list', { files: [] }],
    ];
    for (const [name, more] of cases) {
      const s = push(studio, more);
      expect(s.studioOnly, name).toBe(false);
      // in doubt, the studio's own suite runs too
      expect(s.studioTouched, name).toBe(true);
      expect(s.reason.length, name).toBeGreaterThan(10);
    }
  });
});

describe('whether the commit before a push passed CI', () => {
  const run = (branch: string, at: string, status: string, conclusion: string | null) => ({ head_branch: branch, created_at: at, status, conclusion });

  it('reads it the way the publish gate does: the release branches\' latest run decides', () => {
    expect(ciPassed([run('futa0.5-online', '2026-12-03T00:00:00Z', 'completed', 'success')])).toBe(true);
    expect(ciPassed([run('futa0.5-online', '2026-12-03T00:00:00Z', 'completed', 'failure')])).toBe(false);
    expect(ciPassed([run('futa0.5-online', '2026-12-03T00:00:00Z', 'in_progress', null)])).toBe(false);
    expect(ciPassed([])).toBe(false);
    expect(ciPassed(undefined)).toBe(false);
    // a newer failure on the release branch outweighs an older pass
    expect(ciPassed([run('futa0.5-online', '2026-12-03T00:00:00Z', 'completed', 'success'), run('futa0.5-online', '2026-12-03T01:00:00Z', 'completed', 'failure')])).toBe(false);
    // a working branch's copy of the run counts only when no release-branch run exists
    expect(ciPassed([run('futa0.5-online', '2026-12-03T00:00:00Z', 'completed', 'failure'), run('claude/x', '2026-12-03T01:00:00Z', 'completed', 'success')])).toBe(false);
    expect(ciPassed([run('claude/x', '2026-12-03T01:00:00Z', 'completed', 'success')])).toBe(true);
  });

  it('is the same rule as the publish gate\'s (read from the workflow)', () => {
    const gate = readFileSync(join(repo, '.github/workflows/futasaku04-preview.yml'), 'utf8');
    expect(gate).toContain('select(.head_branch == "futa0.5-online" or .head_branch == "live")] | if length > 0 then . else $all end)');
    expect(gate).toContain('| sort_by(.created_at) | last');
  });
});

describe('the workflows use it', () => {
  const ci = readFileSync(join(repo, '.github/workflows/ci.yml'), 'utf8');
  const job = (text: string, name: string): string => {
    const from = text.indexOf(`\n  ${name}:\n`);
    expect(from, name).toBeGreaterThan(-1);
    const rest = text.slice(from + 1);
    const next = rest.slice(1).search(/\n  [a-z0-9-]+:\n/);
    return next < 0 ? rest : rest.slice(0, next + 1);
  };

  it('CI decides once, in a job of its own, with the script', () => {
    const scope = job(ci, 'scope');
    expect(scope).toContain('run: node scripts/ci-scope.mjs');
    expect(scope).toContain('studio_only: ${{ steps.scope.outputs.studio_only }}');
    expect(scope).toContain('studio_touched: ${{ steps.scope.outputs.studio_touched }}');
    expect(scope).toContain('BEFORE: ${{ github.event.before }}');
  });

  it('the unit tests and the default builds always run', () => {
    const check = job(ci, 'check');
    expect(check).not.toMatch(/\n {4}(if|needs):/);
    expect(check).toContain('- run: npm run check');
    expect(check).toContain('- run: npm run web:build && node scripts/check-channel-assets.mjs');
  });

  it('the game\'s builds and suites are skipped only on a studio-only push', () => {
    for (const name of ['build-futa04', 'build-futa05-sphere', 'build-futa05-challenges', 'google-return', 'online-presence-journey']) {
      const j = job(ci, name);
      expect(j, name).toContain("\n    needs: scope\n    if: needs.scope.outputs.studio_only != 'true'\n");
    }
    // the two suite matrices need those builds, so they are skipped with them and never run without
    expect(job(ci, 'browser')).toContain('needs: [build-futa04, build-futa05-sphere]');
    expect(job(ci, 'browser-release')).toContain('needs: [build-futa04, build-futa05-challenges, build-futa05-sphere]');
    // no suite was taken out of either list to make this cheaper
    // 25 since 2026-12-04: back-gesture and back-gesture-ios joined (the phone's Back closes a sheet).
    // 27 since 2026-12-05: space-backdrop and space-backdrop-ios joined (the stars are never copied).
    // 28 since 2026-12-08: planet-skins-live joined (skins are live: the planet proof at the live address).
    // 30 since 2026-12-12: music and music-ios joined (the game's music, on /test only: owner, 2026-12-12).
    // 31 since 2026-12-12: notch-clearance joined (a window's Close key is never under the notch or the logo).
    // 33 since 2026-12-13: eight-details and eight-details-ios joined (the eight details of feel, each proven in the built game).
    // 34 since 2026-12-13: light-kit joined (the shadow and light pass: keys lit from above, fields recessed, windows untouched).
    // 36 since 2026-12-14: sphere-warm and sphere-warm-ios joined (the planet's ground worked out while the game downloads).
    // 37 since 2026-12-15: app-back joined (Android's Back button inside the app).
    // 39 since 2026-12-16: desktop-input and desktop-input-ios joined (the desktop's mouse and keys).
    // 41 since 2026-12-17: owned-set-match (a bought set is worn in the match) and board-readability
    // (empty ground sits deeper than every set) joined.
    // 60 since 2026-12-24: rotation's tablet half became suites of its own (17 minutes in one, on GitHub).
    // 62 since 2026-12-24: the end of a match on a plane (owner's report), both engines.
    // 64 since 2026-12-27: Face Down against the computer, both engines.
    // 66 since 2026-12-27: the new player's three games, both engines.
    // 72 since 2026-12-31: the smart bulb, both engines. 74 since 2027-01-01: the light fits its card, both engines;
    // 73 the same day: `turn-guide` went with the round key's "?", which the bulb replaced (`bulb` covers it).
    // 70 since 2026-12-31: the first three games without words, both engines.
    // 68 since 2026-12-27: ranked, two real players, both engines.
    // 58 since 2026-12-24: wander joined (random walks over the whole game).
    // 57 since 2026-12-24: rotation and rotation-ios joined (every screen survives turning the phone).
    // 55 since 2026-12-24: pact-mode and pact-mode-ios left with PACT (owner: dropped).
    // 57 since 2026-12-22: hand-window and hand-window-ios joined (the match window on a phone).
    // 55 since 2026-12-22: menu-family and menu-family-ios joined (one key column, one title size).
    // 53 since 2026-12-22: card-objects and card-objects-ios joined (solid cards, foil that follows a tilt).
    // 51 since 2026-12-22: descent and descent-ios joined (the globe lands on the board).
    // 49 since 2026-12-22: win-scene and win-scene-ios joined (win-finish since 2027-01-01: where a finished board goes).
    // 47 since 2026-12-22: depth-board and depth-board-ios joined (the board with depth, /test only).
    // 45 since 2026-12-20: doorways and doorways-ios joined (a surface grows out of the key that
    // opened it, measured in both engines).
    // 75: the inbox, in both engines (2027-01-01).
    expect(job(ci, 'browser').match(/- \{ suite: /g)?.length).toBe(75);
    // 22 since 2026-12-05: tap-budget joined (redraws and page changes per tap, performance pass).
    // 23 since 2026-12-14: online-no-answer joined (no online key is silent when the server fails).
    expect(job(ci, 'browser-release').match(/- \{ suite: /g)?.length).toBe(23);
  });

  it('the studio has a job of its own: the published build, what it ships, and its browser suite', () => {
    const studio = job(ci, 'studio');
    expect(studio).toContain("\n    needs: scope\n    if: needs.scope.outputs.studio_touched == 'true'\n");
    expect(studio).toContain('CHANNEL=futa05 npm run web:build');
    expect(studio).toContain('CHANNEL=futa05 node scripts/check-channel-assets.mjs');
    expect(studio).toContain('web/e2e/content-studio.ts');
  });

  it('the extra regressions and the server deploy step aside for a studio-only push, by the same script', () => {
    for (const name of ['extra-regressions.yml', 'deploy-server.yml']) {
      const text = readFileSync(join(repo, '.github/workflows', name), 'utf8');
      expect(job(text, 'scope'), name).toContain('run: node scripts/ci-scope.mjs');
      expect(text, name).toMatch(/\n {4}needs: scope\n {4}if: needs\.scope\.outputs\.studio_only != 'true'\n/);
    }
    // The server deploy compares each real change with "the last commit this workflow ran green on".
    // So it may only step aside when its own run on the commit before was green too: then a skipped
    // run still means "the same server as a commit whose server is deployed".
    const deploy = readFileSync(join(repo, '.github/workflows/deploy-server.yml'), 'utf8');
    expect(job(deploy, 'scope')).toContain('ALSO_PASSED: deploy-server.yml');
    expect(deploy).toContain('runs?branch=futa0.5-online&status=success&per_page=30');
    expect(workflowsToPass('deploy-server.yml')).toEqual(['ci.yml', 'deploy-server.yml']);
    expect(workflowsToPass(undefined)).toEqual(['ci.yml']);
    expect(workflowsToPass('')).toEqual(['ci.yml']);
    expect(workflowsToPass('ci.yml, deploy-server.yml ../x.yml')).toEqual(['ci.yml', 'deploy-server.yml']);
    // the publish itself is never skipped: it is how the studio reaches the site
    const publish = readFileSync(join(repo, '.github/workflows/futasaku04-preview.yml'), 'utf8');
    expect(publish).not.toContain('ci-scope');
  });
});
