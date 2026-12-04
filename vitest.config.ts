import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';
import { inlineCss } from './web/build/inline-css.js';

// Load `.env` (git-ignored) when it exists, so the real-database integration suite in
// server/tests runs locally instead of skipping. In CI there is no `.env`, so DATABASE_URL stays
// unset and that suite skips — which is honest: it is separately pinned by `npm run server:db-test`.
// `loadEnvFile` does not overwrite variables already present in the environment.
if (existsSync('.env') && typeof process.loadEnvFile === 'function') process.loadEnvFile('.env');

export default defineConfig({
  // Feature stylesheets (`import css from './x.css?inline'`) load as their real text in tests, as in
  // the dev server. Without this, Vitest's default (CSS processing off) hands every CSS import an
  // empty string, and a test reading an injected stylesheet would silently read nothing.
  plugins: [inlineCss()],
  test: {
    // Bounded process workers also run in managed environments with restricted thread IPC.
    // One worker per core, 2 to 4: on a 4-core machine (CI's runners, the cloud sessions) the full
    // run takes 284 s instead of 513 s with 2 (measured 2026-12-04, 6,164 tests, all green both ways).
    // `npx vitest run --maxWorkers=2` still overrides it on a small or busy machine.
    pool: 'forks',
    maxWorkers: Math.min(4, Math.max(2, availableParallelism())),
    include: ['tests/**/*.test.ts', 'web/tests/**/*.test.ts', 'server/tests/**/*.test.ts', 'admin/tests/**/*.test.ts'],
    // Simulation-heavy tests (many bot games) need more than the 5s default on slow CI runners.
    testTimeout: 60_000,
  },
});
