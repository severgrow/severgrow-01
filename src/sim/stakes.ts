// WHAT HAPPENS TO THE SEEDS IF PLAYERS CAN PLAY FOR THEM (owner, 2026-12-23: "players put a stake meaning
// they can play for any 1-10000 seeds and online games are built on that economy"). A simulation only:
// it reads the live rewards from the server's config and touches nothing. Result: docs/history/RAISE.md.
//   npx tsx src/sim/stakes.ts [--players=3000] [--days=120]
import { LAUNCH_BONUS_MULTIPLIER, SEED_ECONOMY } from '../../server/src/seeds/config.js';

const arg = (name: string, fallback: number) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback);
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export type Rules = {
  name: string;
  /** Stakes exist at all. */
  stakes: boolean;
  /** The most a match may be played for. */
  max: number;
  /** The most of your own Seeds one match may take. */
  share: number;
  /** The most you can lose at stakes in one day, as a part of what you had that morning (1: no limit). */
  dayLoss: number;
  /** Opponents are found by level (true) or at random. */
  fair: boolean;
  /** The ordinary win / loss Seeds are still paid beside a stake. */
  wages: boolean;
};

type P = { skill: number; games: number; bold: number; keen: number; seeds: number; tiles: number; won: number; lost: number; morning: number; dayLost: number; paid: number; empty: number; worst: number; quarter: number };

const WAGE = { win: SEED_ECONOMY.online.queue.win * LAUNCH_BONUS_MULTIPLIER, loss: SEED_ECONOMY.online.queue.loss * LAUNCH_BONUS_MULTIPLIER };
const CAP = SEED_ECONOMY.utcDailyRepeatableCap * LAUNCH_BONUS_MULTIPLIER;

export const simulate = (rules: Rules, n: number, days: number, seed = 11): P[] => {
  const r = random(seed), normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const all: P[] = Array.from({ length: n }, () => ({
    skill: normal(), games: Math.min(25, Math.exp(0.3 + 0.9 * normal())), bold: Math.min(1, Math.exp(-2.2 + 1.1 * normal())), keen: r(),
    seeds: 200, tiles: 0, won: 0, lost: 0, morning: 0, dayLost: 0, paid: 0, empty: 0, worst: 0, quarter: 0,
  }));
  for (let day = 0; day < days; day++) {
    const bag: P[] = [];
    for (const p of all) {
      p.morning = p.seeds; p.dayLost = 0; p.paid = 0;
      for (let k = Math.floor(p.games + r()); k > 0; k--) bag.push(p);
    }
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [bag[i], bag[j]] = [bag[j]!, bag[i]!]; }
    // by level: neighbours in skill within a pool of 60 waiting players
    if (rules.fair) for (let i = 0; i < bag.length; i += 60) bag.splice(i, 60, ...bag.slice(i, i + 60).sort((a, b) => a.skill - b.skill));
    for (let i = 0; i + 1 < bag.length; i += 2) {
      const a = bag[i]!, b = bag[i + 1]!;
      if (a === b) continue;
      const limit = (p: P) => {
        if (!rules.stakes || r() > p.keen) return 0;
        const room = rules.dayLoss >= 1 ? Infinity : Math.max(0, p.morning * rules.dayLoss - p.dayLost);
        return Math.floor(Math.min(rules.max, p.seeds * Math.min(rules.share, p.bold * 2), room));
      };
      const stake = Math.min(limit(a), limit(b));
      const aWins = r() < 1 / (1 + Math.exp(-0.9 * (a.skill - b.skill)));
      const [w, l] = aWins ? [a, b] : [b, a];
      if (stake > 0) {
        w.seeds += stake; w.won += stake; w.dayLost -= stake;
        l.seeds -= stake; l.lost += stake; l.dayLost += stake; l.worst = Math.max(l.worst, l.dayLost / Math.max(1, l.morning));
      }
      if (rules.wages || stake === 0) for (const [p, pay] of [[w, WAGE.win], [l, WAGE.loss]] as const) {
        const got = Math.min(pay, CAP - p.paid);
        p.seeds += got; p.paid += got;
      }
    }
    for (const p of all) {
      if (p.seeds < 20) p.empty++;
      // land is bought with what is above a small purse; keen stakers keep a bigger one
      const purse = 100 + 400 * p.keen * p.bold;
      while (p.seeds >= purse + SEED_ECONOMY.tileCost && r() < 0.6) { p.seeds -= SEED_ECONOMY.tileCost; p.tiles++; }
    }
  }
  return all;
};

/**
 * One cheat: a main account and `alts` helpers. Each helper earns the most the rules pay in a day and
 * loses it to the main account. What the main gains per day beyond its own play.
 */
export const funnel = (rules: Rules, alts: number, perOpponent: number): number => {
  if (!rules.stakes) return 0;
  let gained = 0;
  for (let k = 0; k < alts; k++) {
    let purse = CAP, out = 0;
    for (let m = 0; m < perOpponent; m++) {
      const room = rules.dayLoss >= 1 ? Infinity : CAP * rules.dayLoss - out, s = Math.floor(Math.min(rules.max, purse * rules.share, room));
      if (s <= 0) break;
      purse -= s; out += s;
    }
    gained += out;
  }
  return gained;
};

const share = (v: number[], top: number) => { const s = [...v].sort((a, b) => b - a), all = s.reduce((n, x) => n + x, 0); return s.slice(0, Math.ceil(s.length * top)).reduce((n, x) => n + x, 0) / all; };
const pct = (x: number) => `${(100 * x).toFixed(0)}%`;
const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;

if (process.argv[1]?.endsWith('stakes.ts')) {
  const n = arg('players', 3000), days = arg('days', 120);
  const base = { stakes: true, max: 10_000, share: 1, dayLoss: 1, fair: false, wages: true };
  const list: Rules[] = [
    { ...base, name: 'today (no stakes)', stakes: false },
    { ...base, name: 'today, matched by level', stakes: false, fair: true },
    { ...base, name: 'anything goes, 1-10,000' },
    { ...base, name: 'anything goes, no win Seeds', wages: false },
    { ...base, name: 'matched by level', fair: true },
    { ...base, name: '+ a quarter at most', fair: true, share: 0.25 },
    { ...base, name: '+ stop after losing 30% a day', fair: true, share: 0.25, dayLoss: 0.3 },
    { ...base, name: 'same, 500 at most', fair: true, share: 0.25, dayLoss: 0.3, max: 500 },
    { ...base, name: 'same, a tenth at most', fair: true, share: 0.1, dayLoss: 0.3, max: 500 },
  ];
  console.log(`${n} players, ${days} days; a win pays ${WAGE.win}, a loss ${WAGE.loss}, a tile costs ${SEED_ECONOMY.tileCost}`);
  console.log('rules | ever empty (<20) | lost over half in one day | lost money at stakes | land of the top 1% | land of the bottom half | middle player: tiles | weakest fifth: tiles | five helper accounts give per day (tiles)');
  for (const rules of list) {
    const all = simulate(rules, n, days), tiles = all.map((p) => p.tiles), weak = [...all].sort((a, b) => a.skill - b.skill).slice(0, n / 5);
    const staked = all.filter((p) => p.won + p.lost > 0);
    console.log([rules.name.padEnd(30), pct(all.filter((p) => p.empty > 0).length / n), pct(all.filter((p) => p.worst >= 0.5).length / n), staked.length ? pct(staked.filter((p) => p.lost > p.won).length / staked.length) : '-',
      pct(share(tiles, 0.01)), pct(1 - share(tiles, 0.5)), String(median(tiles)), String(median(weak.map((p) => p.tiles))), (funnel(rules, 5, 5) / 100).toFixed(0)].join(' | '));
  }
}
