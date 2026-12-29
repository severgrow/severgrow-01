// FACE DOWN, bot against bot (docs/game/FACE-DOWN.md): does bluffing pay, does reading a player pay, how good is the opponent.
// The first study (8,200 matches, 2026-12-26) used the simpler bot in commit d0c32e9f.
//   npx tsx src/sim/facedown.ts --a='{"honest":0}' --b='{"honest":1}' --from=0 --games=20     one JSON line per match;
//   each deal is played twice with the seats swapped, and `a` says which seat had style a. --report=<folder> reads them.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { scores } from '../engine/index.js';
import type { Player } from '../engine/index.js';
import { decideFace } from '../bots/facedown.js';
import type { FaceStyle } from '../bots/facedown.js';
import { botSeed } from '../bots/levels.js';
import { applyFace, fightsOf, openFaceDown, viewFace } from '../facedown/index.js';

export type FaceMatch = { seed: number; first: Player; winner: Player | null; end: string; turns: number; scores: [number, number]; lead: number[]; fights: { by: Player; chance: number; won: boolean }[] };
export const playFace = (seed: number, who: [FaceStyle, FaceStyle]): FaceMatch => {
  let s = openFaceDown(seed), i = 0;
  const first = s.turnPlayer, lead: number[] = [], fights: FaceMatch['fights'] = [];
  while (s.phase !== 'GAME_OVER') {
    const p = s.turnPlayer, d = decideFace(viewFace(s, s.actor), botSeed(seed, 9, s.turnNumber, i++), who[p]);
    const here = fightsOf(s, d.action).filter((f) => f.hidden);
    if (here.length) fights.push({ by: p, chance: +d.chance.toFixed(2), won: here.every((f) => f.won) });
    s = { ...applyFace(s, d.action), history: [] };
    if (s.turnPlayer === p && s.phase !== 'GAME_OVER') continue;
    const sc = scores(s);
    lead.push(Math.sign(sc[0] - sc[1]));
  }
  return { seed, first, winner: s.result!.winner, end: s.result!.reason, turns: lead.length, scores: scores(s), lead, fights };
};

const pc = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : '-');
export const report = (rows: readonly (FaceMatch & { a: Player })[]): string => {
  const n = rows.length, won = rows.filter((r) => r.winner !== null), f = rows.flatMap((r) => r.fights), t = rows.map((r) => r.turns).sort((x, y) => x - y);
  const flips = (l: number[]) => { const b = l.filter(Boolean); return b.filter((x, i) => i > 0 && x !== b[i - 1]).length; };
  const back = won.filter((r) => { const h = r.lead[Math.floor(r.turns / 2)]!; return h !== 0 && (h > 0 ? 0 : 1) !== r.winner; }).length;
  return `n ${n} A wins ${pc(won.filter((r) => r.winner === r.a).length, won.length)} | turns ${t[Math.floor(n / 10)]}/${t[Math.floor(n / 2)]}/${t[Math.floor((9 * n) / 10)]} surround ${pc(rows.filter((r) => r.end.includes('strangle')).length, n)} first ${pc(won.filter((r) => r.winner === r.first).length, won.length)} lead changes ${(rows.reduce((x, r) => x + flips(r.lead), 0) / n).toFixed(1)} back ${pc(back, won.length)} | fights ${(f.length / n).toFixed(1)} won ${pc(f.filter((x) => x.won).length, f.length)} unsure ${pc(f.filter((x) => x.chance > 0.3 && x.chance < 0.7).length, f.length)}`;
};

if (process.argv[1]?.endsWith('facedown.ts')) {
  const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  if (arg('report')) {
    const sets = new Map<string, (FaceMatch & { a: Player })[]>();
    for (const f of readdirSync(arg('report')!).filter((x) => x.endsWith('.jsonl')).sort()) sets.set(f.replace(/-\d+\.jsonl$/, ''), [...(sets.get(f.replace(/-\d+\.jsonl$/, '')) ?? []), ...readFileSync(join(arg('report')!, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as FaceMatch & { a: Player })]);
    for (const [k, v] of sets) console.log(k.padEnd(20), report(v));
  } else {
    const a = JSON.parse(arg('a') ?? '{}') as FaceStyle, b = JSON.parse(arg('b') ?? '{}') as FaceStyle, from = Number(arg('from') ?? 0);
    for (let g = from; g < from + Number(arg('games') ?? 2); g++) console.log(JSON.stringify({ ...playFace(950_000 + (g >> 1), g % 2 ? [b, a] : [a, b]), a: g % 2 }));
  }
}
