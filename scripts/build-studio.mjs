// Build the CONTENT STUDIO into web/dist/content/ (served at /content/ and /test/content/).
//
// Run by `npm run web:build` after the game is built, exactly like the Art Lab. It is a separate
// Vite build (web/vite.studio.config.ts), so the game's own files are the same bytes with or
// without it. Only the live game's channel carries the studio; every other channel skips it.
//
//   node scripts/build-studio.mjs            # as part of web:build (CHANNEL=futa05 only)
//   node scripts/build-studio.mjs --force    # build it whatever the channel (local checks)
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const force = process.argv.includes('--force');
if (!force && (process.env.CHANNEL ?? '') !== 'futa05') {
  console.log(`content studio: skipped (CHANNEL=${process.env.CHANNEL ?? ''}; the studio ships with the live game only)`);
  process.exit(0);
}
if (!existsSync('web/dist/index.html')) {
  console.error('content studio: build the game first (web/dist is missing)');
  process.exit(1);
}
execFileSync(process.execPath, ['./node_modules/vite/bin/vite.js', 'build', '--config', 'web/vite.studio.config.ts'], { stdio: 'inherit' });
