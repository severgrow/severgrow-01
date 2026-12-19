// PACT balance report (docs/PACT.md, Phase 1): reads the .jsonl lines of src/sim/pact-balance.ts
// and prints the table against the brief's targets, plus a JSON summary next to the lines.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PACTS, pactById } from '../pact/index.js';

type Plain = { job: 'plain'; bot?: number; g: number; reason: string; scores: [number, number]; winner: 0 | 1 | null; done: [string[], string[]] };
type Snap = { t: number; sealed: boolean; f: number[]; up: string[] };
type Chased = {
  job: 'chase'; bot?: number; g: number; pact: string; gold: boolean; seat: 0 | 1; reason: string; base: [number, number]; baseWinner: 0 | 1 | null;
  status: string; at: number | null; pts: number; winner: 0 | 1 | null; worth: { normal: number; gold: number }; snaps: Snap[];
};
type Duel = {
  job: 'duel'; bot?: number; g: number; picks: [{ pact: string; gold: boolean }, { pact: string; gold: boolean }]; statuses: string[]; reason: string; baseWinner: 0 | 1 | null;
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
/** The completion rate a value is set from (owner-approved bands, docs/PACT.md section 11). */
export const committedRate = (kind: string, normal: number, gold: number): number => (kind === 'vow' || Number.isNaN(gold) ? normal : (normal + gold) / 2);

// ---------- Call It: a blind caller and a reading caller ----------

const OTHER_KINDS: Record<string, [string, string]> = { goal: ['end', 'vow'], end: ['goal', 'vow'], vow: ['goal', 'end'] };
/** Every deal that holds this pact: one of each kind (`allowed` narrows it, e.g. to the deal rule). */
const offersWith = (id: string, allowed: (ids: string[]) => boolean = () => true): string[][] => {
  const [k1, k2] = OTHER_KINDS[pactById(id).kind]!;
  const out: string[][] = [];
  for (const a of PACTS.filter((p) => p.kind === k1)) for (const b of PACTS.filter((p) => p.kind === k2)) if (allowed([id, a.id, b.id])) out.push([id, a.id, b.id]);
  return out;
};
/** What a caller may name: a gold plate is never a vow (since pact-0.7), so a gold plate leaves two. */
const nameable = (offer: readonly string[], gold: boolean) => offer.filter((q) => !gold || pactById(q).kind !== 'vow');

type Model = { counts: Map<string, number>; totals: Map<string, number>; card: number[] };
const tb = (t: number) => Math.min(t, 8);
const train = (games: readonly Chased[]): Model => {
  const counts = new Map<string, number>();
  const totals = new Map<string, number>();
  const card: number[] = [];
  // pact-0.9: plates stay shut until the end, so every moment is one a caller reads (not only sealed ones)
  for (const g of games)
    for (const s of g.snaps) {
      const k = `${g.pact}|${+g.gold}|${tb(s.t)}`;
      totals.set(k, (totals.get(k) ?? 0) + 1);
      s.f.forEach((v, i) => {
        card[i] = Math.max(card[i] ?? 0, v + 1);
        const c = `${k}|${i}|${v}`;
        counts.set(c, (counts.get(c) ?? 0) + 1);
      });
    }
  return { counts, totals, card };
};
const posterior = (m: Model, offer: string[], gold: boolean, s: Snap, tau: number): number[] => {
  const logs = offer.map((q) => {
    if (gold && pactById(q).kind === 'vow') return -Infinity; // a vow is never gold
    const k = `${q}|${+gold}|${tb(s.t)}`;
    const n = m.totals.get(k) ?? 0;
    let l = 0;
    s.f.forEach((v, i) => {
      l += Math.log(((m.counts.get(`${k}|${i}|${v}`) ?? 0) + 1) / (n + (m.card[i] ?? 2)));
    });
    return tau * l;
  });
  const top = Math.max(...logs);
  if (top === -Infinity) return offer.map(() => 0);
  const e = logs.map((l) => Math.exp(l - top));
  const z = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / z);
};

type CallOutcome = { called: boolean; right: boolean; points: number; margin: number };
/** pact-0.9 (owner, 2026-12-19): a call pays the plain value of the pact named, gold or not. */
const payoff = (g: Chased, named: string): CallOutcome => {
  const right = named === g.pact;
  const points = right ? pactById(g.pact).value : -pactById(named).value;
  // burning their plate also takes away what it would have scored for them
  const margin = points + (right ? (g.gold ? g.worth.gold : g.worth.normal) : 0);
  return { called: true, right, points, margin };
};
const NO_CALL: CallOutcome = { called: false, right: false, points: 0, margin: 0 };

/** Blind: a random moment, a random name of the three. Exact average over both choices. */
const blindEV = (g: Chased, offer: string[]): CallOutcome => {
  if (!g.snaps.length) return NO_CALL;
  const outs = nameable(offer, g.gold).map((q) => payoff(g, q));
  return { called: true, right: false, points: mean(outs.map((o) => o.points)), margin: mean(outs.map((o) => o.margin)) };
};

/** Reading: calls the first time one pact reaches `theta` (from turn `from`), else never. */
const readCall = (m: Model, g: Chased, offer: string[], tau: number, theta: number, from: number): CallOutcome => {
  for (const s of g.snaps) {
    if (s.t < from) continue;
    const post = posterior(m, offer, g.gold, s, tau);
    const i = post.indexOf(Math.max(...post));
    if (post[i]! >= theta) return payoff(g, offer[i]!);
  }
  return NO_CALL;
};

const callStats = (outs: readonly CallOutcome[]) => {
  const called = outs.filter((o) => o.called);
  return {
    callRate: called.length / Math.max(1, outs.length),
    accuracy: mean(called.map((o) => (o.right ? 1 : 0))),
    perCall: mean(called.map((o) => o.points)),
    perCallMargin: mean(called.map((o) => o.margin)),
    perMatch: mean(outs.map((o) => o.points)),
    perMatchMargin: mean(outs.map((o) => o.margin)),
  };
};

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
    const side = (gold: boolean) => {
      const gs = chased.filter((c) => c.pact === d.id && c.gold === gold);
      const sc = gs.filter((c) => scoreEnd(c.reason));
      const twinOf = (c: Chased) => plain.get(twinKey(c.bot, c.g));
      const twin = gs.map(twinOf).filter((p): p is Plain => !!p);
      const cost = mean(gs.filter((c) => twinOf(c)).map((c) => {
        const p = twinOf(c)!;
        const o = c.seat === 0 ? 1 : 0;
        return p.scores[c.seat] - p.scores[o] - (c.base[c.seat] - c.base[o]);
      }));
      return {
        n: gs.length,
        p: mean(sc.map((c) => (done(c.status) ? 1 : 0))),
        pts: mean(sc.map((c) => c.pts)),
        cost,
        winPlain: mean(gs.filter((c) => twinOf(c)).map((c) => winVal(twinOf(c)!.winner, c.seat))),
        perBot: bots.map((b) => mean(sc.filter((c) => (c.bot ?? 7) === b).map((c) => (done(c.status) ? 1 : 0)))),
        winBase: mean(gs.map((c) => winVal(c.baseWinner, c.seat))),
        win: mean(gs.map((c) => winVal(c.winner, c.seat))),
        strangle: mean(gs.map((c) => (scoreEnd(c.reason) ? 0 : 1))),
        twins: twin.length,
      };
    };
    const normal = side(false);
    const gold = side(true);
    return { id: d.id, name: d.name, goal: d.goal, kind: d.kind, value: d.value, notPursued, freeBot, normal, gold };
  });

  // Call It: train on half the seeds, judge on the other half
  const trainSet = chased.filter((c) => c.g % 4 < 2);
  const testSet = chased.filter((c) => c.g % 4 >= 2);
  const model = train(trainSet);
  const evalReader = (set: readonly Chased[], tau: number, theta: number, from: number) =>
    callStats(set.flatMap((g) => offersWith(g.pact).map((o) => readCall(model, g, o, tau, theta, from))));
  let bestCfg = { tau: 1, theta: 0.7, from: 1, ev: -Infinity };
  for (const tau of [0.3, 0.5, 1])
    for (const theta of [0.5, 0.6, 0.7, 0.8, 0.9])
      for (const from of [1, 3, 5]) {
        const ev = evalReader(trainSet.filter((_, i) => i % 3 === 0), tau, theta, from).perMatchMargin;
        if (ev > bestCfg.ev) bestCfg = { tau, theta, from, ev };
      }
  const reader = evalReader(testSet, bestCfg.tau, bestCfg.theta, bestCfg.from);
  const blind = callStats(testSet.flatMap((g) => offersWith(g.pact).map((o) => blindEV(g, o))));
  const blindGold = callStats(testSet.filter((g) => g.gold).flatMap((g) => offersWith(g.pact).map((o) => blindEV(g, o))));
  const blindNormal = callStats(testSet.filter((g) => !g.gold).flatMap((g) => offersWith(g.pact).map((o) => blindEV(g, o))));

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
  out.push(`pact            kind V  free  chase  band     gold  gold-EV  normal-EV  cost  win(plain>pact)  lift   chase by bot ${bots.join('/')}   free by bot`);
  for (const r of rows) {
    const band = BAND[r.value];
    // the rate a value is set from: goals and end pacts the midpoint of normal and gold (a person who
    // plans commits more than the bots at the normal stake), vows their normal rate (no gold vows)
    const rate = committedRate(r.kind, r.normal.p, r.gold.p);
    const inBand = !band ? '?   ' : rate >= band[0] - 0.03 && rate <= band[1] + 0.03 ? 'ok ' : rate > band[1] ? 'EASY' : 'HARD';
    const goldEV = 2 * r.value * r.gold.p - r.value * (1 - r.gold.p) - r.gold.cost;
    const normEV = r.value * r.normal.p - r.normal.cost;
    out.push(
      `${r.id.padEnd(15)} ${r.kind.padEnd(4)} ${String(r.value).padStart(2)}  ${pct(r.notPursued)}  ${pct(r.normal.p)}  ${inBand.padEnd(4)}(${valueFor(rate)})  ${pct(r.gold.p)}  ${num(goldEV).padStart(6)}  ${num(normEV).padStart(8)}  ${num(-r.normal.cost).padStart(5)}  ${pct(r.normal.winPlain)}>${pct(r.normal.win)}  ${num((r.normal.win - r.normal.winPlain) * 100, 0).padStart(4)}pt   ${r.normal.perBot.map(pct).join('/')}   ${r.freeBot.map(pct).join('/')}`,
    );
  }
  out.push('');
  out.push('free = made without trying (plain play); chase = made when chasing it; band = target for its V, judged on the midpoint of chase and gold for goals and end pacts (value it fits in brackets)');
  out.push('gold-EV / normal-EV = plate points minus base points given up, per match; cost = change in base-score margin');
  out.push('');
  out.push(`Call It (judged on ${testSet.length} games the reader never trained on, every deal holding the pact):`);
  out.push(`  blind caller  : per call ${num(blind.perCall, 2)} pts (normal plates ${num(blindNormal.perCall, 2)}, gold ${num(blindGold.perCall, 2)}); with the burned plate ${num(blind.perCallMargin, 2)}`);
  out.push(`  reading caller: calls in ${pct(reader.callRate)} of matches, right ${pct(reader.accuracy)}, per call ${num(reader.perCall, 2)} pts (${num(reader.perCallMargin, 2)} with the burned plate), per match ${num(reader.perMatch, 2)}`);
  out.push(`                  (reads from own turn ${bestCfg.from}, calls at ${Math.round(bestCfg.theta * 100)}% sure, tau ${bestCfg.tau})`);
  out.push('');
  out.push(`Full PACT duels (both chase, 1 in 4 goal or end plates gold; ${ds.length} score endings, Strangle ${pct(duel.strangle)}):`);
  out.push(`  per player: base ${duel.base.toFixed(1)}, pact ${num(duel.pact)} (size ${duel.absPact.toFixed(1)}), final ${duel.total.toFixed(1)}; winner final ${duel.winnerTotal.toFixed(1)} of which pact ${num(duel.winnerPact)}`);
  out.push(`  pact share of a final score: ${pct(duel.absPact / duel.total)}; pacts changed the winner in ${pct(duel.flipped)} of score endings`);
  const text = out.join('\n');
  console.log(text);
  writeFileSync(join(dir, 'summary.json'), JSON.stringify({ rows, callIt: { blind, blindNormal, blindGold, reader, readerCfg: bestCfg }, duel }, null, 1));
  writeFileSync(join(dir, 'summary.txt'), text + '\n');
};
