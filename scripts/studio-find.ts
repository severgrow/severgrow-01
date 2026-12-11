// CONTENT STUDIO — play the games and write the moment library (script tool; not part of the game).
//
//   npx tsx scripts/studio-find.ts --games=1200 --jobs=3
//   npx tsx scripts/studio-find.ts --games=3000 --jobs=4 --seed=12345
//   npx tsx scripts/studio-find.ts --games=40 --dry          # play and report, write nothing
//   npx tsx scripts/studio-find.ts --games=3000 --fresh      # do not carry over the moments already in the library
//   npx tsx scripts/studio-find.ts --from-raw=dir            # choose again from slices already played (slice-*.json), no games
//   npx tsx scripts/studio-find.ts --before=old.json         # the library whose moments stay (default: the one in place)
//
// Hard bots play each other on mixed campaign boards and the Practice board with the real engine.
// Every position is scored; the best of each kind is kept in web/studio-data/moments.json, which
// only the Content Studio's own build reads. Each kept moment is rebuilt and re-checked before it
// is written, so the file can never hold a position the rules would not produce.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_FIRST_SEED, chooseLibrary, countKinds, findMoments, indexEntry, retiredOf } from '../src/studio/finder.js';
import { exciting, measureBeats } from '../src/studio/excitement.js';
import { MOMENT_VERSION, verifyMoment } from '../src/studio/moments.js';
import type { Moment } from '../src/studio/moments.js';

const OUT = fileURLToPath(new URL('../web/studio-data/moments.json', import.meta.url));
const SELF = fileURLToPath(import.meta.url);

const arg = (name: string, fallback: number): number => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.slice(name.length + 3)) : fallback;
};
const text = (name: string): string | null => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const flag = (name: string): boolean => process.argv.includes(`--${name}`);

let games = arg('games', 1200);
const firstSeed = arg('seed', DEFAULT_FIRST_SEED);

// A child: play one slice of the run and write what it found.
const raw = text('raw');
if (raw) {
  const run = findMoments({ games, firstSeed, from: arg('from', 0) });
  writeFileSync(raw, JSON.stringify(run));
  process.exit(0);
}

const jobs = Math.max(1, Math.min(arg('jobs', 3), games));
const started = Date.now();
const fromRaw = text('from-raw');
const dir = fromRaw ?? mkdtempSync(join(tmpdir(), 'futasaku-studio-'));
const slices = Array.from({ length: jobs }, (_, j) => {
  const from = Math.floor((games * j) / jobs);
  const to = Math.floor((games * (j + 1)) / jobs);
  return { from, count: to - from, file: join(dir, `slice-${j}.json`) };
});
if (!fromRaw) await Promise.all(
  slices.map(
    (s) =>
      new Promise<void>((resolve, reject) => {
        const child = spawn(process.execPath, ['--import', 'tsx', SELF, `--games=${s.count}`, `--from=${s.from}`, `--seed=${firstSeed}`, `--raw=${s.file}`], { stdio: 'inherit' });
        child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`a finder process stopped with code ${code}`))));
      }),
  ),
);
const all: Moment[] = [];
let positions = 0;
// Played before (--from-raw): every slice file in the folder, however the games were split.
const files = fromRaw ? readdirSync(fromRaw).filter((f) => /^slice-\d+\.json$/.test(f)).sort().map((f) => join(fromRaw, f)) : slices.map((s) => s.file);
if (files.length === 0) throw new Error(`no slice-*.json in ${dir}`);
let played = 0;
for (const f of files) {
  const run = JSON.parse(readFileSync(f, 'utf8')) as { moments: Moment[]; positions: number; games: number };
  all.push(...run.moments);
  positions += run.positions;
  played += run.games;
}
if (fromRaw) games = played;
if (!fromRaw) rmSync(dir, { recursive: true, force: true });

// THE MOMENTS ALREADY IN THE LIBRARY ARE NOT LOST (unless --fresh): those not chosen again are
// saved apart as `retired`, so a plan saved from the library before still finds them, and no new
// deal picks them.
const beforeFile = text('before') ?? OUT;
const beforeLibrary = !flag('fresh') && existsSync(beforeFile) ? (JSON.parse(readFileSync(beforeFile, 'utf8')) as { moments: Moment[]; retired?: Moment[] }) : { moments: [] };
const before = [...beforeLibrary.moments, ...(beforeLibrary.retired ?? [])].map(({ beats: _beats, ...m }) => m as Moment);
const library = chooseLibrary(all);
const retired = retiredOf(before, library);
for (const m of [...library, ...retired]) {
  const check = verifyMoment(m);
  if (!check.ok) throw new Error(`${m.id}: ${check.reason}`);
  // the moves its clip shows, measured once here so the page need not replay every game
  m.beats = measureBeats(m);
}
const lively = library.filter((m) => exciting(m)).length;
const found = countKinds(all);
const kept = countKinds(library);
const file = { version: MOMENT_VERSION, firstSeed, games, positions, found, foundTotal: all.length, moments: library, retired };
if (!flag('dry')) {
  mkdirSync(fileURLToPath(new URL('../web/studio-data/', import.meta.url)), { recursive: true });
  writeFileSync(OUT, JSON.stringify(file) + '\n');
}
const puzzleSplit = library.filter((m) => m.kinds.includes('puzzle')).reduce<Record<string, number>>((acc, m) => ((acc[m.difficulty] = (acc[m.difficulty] ?? 0) + 1), acc), {});
console.log(
  [
    `studio finder: ${all.length} moments found in ${games} games (${positions} positions scored), ${library.length} kept`,
    `found by kind: ${JSON.stringify(found)}`,
    `kept by kind:  ${JSON.stringify(kept)}`,
    `kept Spot the Move positions: ${JSON.stringify(puzzleSplit)}`,
    `of the ${before.length} in the library before: ${before.length - retired.length} chosen again, ${retired.length} retired (saved apart, never dealt); exciting (no weak move): ${lively} of ${library.length}`,
    `best 10:`,
    ...library.slice(0, 10).map((m) => {
      const e = indexEntry(m);
      return `  ${e.id}  ${e.satisfaction.toFixed(1)}  ${e.kinds.join('+')}  ${e.level === null ? 'Practice board' : `campaign board ${e.level}`}  ${e.move}  swing ${e.swing >= 0 ? '+' : ''}${e.swing}  ${e.changed} tiles change  ${m.metrics.scoreBefore.join(':')} -> ${m.metrics.scoreAfter.join(':')}`;
    }),
    `took ${((Date.now() - started) / 1000).toFixed(0)} s with ${fromRaw ? 'no games played (chosen again from ' + files.length + ' files)' : jobs + ' processes'}${flag('dry') ? ' (dry run: nothing written)' : ` -> ${OUT}`}`,
  ].join('\n'),
);
