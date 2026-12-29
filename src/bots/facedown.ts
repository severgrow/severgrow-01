// The Face Down opponent (docs/game/FACE-DOWN.md). It plays from a FaceView only: the numbers it may not know are 0 there, so
// it cannot look. Deterministic for a view and a seed, like every bot.
//
//   It guesses: under a face-down tile it expects the cards nobody has seen, bent by how people lay tiles and by what
//   this player's own tiles turned out to be whenever a fight turned one up.
//   It hides: near the enemy it lays a high card or a low one that looks the same. The more it gets attacked, the more
//   often the card is high.
import { bestMeldPartition, coordKey, createCards, legalActions, mulberry32, score, sever } from '../engine/index.js';
import type { Action, Card, Player, View } from '../engine/index.js';
import { atFront, enemyNear, kindUnder, outward } from '../facedown/index.js';
import type { FaceView, Kind, Shown } from '../facedown/index.js';
import { lookBlooms, shortlistBlooms } from './bloomLook.js';
import { simulate, threats } from './evaluate.js';
import { WEIGHTS, rankActions } from './GreedyBot.js';
import { LEVEL_CONFIGS, chooseLevelAction } from './levels.js';

export type FaceStyle = {
  /** Chance that a tile laid near the enemy is a high card (else a low one). null: it adapts to how it is attacked. */
  honest?: number | null;
  /** Learns this player's habits from the tiles fights have turned up. */
  learns?: boolean;
  /** Imagined enemy hands per move it considers; 0 = no look at the reply. */
  replies?: number;
  /** Chance of settling for one of its next three moves. */
  slips?: number;
};
/** The opponent of the mode. */
export const FACE_BOT: Required<FaceStyle> = { honest: null, learns: true, replies: 6, slips: 0 };

const other = (p: Player): Player => (p === 0 ? 1 : 0);
const boardMove = (a: Action) => a.t === 'Bloom' || a.t === 'Sprout' || a.t === 'PlayFruit' || a.t === 'MegaBomb';

// ---------- guessing ----------

/** How people lay: for each kind of tile, how much likelier than chance a low (1-3), middling (4-6) or high (7-9) card is.
 *  Learned from 160 matches of this bot laying half and half near the enemy (src/sim/facedown.ts --job=learn). */
const HABITS: Record<Kind, readonly [number, number, number]> = { 1: [2.8, 0.2, 0.05], 2: [1.5, 0.6, 0.9], 3: [1.3, 1.3, 0.4], 4: [1.5, 1.3, 0.3], 5: [0.1, 0.1, 2.9] };
const band = (rank: number): 0 | 1 | 2 => (rank <= 3 ? 0 : rank <= 6 ? 1 : 2);
/** How many of this player's own turned-up tiles weigh as much as the habit above. */
const TRUST = 5;

/** The habit for a kind of tile, moved by what this player's tiles of that kind turned out to be. */
export const habitOf = (kind: Kind, seen: readonly Shown[]): [number, number, number] => {
  const mine = seen.filter(([k]) => k === kind), base = HABITS[kind];
  return base.map((h, b) => {
    const n = mine.filter(([, r]) => band(r) === b).length;
    return (h * TRUST + 3 * n) / (TRUST + mine.length);
  }) as [number, number, number];
};

/** The chance of each number (index 1-9) under an enemy tile of this kind. */
export const guess = (v: FaceView, kind: Kind, learns = true): number[] => {
  const left = Array<number>(v.config.maxRank + 1).fill(0), habit = habitOf(kind, learns ? v.faceDown.seen[other(v.player)] : []);
  for (const c of createCards(v.config)) if (c.suit !== null) left[c.rank]!++;
  for (const c of [...v.hand, ...v.discard]) if (c.suit !== null) left[c.rank] = Math.max(0, left[c.rank]! - 1);
  for (const t of Object.values(v.board)) if (t && !t.root && t.strength > 0) left[t.strength] = Math.max(0, left[t.strength]! - 1);
  const w = left.map((n, r) => (r ? n * habit[band(r)] : 0)), sum = w.reduce((a, b) => a + b, 0) || 1;
  return w.map((x) => x / sum);
};
/** The chance that a card of `rank` beats the tile at `key`. */
export const chanceToBeat = (v: FaceView, key: string, rank: number, learns = true): number => {
  const kind = kindUnder(v.board[key]);
  return kind ? guess(v, kind, learns).slice(0, rank).reduce((a, b) => a + b, 0) : rank > (v.board[key]?.strength ?? 0) ? 1 : 0;
};

// ---------- weighing a move that may lose a fight ----------

type Judged = { action: Action; score: number; chance: number };
const C9 = LEVEL_CONFIGS[9], WEIGH = { ...WEIGHTS, exposure: C9.dangerWeight, pressure: C9.pressureWeight };

/** Equal moves are told apart by the turn and the hand, never by where they lie (the engine lists one side first). */
const mixed = (v: View) => { const salt = (Math.imul(v.turnNumber, 7919) + v.hand.reduce((n, c) => Math.imul(n, 31) + c.id + 1, 7)) | 1; return (i: number) => Math.imul(Math.imul(i + 1, salt) ^ (salt >>> 3), 0x9e3779b1) >>> 0; };

/** What losing a card in a fight costs. */
const cardCost = (rank: number) => 0.3 + 0.05 * rank;

const judge = (v: FaceView, learns: boolean): Judged[] => {
  const p = v.player, foe = other(p), now = threats(v, p)[0]?.loss ?? 0, t = mixed(v), guesses = new Map<Kind, number[]>();
  const beats = (key: string, rank: number) => { const kind = kindUnder(v.board[key])!; let g = guesses.get(kind); if (!g) guesses.set(kind, (g = guess(v, kind, learns))); return g.slice(0, rank).reduce((a, b) => a + b, 0); };
  return rankActions(v, { allowKnock: false, weights: WEIGH, strengthenTier: C9.strengthenTier, fruitTier: C9.fruitTier }).map((r, i) => {
    const a = r.action, ids = a.t === 'Bloom' ? a.cards : a.t === 'Sprout' ? [a.card] : [], cells = (a.t === 'Bloom' ? a.hexes : a.t === 'Sprout' ? [a.coord] : []).map(coordKey), rank = ids.map((id) => v.hand.find((c) => c.id === id)!.rank);
    const fights = cells.flatMap((k, j) => (v.board[k]?.owner === foe && kindUnder(v.board[k]) ? [{ k, rank: rank[j]!, c: beats(k, rank[j]!) }] : []));
    if (!fights.length) return { i, r: { action: a, score: r.score, chance: 1 } };
    const all = fights.reduce((x, f) => x * f.c, 1);
    if (a.t === 'Sprout') return { i, r: { action: a, score: all * r.score + (1 - all) * (0.2 - cardCost(fights[0]!.rank)), chance: all } };
    // A Bloom: every way its three least certain fights can fall; the others go the likelier way.
    const by = [...fights].sort((x, y) => Math.abs(x.c - 0.5) - Math.abs(y.c - 0.5)), swing = by.slice(0, 3), fixed = by.slice(3);
    let sum = 0;
    for (let m = 0; m < 1 << swing.length; m++) {
      const fell = new Set([...swing.filter((_, j) => !(m & (1 << j))), ...fixed.filter((f) => f.c < 0.5)].map((f) => f.k)), odds = swing.reduce((x, f, j) => x * (m & (1 << j) ? f.c : 1 - f.c), 1);
      if (!fell.size) { sum += odds * r.score; continue; }
      // the Bloom stops at a lost fight: what lies behind it never lands, and its cards are not lost
      const board = { ...v.board }, { reached } = outward(v.board, p, cells, (j) => fell.has(cells[j]!)), met = new Set(reached.map((j) => cells[j]!));
      for (const j of reached) if (!fell.has(cells[j]!)) board[cells[j]!] = { owner: p, strength: rank[j]! };
      const after = { config: v.config, terrain: v.terrain, board: sever(board, v.config, p).board };
      sum += odds * (score(after, p) - score(v, p) + score(v, foe) - score(after, foe) - WEIGH.exposure * ((threats(after, p)[0]?.loss ?? 0) - now) - fights.filter((f) => fell.has(f.k) && met.has(f.k)).reduce((x, f) => x + cardCost(f.rank), 0));
    }
    return { i, r: { action: a, score: sum, chance: all } };
  }).sort((x, y) => y.r.score - x.r.score || t(x.i) - t(y.i)).map((x) => x.r);
};

// ---------- the enemy's answer ----------

const draw = (pool: readonly Card[], n: number, rng: () => number): Card[] => {
  const a = [...pool], k = Math.min(n, a.length);
  for (let i = 0; i < k; i++) { const j = i + Math.floor(rng() * (a.length - i)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a.slice(0, k);
};
const after = (v: FaceView, a: Action): FaceView | null => {
  const sim = simulate(v, a);
  if (!sim || sim.wins) return null;
  const used = new Set(a.t === 'Bloom' || a.t === 'MegaBomb' ? a.cards : a.t === 'Sprout' || a.t === 'PlayFruit' ? [a.card] : []), ctx = { config: v.config, terrain: v.terrain, board: sim.board };
  return { ...v, board: sim.board, hand: v.hand.filter((c) => !used.has(c.id)), sproutsThisTurn: v.sproutsThisTurn + (a.t === 'Sprout' || a.t === 'PlayFruit' ? 1 : 0), score: score(ctx, v.player), opponentScore: score(ctx, other(v.player)), lastResolution: null };
};
const hurt = (v: FaceView, hand: Card[]): number => {
  const p = other(v.player), ctx = { config: v.config, terrain: v.terrain, board: v.board };
  const o: View = { ...v, player: p, hand, opponentHandCount: v.hand.length, turnPlayer: p, actor: p, phase: 'ACT', drawnFromDiscard: null, sproutsThisTurn: 0, turnNumber: v.turnNumber + 1, score: score(ctx, p), opponentScore: score(ctx, v.player), myDeadwood: 0, lastResolution: null };
  let worst = 0;
  for (const a of [...shortlistBlooms(lookBlooms(o), 6).map((l) => l.action as Action), ...legalActions(o).filter((x) => x.t !== 'Bloom' && boardMove(x))]) {
    const sim = simulate(o, a);
    if (sim?.wins) return 50;
    if (sim) worst = Math.max(worst, sim.points + sim.botPointsLost);
  }
  return Math.min(50, worst);
};

// ---------- hiding ----------

/** How often a tile near the enemy is a high card: half the time, more when this player keeps attacking, less when they never do. */
export const honesty = (v: FaceView): number => {
  const turns = Math.max(1, v.turnNumber / 2), rate = v.faceDown.seen[v.player].length / turns; // my tiles they have turned up, a turn
  return Math.max(0.3, Math.min(0.75, 0.35 + 0.5 * rate));
};

/** The same move with its numbers laid to be read, or misread. */
const dressed = (v: FaceView, a: Action, honest: number, rng: () => number): Action => {
  const p = v.player, high = rng() < honest;
  if (a.t === 'Sprout' && !v.board[coordKey(a.coord)]) {
    const kept = new Set(bestMeldPartition(v.hand).melds.flat().map((c) => c.id)), cards = v.hand.filter((c) => c.suit !== null), loose = cards.filter((c) => !kept.has(c.id));
    const from = (loose.length ? loose : cards).sort((x, y) => x.rank - y.rank || x.id - y.id);
    return { ...a, card: (high && atFront(v.board, p, coordKey(a.coord)) ? from.at(-1)! : from[0]!).id };
  }
  if (a.t === 'Bloom') {
    const rank = (id: number) => v.hand.find((c) => c.id === id)!.rank, free = a.hexes.map((h, i) => ({ h, i })).filter((x) => !v.board[coordKey(x.h)]), cards = [...a.cards];
    const ids = free.map((x) => a.cards[x.i]!).sort((x, y) => rank(y) - rank(x));
    [...free].sort((x, y) => (enemyNear(v.board, p, x.h) - enemyNear(v.board, p, y.h)) * (high ? 1 : -1) || x.i - y.i).forEach((x, j) => { cards[x.i] = ids[j]!; });
    return { ...a, cards };
  }
  return a;
};

// ---------- the move ----------

export type FaceDecision = { action: Action; /** the estimated chance that every fight it starts is won (1 when it starts none) */ chance: number };
export const decideFace = (v: FaceView, seed: number, style: FaceStyle = {}): FaceDecision => {
  const me = { ...FACE_BOT, ...style }, rng = mulberry32(seed);
  if (v.phase !== 'ACT') return { action: chooseLevelAction(v, 9, seed), chance: 1 };
  const ranked = judge(v, me.learns);
  let best = ranked[0]!;
  if (me.slips && rng() < me.slips) {
    const next = ranked.filter((r) => r.score > -100).slice(1, 4);
    if (next.length) best = next[Math.floor(rng() * next.length)]!;
  } else if (me.replies && ranked.length > 1 && best.score < WEIGHTS.win / 2) {
    const gone = new Set([...v.hand, ...v.discard].map((c) => c.id)), pool = createCards(v.config).filter((c) => !gone.has(c.id)), stop = ranked.find((r) => r.action.t === 'EndAct');
    const hands = Array.from({ length: me.replies }, () => draw(pool, v.opponentHandCount + 1, rng)); // the same imagined hands for every move, so moves differ and not luck
    let most = -Infinity;
    for (const r of [...ranked.filter((x) => boardMove(x.action) && x.score > -100).slice(0, 6), ...(stop ? [stop] : [])]) {
      const then = boardMove(r.action) ? after(v, r.action) : null;
      const next = then ? judge(then, me.learns).find((x) => boardMove(x.action)) : undefined;
      const value = r.score + 0.9 * r.chance * Math.max(0, next?.score ?? 0) - C9.replyWeight * (hands.reduce((n, h) => n + hurt(then ?? v, h), 0) / hands.length);
      if (value > most) { most = value; best = r; }
    }
  }
  return { action: listed(v, dressed(v, best.action, me.honest ?? honesty(v), rng)) ?? listed(v, best.action) ?? best.action, chance: best.chance };
};
/** The rules' own copy of a move: two cards of one suit and number are one move there, and a big Bloom lists one laying-out. */
const listed = (v: FaceView, a: Action): Action | undefined => {
  if (a.t !== 'Sprout' && a.t !== 'Bloom') return a;
  const face = (id: number) => { const c = v.hand.find((x) => x.id === id)!; return `${c.suit}.${c.rank}`; };
  const told = (x: Action) => (x.t === 'Sprout' ? `${face(x.card)}@${coordKey(x.coord)}` : x.t === 'Bloom' ? x.cards.map((id, i) => `${face(id)}@${coordKey(x.hexes[i]!)}`).sort().join(' ') : '');
  const want = told(a);
  return legalActions(v).find((x) => x.t === a.t && told(x) === want);
};
export const chooseFace = (v: FaceView, seed: number, style: FaceStyle = {}): Action => decideFace(v, seed, style).action;
