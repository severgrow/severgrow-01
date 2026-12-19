// PACT bots (docs/PACT.md section 12): whole PACT matches between the shipped pact bots, through
// the real match layer (deal, secret picks, play, Call It, judging, ending). One JSON line per match.
//
//   npx tsx src/sim/pact-bots.ts --bot=9 [--vs=9|naive] --games=20 [--from=0]
//       both seats the same bot, or the pact bot against a "naive" player: the same bot that takes
//       a random pact, never gold, plays as if it had none and never calls (the pact bot sits in
//       seat g % 2).
//   npx tsx src/sim/pact-bots.ts --job=report --dir=<folder of .jsonl files>
//   npx tsx src/sim/pact-bots.ts --job=time --bot=9 --games=10
//       how long the pact bot takes to think (pick, each move, each Call It look), on this machine.
//
// Deterministic: same arguments, same lines (the time job aside).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { apply, newMatch, viewFor } from '../engine/index.js';
import type { Action, Player, State } from '../engine/index.js';
import { botSeed, decideLevelAction } from '../bots/levels.js';
import type { BotLevel } from '../bots/levels.js';
import { pactAction, pactBluff, pactCall, pactPick } from '../bots/pact/index.js';
import type { Bluff } from '../bots/pact/index.js';
import { callIt, canCall, newPact, observe, pactById, pickPact, plateFor, weekKeyOf } from '../pact/index.js';
import type { CallRecord, PactEnding, PactPick, PactState } from '../pact/index.js';

const arg = (name: string, fallback: string): string => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const other = (p: Player): Player => (p === 0 ? 1 : 0);
export const SEED0 = 90_000;

type Line = {
  job: 'bots'; bot: number; vs: string; g: number; seed: number; week: string; offer: string[]; picks: [PactPick, PactPick];
  pactSeat: Player | null; bluffs: (Bluff | null)[]; statuses: string[]; at: (number | null)[]; calls: CallRecord[]; reason: string; baseWinner: Player | null; ending: PactEnding;
};

/** One PACT match. `vs` 'naive' puts a pact-blind player in seat 1 - g % 2. */
export type Timer = (what: 'pick' | 'move' | 'call', ms: number) => void;
const timed = <T>(timer: Timer | undefined, what: Parameters<Timer>[0], f: () => T): T => {
  if (!timer) return f();
  const t0 = performance.now();
  const out = f();
  timer(what, performance.now() - t0);
  return out;
};

export const pactMatch = (g: number, bot: BotLevel, vs: 'same' | 'naive', timer?: Timer): Line => {
  const seed = SEED0 + g;
  // a different week every few games: 2026-W40 onwards
  const day = new Date(Date.UTC(2026, 9, 1) + Math.floor(g / 4) * 7 * 86_400_000);
  const week = weekKeyOf(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
  let ps: PactState = newPact(week, seed);
  const pactSeat: Player | null = vs === 'naive' ? ((g % 2) as Player) : null;
  const naive = (p: Player) => pactSeat !== null && p !== pactSeat;
  const h = (x: number) => ((x * 2654435761) >>> 0) / 2 ** 32;
  const bluffs: (Bluff | null)[] = [null, null];
  for (const p of [0, 1] as const) {
    const pick = naive(p) ? { pact: ps.offer[Math.floor(h(seed * 2 + 3 + p) * 3)]!, gold: false } : timed(timer, 'pick', () => pactPick(bot, ps.offer, botSeed(seed, bot, 0, 1000 + p)));
    ps = pickPact(ps, p, pick.pact, pick.gold);
    if (!naive(p)) bluffs[p] = pactBluff(bot, ps.offer, pick, botSeed(seed, bot, 0, 1010 + p));
  }
  let s: State = { ...newMatch(seed), history: [] };
  const deckStart = s.deck.length;
  const startingPlayer = s.startingPlayer ?? 0;
  const lastTurn: [number, number] = [-1, -1];
  for (let i = 0; s.phase !== 'GAME_OVER'; i++) {
    const p = s.actor;
    const v = viewFor(s, p);
    // Call It: considered once, at the start of each of its own turns
    if (!naive(p) && s.turnPlayer === p && lastTurn[p] !== s.turnNumber) {
      lastTurn[p] = s.turnNumber;
      if (canCall(ps, s, p)) {
        const back = plateFor(ps, other(p), p)!;
        const named = timed(timer, 'call', () => pactCall(v, bot, { offer: ps.offer, theirGold: back.gold, ledgers: ps.ledger, startingPlayer }));
        if (named) ps = callIt(ps, s, p, named);
      }
    }
    const seedI = botSeed(s.seed, bot, s.turnNumber, i);
    const a: Action = naive(p)
      ? decideLevelAction(v, bot, seedI).action
      : timed(timer, 'move', () => pactAction(v, bot, seedI, { pick: ps.seats[p].pick!, status: ps.seats[p].status, ledgers: ps.ledger, deckStart, startingPlayer, deckFinal: s.deckFinal ?? null, bluff: bluffs[p] ?? null }));
    const n = apply(s, a);
    ps = observe(ps, s, a, n);
    s = { ...n, history: [] };
  }
  return {
    job: 'bots', bot, vs, g, seed, week, offer: [...ps.offer], picks: [ps.seats[0].pick!, ps.seats[1].pick!], pactSeat, bluffs,
    statuses: ps.seats.map((x) => x.status), at: ps.seats.map((x) => x.at), calls: ps.calls, reason: s.result!.reason, baseWinner: s.result!.winner, ending: ps.ended!,
  };
};

// ---------------------------------------------------------------- report

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const pct = (x: number) => (Number.isNaN(x) ? '  - ' : `${Math.round(x * 100)}%`.padStart(4));
const num = (x: number, d = 1) => (Number.isNaN(x) ? '-' : (x >= 0 ? '+' : '') + x.toFixed(d));
const made = (st: string) => st === 'punched' || st === 'kept';

export const report = (dir: string): string => {
  const lines = readdirSync(dir)
    .filter((f) => f.endsWith('.jsonl'))
    .sort()
    .flatMap((f) => readFileSync(join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Line))
    .filter((l) => l.job === 'bots');
  const out: string[] = [];
  const groups = [...new Set(lines.map((l) => `${l.bot}|${l.vs}`))].sort();
  for (const key of groups) {
    const ls = lines.filter((l) => `${l.bot}|${l.vs}` === key);
    const [bot, vs] = key.split('|');
    // the seats that are pact bots
    const seats = ls.flatMap((l) => ([0, 1] as const).filter((p) => l.pactSeat === null || l.pactSeat === p).map((p) => ({ l, p })));
    const score = ls.filter((l) => l.ending.kind === 'score');
    const kinds = (k: string) => mean(seats.map(({ l, p }) => (pactById(l.picks[p].pact).kind === k ? 1 : 0)));
    const nonVow = seats.filter(({ l, p }) => pactById(l.picks[p].pact).kind !== 'vow');
    const calls = seats.flatMap(({ l, p }) => l.calls.filter((c) => c.caller === p));
    const sealedAtEnd = seats.filter(({ l, p }) => l.ending.kind === 'score' && l.statuses[p] !== 'burned');
    const perSeat = score.flatMap((l) => ([0, 1] as const).map((p) => {
      const e = l.ending as Extract<PactEnding, { kind: 'score' }>;
      return { base: e.base[p], pact: e.pact[p], total: e.totals[p] };
    }));
    const flipped = mean(score.map((l) => (l.ending.winner !== l.baseWinner ? 1 : 0)));
    out.push(`bot ${bot} vs ${vs === 'same' ? 'itself' : 'a naive player'}: ${ls.length} matches, ${seats.length} pact-bot seats, Strangle ${pct(mean(ls.map((l) => (l.ending.kind === 'strangle' ? 1 : 0))))}`);
    out.push(`  picks: goal ${pct(kinds('goal'))}, end ${pct(kinds('end'))}, vow ${pct(kinds('vow'))}; gold ${pct(mean(nonVow.map(({ l, p }) => (l.picks[p].gold ? 1 : 0))))} of goal/end picks`);
    const freq = new Map<string, number>();
    for (const { l, p } of seats) freq.set(l.picks[p].pact, (freq.get(l.picks[p].pact) ?? 0) + 1);
    const ranked = [...freq.entries()].sort((a, b) => b[1] - a[1]);
    out.push(`  most taken: ${ranked.slice(0, 6).map(([k, n]) => `${k} ${Math.round((100 * n) / seats.length)}%`).join(', ')}; ${ranked.length} different pacts, the top four ${pct(ranked.slice(0, 4).reduce((a, [, n]) => a + n, 0) / seats.length)} of picks`);
    const bluffed = seats.filter(({ l, p }) => l.bluffs?.[p]);
    const callsOnBluff = ls.flatMap((l) => l.calls.filter((c) => l.bluffs?.[1 - c.caller]));
    out.push(`  bluffs: ${pct(bluffed.length / Math.max(1, seats.length))} of matches; calls against a bluffing plate ${callsOnBluff.length}, right ${pct(mean(callsOnBluff.map((c) => (c.right ? 1 : 0))))}, named the decoy ${pct(mean(ls.flatMap((l) => l.calls.filter((c) => l.bluffs?.[1 - c.caller]).map((c) => (c.named === l.bluffs![1 - c.caller]!.decoy ? 1 : 0)))))}`);
    const pickedSeats = seats.map(({ l, p }) => l.picks[p]);
    out.push(`  picks by kind and gold: ${pct(mean(pickedSeats.map((x) => (x.gold ? 1 : 0))))} of all picks gold`);
    out.push(`  plates made (score endings, not burned): ${pct(mean(sealedAtEnd.map(({ l, p }) => (made(l.statuses[p]!) ? 1 : 0))))}`);
    out.push(`  Call It: in ${pct(calls.length / Math.max(1, seats.length))} of matches, right ${pct(mean(calls.map((c) => (c.right ? 1 : 0))))}, per call ${num(mean(calls.map((c) => c.points)), 2)}, at engine turn ${mean(calls.map((c) => c.turn)).toFixed(1)}`);
    out.push(`  per player: base ${mean(perSeat.map((x) => x.base)).toFixed(1)}, pact ${num(mean(perSeat.map((x) => x.pact)))} (size ${mean(perSeat.map((x) => Math.abs(x.pact))).toFixed(1)}), final ${mean(perSeat.map((x) => x.total)).toFixed(1)}`);
    out.push(`  pact share of a final score ${pct(mean(perSeat.map((x) => Math.abs(x.pact))) / mean(perSeat.map((x) => x.total)))}; pacts decided ${pct(flipped)} of score endings`);
    if (vs === 'naive') {
      const win = mean(ls.map((l) => (l.ending.winner === null ? 0.5 : l.ending.winner === l.pactSeat ? 1 : 0)));
      const baseWin = mean(ls.map((l) => (l.baseWinner === null ? 0.5 : l.baseWinner === l.pactSeat ? 1 : 0)));
      out.push(`  the pact bot won ${pct(win)} (on the board alone ${pct(baseWin)})`);
    }
    out.push('');
  }
  return out.join('\n');
};

/** Thinking time per kind of decision: mean, 95th percentile and slowest, in milliseconds. */
const timeJob = (bot: BotLevel, games: number): string => {
  const ms: Record<string, number[]> = { pick: [], move: [], call: [] };
  for (let g = 0; g < games; g++) pactMatch(g, bot, 'same', (what, t) => ms[what]!.push(t));
  return Object.entries(ms)
    .map(([k, xs]) => {
      const sorted = [...xs].sort((a, b) => a - b);
      return `bot ${bot} ${k.padEnd(4)}: ${xs.length} decisions, mean ${mean(xs).toFixed(2)} ms, 95% under ${(sorted[Math.floor(sorted.length * 0.95)] ?? 0).toFixed(2)} ms, slowest ${(sorted.at(-1) ?? 0).toFixed(2)} ms`;
    })
    .join('\n');
};

const main = () => {
  if (arg('job', 'play') === 'time') {
    console.log(timeJob(Number(arg('bot', '9')) as BotLevel, Number(arg('games', '10'))));
    return;
  }
  if (arg('job', 'play') === 'report') {
    console.log(report(arg('dir', '.tmp-probe/pact-bots')));
    return;
  }
  const bot = Number(arg('bot', '9')) as BotLevel;
  const vs = arg('vs', 'same') === 'naive' ? 'naive' : 'same';
  const from = Number(arg('from', '0'));
  const games = Number(arg('games', '10'));
  for (let g = from; g < from + games; g++) process.stdout.write(JSON.stringify(pactMatch(g, bot, vs)) + '\n');
};

if (process.argv[1]?.endsWith('pact-bots.ts')) main();
