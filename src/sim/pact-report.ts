// PACT balance report (docs/PACT.md, Phase 1): reads the .jsonl lines of src/sim/pact-balance.ts
// and prints the table against the brief's targets, plus a JSON summary next to the lines.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PACTS } from '../pact/index.js';

type Plain = { job: 'plain'; bot?: number; g: number; reason: string; scores: [number, number]; winner: 0 | 1 | null; done: [string[], string[]] };
type Chased = {
  job: 'chase'; bot?: number; g: number; pact: string; seat: 0 | 1; reason: string; base: [number, number]; baseWinner: 0 | 1 | null;
  status: string; at: number | null; pts: number; winner: 0 | 1 | null;
};
type Duel = {
  job: 'duel'; bot?: number; g: number; picks: [string, string]; statuses: string[]; reason: string; baseWinner: 0 | 1 | null;
  ending: { kind: 'score'; base: [number, number]; pact: [number, number]; totals: [number, number]; winner: 0 | 1 | null } | { kind: 'strangle'; winner: 0 | 1 | null; pact: [number, number] };
};

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const pct = (x: number) => (Number.isNaN(x) ? '  - ' : `${Math.round(x * 100)}%`.padStart(4));
const num = (x: number, d = 1) => (Number.isNaN(x) ? '-' : (x >= 0 ? '+' : '') + x.toFixed(d));
const scoreEnd = (reason: string) => reason !== 'strangle' && reason !== 'double_strangle';
const winVal = (w: 0 | 1 | null, seat: 0 | 1) => (w === null ? 0.5 : w === seat ? 1 : 0);
const done = (status: string) => status === 'punched' || status === 'kept';

/**
 * The difficulty band a pact's value promises (the brief: easy 50-60%, harder 30-40%, hardest
 * 20-30%). pact-0.9 (owner, 2026-12-19: pacts pay 3-6) keeps the bands of pact-0.7/0.8 three values
 * lower: V3 50-60% ... V6 20-30%; 6 is the ceiling, so a rarer pact is V6 too.
 */
export const BAND: Record<number, [number, number]> = { 3: [0.5, 0.6], 4: [0.4, 0.5], 5: [0.3, 0.4], 6: [0.2, 0.3] };
/** The value whose band a completion rate falls in (or the nearest). */
export const valueFor = (p: number): number => (p >= 0.5 ? 3 : p >= 0.4 ? 4 : p >= 0.3 ? 5 : 6);
// ---------- the report ----------

export const report = (dir: string) => {
  const lines = readdirSync(dir)
    .filter((f) => f.endsWith('.jsonl'))
    .flatMap((f) => readFileSync(join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Plain | Chased | Duel));
  const twinKey = (bot: number | undefined, g: number) => `${bot ?? 7}|${g}`;
  const plain = new Map<string, Plain>();
  for (const l of lines) if (l.job === 'plain') plain.set(twinKey(l.bot, l.g), l);
  const bots = [...new Set(lines.map((l) => l.bot ?? 7))].sort((a, b) => a - b);
  const chased = lines.filter((l): l is Chased => l.job === 'chase');
  const duels = lines.filter((l): l is Duel => l.job === 'duel');
  const plainScored = [...plain.values()].filter((p) => scoreEnd(p.reason));

  const rows = PACTS.map((d) => {
    const notPursued = mean(plainScored.flatMap((p) => [0, 1].map((s) => (p.done[s]!.includes(d.id) ? 1 : 0))));
    const freeBot = bots.map((b) => mean(plainScored.filter((p) => (p.bot ?? 7) === b).flatMap((p) => [0, 1].map((s) => (p.done[s]!.includes(d.id) ? 1 : 0)))));
    const gs = chased.filter((c) => c.pact === d.id);
    const sc = gs.filter((c) => scoreEnd(c.reason));
    const twinOf = (c: Chased) => plain.get(twinKey(c.bot, c.g));
    const twinned = gs.filter((c) => twinOf(c));
    return {
      id: d.id, name: d.name, goal: d.goal, kind: d.kind, value: d.value, notPursued, freeBot,
      n: gs.length,
      p: mean(sc.map((c) => (done(c.status) ? 1 : 0))),
      at: mean(sc.filter((c) => c.at !== null).map((c) => c.at!)),
      cost: mean(twinned.map((c) => {
        const p = twinOf(c)!;
        const o = c.seat === 0 ? 1 : 0;
        return p.scores[c.seat] - p.scores[o] - (c.base[c.seat] - c.base[o]);
      })),
      winPlain: mean(twinned.map((c) => winVal(twinOf(c)!.winner, c.seat))),
      win: mean(gs.map((c) => winVal(c.winner, c.seat))),
      strangle: mean(gs.map((c) => (scoreEnd(c.reason) ? 0 : 1))),
      perBot: bots.map((b) => mean(sc.filter((c) => (c.bot ?? 7) === b).map((c) => (done(c.status) ? 1 : 0)))),
    };
  });

  // Duels: pacts as a share of the final score, and how often they change the winner
  const ds = duels.filter((d) => d.ending.kind === 'score');
  const perSeat = ds.flatMap((d) => [0, 1].map((s) => ({ base: (d.ending as { base: number[] }).base[s]!, pact: d.ending.pact[s]!, total: (d.ending as { totals: number[] }).totals[s]! })));
  const duel = {
    n: duels.length,
    strangle: mean(duels.map((d) => (d.ending.kind === 'strangle' ? 1 : 0))),
    base: mean(perSeat.map((x) => x.base)),
    pact: mean(perSeat.map((x) => x.pact)),
    absPact: mean(perSeat.map((x) => Math.abs(x.pact))),
    total: mean(perSeat.map((x) => x.total)),
    winnerTotal: mean(ds.map((d) => Math.max(...(d.ending as { totals: number[] }).totals))),
    winnerPact: mean(ds.map((d) => {
      const e = d.ending as { totals: [number, number]; pact: [number, number] };
      return e.totals[0] >= e.totals[1] ? e.pact[0] : e.pact[1];
    })),
    flipped: mean(ds.map((d) => (d.ending.winner !== d.baseWinner ? 1 : 0))),
  };

  // ---------- print ----------
  const out: string[] = [];
  out.push(`PACT balance — ${plain.size} plain games, ${chased.length} chased, ${duels.length} duels; bots ${bots.join(', ')} (each plays itself)`);
  out.push('');
  out.push(`pact       kind V  free  chase  band      EV    cost  win(plain>pact)  lift   settles  chase by bot ${bots.join('/')}   free by bot`);
  for (const r of rows) {
    const band = BAND[r.value];
    const inBand = !band ? '?   ' : r.p >= band[0] - 0.03 && r.p <= band[1] + 0.03 ? 'ok ' : r.p > band[1] ? 'EASY' : 'HARD';
    out.push(
      `${r.id.padEnd(10)} ${r.kind.padEnd(4)} ${String(r.value).padStart(2)}  ${pct(r.notPursued)}  ${pct(r.p)}  ${inBand.padEnd(4)}(${valueFor(r.p)}) ${num(r.value * r.p - r.cost).padStart(5)}  ${num(-r.cost).padStart(5)}  ${pct(r.winPlain)}>${pct(r.win)}  ${num((r.win - r.winPlain) * 100, 0).padStart(4)}pt   ${Number.isNaN(r.at) ? ' -  ' : r.at.toFixed(1).padStart(4)}    ${r.perBot.map(pct).join('/')}   ${r.freeBot.map(pct).join('/')}`,
    );
  }
  out.push('');
  out.push('free = made without trying from turn 3 on (plain play); chase = made when going for it from turn 3; band = target for its V (value it fits in brackets)');
  out.push('EV = plate points minus base points given up, per match; cost = change in base-score margin; settles = own turn a goal was met or a vow broken');
  out.push('');
  out.push(`Full PACT duels (both chase, no calls or raises; ${ds.length} score endings, Strangle ${pct(duel.strangle)}):`);
  out.push(`  per player: base ${duel.base.toFixed(1)}, pact ${num(duel.pact)} (size ${duel.absPact.toFixed(1)}), final ${duel.total.toFixed(1)}; winner final ${duel.winnerTotal.toFixed(1)} of which pact ${num(duel.winnerPact)}`);
  out.push(`  pact share of a final score: ${pct(duel.absPact / duel.total)}; pacts changed the winner in ${pct(duel.flipped)} of score endings`);
  const text = out.join('\n');
  console.log(text);
  writeFileSync(join(dir, 'summary.json'), JSON.stringify({ rows, duel }, null, 1));
  writeFileSync(join(dir, 'summary.txt'), text + '\n');
};
