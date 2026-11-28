// CLIP STUDIO — write the puzzle set (script tool; not part of the game).
//
//   npx tsx scripts/clip-find.ts
//   npx tsx scripts/clip-find.ts --games=160 --limit=50 --seed=12345
//
// Plays hard-bot games with the real engine and writes one small JSON per puzzle plus an index.
// The files live under web/public/clip-puzzles/; the live build deletes that folder, and only the
// futa-test build ships it (see web/vite.config.ts).
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CLIP_LEVELS, clipSeed, findPositions, toPuzzle } from '../src/clip/finder.js';
import type { ClipFinderOptions } from '../src/clip/finder.js';
import { CLIP_PUZZLE_VERSION, verifyPuzzle } from '../src/clip/puzzle.js';
import type { ClipPuzzle } from '../src/clip/puzzle.js';

const OUT = fileURLToPath(new URL('../web/public/clip-puzzles/', import.meta.url));

const arg = (name: string, fallback: number): number => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.slice(name.length + 3)) : fallback;
};

const options: ClipFinderOptions = {
  games: arg('games', 110),
  firstSeed: arg('seed', 0x51c0ffee),
  limit: arg('limit', 50),
  marginMin: arg('margin', 2.5),
  perBoard: arg('per-board', 3),
  levels: DEFAULT_CLIP_LEVELS,
};

const started = Date.now();
const scan = findPositions(options);
if (scan.found.length < options.limit!) {
  throw new Error(`clip finder found only ${scan.found.length} positions in ${scan.games} games; raise --games`);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const puzzles: ClipPuzzle[] = [];
for (let i = 0; i < scan.found.length; i++) {
  const id = `p${String(i + 1).padStart(3, '0')}`;
  const puzzle = toPuzzle(scan.found[i]!, id);
  const check = verifyPuzzle(puzzle);
  if (!check.ok) throw new Error(`${id}: ${check.reason}`);
  puzzles.push(puzzle);
  writeFileSync(OUT + `${id}.json`, JSON.stringify(puzzle) + '\n');
}

const index = {
  version: CLIP_PUZZLE_VERSION,
  count: puzzles.length,
  puzzles: puzzles.map((p) => ({
    id: p.id,
    file: `${p.id}.json`,
    difficulty: p.difficulty,
    level: p.level,
    seed: p.seed,
    answer: p.answer.t,
    margin: Number(p.metrics.margin.toFixed(2)),
    hand: p.metrics.hand,
    visual: p.metrics.visual,
  })),
};
writeFileSync(OUT + 'index.json', JSON.stringify(index, null, 1) + '\n');

const byDifficulty = puzzles.reduce<Record<string, number>>((acc, p) => ((acc[p.difficulty] = (acc[p.difficulty] ?? 0) + 1), acc), {});
const boards = new Set(puzzles.map((p) => p.level ?? 'classic'));
const kept = readdirSync(OUT).filter((n) => n.endsWith('.json') && n !== 'index.json').length;
console.log(
  [
    `clip finder: ${scan.found.length} puzzles kept from ${scan.games} games (${scan.positions} readable positions inspected)`,
    `difficulty: ${JSON.stringify(byDifficulty)}; boards: ${boards.size}; files: ${kept}`,
    `seed base ${options.firstSeed}; levels ${DEFAULT_CLIP_LEVELS.length} campaign + classic; first seed sample ${clipSeed(options.firstSeed!, 0, 0)}`,
    `took ${((Date.now() - started) / 1000).toFixed(1)} s -> ${OUT}`,
  ].join('\n'),
);
