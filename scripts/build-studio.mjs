// Build the CONTENT STUDIO into web/dist/content/ (published at the site root, at /content/).
//
// Run by `npm run web:build` after the game is built, exactly like the Art Lab. It is a separate
// Vite build (web/vite.studio.config.ts), so the game's own files are the same bytes with or
// without it. Only the live game's channel carries the studio; every other channel skips it.
//
//   node scripts/build-studio.mjs            # as part of web:build (CHANNEL=futa05 only)
//   node scripts/build-studio.mjs --force    # build it whatever the channel (local checks)
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync } from 'node:fs';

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

// THE STUDIO CARRIES ITS OWN COPY OF THE GAME'S SOUNDS. The game's sound engine fetches its takes
// from `audio/fx/` beside the page it runs on, so the studio's page needs them beside ITS page. It
// must not borrow the game's: at /content/ the game next door is the live one, which can be older.
cpSync('web/public/audio/fx', 'web/dist/content/audio/fx', { recursive: true });
const takes = readdirSync('web/dist/content/audio/fx').filter((name) => name.endsWith('.mp3')).length;
if (takes === 0) {
  console.error('content studio: no sound takes were copied (web/public/audio/fx is empty)');
  process.exit(1);
}
console.log(`content studio: ${takes} sound takes copied beside the page`);
