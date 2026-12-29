// TEN IDEAS, the seven a bot can try (docs/history/MODE-IDEAS.md; owner, 2026-12-25: "explore another 10 ideas ... so we pick
// best 1-3"). Each is plain FUTASAKU with one twist laid over it from outside: the engine and the game's bots are only read.
//   npx tsx src/sim/twists.ts --twist=fall --from=0 --games=10 [--w=1 --w1=0] [--slip=0.85]   one JSON line per match
//   npx tsx src/sim/twists.ts --twist=puzzles --from=0 --games=10
//   npx tsx src/sim/goals.ts --report=<folder>                                                 the same table as the goals
import { allNeighbors, apply, bestMeldPartition, connectedKeys, coordKey, hexDistance, homeCoord, legalActions, mulberry32, newMatch, parseKey, score, scores, strangleOutcome, viewFor } from '../engine/index.js';
import type { Action, Card, Player, State, Terrain, Tile, View } from '../engine/index.js';
import { cutLoss, simulate, threats } from '../bots/evaluate.js';
import { lookBlooms } from '../bots/bloomLook.js';
import { rankActions } from '../bots/GreedyBot.js';
import { botSeed, chooseLevelAction, type BotLevel } from '../bots/levels.js';
import { boardMove, chooseGoalAction, moved, slipped, type GoalMatch, type Mode } from './goals.js';

type Board = Readonly<Record<string, Tile | null>>;
type Ground = Readonly<Record<string, Terrain>>;
const other = (p: Player): Player => (p === 0 ? 1 : 0);
const ring = (k: string) => allNeighbors(parseKey(k)).map(coordKey);
const rim = (k: string) => { const c = parseKey(k); return Math.max(Math.abs(c.q), Math.abs(c.r), Math.abs(c.q + c.r)); };
const mirror = (k: string) => { const c = parseKey(k); return coordKey({ q: -c.q || 0, r: -c.r || 0 }); };
const shuffled = <T>(a: readonly T[], rng: () => number): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; };

/** What a twist does to a match. Everything it keeps lives in the closure `make` returns, dealt from the match's seed. */
type Twist = {
  open?: (s: State, w: [number, number]) => State;
  /** After every finished turn; `turn` turns are over. A home closed by it ends the match. */
  between?: (s: State, turn: number) => State;
  mode?: (s: State, p: Player, w: number) => Mode;
  see?: (v: View, w: number) => View;
  /** A move of the twist's own, or the state readied for the bot's move. */
  first?: (s: State, w: number) => State | null;
  /** The state after a move, put right. */
  after?: (before: State, after: State, a: Action) => State;
  lost?: (s: State) => Player | null;
};

// ---- 1. The edge falls away ----
/** The board once `cells` are gone: their tiles, and whatever hung on them. */
export const fallen = (s: Pick<State, 'config' | 'board' | 'terrain'>, cells: readonly string[]) => {
  const terrain: Record<string, Terrain> = { ...s.terrain }, board: Record<string, Tile | null> = { ...s.board };
  for (const k of cells) { terrain[k] = 'rock'; board[k] = null; }
  for (const p of [0, 1] as const) { const keep = connectedKeys(board, s.config, p); for (const [k, t] of Object.entries(board)) if (t?.owner === p && !keep.has(k)) board[k] = null; }
  return { terrain, board };
};
const fall = (steps: readonly number[]) => (seed: number): Twist => {
  let plan: { at: number; cells: string[] }[] = [];
  return {
    open: (s) => {
      const half = shuffled(Object.keys(s.board).filter((k) => rim(k) === 3 && k < mirror(k)), mulberry32(seed ^ 0xfa11)), size = half.length / steps.length;
      plan = steps.map((at, i) => ({ at, cells: half.slice(i * size, (i + 1) * size).flatMap((k) => [k, mirror(k)]) }));
      return s;
    },
    between: (s, turn) => { const now = plan.find((x) => x.at === turn); return now ? { ...s, ...fallen(s, now.cells) } : s; },
    mode: (s) => ({
      term: (board, me, turn) => {
        const next = plan.find((x) => x.at >= turn);
        if (!next || next.at - turn > 7) return 0;
        const now = { config: s.config, terrain: s.terrain, board: board as Record<string, Tile | null> }, then = { config: s.config, ...fallen(now, next.cells) };
        const end = strangleOutcome(then), lead = (c: typeof now) => score(c, me) - score(c, other(me));
        return 0.8 * (lead(then) - lead(now)) + (end?.reason === 'strangle' ? (end.loser === me ? -40 : 40) : 0);
      },
    }),
  };
};

// ---- 2. Three open cards ----
const worthOfHand = (hand: readonly Card[]): number => {
  const melds = bestMeldPartition(hand).melds.reduce((n, m) => n + m.length + 1, 0);
  let near = 0;
  for (const [i, a] of hand.entries()) for (const b of hand.slice(i + 1)) if (a.suit !== null && b.suit !== null && ((a.rank === b.rank && a.suit !== b.suit) || (a.suit === b.suit && Math.abs(a.rank - b.rank) <= 2))) near++;
  return 2 * melds + 0.6 * near + hand.reduce((n, c) => n + (c.suit === null ? 3 : 0.08 * c.rank), 0);
};
const open3 = (): Twist => ({
  first: (s, w) => {
    if (s.phase !== 'DRAW' || !w || s.deck.length < 4) return null;
    const hand = s.hands[s.actor], row = s.deck.slice(0, 3), top = s.discard.at(-1), value = (c: Card) => worthOfHand([...hand, c]);
    const best = row.reduce((a, b) => (value(b) > value(a) ? b : a));
    if (top && value(top) > value(best) && legalActions(viewFor(s, s.actor)).some((a) => a.t === 'Draw' && a.from === 'discard')) return apply(s, { t: 'Draw', from: 'discard' });
    return apply({ ...s, deck: [best, ...s.deck.filter((c) => c.id !== best.id)] }, { t: 'Draw', from: 'deck' });
  },
});

// ---- 3. A second home ----
/** The land a second home keeps: what a move only cut off (never what it took) and what still reaches that home. */
export const kept = (before: Board, after: Record<string, Tile | null>, a: Action, homes: readonly (string | null)[]): Record<string, Tile | null> => {
  const hit = new Set(a.t === 'PlayFruit' ? [coordKey(a.target)] : a.t === 'MegaBomb' ? [coordKey(a.target), ...ring(coordKey(a.target))] : []);
  const next = { ...after };
  for (const p of [0, 1] as const) {
    const home = homes[p];
    if (!home || before[home]?.owner !== p) continue;
    const mine = (k: string) => after[k]?.owner === p || (!after[k] && before[k]?.owner === p && !(hit.has(k) && !before[k]?.root));
    const seen = new Set([home]), q = [home];
    while (q.length) for (const k of ring(q.pop()!)) if (!seen.has(k) && mine(k)) { seen.add(k); q.push(k); }
    for (const k of seen) next[k] = after[k] ?? before[k]!;
  }
  return next;
};
const secondHome = (): Twist => {
  const homes: [string | null, string | null] = [null, null];
  const closed = (s: Pick<State, 'terrain'>, board: Board, p: Player) => { const h = homes[p]; return !!h && ring(h).every((k) => !(k in board) || s.terrain[k] === 'rock' || board[k]?.owner === other(p)) && ring(h).some((k) => board[k]?.owner === other(p)); };
  return {
    mode: (s) => ({
      mend: (b, after, a) => kept(b, after, a, homes),
      term: (board, me) => {
        const o = other(me), sides = (p: Player) => (homes[p] ? ring(homes[p]!).filter((k) => board[k]?.owner === other(p) || s.terrain[k] === 'rock' || !(k in board)).length : 0);
        return (closed(s, board, o) ? 1000 : 0) - (closed(s, board, me) ? 1000 : 0) + 0.12 * (sides(o) ** 1.5 - sides(me) ** 1.5);
      },
    }),
    first: (s, w) => {
      const p = s.actor;
      if (s.phase !== 'ACT' || !w || homes[p] || s.sproutsThisTurn > 0 || s.turnNumber < 7) return null;
      const v = viewFor(s, p), worst = threats(v, p).slice(0, 4), root = homeCoord(p, s.config);
      if (!worst.length) return null;
      const grow = rankActions(v, { allowKnock: false }).find((r) => r.action.t === 'Sprout')?.score ?? 0;
      let best = '', most = 0;
      for (const [k, t] of Object.entries(s.board)) {
        if (t?.owner !== p || t.root || hexDistance(parseKey(k), root) < 2) continue;
        if (ring(k).filter((n) => !(n in s.board) || s.terrain[n] === 'rock' || s.board[n]?.owner === other(p)).length > 3) continue;
        const saves = worst.map((x) => { if (x.key === k) return x.loss; const gone = { ...s.board, [x.key]: null }; const still = new Set([k]), q = [k]; while (q.length) for (const n of ring(q.pop()!)) if (!still.has(n) && gone[n]?.owner === p) { still.add(n); q.push(n); } return cutLoss(s, x.key).filter((c) => still.has(c)).length; });
        const value = 0.6 * Math.max(...saves) - (s.terrain[k] === 'rich' ? 2 : 1);
        if (value > most) { most = value; best = k; }
      }
      if (!best || most <= Math.min(grow, 1.4)) return null;
      homes[p] = best;
      return { ...s, board: { ...s.board, [best]: { ...s.board[best]!, root: true } }, sproutsThisTurn: s.sproutsThisTurn + 1 };
    },
    after: (b, s, a) => (s.phase === 'GAME_OVER' && s.result!.reason.includes('strangle') ? s : { ...s, board: kept(b.board, s.board, a, homes) }),
    lost: (s) => (closed(s, s.board, 0) ? 0 : closed(s, s.board, 1) ? 1 : null),
  };
};

// ---- 4. Night ----
/** The cells a player sees: their own land and everything within `far` steps of it, and both homes (always known). */
export const lit = (board: Board, p: Player, far: number): Set<string> => {
  const seen = new Set(Object.keys(board).filter((k) => board[k]?.owner === p || board[k]?.root));
  for (let i = 0, edge = [...seen].filter((k) => board[k]?.owner === p); i < far; i++) { const next = edge.flatMap(ring).filter((k) => k in board); edge = next.filter((k) => !seen.has(k)); for (const k of next) seen.add(k); }
  return seen;
};
const night = (far: number, sighted = false) => (): Twist => ({
  see: (v, w) => { if (sighted && w) return v; const on = lit(v.board, v.player, far), board = { ...v.board }; for (const k of Object.keys(board)) if (!on.has(k)) board[k] = null; return { ...v, board, opponentScore: score({ ...v, board }, other(v.player)) }; },
  // you grow only where you see
  mode: (s, p) => { const on = lit(s.board, p, far); return { allowed: (_v, a) => a.t !== 'Bloom' || a.hexes.every((h) => on.has(coordKey(h))) }; },
});

// ---- 5. Gold that moves ----
const wandering = (every: number) => (seed: number): Twist => {
  const rng = mulberry32(seed ^ 0x901d);
  let next: string[] = [], at = every;
  const pick = (s: State) => shuffled(Object.keys(s.terrain).filter((k) => k < mirror(k) && s.terrain[k] === 'normal' && !s.board[k]?.root && !s.board[mirror(k)]?.root), rng).slice(0, 2).flatMap((k) => [k, mirror(k)]);
  const shift = (t: Ground): Record<string, Terrain> => { const g: Record<string, Terrain> = { ...t }; for (const k of Object.keys(g)) if (g[k] === 'rich' && k !== '0,0') g[k] = 'normal'; for (const k of next) g[k] = 'rich'; return g; };
  return {
    open: (s) => { next = pick(s); return s; },
    between: (s, turn) => { if (turn !== at) return s; const t = { ...s, terrain: shift(s.terrain) }; at += every; next = pick(t); return t; },
    mode: (s) => ({ term: (b, me, turn) => { const board = b as Record<string, Tile | null>, lead = (terrain: Record<string, Terrain>) => score({ config: s.config, terrain, board }, me) - score({ config: s.config, terrain, board }, other(me)); return 0.9 * (1 - (at - turn) / (every + 2)) * (lead(shift(s.terrain)) - lead(s.terrain)); } }),
  };
};

// ---- 6. Lay the ground ----
const nearer = (terrain: Ground, a: string, b: string): number => {
  const walk = (from: string) => { const d = new Map([[from, 0]]), q = [from]; for (const k of q) for (const n of ring(k)) if (n in terrain && terrain[n] !== 'rock' && !d.has(n)) { d.set(n, d.get(k)! + 1); q.push(n); } return d; };
  const da = walk(a), db = walk(b);
  if (!da.has(b)) return -Infinity;
  let n = 0;
  for (const [k, x] of da) { const y = db.get(k) ?? 99, g = terrain[k] === 'rich' ? 2 : 1; n += x < y ? g : x > y ? -g : 0; }
  for (const k of db.keys()) if (!da.has(k)) n--;
  return n;
};
/** Each player lays two rocks in turn before the first card; w = 0 lays them blindly. */
const layGround = (seed: number): Twist => ({
  open: (s, w) => {
    const terrain: Record<string, Terrain> = { ...s.terrain }, homes = ([0, 1] as const).map((p) => coordKey(homeCoord(p, s.config))), rng = mulberry32(seed ^ 0x6a0d);
    for (const k of Object.keys(terrain)) if (terrain[k] === 'rock') terrain[k] = 'normal';
    for (let i = 0; i < 4; i++) {
      const p = i % 2 ? s.turnPlayer : other(s.turnPlayer), me = homes[p]!, them = homes[other(p)]!; // who plays second lays first
      const free = shuffled(Object.keys(terrain).filter((k) => terrain[k] === 'normal' && homes.every((h) => hexDistance(parseKey(k), parseKey(h)) >= 2) && nearer({ ...terrain, [k]: 'rock' }, me, them) > -Infinity), rng);
      const k = w[p] ? free.reduce((a, b) => (nearer({ ...terrain, [b]: 'rock' }, me, them) > nearer({ ...terrain, [a]: 'rock' }, me, them) ? b : a)) : free[0]!;
      terrain[k] = 'rock';
    }
    return { ...s, terrain };
  },
});

export const TWISTS: Record<string, (seed: number) => Twist> = {
  plain: () => ({}), fall: fall([12]), fall3: fall([8, 12, 16]), open3, secondHome, night1: night(1), night2: night(2), sight1: night(1, true), sight2: night(2, true),
  gold6: wandering(6), gold4: wandering(4), layGround,
};

export const playTwist = (name: string, seed: number, w: [number, number] = [1, 1], slips?: Player): GoalMatch => {
  const t = TWISTS[name]!(seed);
  let s: State = { ...newMatch(seed), history: [] }, i = 0, won: Player | null = null, end = '';
  if (t.open) s = t.open(s, w);
  const first = s.turnPlayer, lead: number[] = [];
  const finish = (x: State) => { const o = strangleOutcome(x), l = t.lost?.(x) ?? null; if (o) { end = 'strangle'; won = o.reason === 'strangle' ? other(o.loser) : null; } else if (l !== null) { end = 'goal'; won = other(l); } };
  while (s.phase !== 'GAME_OVER' && !end) {
    const p = s.turnPlayer, ready = t.first?.(s, w[p]);
    if (ready) s = { ...ready, history: [] };
    else {
      const full = viewFor(s, s.actor), v = t.see ? t.see(full, w[p]) : full, m = t.mode?.(s, p, w[p]) ?? {}, n = botSeed(seed, 9, s.turnNumber, i++);
      const a = (p === slips ? slipped(m, v, [0, 0], w[p], n) : null) ?? chooseGoalAction(m, v, [0, 0], w[p], n), before = s;
      s = { ...apply(s, a), history: [] };
      if (t.after) s = t.after(before, s, a);
    }
    if (t.lost && s.phase !== 'GAME_OVER') finish(s);
    if (s.turnPlayer === p && s.phase !== 'GAME_OVER' && !end) continue;
    const sc = scores(s);
    lead.push(Math.sign(sc[0] - sc[1]));
    if (s.phase !== 'GAME_OVER' && !end && t.between) { s = t.between(s, lead.length); finish(s); }
  }
  if (!end) { end = s.result!.reason; won = s.result!.winner; if (t.after && !end.includes('strangle')) { const sc = scores(s); won = sc[0] === sc[1] ? won : sc[0] > sc[1] ? 0 : 1; } }
  return { mode: name, seed, first, winner: won, end, turns: lead.length, scores: scores(s), lead, goal: [], w, ...(slips === undefined ? {} : { slips }) };
};

// ---- 7. Find the move: how many real matches hold a turn that wins at once, and who misses it ----
export type Puzzle = { seed: number; turn: number; moves: number; ways: number; shown: boolean; missed: BotLevel[] };
/** The fewest moves of one turn that surround the other home, and how many different first moves start such a turn. */
export const winsNow = (v: View): { moves: number; ways: number } | null => {
  const o = other(v.player), sides = new Set(ring(coordKey(homeCoord(o, v.config))).filter((k) => k in v.board && v.terrain[k] !== 'rock'));
  const open = (b: Board) => [...sides].filter((k) => b[k]?.owner !== v.player).length;
  if (open(v.board) > 5) return null;
  const search = (x: View, depth: number): boolean => {
    const acts = [...lookBlooms(x).map((l) => l.action as Action).filter((a) => a.t === 'Bloom' && a.hexes.some((h) => sides.has(coordKey(h)) && x.board[coordKey(h)]?.owner !== x.player)).slice(0, 40), ...legalActions(x).filter((a) => (a.t === 'Sprout' && sides.has(coordKey(a.coord)) && x.board[coordKey(a.coord)]?.owner !== x.player) || (a.t === 'PlayFruit' && sides.has(coordKey(a.target))) || a.t === 'MegaBomb')];
    const sims = acts.map((a) => ({ a, sim: simulate(x, a)! }));
    if (sims.some((r) => r.sim.wins)) return true;
    return depth > 1 && sims.some((r) => search(moved(x, r.a, r.sim.board), depth - 1));
  };
  for (const moves of [1, 2, 3]) {
    const firsts = [...lookBlooms(v).map((l) => l.action as Action).slice(0, 60), ...legalActions(v).filter((a) => boardMove(a) && a.t !== 'Bloom')];
    const good = new Set<string>();
    for (const a of firsts) { const sim = simulate(v, a); if (sim && (sim.wins || (moves > 1 && search(moved(v, a, sim.board), moves - 1)))) good.add(a.t === 'Bloom' ? a.hexes.map(coordKey).sort().join() : a.t === 'Sprout' ? coordKey(a.coord) : a.t === 'PlayFruit' || a.t === 'MegaBomb' ? `x${coordKey(a.target)}` : ''); }
    if (good.size) return { moves, ways: good.size };
  }
  return null;
};
export const findPuzzles = (seed: number): Puzzle[] => {
  let s: State = { ...newMatch(seed), history: [] }, i = 0, seen = 0;
  const out: Puzzle[] = [];
  while (s.phase !== 'GAME_OVER') {
    if (s.phase === 'ACT' && s.turnNumber !== seen) {
      seen = s.turnNumber;
      const v = viewFor(s, s.actor), hit = winsNow(v);
      if (hit) out.push({ seed, turn: s.turnNumber, ...hit, shown: false, missed: ([3, 5, 7, 9] as const).filter((b) => { let x = s; for (let n = 0; x.phase === 'ACT' && x.turnNumber === s.turnNumber && n < 12; n++) x = { ...apply(x, chooseLevelAction(viewFor(x, x.actor), b, botSeed(seed, b, x.turnNumber, n))), history: [] }; return x.phase !== 'GAME_OVER'; }) });
    }
    s = { ...apply(s, chooseLevelAction(viewFor(s, s.actor), (seed % 2 ? 9 : 6) as BotLevel, botSeed(seed, 9, s.turnNumber, i++))), history: [] };
  }
  return out;
};

if (process.argv[1]?.endsWith('twists.ts')) {
  const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  const name = arg('twist') ?? 'plain', w = Number(arg('w') ?? 1), w1 = Number(arg('w1') ?? w), from = Number(arg('from') ?? 0), slip = !!arg('slip'), pairs = w !== w1 || slip;
  for (let g = from; g < from + Number(arg('games') ?? 1); g++) {
    if (name === 'puzzles') console.log(JSON.stringify({ seed: 920_000 + g, puzzles: findPuzzles(920_000 + g) }));
    else console.log(JSON.stringify(playTwist(name, 920_000 + (pairs ? g >> 1 : g), g % 2 ? [w1, w] : [w, w1], slip ? ((g % 2) as Player) : undefined)));
  }
}
