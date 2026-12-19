// PACT bots (docs/PACT.md section 12): learns what the bots need from the balance games of
// src/sim/pact-balance.ts and writes it as plain data next to the code that reads it.
//
//   npx tsx src/sim/pact-reader-train.ts --dir=.tmp-probe/pact-07 [--write=1]
//
// - The Call It reading table (src/bots/pact/model.ts, READER): how often each public-play feature
//   showed with each pact, by own turn, in whole quarter-bits. Judged first on half the games with a
//   table built from the other half (printed), then rebuilt from every game for the bots.
// - When to call (CALL): the first own turn and the sure-ness that paid best on the judged half.
// - The odds for picking (ODDS): per bot, how often it made each pact going for it (normal and gold)
//   and the base points that cost it against its plain twin game.
// - Look-alike pairs (src/pact/lookalike.ts): pacts of different kinds the reader can hardly tell
//   apart from the board (right less than 60% of the time); the deal keeps them apart (owner, 2026-12-17).
//
// Deterministic: the same games give the same files.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PACTS, PACT_RULES_VERSION, pactById } from '../pact/index.js';
import { readPlate } from '../bots/pact/read.js';
import type { ReaderModel } from '../bots/pact/read.js';

const arg = (name: string, fallback: string): string => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

/**
 * One own-turn look at the chasing seat's public play. `sealed`: its plate had not settled yet. Since
 * pact-0.9 a plate stays face down until the end (owner, 2026-12-19), so the reader learns from every
 * snap, settled or not, and `up` (what used to be face up) is no longer read.
 */
type Snap = { t: number; sealed: boolean; f: number[]; up: string[] };
type Chased = { job: 'chase'; bot: number; g: number; pact: string; gold: boolean; seat: 0 | 1; reason: string; base: [number, number]; status: string; worth: { normal: number; gold: number }; snaps: Snap[] };
type Plain = { job: 'plain'; bot: number; g: number; reason: string; scores: [number, number] };

const BUCKET_WIDTH = 2;
const BUCKETS = 4;
const MAX_Q = 74;

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const round2 = (x: number) => Math.round(x * 100) / 100;
const scoreEnd = (reason: string) => reason !== 'strangle' && reason !== 'double_strangle';
const done = (status: string) => status === 'punched' || status === 'kept';
const classKey = (pact: string, gold: boolean) => (gold ? `${pact}*` : pact);

/** The reading table from these games (Laplace-smoothed counts, in quarter-bits). */
export const buildModel = (games: readonly Chased[]): ReaderModel => {
  const classes = [...PACTS.map((p) => p.id), ...PACTS.filter((p) => p.kind !== 'vow').map((p) => `${p.id}*`)];
  const cards: number[] = [];
  for (const g of games) for (const s of g.snaps) s.f.forEach((v, i) => (cards[i] = Math.max(cards[i] ?? 2, v + 1)));
  const width = cards.reduce((a, b) => a + b, 0);
  const counts = new Map<string, number[]>(); // class|bucket -> counts by feature value
  const totals = new Map<string, number>();
  for (const g of games)
    for (const s of g.snaps) {
      const k = `${classKey(g.pact, g.gold)}|${Math.min(BUCKETS - 1, Math.floor((s.t - 1) / BUCKET_WIDTH))}`;
      const row = counts.get(k) ?? new Array<number>(width).fill(0);
      let at = 0;
      s.f.forEach((v, i) => {
        row[at + Math.min(v, cards[i]! - 1)]!++;
        at += cards[i]!;
      });
      counts.set(k, row);
      totals.set(k, (totals.get(k) ?? 0) + 1);
    }
  let table = '';
  for (const c of classes)
    for (let b = 0; b < BUCKETS; b++) {
      const k = `${c}|${b}`;
      const row = counts.get(k) ?? new Array<number>(width).fill(0);
      const n = totals.get(k) ?? 0;
      let at = 0;
      for (const card of cards) {
        for (let v = 0; v < card; v++) {
          const p = (row[at + v]! + 1) / (n + card);
          table += String.fromCharCode(48 + Math.min(MAX_Q, Math.round(-4 * Math.log2(p))));
        }
        at += card;
      }
    }
  return { rules: PACT_RULES_VERSION, bucketWidth: BUCKET_WIDTH, buckets: BUCKETS, classes, cards, table };
};

/** Every table that holds this pact: one of each kind. */
const OTHER: Record<string, [string, string]> = { goal: ['end', 'vow'], end: ['goal', 'vow'], vow: ['goal', 'end'] };
const offersWith = (id: string, ok: (ids: string[]) => boolean): string[][] => {
  const [k1, k2] = OTHER[pactById(id).kind]!;
  const out: string[][] = [];
  for (const a of PACTS.filter((p) => p.kind === k1)) for (const b of PACTS.filter((p) => p.kind === k2)) if (ok([id, a.id, b.id])) out.push([id, a.id, b.id]);
  return out;
};

type Call = { called: boolean; right: boolean; points: number; margin: number; turn: number };
const NO_CALL: Call = { called: false, right: false, points: 0, margin: 0, turn: 0 };
/** A call pays the plain value of the pact named, right or wrong, gold or not (owner, 2026-12-19). */
const payoff = (g: Chased, named: string, turn: number): Call => {
  const right = named === g.pact;
  const points = right ? pactById(g.pact).value : -pactById(named).value;
  return { called: true, right, points, margin: points + (right ? (g.gold ? g.worth.gold : g.worth.normal) : 0), turn };
};
/** The reading caller: the first own turn from `from` on which one pact reaches `sure`. */
const readCall = (m: ReaderModel, g: Chased, offer: string[], from: number, sure: number): Call => {
  for (const s of g.snaps) {
    if (s.t < from) continue;
    const post = readPlate(m, offer, g.gold, s.f, s.t);
    const i = post.indexOf(Math.max(...post));
    if (post[i]! >= sure) return payoff(g, offer[i]!, s.t);
  }
  return NO_CALL;
};
const stats = (outs: readonly Call[]) => {
  const called = outs.filter((o) => o.called);
  return {
    n: outs.length,
    callRate: called.length / Math.max(1, outs.length),
    right: mean(called.map((o) => (o.right ? 1 : 0))),
    perCall: mean(called.map((o) => o.points)),
    perCallMargin: mean(called.map((o) => o.margin)),
    perMatch: mean(outs.map((o) => o.points)),
    perMatchMargin: mean(outs.map((o) => o.margin)),
    turn: mean(called.map((o) => o.turn)),
  };
};

/** How surely the reader tells A from B (both normal plates) at the own turns calls happen. */
const separation = (m: ReaderModel, byPact: Map<string, Chased[]>, a: string, b: string): number => {
  const sure: number[] = [];
  for (const [mine, theirs] of [[a, b], [b, a]] as const)
    for (const g of byPact.get(mine) ?? [])
      for (const s of g.snaps) {
        if (s.t < 3 || s.t > 7) continue;
        const post = readPlate(m, [mine, theirs], false, s.f, s.t);
        if (post[0]! + post[1]! > 0) sure.push(post[0]!);
      }
  return mean(sure);
};

const main = () => {
  const dir = arg('dir', '.tmp-probe/pact-07');
  const lines = readdirSync(dir)
    .filter((f) => f.endsWith('.jsonl'))
    .sort()
    .flatMap((f) => readFileSync(join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Chased | Plain));
  const known = new Set(PACTS.map((p) => p.id));
  const chased = lines.filter((l): l is Chased => l.job === 'chase' && known.has(l.pact));
  const plain = new Map(lines.filter((l): l is Plain => l.job === 'plain').map((p) => [`${p.bot}|${p.g}`, p]));
  console.log(`${chased.length} chased games, ${plain.size} plain games`);

  // ---- judge the reader on half the games with a table from the other half
  const trainSet = chased.filter((c) => c.g % 4 < 2);
  const testSet = chased.filter((c) => c.g % 4 >= 2);
  const half = buildModel(trainSet);
  const normalTest = new Map<string, Chased[]>();
  for (const g of testSet) if (!g.gold) normalTest.set(g.pact, [...(normalTest.get(g.pact) ?? []), g]);

  // look-alike pairs: the pairs of different kinds the reader separates worst
  const pairs: { a: string; b: string; sep: number }[] = [];
  for (const x of PACTS) for (const y of PACTS) if (x.id < y.id && x.kind !== y.kind) pairs.push({ a: x.id, b: y.id, sep: separation(half, normalTest, x.id, y.id) });
  pairs.sort((p, q) => p.sep - q.sep);
  // look-alikes: pairs the reader tells apart less than 60% of the time (--sep), close to a coin flip
  const SEP_MIN = Number(arg('sep', '0.6'));
  const alike = pairs.filter((p) => p.sep < SEP_MIN);
  const alikeSet = new Set(alike.map((p) => `${p.a}|${p.b}`));
  const looksAlike = (x: string, y: string) => alikeSet.has(x < y ? `${x}|${y}` : `${y}|${x}`);
  const distinct = (ids: string[]) => !ids.some((x, i) => ids.some((y, j) => i < j && looksAlike(x, y)));
  console.log(`\nlook-alike pairs (separation below ${SEP_MIN}): ${alike.length} of ${pairs.length}`);
  if (arg('list', '0') === '1') for (const p of alike) console.log(`  ${p.a.padEnd(11)} ~ ${p.b.padEnd(11)} ${p.sep.toFixed(2)}`);
  console.log(`  best separated: ${pairs.slice(-5).map((p) => `${p.a}/${p.b} ${p.sep.toFixed(2)}`).join(', ')}`);

  const evalOn = (set: readonly Chased[], ok: (ids: string[]) => boolean, from: number, sure: number) =>
    stats(set.flatMap((g) => offersWith(g.pact, ok).map((o) => readCall(half, g, o, from, sure))));
  const blind = (set: readonly Chased[], ok: (ids: string[]) => boolean) =>
    stats(set.flatMap((g) => offersWith(g.pact, ok).flatMap((o) => o.filter((q) => !g.gold || pactById(q).kind !== 'vow').map((q) => payoff(g, q, 0)))));
  const tune = trainSet.filter((_, i) => i % 3 === 0);
  let best = { from: 3, sure: 0.9, ev: -Infinity };
  for (const from of [2, 3, 4, 5])
    for (const sure of [0.6, 0.7, 0.8, 0.85, 0.9, 0.95]) {
      const ev = evalOn(tune, distinct, from, sure).perMatchMargin;
      if (ev > best.ev) best = { from, sure, ev };
    }
  const any = () => true;
  const show = (name: string, x: ReturnType<typeof stats>) =>
    console.log(`  ${name.padEnd(30)} calls ${Math.round(x.callRate * 100)}%, right ${Math.round(x.right * 100)}%, per call ${x.perCall.toFixed(2)} (${x.perCallMargin.toFixed(2)} with the burned plate), per match ${x.perMatch.toFixed(2)}, at own turn ${x.turn.toFixed(1)}`);
  console.log(`\nCall It on ${testSet.length} games the table never saw (calls from own turn ${best.from} at ${Math.round(best.sure * 100)}% sure):`);
  show('blind, any table', blind(testSet, any));
  show('blind, look-different tables', blind(testSet, distinct));
  show('reader, any table', evalOn(testSet, any, best.from, best.sure));
  show('reader, look-different tables', evalOn(testSet, distinct, best.from, best.sure));
  const tables = (ok: (ids: string[]) => boolean) => {
    let n = 0;
    for (const a of PACTS.filter((p) => p.kind === 'goal')) for (const b of PACTS.filter((p) => p.kind === 'end')) for (const c of PACTS.filter((p) => p.kind === 'vow')) if (ok([a.id, b.id, c.id])) n++;
    return n;
  };
  console.log(`  tables possible: ${tables(distinct)} of ${tables(any)} look different`);

  // ---- odds for picking, per bot
  const bots = [...new Set(chased.map((c) => c.bot))].sort((a, b) => a - b);
  const odds: Record<number, Record<string, { p: number; gold: number; cost: number; goldCost: number }>> = {};
  for (const bot of bots) {
    odds[bot] = {};
    for (const d of PACTS) {
      const side = (gold: boolean) => {
        const gs = chased.filter((c) => c.bot === bot && c.pact === d.id && c.gold === gold);
        const sc = gs.filter((c) => scoreEnd(c.reason));
        const cost = mean(gs.flatMap((c) => {
          const p = plain.get(`${c.bot}|${c.g}`);
          if (!p) return [];
          const o = c.seat === 0 ? 1 : 0;
          return [p.scores[c.seat] - p.scores[o] - (c.base[c.seat] - c.base[o])];
        }));
        return { p: mean(sc.map((c) => (done(c.status) ? 1 : 0))), cost };
      };
      const n = side(false);
      const g = d.kind === 'vow' ? { p: 0, cost: 0 } : side(true);
      odds[bot]![d.id] = { p: round2(n.p), gold: round2(g.p), cost: round2(n.cost), goldCost: round2(g.cost) };
    }
  }

  if (arg('write', '0') !== '1') return;
  const all = buildModel(chased);
  const header = `// Generated by src/sim/pact-reader-train.ts from ${chased.length} bot games (${PACT_RULES_VERSION}). Do not edit by hand:\n// run the balance games (src/sim/pact-balance-run.sh) and the trainer again.\n`;
  writeFileSync(
    'src/bots/pact/model.ts',
    `${header}import type { PactOdds } from './pick.js';\nimport type { ReaderModel } from './read.js';\n\n` +
      `/** The Call It reading table (see read.ts). */\nexport const READER: ReaderModel = ${JSON.stringify(all)};\n\n` +
      `/** When the reading paid best: from this own turn, at this sure-ness. */\nexport const CALL = ${JSON.stringify({ from: best.from, sure: best.sure })} as const;\n\n` +
      `/** Per bot and pact: made going for it (normal, gold) and the base points it cost (normal, gold). */\n` +
      `export const ODDS: Record<number, Record<string, PactOdds>> = ${JSON.stringify(odds)};\n`,
  );
  writeFileSync(
    'src/pact/lookalike.ts',
    `${header}// Pairs of pacts (of different kinds) the bots' reader could hardly tell apart from the board\n// (separation below ${SEP_MIN} at own turns 3-7: the reader is right less than that share of the time).\n// The deal keeps them apart as far as every pact's fair share allows (owner, 2026-12-17; rotation.ts).\n\n` +
      `export const LOOK_ALIKE: readonly (readonly [string, string])[] = ${JSON.stringify(alike.map((p) => [p.a, p.b]))};\n`,
  );
  console.log('\nwrote src/bots/pact/model.ts and src/pact/lookalike.ts');
};

if (process.argv[1]?.endsWith('pact-reader-train.ts')) main();
