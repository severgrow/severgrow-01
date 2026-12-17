// PACT balance (docs/PACT.md, Phase 1) — plays level-7 games and prints one JSON line per game.
//
//   (every job takes --bot=7|8|9|10|11|12: both seats play that bot; the chaser is built on it)
//   npx tsx src/sim/pact-balance.ts --job=plain --games=200 [--from=0]
//       plain level 7 vs 7: for both seats, which of the pacts would have paid without chasing them.
//   npx tsx src/sim/pact-balance.ts --job=chase --pact=harden [--gold=1] --games=200 [--from=0]
//       one seat (alternating) chases the pact, the other plays plain level 7. Same seeds as plain,
//       so every chased game has a plain twin. Also records what the other seat could read before
//       each of its turns (for the Call It analysis).
//   npx tsx src/sim/pact-balance.ts --job=duel --games=200 [--from=0]
//       both seats pick from a real deal and chase their picks (a quarter of goal and end picks gold).
//   npx tsx src/sim/pact-balance.ts --job=list [--kind=goal,end]   (the pact ids)
//   npx tsx src/sim/pact-balance.ts --job=report --dir=<folder of .jsonl files>
//       the table (see src/sim/pact-report.ts).
//
// Run in parallel with src/sim/pact-balance-run.sh. Deterministic: same arguments, same lines.
import { apply, newMatch, strengths, viewFor } from '../engine/index.js';
import type { Player, State } from '../engine/index.js';
import { botSeed, chooseLevelAction } from '../bots/levels.js';
import type { BotLevel } from '../bots/levels.js';
import { PACTS, sideCorners, emptyLedger, newPact, observe, ownTurnOf, pactById, platePoints, stepLedger, tilesOf, ringKeys, weekKeyOf } from '../pact/index.js';
import type { PactPick, PactStatus, SeatLedger } from '../pact/index.js';
import { chaseAction } from './pact-chaser.js';
import type { Chase } from './pact-chaser.js';

const arg = (name: string, fallback: string): string => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

const other = (p: Player): Player => (p === 0 ? 1 : 0);
export const SEED0 = 70_000;

/** What one seat's public play looks like (for reading their plate). Small whole numbers (38 of them). */
export const featuresOf = (L: SeatLedger, s: State, seat: Player): number[] => {
  const tiles = tilesOf(s, seat);
  const home = (k: string) => {
    const [q, r] = k.split(',').map(Number) as [number, number];
    const h = seat === 0 ? [-2, 2] : [2, -2];
    const dq = q - h[0]!, dr = r - h[1]!;
    return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
  };
  const cap = (x: number, m: number) => Math.min(m, x);
  return [
    cap(L.takes, 3),
    cap(L.bombs + L.blasts, 2),
    cap(L.strengthens, 3),
    cap(L.blooms, 3),
    L.bloomMax >= 5 ? 3 : L.bloomMax === 4 ? 2 : L.bloomMax === 3 ? 1 : 0,
    cap(L.goldTakes, 2),
    cap(L.throwPileDraws, 2),
    L.highestCardPlayed >= 8 ? 2 : L.highestCardPlayed === 7 ? 1 : 0,
    L.firstBloomTurn === null ? 0 : 1,
    L.mostCutInOneMove >= 6 ? 3 : L.mostCutInOneMove >= 3 ? 2 : L.mostCutInOneMove >= 1 ? 1 : 0,
    cap(L.goldInOneMove, 2),
    s.board['0,0']?.owner === seat ? 1 : 0,
    cap(tiles.filter(([k]) => s.terrain[k] === 'rich').length, 3),
    cap(ringKeys(s, other(seat)).filter((k) => s.board[k]?.owner === seat).length, 3),
    cap(ringKeys(s, seat).filter((k) => s.board[k]?.owner === seat).length, 4),
    cap(Math.max(0, ...tiles.map(([k]) => home(k))), 5),
    cap(tiles.filter(([, st]) => st > 5).length, 3),
    cap(tiles.filter(([, st]) => st >= 8).length, 3),
    cap(Math.floor(tiles.length / 3), 4),
    cap(tiles.filter(([k]) => home(k) > 2).length, 3),
    L.firstHitTurn === null ? 0 : L.firstHitTurn <= 3 ? 1 : 2,
    L.twinBloom ? 1 : 0,
    L.tilesLost >= 5 ? 2 : L.tilesLost >= 1 ? 1 : 0,
    L.highestThrown >= 7 ? 3 : L.highestThrown >= 5 ? 2 : L.highestThrown >= 1 ? 1 : 0,
    cap(L.goldClaimed, 3),
    cap(L.theirSideMax, 6),
    L.ringClosed ? 1 : 0,
    cap(sideCorners(s).filter((k) => s.board[k]?.owner === seat).length, 2),
    cap(L.bestTakeStreak, 4),
    cap(L.farthestPlaced, 5),
    cap(L.centreBest, 4),
    cap(L.goldHeldMax, 4),
    cap(Math.floor(L.tilesMax / 3), 5),
    cap(L.ninesPlaced, 4),
    L.lowestCardPlayed === 0 ? 0 : L.lowestCardPlayed <= 2 ? 1 : L.lowestCardPlayed <= 3 ? 2 : 3,
    L.cutsMade >= 3 ? 2 : L.cutsMade >= 1 ? 1 : 0,
    cap(tiles.filter(([, st]) => st < 4).length, 3),
    cap(tilesOf(s, other(seat)).filter(([k]) => {
      const [q, r] = k.split(',').map(Number) as [number, number];
      const h = seat === 0 ? [-2, 2] : [2, -2];
      const dq = q - h[0]!, dr = r - h[1]!;
      return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2 <= 2;
    }).length, 3),
  ];
};

/** Pacts that would already be face up for this seat (a goal met, a vow broken). */
const faceUp = (L: SeatLedger, s: State, seat: Player): string[] =>
  PACTS.filter((d) => (d.kind === 'goal' ? d.met(L, s, seat) : d.kind === 'vow' ? d.broken(L, s, seat) : false)).map((d) => d.id);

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
  for (let i = 0; s.phase !== 'GAME_OVER'; i++) {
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
const chaseGame = (g: number, pact: string, gold: boolean, bot: BotLevel) => {
  const seed = SEED0 + g;
  const seat: Player = (g % 2) as Player;
  const caller = other(seat);
  const chase: Chase = { pact, gold };
  let s: State = { ...newMatch(seed), history: [] };
  const deckStart = s.deck.length;
  let L: [SeatLedger, SeatLedger] = [emptyLedger(), emptyLedger()];
  let status: PactStatus = 'sealed';
  let at: number | null = null;
  const snaps: { t: number; sealed: boolean; f: number[]; up: string[] }[] = [];
  const snap = () => snaps.push({ t: ownTurnOf(s, caller), sealed: status === 'sealed', f: featuresOf(L[seat], s, seat), up: faceUp(L[seat], s, seat) });
  if (s.turnPlayer === caller) snap();
  for (let i = 0; s.phase !== 'GAME_OVER'; i++) {
    const a = s.actor === seat ? chaseAction(s, seat, L, status, chase, deckStart, bot, i) : plainMove(s, i, bot);
    const n = apply(s, a);
    L = stepLedger(L, s, a, n);
    const was: PactStatus = status;
    status = judgeNow(pact, status, L[seat], n, seat);
    if (status !== was) at = ownTurnOf(s, seat);
    const passed = n.phase !== 'GAME_OVER' && n.turnPlayer === caller && s.turnPlayer !== caller;
    s = { ...n, history: [] };
    if (passed) snap();
  }
  const r = s.result!;
  const final = scoreEnding(s) ? judgeEnd(pact, status, L[seat], s, seat) : status;
  const pts = scoreEnding(s) ? platePoints({ pact, gold }, final) : 0;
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
  // what the plate would be worth at the end, normal and gold, for the Call It analysis
  const worth = { normal: scoreEnding(s) ? platePoints({ pact, gold: false }, final) : 0, gold: scoreEnding(s) ? platePoints({ pact, gold: true }, final) : 0 };
  return { job: 'chase', bot, g, seed, pact, gold, seat, reason: r.reason, base, baseWinner: r.winner, status: final, at, pts, winner, worth, snaps };
};

/** Both seats pick from a real deal and chase their picks. */
const duelGame = (g: number, bot: BotLevel) => {
  const seed = SEED0 + g;
  // a different week every few games: 2026-W40 .. 2027-W12
  const day = new Date(Date.UTC(2026, 9, 1) + Math.floor(g / 4) * 7 * 86_400_000);
  const week = weekKeyOf(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
  let ps = newPact(week, seed);
  const h = (x: number) => ((x * 2654435761) >>> 0) / 2 ** 32;
  const picks: [PactPick, PactPick] = [
    { pact: ps.offer[Math.floor(h(seed * 2 + 1) * 3)]!, gold: h(seed * 2 + 7) < 0.25 },
    { pact: ps.offer[Math.floor(h(seed * 2 + 2) * 3)]!, gold: h(seed * 2 + 9) < 0.25 },
  ].map((p) => ({ ...p, gold: p.gold && pactById(p.pact).kind !== 'vow' })) as [PactPick, PactPick]; // a vow is never gold
  ps = { ...ps, seats: [{ pick: picks[0], status: 'sealed', at: null }, { pick: picks[1], status: 'sealed', at: null }] };
  let s: State = { ...newMatch(seed), history: [] };
  const deckStart = s.deck.length;
  for (let i = 0; s.phase !== 'GAME_OVER'; i++) {
    const p = s.actor;
    const a = chaseAction(s, p, ps.ledger, ps.seats[p].status, picks[p], deckStart, bot, i);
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
    // --kind=goal,end lists only those kinds (the runner's gold games: a vow is never gold)
    const kinds = arg('kind', 'goal,end,vow').split(',');
    console.log(PACTS.filter((p) => kinds.includes(p.kind)).map((p) => p.id).join(' '));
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
    const line = job === 'plain' ? plainGame(g, bot) : job === 'chase' ? chaseGame(g, arg('pact', 'harden'), arg('gold', '0') === '1', bot) : duelGame(g, bot);
    process.stdout.write(JSON.stringify(line) + '\n');
  }
};

if (process.argv[1]?.endsWith('pact-balance.ts')) void main();
