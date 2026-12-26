// FACE DOWN, tried with bots before a screen is drawn (docs/FACE-DOWN.md; owner, 2026-12-26: "face down sounds good let's try").
// Plain FUTASAKU, but a placed tile lies face down: its owner knows the number, the other player sees only whose land it is.
// A card landing on an enemy tile fights it: the higher number wins; otherwise the card is lost and the tile stands.
// Whatever has fought lies face up. The engine and the game's bots are only read.
//   npx tsx src/sim/facedown.ts --job=play --a=0.5 --b=0.5 --from=0 --games=50      one JSON line per match
import { readFileSync } from 'node:fs';
import { allNeighbors, apply, bestMeldPartition, coordKey, createCards, hexDistance, mulberry32, newMatch, parseKey, planBloom, planSprout, score, scores, sever, severAndStrangle, viewFor } from '../engine/index.js';
import type { Action, Card, Player, State, Tile, View } from '../engine/index.js';
import { cutLoss, threats } from '../bots/evaluate.js';
import { WEIGHTS, rankActions } from '../bots/GreedyBot.js';
import { botSeed } from '../bots/levels.js';

type Board = Record<string, Tile | null>;
/** Hexes whose tile lies face down. */
export type Down = ReadonlySet<string>;
export type Fight = { key: string; card: number; rank: number; stood: number; won: boolean };
const other = (p: Player): Player => (p === 0 ? 1 : 0);
const near = (k: string) => allNeighbors(parseKey(k)).map(coordKey);

// ---------- the rule ----------

/** What a player sees: an enemy tile lying face down has no number (0). */
export const masked = (v: View, down: Down): View => {
  const board: Board = { ...v.board };
  for (const k of down) { const t = board[k]; if (t && t.owner !== v.player) board[k] = { ...t, strength: 0 }; }
  return { ...v, board };
};

/** One action under the rule. An illegal one throws, as the engine does; a lost fight is not illegal. */
export const play = (s: State, down: Down, a: Action): { state: State; down: Down; fights: Fight[] } => {
  const p = s.turnPlayer, settle = (state: State, next: Set<string>, fights: Fight[]) => { for (const k of next) if (!state.board[k]) next.delete(k); return { state, down: next, fights }; };
  if (a.t !== 'Bloom' && a.t !== 'Sprout') return settle(apply(s, a), new Set(down), []);
  const strengthen = a.t === 'Sprout' && s.board[coordKey(a.coord)]?.owner === p;
  if (strengthen) return settle(apply(s, a), new Set(down).add(coordKey((a as { coord: { q: number; r: number } }).coord)), []);
  if (a.t === 'Sprout' && s.sproutsThisTurn >= s.config.sproutsPerTurn) return settle(apply(s, a), new Set(down), []); // the engine's own refusal
  const v = masked(viewFor(s, p), down);
  const plan = a.t === 'Bloom' ? planBloom(v, p, s.hands[p], a.cards, a.hexes) : planSprout(v, p, s.hands[p], a.card, a.coord);
  const board: Board = { ...s.board }, next = new Set(down), fights: Fight[] = [], lost: Card[] = [], won: { q: number; r: number }[] = [], over: { q: number; r: number }[] = [];
  plan.tiles.forEach((t, i) => {
    const k = coordKey(t.coord), old = s.board[k], card = plan.cards[i]!;
    if (old) { fights.push({ key: k, card: card.id, rank: t.strength, stood: old.strength, won: t.strength > old.strength }); next.delete(k); }
    if (old && t.strength <= old.strength) { lost.push(card); return; }
    board[k] = { owner: p, strength: t.strength };
    won.push(t.coord);
    if (old) over.push(t.coord); else next.add(k);
  });
  const used = new Set(plan.cards.map((c) => c.id)), hands: [Card[], Card[]] = [...s.hands];
  hands[p] = s.hands[p].filter((c) => !used.has(c.id));
  const state = severAndStrangle({ ...s, board, hands, discard: [...s.discard, ...lost], sproutsThisTurn: s.sproutsThisTurn + (a.t === 'Sprout' ? 1 : 0) }, p, { placed: won, overgrown: over, rotted: [], severed: [] });
  return settle(state, next, fights);
};

// ---------- a bot that reads and bluffs ----------

/** Public at the moment a tile is laid: did it come in a Bloom, was an enemy within two steps, was it strengthened. */
export const KINDS = 5;
type Marks = Record<string, number>;
/** How much likelier than chance each number is for each kind of tile: the reader's idea of the other player's habits. */
export type Habits = number[][];
export const NO_HABITS: Habits = Array.from({ length: KINDS }, () => Array<number>(10).fill(1));
export type Player2 = {
  /** Chance that a tile laid at the front is a high card; otherwise it is a low one that looks the same. null = level 7's own choice. */
  front: number | null;
  habits: Habits;
  /** It sees every number (to weigh what the hiding is worth). */
  sees?: boolean;
  slip?: number;
};

const atFront = (board: Board, k: string, p: Player) => Object.entries(board).some(([x, t]) => t?.owner === other(p) && hexDistance(parseKey(x), parseKey(k)) <= 2);

/** The chance of each number under a face-down tile: what is still unseen, bent by the habits. */
export const belief = (v: View, kind: number, habits: Habits): number[] => {
  const left = Array<number>(10).fill(0);
  for (const c of createCards(v.config)) if (c.suit !== null) left[c.rank]!++;
  for (const c of [...v.hand, ...v.discard]) if (c.suit !== null) left[c.rank] = Math.max(0, left[c.rank]! - 1);
  for (const t of Object.values(v.board)) if (t && !t.root && t.strength > 0) left[t.strength] = Math.max(0, left[t.strength]! - 1);
  const w = left.map((n, r) => (r ? n * habits[kind]![r]! : 0)), sum = w.reduce((x, y) => x + y, 0) || 1;
  return w.map((x) => x / sum);
};

type Judged = { action: Action; score: number; attack: number | null };
const judge = (v: View, down: Down, marks: Marks, who: Player2): Judged[] => {
  const p = v.player, ranked = rankActions(v, { allowKnock: false });
  const hidden = (k: string) => down.has(k) && v.board[k]?.owner === other(p) && v.board[k]!.strength === 0;
  const worstNow = threats(v, p)[0]?.loss ?? 0;
  const out = ranked.map((r): Judged => {
    const a = r.action, cells = a.t === 'Bloom' ? a.hexes.map(coordKey) : a.t === 'Sprout' ? [coordKey(a.coord)] : [], ids = a.t === 'Bloom' ? a.cards : a.t === 'Sprout' ? [a.card] : [];
    const fights = cells.map((k, i) => ({ k, rank: v.hand.find((c) => c.id === ids[i])!.rank })).filter((f) => hidden(f.k));
    if (!fights.length) return { action: a, score: r.score, attack: null };
    const chance = fights.map((f) => belief(v, marks[f.k] ?? 0, who.habits).slice(0, f.rank).reduce((x, y) => x + y, 0));
    const all = chance.reduce((x, y) => x * y, 1), cost = (rank: number) => 0.3 + 0.05 * rank;
    if (a.t === 'Sprout') return { action: a, score: all * r.score + (1 - all) * (-cost(fights[0]!.rank) + 0.2), attack: all };
    // a Bloom: every way its fights can fall (the likeliest hidden ones only, past three)
    const open3 = fights.map((f, i) => ({ ...f, c: chance[i]! })).sort((x, y) => Math.abs(x.c - 0.5) - Math.abs(y.c - 0.5)), swing = open3.slice(0, 3), sure = new Map(open3.slice(3).map((f) => [f.k, f.c >= 0.5]));
    let total = all * r.score;
    for (let m = 0; m < 2 ** swing.length; m++) {
      const fell = new Map([...sure, ...swing.map((f, i) => [f.k, !!(m & (1 << i))] as const)]), odds = swing.reduce((x, f, i) => x * (m & (1 << i) ? f.c : 1 - f.c), 1);
      if ([...fell.values()].every(Boolean)) { if (sure.size) total += (odds - all) * r.score; continue; }
      const board: Board = { ...v.board };
      cells.forEach((k, i) => { if (fell.get(k) !== false) board[k] = { owner: p, strength: v.hand.find((c) => c.id === ids[i])!.rank }; });
      const after = { config: v.config, terrain: v.terrain, board: sever(board, v.config, p).board };
      total += odds * (score(after, p) - score(v, p) + score(v, other(p)) - score(after, other(p)) - WEIGHTS.exposure * ((threats(after, p)[0]?.loss ?? 0) - worstNow) - fights.filter((f) => !fell.get(f.k)).reduce((x, f) => x + cost(f.rank), 0));
    }
    return { action: a, score: total, attack: all };
  });
  return out.map((r, i) => ({ r, i })).sort((x, y) => y.r.score - x.r.score || x.i - y.i).map((x) => x.r);
};

/** The same move with the numbers laid as the player's habit wants: high at the front, or low and looking high. */
const dressed = (v: View, a: Action, front: number | null, rng: () => number): Action => {
  if (front === null) return a;
  const p = v.player, high = rng() < front;
  if (a.t === 'Sprout' && !v.board[coordKey(a.coord)]) {
    const combo = new Set(bestMeldPartition(v.hand).melds.flat().map((c) => c.id)), cards = v.hand.filter((c) => c.suit !== null), loose = cards.filter((c) => !combo.has(c.id)), from = (loose.length ? loose : cards).sort((x, y) => x.rank - y.rank || x.id - y.id);
    return { ...a, card: (high && atFront(v.board, coordKey(a.coord), p) ? from.at(-1)! : from[0]!).id };
  }
  if (a.t === 'Bloom') {
    const rank = (id: number) => v.hand.find((c) => c.id === id)!.rank, free = a.hexes.map((h, i) => ({ h, i })).filter((x) => !v.board[coordKey(x.h)]);
    const foe = (h: { q: number; r: number }) => Math.min(...Object.entries(v.board).filter(([, t]) => t?.owner === other(p)).map(([k]) => hexDistance(parseKey(k), h)));
    const cards = free.map((x) => a.cards[x.i]!).sort((x, y) => rank(y) - rank(x)), spots = [...free].sort((x, y) => (foe(x.h) - foe(y.h)) * (high ? 1 : -1) || x.i - y.i), next = [...a.cards];
    spots.forEach((x, i) => { next[x.i] = cards[i]!; });
    return { ...a, cards: next };
  }
  return a;
};

export type FaceMatch = {
  seed: number; open: boolean; first: Player; winner: Player | null; end: string; turns: number; scores: [number, number]; lead: number[];
  /** Attacks on face-down tiles: the attacker's own estimate, and whether it won. */
  attacks: { chance: number; won: boolean }[];
  /** Turns whose best attack was within one point of the best move without one. */
  close: number;
  /** Weak links (3 or less, holding 2+ tiles) the mover touched and could beat: taken this turn, or left alone. */
  weak: { taken: number; left: number };
  /** Every tile laid face down: its kind and number (to learn habits from). */
  laid: [number, number][];
};

export const playMatch = (seed: number, who: [Player2, Player2], open = false): FaceMatch => {
  let s: State = { ...newMatch(seed), history: [] }, down: Down = new Set(), i = 0;
  const first = s.turnPlayer, lead: number[] = [], attacks: FaceMatch['attacks'] = [], laid: FaceMatch['laid'] = [], weak = { taken: 0, left: 0 }, marks: Marks = {};
  let close = 0, links: string[] = [], turn = 0;
  while (s.phase !== 'GAME_OVER') {
    const p = s.turnPlayer, me = who[p], full = viewFor(s, s.actor), v = open || me.sees ? full : masked(full, down), rng = mulberry32(botSeed(seed, 7, s.turnNumber, i++));
    const ranked = judge(v, open || me.sees ? new Set() : down, marks, me);
    let a = ranked[0]!.action;
    if (s.phase === 'ACT') {
      if (turn !== s.turnNumber) {
        turn = s.turnNumber;
        const top = Math.max(...s.hands[p].map((c) => (c.suit === null ? 0 : c.rank)));
        links = Object.entries(s.board).filter(([k, t]) => t?.owner === other(p) && !t.root && t.strength <= 3 && t.strength < top && near(k).some((n) => s.board[n]?.owner === p) && cutLoss(s, k).length >= 2).map(([k]) => k);
        const hit = ranked.find((r) => r.attack !== null), calm = ranked.find((r) => r.attack === null);
        if (hit && calm && Math.abs(hit.score - calm.score) <= 1) close++;
      }
      if (me.slip && rng() < me.slip) { const next = ranked.filter((r) => r.score > -100).slice(1, 4); if (next.length) a = next[Math.floor(rng() * next.length)]!.action; }
      if (!open) a = dressed(v, a, me.front, rng);
    }
    const before = s, out = open ? { state: apply(s, a), down, fights: [] as Fight[] } : play(s, down, a);
    s = { ...out.state, history: [] };
    if (!open) for (const f of out.fights) if (down.has(f.key)) attacks.push({ chance: +belief(v, marks[f.key] ?? 0, me.habits).slice(0, f.rank).reduce((x, y) => x + y, 0).toFixed(2), won: f.won });
    if (a.t === 'Bloom' || a.t === 'Sprout') for (const h of a.t === 'Bloom' ? a.hexes : [a.coord]) {
      const k = coordKey(h), old = before.board[k], t = s.board[k];
      if (!t || t.owner !== p) continue;
      marks[k] = old?.owner === p ? 4 : (a.t === 'Bloom' ? 2 : 0) + (atFront(before.board, k, p) ? 1 : 0);
      if (!old || old.owner === p) laid.push([marks[k]!, t.strength]);
    }
    down = out.down;
    if (s.turnPlayer === p && s.phase !== 'GAME_OVER') continue;
    for (const k of links) if (s.board[k]?.owner === other(p)) weak.left++; else weak.taken++;
    links = [];
    const sc = scores(s);
    lead.push(Math.sign(sc[0] - sc[1]));
  }
  return { seed, open, first, winner: s.result!.winner, end: s.result!.reason, turns: lead.length, scores: scores(s), lead, attacks, close, weak, laid };
};

/** The habits a reader learns from many tiles laid: each kind's numbers against all the numbers there are. */
export const learn = (laid: readonly (readonly [number, number])[]): Habits => Array.from({ length: KINDS }, (_, kind) => {
  const mine = laid.filter(([k]) => k === kind), n = mine.length + 18;
  return Array.from({ length: 10 }, (_x, r) => (r ? ((mine.filter(([, x]) => x === r).length + 2) / n) * 9 : 0));
});

if (process.argv[1]?.endsWith('facedown.ts')) {
  const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  const style = (x: string | undefined): Player2 => {
    // front[:habits file][:sees][:slip], "own" = level 7's own choice of card
    const [f = 'own', file, ...more] = (x ?? 'own').split(':');
    return { front: f === 'own' ? null : Number(f), habits: file ? (JSON.parse(readFileSync(file, 'utf8')) as Habits) : NO_HABITS, ...(more.includes('sees') ? { sees: true } : {}), ...(more.includes('slip') ? { slip: 0.85 } : {}) };
  };
  if (arg('job') === 'learn') console.log(JSON.stringify(learn(arg('files')!.split(',').flatMap((f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).flatMap((l) => (JSON.parse(l) as FaceMatch).laid)))));
  else {
    const a = style(arg('a')), b = style(arg('b')), from = Number(arg('from') ?? 0);
    // each deal twice, seats swapped; `a` says which seat played style a
    for (let g = from; g < from + Number(arg('games') ?? 2); g++) console.log(JSON.stringify({ ...playMatch(940_000 + (g >> 1), g % 2 ? [b, a] : [a, b], !!arg('open')), a: g % 2 }));
  }
}
