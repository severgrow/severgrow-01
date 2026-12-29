// GOALS ON THE BOARD, tried with bots before a single screen is drawn (docs/history/BOARD-GOALS.md; owner, 2026-12-25:
// "modes with like surrounding the middle tile to win, or having more tiles on the outskirts of the board").
// The match is plain FUTASAKU; the goal is judged beside it when a turn ends. Nothing here is in the game:
// the engine and the game's bots are only read.
//   npx tsx src/sim/goals.ts --mode=hold3 --from=0 --games=20 [--w=1] [--w1=0]   one JSON line per match
//   npx tsx src/sim/goals.ts --report=<folder of those lines>
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { allNeighbors, apply, coordKey, createCards, homeCoord, legalActions, mulberry32, newMatch, parseKey, score, scores, viewFor } from '../engine/index.js';
import type { Action, Card, Player, State, Terrain, Tile, View } from '../engine/index.js';
import { lookBlooms, shortlistBlooms } from '../bots/bloomLook.js';
import { simulate } from '../bots/evaluate.js';
import { WEIGHTS, rankActions, scoreBoardMove } from '../bots/GreedyBot.js';
import { LEVEL_CONFIGS, botSeed, chooseLevelAction } from '../bots/levels.js';

type Board = Readonly<Record<string, Tile | null>>;
type Held = readonly [number, number];
export const MIDDLE = '0,0';
export const RING: readonly string[] = allNeighbors({ q: 0, r: 0 }).map(coordKey);
const other = (p: Player): Player => (p === 0 ? 1 : 0);

export type Mode = {
  /** Hold the middle at the end of this many of your own turns in a row. */
  hold?: number;
  /** Own this many of the middle's six sides at the end of your own turn. */
  sides?: number;
  /** The count never starts again: turns held add up over the match. */
  adds?: boolean;
  /** The middle sleeps until this many turns (both players together) are over; until then nothing counts. */
  wake?: number;
  map?: 'heart' | 'edge' | 'rim' | 'wings';
  // ---- src/sim/twists.ts: what a twist is worth on a board, what it forbids, and what it does to a move's outcome ----
  term?: (board: Board, me: Player, turn: number) => number;
  allowed?: (v: View, a: Action) => boolean;
  mend?: (before: Board, after: Record<string, Tile | null>, a: Action) => Record<string, Tile | null>;
};
const plays = (m: Mode) => !!(m.hold || m.sides || m.term || m.allowed || m.mend);
export const MODES: Record<string, Mode> = {
  plain: {},
  hold2: { hold: 2 },
  hold3: { hold: 3 },
  hold4: { hold: 4 },
  surround6: { sides: 6, map: 'heart' },
  surround5: { sides: 5, map: 'heart' },
  surround4: { sides: 4, map: 'heart' },
  edge: { map: 'edge' },
  rim: { map: 'rim' },
  wings: { map: 'wings' },
  wake12hold2: { hold: 2, wake: 12 },
  wake12surround6: { sides: 6, map: 'heart', wake: 12 },
  wake8hold2: { hold: 2, wake: 8 },
  wake8hold3: { hold: 3, wake: 8 },
  add5: { hold: 5, adds: true },
  add7: { hold: 7, adds: true },
  wake8surround6: { sides: 6, map: 'heart', wake: 8 },
  wake8surround5: { sides: 5, map: 'heart', wake: 8 },
};

/** The goal, judged as `p` ends turn number `turn` (the first turn of a match is 1). */
export const afterTurn = (m: Mode, board: Board, held: Held, p: Player, turn = Infinity): { held: Held; winner: Player | null } => {
  if (turn <= (m.wake ?? 0)) return { held, winner: null };
  if (m.sides) return { held, winner: RING.filter((k) => board[k]?.owner === p).length >= m.sides ? p : null };
  if (!m.hold) return { held, winner: null };
  const owner = board[MIDDLE]?.owner;
  const next: [number, number] = m.adds ? [...held] : [owner === 0 ? held[0] : 0, owner === 1 ? held[1] : 0];
  if (owner === p) next[p]++;
  return { held: next, winner: next[p] >= m.hold ? p : null };
};

const dist = (k: string) => { const c = parseKey(k); return Math.max(Math.abs(c.q), Math.abs(c.r), Math.abs(c.q + c.r)); };
const mirror = (k: string) => { const c = parseKey(k); return coordKey({ q: -c.q || 0, r: -c.r || 0 }); };

/** The deal of `seed`, on the mode's map. */
export const openMatch = (m: Mode, seed: number): State => {
  const s: State = { ...newMatch(seed), history: [] };
  if (!m.map) return s;
  const terrain: Record<string, Terrain> = { ...s.terrain, [MIDDLE]: 'rock' };
  if (m.map === 'heart') { for (const k of RING) terrain[k] = 'normal'; return { ...s, terrain }; }
  // The edge: stone in the middle, eight gold on the rim, never beside a home; mirrored, dealt from the match's own seed.
  const near = new Set(([0, 1] as const).flatMap((p) => [homeCoord(p, s.config), ...allNeighbors(homeCoord(p, s.config))].map(coordKey)));
  const rng = mulberry32(seed ^ 0x0ed6e);
  const pairs = (from: string[]) => {
    const half = from.filter((k) => k < mirror(k));
    for (let i = half.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [half[i], half[j]] = [half[j]!, half[i]!]; }
    return half;
  };
  const cells = Object.keys(s.board).sort();
  for (const k of cells) terrain[k] = 'normal';
  if (m.map === 'wings') {
    // Gold in two far corners, as near to one home as to the other; the ground between them is open but for the middle.
    terrain[MIDDLE] = 'rock';
    for (const k of ['1,2', '2,1', '1,1']) { terrain[k] = 'rich'; terrain[mirror(k)] = 'rich'; }
    return { ...s, terrain };
  }
  if (m.map === 'edge') terrain[MIDDLE] = 'rock';
  for (const k of pairs(cells.filter((c) => dist(c) === 3 && !near.has(c))).slice(0, 4)) { terrain[k] = 'rich'; terrain[mirror(k)] = 'rich'; }
  if (m.map === 'edge') for (const k of pairs(RING.filter((c) => !near.has(c))).slice(0, 1)) { terrain[k] = 'rock'; terrain[mirror(k)] = 'rock'; }
  return { ...s, terrain };
};

// ---------- a bot that plays for the goal: level 9's scoring and search, with the goal in both ----------

/**
 * What the goal is worth to `me` on this board, in points, as I am about to end my turn (`held` = the counts before
 * it). `w` is how much the bot cares; a certain win or loss does not depend on it.
 */
const worth = (m: Mode, board: Board, held: Held, me: Player, w: number, turn: number): number => {
  const opp = other(me), asleep = turn <= (m.wake ?? 0), nextAsleep = turn + 1 <= (m.wake ?? 0);
  if (m.sides) {
    const mine = RING.filter((k) => board[k]?.owner === me).length, theirs = RING.filter((k) => board[k]?.owner === opp).length;
    if (mine >= m.sides && !asleep) return WEIGHTS.win;
    const pull = (n: number) => w * 8 * (n / m.sides!) ** 2;
    return pull(mine) - pull(theirs);
  }
  if (m.term) return w * m.term(board, me, turn);
  if (!m.hold) return 0;
  const owner = board[MIDDLE]?.owner;
  const beside = (p: Player) => Math.min(2, RING.filter((k) => board[k]?.owner === p).length);
  if (owner === undefined) return w * 0.7 * (beside(me) - beside(opp));
  const firm = 0.25 * board[MIDDLE]!.strength;
  if (owner === me) {
    const left = m.hold - held[me] - (asleep ? 0 : 1);
    return left <= 0 ? WEIGHTS.win : w * (12 / (left + 0.5) + firm);
  }
  const left = m.hold - held[opp];
  return left <= 1 && !nextAsleep ? -300 : -w * (12 / (Math.max(1, left) - 0.5) + firm);
};

export const boardMove = (a: Action): a is Extract<Action, { t: 'Bloom' | 'Sprout' | 'PlayFruit' | 'MegaBomb' }> => a.t === 'Bloom' || a.t === 'Sprout' || a.t === 'PlayFruit' || a.t === 'MegaBomb';
const cardsOf = (a: Action): number[] => (a.t === 'Bloom' || a.t === 'MegaBomb' ? a.cards : a.t === 'Sprout' || a.t === 'PlayFruit' ? [a.card] : []);
const goalCells = (m: Mode): readonly string[] => (m.hold ? [MIDDLE, ...RING] : m.sides ? RING : []);

/** Equal moves are told apart by a number of the turn and the hand, never by where they lie: the engine lists one side first. */
const tie = (v: View) => { const salt = (Math.imul(v.turnNumber, 7919) + v.hand.reduce((n, c) => Math.imul(n, 31) + c.id + 1, 7)) | 1; return (i: number) => Math.imul(Math.imul(i + 1, salt) ^ (salt >>> 3), 0x9e3779b1) >>> 0; };

/** Blooms that touch the goal get into the short list too, whatever the quick look thinks of them. */
const goalBlooms = (m: Mode, v: View, n: number): Action[] => {
  if (!m.hold && !m.sides) return [];
  const cells = new Set(goalCells(m)), looks = lookBlooms(v), t = tie(v);
  const value = (hexes: readonly { q: number; r: number }[]) => hexes.reduce((s, h) => { const k = coordKey(h); return s + (k === MIDDLE ? 4 : cells.has(k) ? 1 : 0); }, 0);
  const near = looks.map((l, i) => ({ l, i, g: value(l.action.hexes) })).filter((x) => x.g > 0).sort((x, y) => y.g - x.g || t(x.i) - t(y.i)).slice(0, n);
  return near.map((x) => x.l.action as Action);
};

type Judged = { action: Action; score: number };
const judge = (m: Mode, v: View, held: Held, w: number): Judged[] => {
  const c = LEVEL_CONFIGS[9], weights = { ...WEIGHTS, exposure: c.dangerWeight, pressure: c.pressureWeight };
  const every = rankActions(v, { allowKnock: false, weights, strengthenTier: c.strengthenTier, fruitTier: c.fruitTier }), ranked = m.allowed ? every.filter((x) => m.allowed!(v, x.action)) : every;
  if (!plays(m)) return ranked;
  const before = worth(m, v.board, held, v.player, w, v.turnNumber), t = tie(v);
  const have = new Set(ranked.map((r) => JSON.stringify(r.action)));
  const all: Judged[] = [...ranked, ...goalBlooms(m, v, 6).filter((a) => !have.has(JSON.stringify(a))).map((action) => ({ action, score: 0 }))];
  return all.map((r, i) => {
    if (!boardMove(r.action)) return { r, i };
    const sim = simulate(v, r.action);
    if (!sim) return { r, i };
    const board = m.mend ? m.mend(v.board, sim.board, r.action) : sim.board, ctx = { config: v.config, terrain: v.terrain };
    const mended = m.mend ? [v.player, other(v.player)].map((q) => score({ ...ctx, board }, q) - score({ ...ctx, board: sim.board }, q)) : [0, 0];
    const gain = worth(m, board, held, v.player, w, v.turnNumber) - before + mended[0]! - mended[1]!;
    // A Bomb the level would keep, or a Bloom off its list, is judged in full when it changes the goal.
    const base = r.score < -100 || i >= ranked.length ? (gain > 0 || i >= ranked.length ? scoreBoardMove(v, r.action, weights).score - (r.action.t === 'PlayFruit' ? 2 : 0) : r.score) : r.score;
    return { r: { action: r.action, score: base + gain }, i };
  }).sort((x, y) => y.r.score - x.r.score || t(x.i) - t(y.i)).map((x) => x.r);
};

export const moved = (v: View, a: Action, board: Record<string, Tile | null>): View => {
  const used = new Set(cardsOf(a)), ctx = { config: v.config, terrain: v.terrain, board };
  return { ...v, board, hand: v.hand.filter((c) => !used.has(c.id)), sproutsThisTurn: v.sproutsThisTurn + (a.t === 'Sprout' || a.t === 'PlayFruit' ? 1 : 0), score: score(ctx, v.player), opponentScore: score(ctx, other(v.player)), lastResolution: null };
};
const draw = (pool: readonly Card[], n: number, rng: () => number): Card[] => {
  const a = [...pool], k = Math.min(n, a.length);
  for (let i = 0; i < k; i++) { const j = i + Math.floor(rng() * (a.length - i)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a.slice(0, k);
};
/** The opponent's best single answer with an imagined hand: points, tiles cut, and what it does to the goal. */
const reply = (m: Mode, after: View, held: Held, hand: Card[], w: number): number => {
  const p = other(after.player), ctx = { config: after.config, terrain: after.terrain, board: after.board };
  const o: View = { ...after, player: p, hand, opponentHandCount: after.hand.length, turnPlayer: p, actor: p, phase: 'ACT', drawnFromDiscard: null, sproutsThisTurn: 0, turnNumber: after.turnNumber + 1, score: score(ctx, p), opponentScore: score(ctx, after.player), myDeadwood: 0, lastResolution: null };
  const done = afterTurn(m, after.board, held, after.player, after.turnNumber).held, before = worth(m, after.board, done, p, w, o.turnNumber);
  const acts = [...shortlistBlooms(lookBlooms(o), 6).map((l) => l.action as Action), ...goalBlooms(m, o, 4), ...legalActions(o).filter((a) => a.t !== 'Bloom')];
  let worst = 0;
  for (const a of acts) {
    const sim = boardMove(a) ? simulate(o, a) : null;
    if (!sim) continue;
    if (sim.wins) return 50;
    worst = Math.max(worst, sim.points + sim.botPointsLost + worth(m, sim.board, done, p, w, o.turnNumber) - before);
  }
  return Math.min(50, worst);
};

/** A sloppy player: this often it takes one of its next three moves instead of its best (--slip=0.85). */
const SLIP = Number(process.argv.find((a) => a.startsWith('--slip='))?.slice(7) ?? 0.85);
export const slipped = (m: Mode, v: View, held: Held, w: number, seed: number): Action | null => {
  const rng = mulberry32(seed ^ 0x51e9);
  if (v.phase !== 'ACT' || rng() >= SLIP) return null;
  const next = judge(m, v, held, w).filter((r) => r.score > -100).slice(1, 4);
  return next.length ? next[Math.floor(rng() * next.length)]!.action : null;
};

/** The bot's move. `w` = 0 plays level 9's game and never looks at the goal. */
export const chooseGoalAction = (m: Mode, v: View, held: Held, w: number, seed: number): Action => {
  if (v.phase !== 'ACT' || (w === 0 && !m.allowed && !m.mend) || !plays(m)) return chooseLevelAction(v, 9, seed);
  const c = LEVEL_CONFIGS[9], ranked = judge(m, v, held, w), top = ranked[0]!;
  if (ranked.length === 1 || top.score >= WEIGHTS.win / 2) return top.action;
  const rng = mulberry32(seed), seen = new Set([...v.hand, ...v.discard].map((x) => x.id)), pool = createCards(v.config).filter((x) => !seen.has(x.id));
  const stop = ranked.find((r) => r.action.t === 'EndAct');
  let best = top, most = -Infinity;
  for (const r of [...ranked.filter((x) => boardMove(x.action)).slice(0, 6), ...(stop ? [stop] : [])]) {
    const sim = boardMove(r.action) ? simulate(v, r.action) : null, after = sim ? moved(v, r.action, sim.board) : v;
    const next = sim ? judge(m, after, held, w).find((x) => boardMove(x.action)) : undefined;
    let hurt = 0;
    for (let i = 0; i < c.searchIterations; i++) hurt += reply(m, after, held, draw(pool, v.opponentHandCount + 1, rng), w);
    const value = r.score + 0.9 * Math.max(0, next?.score ?? 0) - c.replyWeight * (hurt / c.searchIterations);
    if (value > most) { most = value; best = r; }
  }
  return best.action;
};

export type GoalMatch = {
  mode: string; seed: number; first: Player; winner: Player | null; end: string; turns: number; scores: [number, number];
  /** After every turn: who leads on points (0 = level), and who has the middle or more of its sides. */
  lead: number[]; goal: number[]; w: [number, number];
  /** The seat that slips, if one does. */
  slips?: Player;
};
export const playGoalMatch = (mode: string, seed: number, w: [number, number] = [1, 1], slips?: Player): GoalMatch => {
  const m = MODES[mode]!;
  let s = openMatch(m, seed), held: Held = [0, 0], i = 0, won: Player | null = null;
  const first = s.turnPlayer, lead: number[] = [], goal: number[] = [];
  while (s.phase !== 'GAME_OVER' && won === null) {
    const p = s.turnPlayer, v = viewFor(s, s.actor);
    const n = botSeed(seed, 9, s.turnNumber, i++), a = (s.actor === slips ? slipped(m, v, held, w[s.actor], n) : null) ?? chooseGoalAction(m, v, held, w[s.actor], n);
    s = { ...apply(s, a), history: [] };
    if (s.turnPlayer === p && s.phase !== 'GAME_OVER') continue;
    const sc = scores(s), sides = (q: Player) => RING.filter((k) => s.board[k]?.owner === q).length;
    lead.push(Math.sign(sc[0] - sc[1]));
    goal.push(m.sides ? Math.sign(sides(0) - sides(1)) : s.board[MIDDLE] ? (s.board[MIDDLE]!.owner === 0 ? 1 : -1) : 0);
    if (s.phase === 'GAME_OVER' && s.result!.reason.includes('strangle')) break;
    ({ held, winner: won } = afterTurn(m, s.board, held, p, lead.length));
  }
  return { mode, seed, first, winner: won ?? s.result!.winner, end: won !== null ? 'goal' : s.result!.reason, turns: lead.length, scores: scores(s), lead, goal, w, ...(slips === undefined ? {} : { slips }) };
};

const flips = (a: readonly number[]) => { const b = a.filter((x) => x !== 0); return b.filter((x, i) => i > 0 && x !== b[i - 1]).length; };
export const report = (rows: readonly GoalMatch[]): string => {
  const pc = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : '-'), avg = (a: number[]) => (a.reduce((n, x) => n + x, 0) / a.length).toFixed(1);
  const n = rows.length, won = rows.filter((r) => r.winner !== null), t = rows.map((r) => r.turns).sort((a, b) => a - b), at = (q: number) => t[Math.min(n - 1, Math.floor(q * n))];
  const by = (e: RegExp) => pc(rows.filter((r) => e.test(r.end)).length, n);
  const seat0 = won.filter((r) => r.winner === 0).length, half = (r: GoalMatch) => r.lead[Math.floor(r.turns / 2)]!;
  const turned = won.filter((r) => half(r) !== 0 && (half(r) > 0 ? 0 : 1) !== r.winner).length;
  return [`n ${n}`, `turns ${at(0.1)}/${at(0.5)}/${at(0.9)}`, `goal ${by(/goal/)} surround ${by(/^strangle/)} score ${by(/deck|limit/)} draw ${pc(n - won.length, n)}`,
    `first wins ${pc(won.filter((r) => r.winner === r.first).length, won.length)}`, `seat0 ${pc(seat0, won.length)}`, `points lead changes ${avg(rows.map((r) => flips(r.lead)))}`, `goal changes hands ${avg(rows.map((r) => flips(r.goal)))}`, `behind at half and won ${pc(turned, won.length)}`].join(' | ');
};

if (process.argv[1]?.endsWith('goals.ts')) {
  const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  if (arg('report')) {
    const rows = readdirSync(arg('report')!).filter((f) => f.endsWith('.jsonl')).flatMap((f) => readFileSync(join(arg('report')!, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as GoalMatch));
    const sets = new Map<string, GoalMatch[]>();
    for (const r of rows) { const k = `${r.mode} w${[...r.w].sort().join('v')}${r.slips === undefined ? '' : ' slip'}`; sets.set(k, [...(sets.get(k) ?? []), r]); }
    for (const [k, v] of [...sets].sort(([a], [b]) => (a < b ? -1 : 1))) {
      console.log(k.padEnd(18), report(v));
      if (v[0]!.slips !== undefined) { const d = v.filter((r) => r.winner !== null); console.log('   the careful player wins', `${d.filter((r) => r.winner !== r.slips).length}/${d.length}`); }
      if (v[0]!.w[0] !== v[0]!.w[1]) { const hi = v.filter((r) => r.winner !== null); console.log('   the bot that cares more wins', `${hi.filter((r) => r.w[r.winner!] === Math.max(...r.w)).length}/${hi.length}`); }
    }
  } else {
    const w = Number(arg('w') ?? 1), w1 = Number(arg('w1') ?? w), from = Number(arg('from') ?? 0), slip = !!arg('slip');
    for (let g = from; g < from + Number(arg('games') ?? 1); g++) console.log(JSON.stringify(playGoalMatch(arg('mode') ?? 'plain', 910_000 + (w === w1 && !slip ? g : g >> 1), g % 2 ? [w1, w] : [w, w1], slip ? ((g % 2) as Player) : undefined)));
  }
}
