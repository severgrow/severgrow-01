#!/usr/bin/env node
// Builds the game for THE APP (Android and iOS; docs/NATIVE-APPS.md) into web/dist-native, the
// folder the native shell packs (capacitor.config.ts `webDir`).
//
// It is the live game (CHANNEL=futa05) with NATIVE_APP=1, so the page knows it runs inside the
// shell. Like every futa05 build it needs the three public online values; the build itself refuses
// to run without them (web/vite.config.ts), so an app can never ship without its server address:
//   VITE_DUEL_API_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
// In GitHub Actions they are the same repository variables the website build reads.
//
// Run: npm run native:build      then: npx cap sync
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'web/dist-native');
const env = { ...process.env, CHANNEL: 'futa05', NATIVE_APP: '1' };

const build = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--config', 'web/vite.config.ts', '--outDir', 'dist-native'], { cwd: root, env, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

// The finished folder is checked, not trusted: an app build that kept a website-only file, or lost
// the shell's code, is refused here rather than discovered on a phone.
const fail = (message) => { console.error(`native build check failed: ${message}`); process.exit(1); };
if (!existsSync(join(out, 'index.html'))) fail('no index.html');
for (const name of ['sw.js', 'futa04-sw.js', 'clip', 'clip-puzzles', 'content', 'art'])
  if (existsSync(join(out, name))) fail(`${name} must not ship in the app`);
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});
const files = walk(out);
const scripts = files.filter((f) => f.endsWith('.js')).map((f) => readFileSync(f, 'utf8'));
if (!scripts.some((s) => s.includes('appUrlOpen'))) fail('the shell code (native/mount.ts) is missing from the bundle');
if (scripts.some((s) => s.includes('serviceWorker.register') || s.includes('futa04-sw.js'))) fail('the app must not register a service worker');
const html = readFileSync(join(out, 'index.html'), 'utf8');
if (/Open Beta/i.test(html)) fail('the menu line still says "Open Beta"');
const bytes = files.reduce((sum, f) => sum + statSync(f).size, 0);
console.log(`native build ok: ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB in web/dist-native`);
