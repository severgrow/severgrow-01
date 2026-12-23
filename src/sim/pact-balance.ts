// PACT balance (docs/PACT.md, Phase 1) — plays level-7 games and prints one JSON line per game.
//
//   (every job takes --bot=7|8|9|10|11|12: both seats play that bot; the chaser is built on it)
//   npx tsx src/sim/pact-balance.ts --job=plain --games=200 [--from=0]
//       plain level 7 vs 7: for both seats, which of the pacts would have paid without chasing them.
//   npx tsx src/sim/pact-balance.ts --job=chase --pact=invader --games=200 [--from=0]
//       one seat (alternating) chases the pact from its own turn 3, the other plays plain. Same seeds as plain,
//       so every chased game has a plain twin. Also records what the other seat could read before
//       each of its turns (for the Call It analysis).
//   npx tsx src/sim/pact-balance.ts --job=duel --games=200 [--from=0]
//       both seats pick from a real deal on their own turn 3 and chase their picks (no calls, no raises).
//   npx tsx src/sim/pact-balance.ts --job=list   (the pact ids)
//   npx tsx src/sim/pact-balance.ts --job=report --dir=<folder of .jsonl files>
//       the table (see src/sim/pact-report.ts).
//
// Run in parallel with src/sim/pact-balance-run.sh. Deterministic: same arguments, same lines.
import { apply, newMatch, strengths, viewFor } from '../engine/index.js';
import type { Player, State } from '../engine/index.js';
import { botSeed, chooseLevelAction } from '../bots/levels.js';
import type { BotLevel } from '../bots/levels.js';
import { PACTS, PACT_CONFIG, emptyLedger, mustPick, newPact, observe, ownTurnOf, pactById, pickPact, platePoints, stepLedger, weekKeyOf } from '../pact/index.js';
import type { PactStatus, SeatLedger } from '../pact/index.js';
import { gapOf, stageOf } from '../bots/pact/raise.js';
import { plateFeatures } from '../bots/pact/read.js';
import { chaseAction } from './pact-chaser.js';
import type { Chase } from './pact-chaser.js';

const arg = (name: string, fallback: string): string => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

const other = (p: Player): Player => (p === 0 ? 1 : 0);
export const SEED0 = 70_000;

/** What one seat's public play looks like (for reading their plate): the reader's own features. */
export const featuresOf = plateFeatures;

/** The plate's final status, judged as docs/PACT.md says (goals and vows at once, ends at a score ending). */
const judgeNow = (id: string, status: PactStatus, L: SeatLedger, s: State, seat: Player): PactStatus => {
  if (status !== 'sealed') return status;
  const d = pactById(id);
  if (d.kind === 'goal' && d.met(L, s, seat)) return 'punched';
  if (d.kind === 'vow' && d.broken(L, s, seat)) return 'broken';
  return 'sealed';
};
const judgeEnd = (id: string, status: PactStatus, L: SeatLedger, s: State, seat: Player): PactStatus => {
  if (status !== 'sealed') return status;
  const d = pactById(id);
  if (d.kind === 'goal') return 'failed';
  if (d.kind === 'vow') return 'kept';
  return d.held(L, s, seat) ? 'kept' : 'failed';
};

const scoreEnding = (s: State) => s.result!.reason !== 'strangle' && s.result!.reason !== 'double_strangle';

const plainMove = (s: State, i: number, bot: BotLevel) => chooseLevelAction(viewFor(s, s.actor), bot, botSeed(s.seed, bot, s.turnNumber, i));

/** Plain level 7 vs 7: which pacts each seat would have made without trying. */
const plainGame = (g: number, bot: BotLevel) => {
  const seed = SEED0 + g;
  let s: State = { ...newMatch(seed), history: [] };
  let L: [SeatLedger, SeatLedger] = [emptyLedger(), emptyLedger()];
  const from = [false, false]; // the ledgers count from the turn a pact would have been picked
  for (let i = 0; s.phase !== 'GAME_OVER'; i++) {
    if (!from[s.turnPlayer] && ownTurnOf(s, s.turnPlayer) >= PACT_CONFIG.pickTurn) {
      from[s.turnPlayer] = true;
      L[s.turnPlayer] = emptyLedger();
    }
    const a = plainMove(s, i, bot);
    const n = apply(s, a);
    L = stepLedger(L, s, a, n);
    s = { ...n, history: [] };
  }
  const r = s.result!;
  const done = ([0, 1] as const).map((seat) =>
    PACTS.filter((d) => (d.kind === 'goal' ? d.met(L[seat], s, seat) : d.kind === 'vow' ? !d.broken(L[seat], s, seat) : d.held(L[seat], s, seat))).map((d) => d.id),
  );
  return { job: 'plain', bot, g, seed, reason: r.reason, scores: r.scores, winner: r.winner, done };
};

/** One seat chases a pact; the other plays plain level 7 and watches. */
const chaseGame = (g: number, pact: string, bot: BotLevel) => {
  const seed = SEED0 + g;
  const seat: Player = (g % 2) as Player;
  const caller = other(seat);
  const chase: Chase = { pact, gold: false };
  let s: State = { ...newMatch(seed), history: [] };
  const deckStart = s.deck.length;
  let L: [SeatLedger, SeatLedger] = [emptyLedger(), emptyLedger()];
  let status: PactStatus = 'sealed';
  let at: number | null = null;
  // what the other seat could read at the start of each of its turns, and how far along the pact stood
  const snaps: { t: number; stage: number; gap: number | null; f: number[] }[] = [];
  const snap = () => snaps.push({ t: ownTurnOf(s, seat), stage: stageOf(s), gap: gapOf(pactById(pact), L[seat], s, seat), f: featuresOf(L[seat], s, seat) });
  let picked = false; // plays as the plain bot until its pick (own turn 3), then goes for the pact
  for (let i = 0; s.phase !== 'GAME_OVER'; i++) {
    if (!picked && s.turnPlayer === seat && ownTurnOf(s, seat) >= PACT_CONFIG.pickTurn) {
      picked = true;
      L[seat] = emptyLedger();
    }
    const a = s.actor === seat && picked ? chaseAction(s, seat, L, status, chase, deckStart, bot, i) : plainMove(s, i, bot);
    const n = apply(s, a);
    L = stepLedger(L, s, a, n);
    const was: PactStatus = status;
    if (picked) status = judgeNow(pact, status, L[seat], n, seat);
    if (status !== was) at = ownTurnOf(s, seat);
    const passed = n.phase !== 'GAME_OVER' && n.turnPlayer === caller && s.turnPlayer !== caller;
    s = { ...n, history: [] };
    if (passed && picked) snap();
  }
  const r = s.result!;
  const final = scoreEnding(s) ? judgeEnd(pact, status, L[seat], s, seat) : status;
  const pts = scoreEnding(s) ? platePoints({ pact, gold: false }, final) : 0;
  const base = r.scores;
  const totals: [number, number] = [base[0], base[1]];
  totals[seat] += pts;
  let winner: Player | null = r.winner;
  if (scoreEnding(s)) {
    if (totals[0] !== totals[1]) winner = totals[0] > totals[1] ? 0 : 1;
    else {
      const st = r.strengths ?? strengths(s);
      winner = st[0] === st[1] ? null : st[0] > st[1] ? 0 : 1;
    }
  }
  return { job: 'chase', bot, g, seed, pact, seat, reason: r.reason, base, baseWinner: r.winner, status: final, at, pts, winner, snaps };
};

/** Both seats pick from a real deal and chase their picks. */
const duelGame = (g: number, bot: BotLevel) => {
  const seed = SEED0 + g;
  // a different week every few games: 2026-W40 .. 2027-W12
  const day = new Date(Date.UTC(2026, 9, 1) + Math.floor(g / 4) * 7 * 86_400_000);
  const week = weekKeyOf(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
  let ps = newPact(week, seed);
  const h = (x: number) => ((x * 2654435761) >>> 0) / 2 ** 32;
  const picks = [1, 2].map((k) => ps.offer[Math.floor(h(seed * 2 + k) * 3)]!) as [string, string];
  let s: State = { ...newMatch(seed), history: [] };
  const deckStart = s.deck.length;
  for (let i = 0; s.phase !== 'GAME_OVER'; i++) {
    const p = s.actor;
    if (mustPick(ps, s, p)) ps = pickPact(ps, s, p, picks[p]);
    const pick = ps.seats[p].pick;
    const a = pick ? chaseAction(s, p, ps.ledger, ps.seats[p].status, pick, deckStart, bot, i) : plainMove(s, i, bot);
    const n = apply(s, a);
    ps = observe(ps, s, a, n);
    s = { ...n, history: [] };
  }
  const e = ps.ended!;
  return { job: 'duel', bot, g, seed, week, picks, statuses: ps.seats.map((x) => x.status), reason: s.result!.reason, baseWinner: s.result!.winner, ending: e };
};

const main = async () => {
  const job = arg('job', 'plain');
  if (job === 'list') {
    console.log(PACTS.map((p) => p.id).join(' '));
    return;
  }
  if (job === 'report') {
    const { report } = await import('./pact-report.js');
    report(arg('dir', '.tmp-probe/pact'));
    return;
  }
  const games = Number(arg('games', '20'));
  const from = Number(arg('from', '0'));
  const bot = Number(arg('bot', '7')) as BotLevel;
  for (let g = from; g < from + games; g++) {
    const line = job === 'plain' ? plainGame(g, bot) : job === 'chase' ? chaseGame(g, arg('pact', 'invader'), bot) : duelGame(g, bot);
    process.stdout.write(JSON.stringify(line) + '\n');
  }
};

if (process.argv[1]?.endsWith('pact-balance.ts')) void main();
