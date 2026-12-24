// EVERY FILE A GAME WITHOUT A CONNECTION CAN ASK FOR (owner, 2026-12-24, on a plane). Written into the
// build as `offline.json`; the offline worker (public/futa04-sw.js, `keep`) fetches the ones a device does
// not have yet, quietly, after the page has settled (src/platform/keep-offline.ts).
//
// It is read from the finished build, starting at the page itself, so a new part of the game is on the list
// the day it is written and the owner's tools (clip studio, art lab) never are.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { contentVersion } from '../build-asset-versions.js';
import { entryOf } from '../src/logic/fresh-shell.js';

/** `files`: address from the game's folder -> its content's version, or 0 when the name already carries it. */
export type OfflineList = { entry: string | null; files: Record<string, string | 0> };

/** Folders the game reads by name while it plays (the build does not hash them). */
const PLAIN_FOLDERS = ['hardware', 'audio/fx'];
/** Code before sounds before pictures: what is kept first matters most if the connection goes. */
const rank = (file: string): number => (/\.(?:js|css|json|woff2)$/.test(file) ? 0 : /\.mp3$/.test(file) ? 1 : 2);

export const offlineList = (dir: string): OfflineList => {
  const page = readFileSync(resolve(dir, 'index.html'), 'utf8');
  const built = new Set(existsSync(resolve(dir, 'assets')) ? readdirSync(resolve(dir, 'assets')) : []);
  const reached = new Set<string>();
  const follow = (text: string): void => {
    for (const [name] of text.matchAll(/[\w.@-]+\.[a-z0-9]+/gi)) {
      if (!built.has(name) || reached.has(name)) continue;
      reached.add(name);
      if (/\.(?:js|css)$/.test(name)) follow(readFileSync(resolve(dir, 'assets', name), 'utf8'));
    }
  };
  follow(page);
  const files: [string, string | 0][] = [...reached].map((name) => [`assets/${name}`, 0]);
  for (const folder of PLAIN_FOLDERS) {
    const at = resolve(dir, folder);
    if (!existsSync(at)) continue;
    for (const name of readdirSync(at)) files.push([`${folder}/${name}`, contentVersion(readFileSync(resolve(at, name)))]);
  }
  files.sort(([a], [b]) => rank(a) - rank(b) || (a < b ? -1 : 1));
  return { entry: entryOf(page), files: Object.fromEntries(files) };
};
