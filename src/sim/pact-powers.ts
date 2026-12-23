// PACT's practice games (docs/PACT.md section 8): bot against bot, played with the shipped rules.
//   npx tsx src/sim/pact-powers.ts --job=solo --power=steal --bot=9 --from=0 --games=20
//       one player has the power, the other none: what the power alone is worth
//   npx tsx src/sim/pact-powers.ts --job=duel --bot=9 --from=0 --games=20
//       both play PACT: pick, use, guess
//   npx tsx src/sim/pact-powers.ts --job=report --dir=<folder of the lines printed above>
// One JSON line per match. Deterministic. Seat, starter and bot turn about.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { newMatch, viewFor } from '../engine/index.js';
import type { Player, State } from '../engine/index.js';
import { botSeed, chooseLevelAction } from '../bots/levels.js';
import type { BotLevel } from '../bots/levels.js';
import { pactGuess, pactPick, pactUse, tableSeen } from '../bots/pact/index.js';
import { NEED } from '../bots/pact/tuning.js';
import { POWER_IDS, POWER_NUMBERS, canGuess, canUse, guess, mustPick, newPact, ownTurn, pick, stepPact, usePower } from '../pact/index.js';
import type { PactState, PowerId } from '../pact/index.js';

export type Line = {
  job: 'solo' | 'duel' | 'plain'; bot: number; g: number; seat: Player; power: [PowerId | null, PowerId | null]; offer: string[];
  winner: Player | null; reason: string; scores: [number, number]; turns: number;
  use: [number | null, number | null]; swing: [number, number]; guess: [{ named: string; right: boolean; turn: number } | null, { named: string; right: boolean; turn: number } | null];
  /** The lead (player 0's score less player 1's) at the end of each turn. */
  lead: number[];
};

const diff = (s: State) => Object.entries(s.board).reduce((n, [k, t]) => n + (t && !t.root ? (t.owner === 0 ? 1 : -1) * (s.terrain[k] === 'rich' ? 2 : 1) : 0), 0);

export const playMatch = (job: Line['job'], bot: BotLevel, g: number, power: PowerId | null): Line => {
  const seed = 510_000 + g;
  let s: State = { ...newMatch(seed), history: [] };
  let ps = newPact(seed);
  const seat = (g % 2) as Player;
  const line: Line = { job, bot, g, seat, power: [null, null], offer: ps.offer, winner: null, reason: '', scores: [0, 0], turns: 0, use: [null, null], swing: [0, 0], guess: [null, null], lead: [] };
  let i = 0;
  for (let guard = 0; s.phase !== 'GAME_OVER' && guard < 2000; guard++) {
    const p = s.actor;
    const t = s.turnNumber;
    if (job !== 'plain' && mustPick(ps, s, p)) {
      if (job === 'duel') ps = pick(ps, s, p, pactPick(viewFor(s, p), tableSeen(ps, s, p), botSeed(seed, bot, p, 1001)));
      else if (p === seat) ps = { ...ps, seats: ps.seats.map((x, k) => (k === p ? { ...x, power } : x)) as PactState['seats'] };
    }
    if (job === 'duel' && s.phase === 'DRAW' && canGuess(ps, s, p)) {
      const named = pactGuess(viewFor(s, p), tableSeen(ps, s, p));
      if (named) {
        ps = guess(ps, s, p, named);
        line.guess[p] = { named, right: ps.seats[p].guessed!.right, turn: ownTurn(s, p) };
      }
    }
    if (canUse(ps, s, p)) {
      const u = pactUse(viewFor(s, p), ps.seats[p].power!, tableSeen(ps, s, p));
      if (u) {
        const before = diff(s);
        const x = usePower(ps, s, p, u.key);
        ({ ps, state: s } = x);
        line.use[p] = ownTurn({ ...s, turnNumber: t }, p);
        line.swing[p] = (p === 0 ? 1 : -1) * (diff(s) - before);
        if (x.sprung !== null) line.use[x.sprung] = ownTurn({ ...s, turnNumber: t + 1 }, x.sprung);
        continue;
      }
    }
    const a = chooseLevelAction(viewFor(s, p), bot, botSeed(seed, bot, t, i++));
    const x = stepPact(ps, s, a);
    if (x.sprung !== null) line.use[x.sprung] = ownTurn({ ...s, turnNumber: t + 1 }, x.sprung);
    ({ ps } = x);
    s = { ...x.state, history: [] };
    if (s.turnNumber !== t) line.lead.push(diff(s));
  }
  const r = s.result!;
  return { ...line, power: [ps.seats[0].power, ps.seats[1].power], winner: r.winner, reason: r.reason, scores: r.scores, turns: s.turnNumber };
};

const pc = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%`.padStart(4) : '   -');
const med = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : NaN);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

export const report = (lines: readonly Line[]): string => {
  const out: string[] = [];
  const half = (l: Line, seat: Player) => (l.winner === null ? 0.5 : l.winner === seat ? 1 : 0);
  out.push('one player with a power, the other with none', 'power     games  wins   lead   used   own turn  by surround');
  const plain = lines.filter((l) => l.job === 'plain');
  const row = (name: string, ls: Line[]) => {
    const w = ls.reduce((n, l) => n + half(l, l.seat), 0);
    const u = ls.map((l) => l.use[l.seat]).filter((x): x is number => x !== null);
    out.push(`${name.padEnd(9)} ${String(ls.length).padStart(5)}  ${pc(w, ls.length)}  ${mean(ls.map((l) => (l.seat === 0 ? 1 : -1) * (l.scores[0] - l.scores[1]))).toFixed(1).padStart(5)}  ${pc(u.length, ls.length)}   ${String(med(u)).padStart(4)}      ${pc(ls.filter((l) => l.reason.includes('strangle')).length, ls.length)}`);
  };
  if (plain.length) row('(none)', plain);
  for (const id of POWER_IDS) { const ls = lines.filter((l) => l.job === 'solo' && l.power[l.seat] === id); if (ls.length) row(id, ls); }
  const duel = lines.filter((l) => l.job === 'duel');
  if (duel.length) {
    out.push('', `both play PACT: ${duel.length} matches, surround ${pc(duel.filter((l) => l.reason.includes('strangle')).length, duel.length)}, own turns ${mean(duel.map((l) => l.turns / 2)).toFixed(1)}`);
    out.push('power     offered  picked  wins   used   median own turn  spent   named');
    for (const id of POWER_IDS) {
      const offered = 2 * duel.filter((l) => l.offer.includes(id)).length;
      const seats = duel.flatMap((l) => ([0, 1] as const).filter((p) => l.power[p] === id).map((p) => ({ l, p })));
      const u = seats.map(({ l, p }) => l.use[p]).filter((x): x is number => x !== null);
      const named = seats.filter(({ l, p }) => l.guess[p === 0 ? 1 : 0]?.right).length;
      out.push(`${id.padEnd(9)} ${String(offered).padStart(6)}  ${pc(seats.length, offered)}    ${pc(seats.reduce((n, { l, p }) => n + half(l, p), 0), seats.length)}  ${pc(u.length, seats.length)}   ${String(med(u)).padStart(6)}            ${pc(named, seats.length)}`);
    }
    const gs = duel.flatMap((l) => l.guess.filter((x): x is NonNullable<typeof x> => !!x));
    out.push(`guesses: ${pc(gs.length, duel.length * 2)} of players, right ${pc(gs.filter((x) => x.right).length, gs.length)}, median own turn ${med(gs.map((x) => x.turn))}`);
    out.push(`a power was spent in ${pc(duel.filter((l) => l.use.some((x) => x !== null)).length, duel.length)} of matches, both in ${pc(duel.filter((l) => l.use.every((x) => x !== null)).length, duel.length)}`);
  }
  const flips = (ls: Line[]) => mean(ls.map((l) => { let n = 0, sign = 0; for (const x of l.lead) { const k = Math.sign(x); if (k && sign && k !== sign) n++; if (k) sign = k; } return n; }));
  out.push('', `the lead changes hands: ${plain.length ? `${flips(plain).toFixed(2)} times in a normal match, ` : ''}${flips(duel).toFixed(2)} times in a PACT match`);
  return out.join('\n');
};

const arg = (name: string, fallback: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
if (process.argv[1]?.endsWith('pact-powers.ts')) {
  const job = arg('job', 'report');
  // --set=stealMax:7,freshExtra:2 tries other numbers
  for (const x of arg('set', '').split(',').filter(Boolean)) { const [k, v] = x.split(':'); (POWER_NUMBERS as Record<string, number>)[k!] = Number(v); }
  // --need=wall:10:2 tries another patience for the bot
  for (const x of arg('need', '').split(',').filter(Boolean)) { const [k, e, l] = x.split(':'); NEED[k as PowerId] = [Number(e), Number(l)]; }
  if (job === 'report') {
    const dir = arg('dir', '.tmp-probe/powers');
    const lines = readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => readFileSync(join(dir, f), 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x) as Line));
    console.log(report(lines));
  } else {
    const from = Number(arg('from', '0'));
    for (let g = from; g < from + Number(arg('games', '10')); g++) console.log(JSON.stringify(playMatch(job as Line['job'], Number(arg('bot', '9')) as BotLevel, g, (arg('power', '') || null) as PowerId | null)));
  }
}
