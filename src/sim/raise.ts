// THE RAISE, tried with bots before a single screen is drawn (docs/history/RAISE.md). A match counts 1. On your turn,
// after you draw, you may raise it to double: the other player accepts, or folds and loses it at the old value.
// Whoever accepted holds the next raise. The match itself is plain FUTASAKU; the engine is not touched.
//   npx tsx src/sim/raise.ts --job=play --bot=9 --from=0 --games=100   one JSON line per match
//   npx tsx src/sim/raise.ts --job=report --dir=<folder of those lines>
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { allNeighbors, coordKey, apply, homeCoord, newMatch, onBoard, parseKey, scores, viewFor } from '../engine/index.js';
import type { Card, Player, State } from '../engine/index.js';
import { lookBlooms } from '../bots/bloomLook.js';
import { threats } from '../bots/evaluate.js';
import { rankActions } from '../bots/GreedyBot.js';
import { botSeed, chooseLevelAction } from '../bots/levels.js';
import type { BotLevel } from '../bots/levels.js';

type Ctx = Pick<State, 'board' | 'terrain' | 'config'>;
/** One moment at which `p` could raise: what both can see, then what only each player knows. */
export type Moment = { t: number; p: Player; pub: number[]; mine: number[]; theirs: number[] };
export type Match = { bot: number; g: number; win: Player | null; reason: string; at: Moment[] };

/** Empty hexes each side reaches first (gold counts twice), mine less theirs. */
const reach = (c: Ctx, me: Player): number => {
  const from = (p: Player) => {
    const d = new Map<string, number>();
    let edge = Object.keys(c.board).filter((k) => c.board[k]?.owner === p);
    for (let n = 1; edge.length; n++) {
      const next: string[] = [];
      for (const k of edge) for (const x of allNeighbors(parseKey(k))) {
        const nk = coordKey(x);
        if (!(nk in c.board) || c.terrain[nk] === 'rock' || c.board[nk] || d.has(nk)) continue;
        d.set(nk, n); next.push(nk);
      }
      edge = next;
    }
    return d;
  };
  const a = from(me), b = from(me === 0 ? 1 : 0);
  let n = 0;
  for (const k of Object.keys(c.board)) {
    if (c.board[k] || c.terrain[k] === 'rock') continue;
    n += Math.sign((b.get(k) ?? 99) - (a.get(k) ?? 99)) * (c.terrain[k] === 'rich' ? 2 : 1);
  }
  return n;
};
/** How many of a home's sides are closed once an enemy stands beside it. */
const closed = (c: Ctx, p: Player): number => {
  let shut = 0, foe = 0;
  for (const n of allNeighbors(homeCoord(p, c.config))) {
    const k = coordKey(n), t = c.board[k];
    if (!onBoard(n, c.config) || c.terrain[k] === 'rock') shut++;
    else if (t && t.owner !== p) { shut++; foe++; }
  }
  return foe ? shut : 0;
};
const strength = (c: Ctx, p: Player) => Object.values(c.board).reduce((n, t) => n + (t && !t.root && t.owner === p ? t.strength : 0), 0);
const hand = (s: State, p: Player): number[] => {
  const cards: readonly Card[] = s.hands[p], nums = cards.filter((x) => x.suit !== null), v = viewFor(s, p);
  const looks = lookBlooms(v);
  const best = p === s.actor ? Math.max(-10, Math.min(30, rankActions(v)[0]?.score ?? 0)) : 0;
  const sets = Math.max(0, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((r) => nums.filter((x) => x.rank === r).length));
  return [cards.length - nums.length, nums.reduce((n, x) => n + x.rank, 0) / 10, Math.max(0, ...nums.map((x) => x.rank)) / 3, sets, Math.min(3, looks.length / 10), best / 5];
};
const see = (s: State): Moment => {
  const me = s.actor, opp: Player = me === 0 ? 1 : 0, sc = scores(s), deck = s.deck.length;
  const lead = sc[me] - sc[opp], late = 1 - deck / 60, r = reach(s, me);
  const danger = (threats(s, me)[0]?.loss ?? 0) - (threats(s, opp)[0]?.loss ?? 0), ring = closed(s, opp) ** 2 / 9 - closed(s, me) ** 2 / 9;
  return { t: s.turnNumber, p: me, pub: [lead / 5, (lead / 5) * late, (lead / 5) * late * late, r / 5, (r / 5) * late, danger / 5, (danger / 5) * late, ring, ring * late, (strength(s, me) - strength(s, opp)) / 20, late], mine: hand(s, me), theirs: hand(s, opp) };
};

export const playMatch = (bot: BotLevel, g: number): Match => {
  const seed = 730_000 + g, at: Moment[] = [];
  let s: State = { ...newMatch(seed), history: [] }, i = 0;
  for (let guard = 0; s.phase !== 'GAME_OVER' && guard < 2000; guard++) {
    const drew = s.phase === 'DRAW';
    s = { ...apply(s, chooseLevelAction(viewFor(s, s.actor), bot, botSeed(seed, bot, s.turnNumber, i++))), history: [] };
    if (drew && s.phase === 'ACT') at.push(see(s));
  }
  return { bot, g, win: s.result!.winner, reason: s.result!.reason, at };
};

// ---------- the report: what a raise would be, move by move, over the recorded matches ----------

type Row = { game: number; i: number; late: number; pub: number[]; mine: number[]; theirs: number[]; y: number };
const sig = (x: number) => 1 / (1 + Math.exp(-x));
const dot = (w: readonly number[], x: readonly number[]) => x.reduce((n, v, i) => n + v * w[i]!, w[x.length]!);
/** Ridge logistic regression by Newton steps (the intercept is the last weight). */
const fit = (X: readonly number[][], y: readonly number[], ridge = 1): number[] => {
  const k = X[0]!.length + 1;
  let w = Array<number>(k).fill(0);
  for (let it = 0; it < 12; it++) {
    const g = w.map((v, i) => (i < k - 1 ? -ridge * v : 0)), H = w.map((_, i) => w.map((_, j) => (i === j && i < k - 1 ? ridge : i === j ? 1e-6 : 0)));
    for (let n = 0; n < X.length; n++) {
      const x = [...X[n]!, 1], q = sig(dot(w, X[n]!)), e = y[n]! - q, c = q * (1 - q);
      for (let i = 0; i < k; i++) { g[i]! += e * x[i]!; for (let j = 0; j < k; j++) H[i]![j]! += c * x[i]! * x[j]!; }
    }
    // solve H d = g
    for (let i = 0; i < k; i++) {
      const piv = H[i]![i]!;
      for (let r = 0; r < k; r++) if (r !== i) { const f = H[r]![i]! / piv; for (let j = i; j < k; j++) H[r]![j]! -= f * H[i]![j]!; g[r]! -= f * g[i]!; }
    }
    w = w.map((v, i) => v + g[i]! / H[i]![i]!);
  }
  return w;
};
const FOLDS = 5;
/** Each row judged by a model that never saw its match. */
const crossed = (rows: readonly Row[], x: (r: Row) => number[], y: (r: Row) => number = (r) => r.y): number[] => {
  const out = Array<number>(rows.length).fill(0.5);
  for (let f = 0; f < FOLDS; f++) {
    const tr = rows.filter((r) => r.game % FOLDS !== f), w = fit(tr.map(x), tr.map(y));
    rows.forEach((r, i) => { if (r.game % FOLDS === f) out[i] = sig(dot(w, x(r))); });
  }
  return out;
};
const loss = (q: readonly number[], y: readonly number[]) => -q.reduce((n, p, i) => n + y[i]! * Math.log(Math.max(1e-6, p)) + (1 - y[i]!) * Math.log(Math.max(1e-6, 1 - p)), 0) / q.length;
const mean = (a: readonly number[]) => (a.length ? a.reduce((n, v) => n + v, 0) / a.length : NaN);
const pct = (n: number) => `${(100 * n).toFixed(1)}%`;

/** A raiser: raises when its own estimate is in [lo, hi]; also, `bluff` of the time, when below `low`. */
type Policy = { lo: number; hi: number; bluff: number; low: number };
/**
 * One raise per match (whoever first wants it). Folding loses 1, playing on is worth 2. The other side
 * folds under `take`, its estimate corrected for having been raised (`shade`, in log-odds).
 */
const play = (games: readonly (readonly { r: Row; me: number; opp: number }[])[], a: Policy, b: Policy, shade: number, take = 0.25) => {
  const t = { games: games.length, raised: 0, took: 0, close: 0, bluffs: 0, bluffFold: 0, bluffValue: [] as number[], value: [] as number[], turnsLeft: [] as number[], behind: 0 };
  games.forEach((moves, g) => {
    // seat A plays policy a in even matches as first mover; the value is A's
    const seatA = g % 2;
    let done = false;
    for (const [n, m] of moves.entries()) {
      const isA = m.r.i % 2 === seatA, p = isA ? a : b;
      const h = Math.abs(Math.sin(m.r.game * 12.9898 + m.r.i * 78.233) * 43758.5453) % 1;
      const real = m.me >= p.lo && m.me <= p.hi, fake = !real && m.me < p.low && m.me > 0.12 && h < p.bluff;
      if (!real && !fake) continue;
      t.raised++; t.turnsLeft.push(moves.length - n);
      if (fake) t.bluffs++;
      if (m.me < 0.5) t.behind++;
      const est = sig(Math.log(m.opp / (1 - m.opp)) - shade), takes = est >= take;
      if (Math.abs(est - take) <= 0.08) t.close++;
      const v = takes ? 2 * (2 * m.r.y - 1) : 1;
      if (takes) t.took++; else if (fake) t.bluffFold++;
      if (fake) t.bluffValue.push(v - (2 * m.r.y - 1));
      t.value.push(isA ? v : -v);
      done = true;
      break;
    }
    if (!done) { const m = moves.find((x) => x.r.i % 2 === seatA)!; t.value.push(2 * m.r.y - 1); }
  });
  return t;
};

const report = (dir: string, only: readonly number[]) => {
  const matches = readdirSync(dir).filter((f) => f.startsWith('p-') && only.some((b) => f.startsWith(`p-${b}-`))).sort()
    .flatMap((f) => readFileSync(join(dir, f), 'utf8').split('\n').filter((l) => l.endsWith('}')).map((l) => JSON.parse(l) as Match));
  const rows: Row[] = matches.flatMap((m, game) => m.at.map((a, i) => ({ game, i, late: a.pub[10]!, pub: a.pub, mine: a.mine, theirs: a.theirs, y: m.win === a.p ? 1 : m.win === null ? 0.5 : 0 })));
  const y = rows.map((r) => r.y);
  const qPub = crossed(rows, (r) => r.pub), qMe = crossed(rows, (r) => [...r.pub, ...r.mine]), qAll = crossed(rows, (r) => [...r.pub, ...r.mine, ...r.theirs]);
  const qOpp = crossed(rows, (r) => [...r.pub, ...r.theirs]).map((q) => 1 - q);
  console.log(`bots ${only.join(',')}: ${matches.length} matches, ${rows.length} moments, ${pct(mean(matches.map((m) => (m.reason === 'deck_exhaustion' ? 0 : 1))))} end by Surround, ${(rows.length / matches.length).toFixed(1)} turns`);
  console.log(`log loss: nothing known ${loss(rows.map(() => mean(y)), y).toFixed(4)}  the board ${loss(qPub, y).toFixed(4)}  + my hand ${loss(qMe, y).toFixed(4)}  + both hands ${loss(qAll, y).toFixed(4)}`);
  for (const [lo, hi] of [[0, 0.25], [0.25, 0.5], [0.5, 0.75], [0.75, 0.9], [0.9, 1.01]] as const) {
    const at = rows.map((_, i) => i).filter((i) => rows[i]!.late >= lo && rows[i]!.late < hi);
    if (!at.length) continue;
    const d = at.map((i) => Math.abs(qMe[i]! - qPub[i]!));
    console.log(`  deck played ${pct(lo)}-${pct(Math.min(1, hi))}: loss board ${loss(at.map((i) => qPub[i]!), at.map((i) => y[i]!)).toFixed(3)} mine ${loss(at.map((i) => qMe[i]!), at.map((i) => y[i]!)).toFixed(3)} · my hand moves the chance by ${pct(mean(d))} (one in ten by ${pct([...d].sort((a, b) => a - b)[Math.floor(d.length * 0.9)]!)}) · still open (25-75%) ${pct(mean(at.map((i) => (qPub[i]! > 0.25 && qPub[i]! < 0.75 ? 1 : 0))))}`);
  }
  // how often the hand changes the answer to "should I accept?" (25%)
  const near = rows.map((_, i) => i).filter((i) => Math.abs(qOpp[i]! - 0.25) < 0.1);
  console.log(`accept or fold (25%): the hand changes the board's answer at ${pct(mean(rows.map((_, i) => ((1 - qPub[i]! >= 0.25) !== (qOpp[i]! >= 0.25) ? 1 : 0))))} of moments; within 10 points of the line at ${pct(near.length / rows.length)}`);
  // calibration of the actor's estimate
  console.log(`true wins where I say: ${[0.1, 0.3, 0.5, 0.7, 0.9].map((c) => { const at = rows.map((_, i) => i).filter((i) => Math.abs(qMe[i]! - c) < 0.1); return `${pct(c)}→${pct(mean(at.map((i) => y[i]!)))}`; }).join('  ')}`);
  const games = matches.map((_, g) => rows.map((r, i) => ({ r, me: qMe[i]!, opp: qOpp[i]! })).filter((x) => x.r.game === g));
  const never: Policy = { lo: 2, hi: 3, bluff: 0, low: 0 };
  console.log('raiser (window, bluff)     raised  accepted  close call  by the one behind  bluffs that got a fold  a bluff is worth  worth of raising, per match (against one who never raises)');
  for (const p of [{ lo: 0.65, hi: 1, bluff: 0, low: 0 }, { lo: 0.7, hi: 1, bluff: 0, low: 0 }, { lo: 0.75, hi: 1, bluff: 0, low: 0 }, { lo: 0.8, hi: 1, bluff: 0, low: 0 }, { lo: 0.75, hi: 1, bluff: 0.05, low: 0.4 }, { lo: 0.75, hi: 1, bluff: 0.15, low: 0.4 }] as Policy[]) for (const shade of [0, 0.4]) {
    const both = play(games, p, p, shade), one = play(games, p, never, shade);
    const se = Math.sqrt(mean(one.value.map((v) => v * v)) / one.games);
    console.log(`${pct(p.lo)}+ bluff ${pct(p.bluff)} doubt ${shade}`.padEnd(30) + `${pct(both.raised / both.games)}  ${pct(both.took / both.raised)}  ${pct(both.close / both.raised)}  ${pct(both.behind / both.raised)}  ${both.bluffs ? pct(both.bluffFold / both.bluffs) : '-'} of ${both.bluffs}  ${both.bluffs ? mean(both.bluffValue).toFixed(2) : '-'}  ${mean(one.value).toFixed(3)} ±${se.toFixed(3)}  · turns left ${mean(both.turnsLeft).toFixed(1)}`);
  }
};

const arg = (name: string, fallback: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
if (process.argv[1]?.endsWith('raise.ts')) {
  if (arg('job', '') === 'play') {
    const bot = Number(arg('bot', '9')) as BotLevel, from = Number(arg('from', '0')), n = Number(arg('games', '10'));
    for (let g = from; g < from + n; g++) console.log(JSON.stringify(playMatch(bot, g), (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)));
  } else if (arg('job', '') === 'report') report(arg('dir', '.tmp-probe/raise'), arg('bots', '9,10,12').split(',').map(Number));
}
