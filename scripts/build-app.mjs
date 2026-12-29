#!/usr/bin/env node
// THE GAME FOR THE IPHONE AND ANDROID APPS (official launch, owner 2026-12-14; docs/publish/APPS.md).
//
//   VITE_DUEL_API_URL=… VITE_SUPABASE_URL=… VITE_SUPABASE_ANON_KEY=… npm run app:build
//
// The apps carry exactly the live game: the same `futa05` build the website gets, with the same three
// public online values (the GitHub Actions variables of the same names; they are public by design and
// already inside every page of futasaku.com). What differs inside an app is decided while it RUNS, in
// one place (web/src/platform/platform.ts): no offline worker, links point at www.futasaku.com,
// sign-in by email code only, no "add to Home Screen" invitation. No separate channel is needed: the
// app's WebView has its own storage, apart from the browser's.
//
// Output: apps/shell/www (git-ignored), which apps/shell/capacitor.config.json names as its webDir.
// The Art Lab and Content Studio pages are website-only tools and are not built here.
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = fileURLToPath(new URL('../apps/shell/www', import.meta.url));
const required = ['VITE_DUEL_API_URL', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'];
const missing = required.filter((key) => !(process.env[key] ?? '').trim());
if (missing.length > 0) {
  console.error(`app:build needs ${missing.join(', ')} (the same values as the website's GitHub Actions variables).`);
  process.exit(1);
}
for (const key of ['VITE_DUEL_API_URL', 'VITE_SUPABASE_URL']) {
  if (!process.env[key].trim().startsWith('https://')) {
    console.error(`${key} must be an https address: an app cannot reach a local or plain-http server.`);
    process.exit(1);
  }
}
if (existsSync(out)) rmSync(out, { recursive: true, force: true });
const env = { ...process.env, CHANNEL: 'futa05', VITE_FIND_OPPONENT: '1', BUILD_DIR: out, APP_BUILD: '1' };
const run = (args) => {
  const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
};
run(['./node_modules/vite/bin/vite.js', 'build', '--config', 'web/vite.config.ts', '--outDir', out, '--emptyOutDir']);
// The Clip Studio (a staging marketing tool the website build carries) is not part of the app.
for (const tool of ['clip', 'clip-puzzles']) rmSync(join(out, tool), { recursive: true, force: true });
// The same asset check the website's publish runs, pointed at the app's copy.
run(['scripts/check-channel-assets.mjs']);
console.log(`\nThe app's game is in ${out}. Next: cd apps/shell && npx cap sync`);
