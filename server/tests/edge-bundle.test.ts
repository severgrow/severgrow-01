// The server that runs is supabase/functions/duel/bundle.ts, built from server/src. A change to the source without a rebuild
// used to be noticed only when the server was about to be deployed (2026-12-29).
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('the committed server bundle is what the source builds', () => {
  const run = spawnSync(process.execPath, ['server/scripts/build-edge.mjs', '--check'], { encoding: 'utf8' });
  expect(run.stderr).toBe('');
  expect(run.status).toBe(0);
}, 60_000);
