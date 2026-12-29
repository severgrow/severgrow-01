#!/usr/bin/env node
// WHAT A PUSH CAN BREAK (owner, 2026-12-03: "for studio pushes just studio checks").
//
// A push to staging used to cost about 260 machine-minutes whatever it changed: 52 CI jobs, 15
// extra regressions, and two jobs that wait for them. The Content Studio is a separate page that the
// game never imports (tests/ci-scope.test.ts holds that), so a push that changes only its files
// cannot break a game suite. For such a push CI runs the unit tests, the default builds and the
// studio's own job, and the game's browser suites, the extra regressions and the server deploy
// step aside.
//
// IN DOUBT, EVERYTHING RUNS. A push is "studio only" when ALL of this is true:
//   - it is a push (not a pull request or a manual run) on top of an earlier commit of the branch;
//   - GitHub's comparison of the two commits is a plain step forward with a complete file list;
//   - every changed file (both names of a renamed one) is a studio file;
//   - the commit before the push passed CI. Otherwise a studio push made after a failed game push
//     would publish game code that no suite passed; this run then checks everything for both.
//     (The server deploy also asks that its own run passed on that commit: ALSO_PASSED. Otherwise a
//     server change whose deploy failed would be counted as deployed by the skipped run after it.)
// By induction a commit that passed a studio-only run is a fully checked commit plus studio files.
//
// One script for three workflows (ci.yml, extra-regressions.yml, deploy-server.yml), so they cannot
// disagree about which files are the studio.
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The Content Studio: folders end in "/", files are exact. Nothing the game is built from. */
export const STUDIO_PATHS = Object.freeze([
  'src/studio/',
  'web/src/studio/',
  'web/content/',
  'web/studio-data/',
  'tests/studio/',
  'web/tests/studio-route.test.ts',
  'web/e2e/content-studio.ts',
  'web/vite.studio.config.ts',
  'scripts/studio-export.ts',
  'scripts/studio-find.ts',
  'scripts/build-studio.mjs',
  'docs/tools/CONTENT-STUDIO.md',
]);

export const isStudioPath = (file) => STUDIO_PATHS.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p));

/**
 * Did CI pass on a commit? The publish gate's own rule (futasaku04-preview.yml): the release
 * branches' newest run decides; another branch's copy counts only when there is none.
 */
export const ciPassed = (runs) => {
  const all = Array.isArray(runs) ? runs : [];
  const release = all.filter((r) => r.head_branch === 'futa0.5-online' || r.head_branch === 'live');
  const last = (release.length ? release : all).slice().sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).at(-1);
  return !!last && last.status === 'completed' && last.conclusion === 'success';
};

/**
 * @param {{ event: string, before: string, status?: string, truncated?: boolean, baseCiPassed?: boolean,
 *           files?: { filename: string, previous_filename?: string }[] | null }} o
 * @returns {{ studioOnly: boolean, studioTouched: boolean, reason: string }}
 */
export const scopeOf = (o) => {
  // in doubt the studio's own job runs too
  const everything = (reason) => ({ studioOnly: false, studioTouched: true, reason });
  if (o.event !== 'push') return everything(`a ${o.event} run always checks everything`);
  if (!/^[0-9a-f]{40}$/.test(o.before ?? '') || /^0+$/.test(o.before)) return everything('a new branch has no earlier commit to compare with');
  if (!Array.isArray(o.files)) return everything('the list of changed files could not be read');
  if (o.status !== 'ahead') return everything(`the push is not a plain step forward from the commit before it (${o.status ?? 'unknown'})`);
  if (o.truncated) return everything('the list of changed files is too long to trust');
  const names = o.files.flatMap((f) => [f.filename, f.previous_filename]).filter((n) => typeof n === 'string' && n.length > 0);
  if (!names.length) return everything('the push changes no file');
  const other = names.find((n) => !isStudioPath(n));
  if (other !== undefined) return { studioOnly: false, studioTouched: names.some(isStudioPath), reason: `the push changes ${other}, which is not a Content Studio file` };
  if (!o.baseCiPassed) return everything('only Content Studio files changed, but the commit before this push has not passed CI, so this run checks everything for both');
  return { studioOnly: true, studioTouched: true, reason: `only Content Studio files changed (${o.files.length})` };
};

/** The workflows whose newest run on the commit before the push must have passed: CI, and any named in ALSO_PASSED. */
export const workflowsToPass = (also) => ['ci.yml', ...String(also ?? '').split(/[\s,]+/).filter((name) => /^[a-z0-9-]+\.yml$/.test(name) && name !== 'ci.yml')];

const api = async (path) => {
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${path}`);
  return res.json();
};

const main = async () => {
  const event = process.env.GITHUB_EVENT_NAME ?? '';
  const before = process.env.BEFORE ?? '';
  const sha = process.env.GITHUB_SHA ?? '';
  let scope;
  try {
    if (event !== 'push' || !/^[0-9a-f]{40}$/.test(before) || /^0+$/.test(before)) scope = scopeOf({ event, before });
    else {
      const compare = await api(`/compare/${before}...${sha}?per_page=1`);
      const files = Array.isArray(compare.files) ? compare.files : null;
      // GitHub lists at most 300 files for a comparison
      const draft = scopeOf({ event, before, status: compare.status, files, truncated: !!files && files.length >= 300, baseCiPassed: true });
      // (the second question is only asked when its answer matters)
      if (!draft.studioOnly) scope = draft;
      else {
        let passed = true;
        for (const workflow of workflowsToPass(process.env.ALSO_PASSED)) {
          const runs = await api(`/actions/workflows/${workflow}/runs?head_sha=${before}&per_page=20`);
          passed &&= ciPassed(runs.workflow_runs);
        }
        scope = scopeOf({ event, before, status: compare.status, files, baseCiPassed: passed });
      }
    }
  } catch (err) {
    scope = { studioOnly: false, studioTouched: true, reason: `the change could not be read (${err instanceof Error ? err.message : err}), so everything runs` };
  }
  const lines = `studio_only=${scope.studioOnly}\nstudio_touched=${scope.studioTouched}\n`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines);
  console.log(lines.trim());
  console.log(`::notice title=${scope.studioOnly ? 'Content Studio checks only' : 'All checks'}::${scope.reason}`);
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
