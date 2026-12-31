// THE BULB: ONE TAP, ONE ANSWER, ON THE BOARD (owner, 2026-12-31: "it has to show what player needs to see so it has to be
// smart"; docs/game/BULB.md). Pure: what the player sees in, at most two ideas out. Each idea is the thing to touch, where
// it goes and what falls (the light), and one short line that says why (the words).
//
// Where naming a move would be unfair (online) or impossible (Face Down) it warns of danger and says the rule of the step.
import {
  allNeighbors, bloomGroups, coordKey, hexDistance, homeCoord, legalActions,
} from '../../../src/engine/index.js';
import type { Action, Card, Coord, View } from '../../../src/engine/index.js';
import { cutLoss, simulate, threats } from '../../../src/bots/evaluate.js';
import { BULB as W } from '../../../src/strings.js';
import type { Lit } from '../lessons/lessons.js';
import type { BulbMoves } from './bulb-moves.js';
import { homeSides } from './home.js';
import { turnGuideStep } from './turn-guide.js';

/** What an idea is about; also what the phone remembers as learned (logic/bulb-memory.ts). */
export type IdeaKind = 'win' | 'bloom' | 'cut' | 'take' | 'stronger' | 'guard' | 'siege' | 'gold' | 'grow' | 'bomb' | 'blast'
  | 'pile' | 'draw' | 'throw' | 'keep' | 'home' | 'weak' | 'rule';
export type Idea = {
  kind: IdeaKind;
  tone: 'good' | 'danger' | 'plain';
  /** The thing to touch. */
  lit: Lit;
  /** Tiles that belong to it: where it goes (`to`), and what falls or would fall (`falls`). */
  to: readonly string[];
  falls: readonly string[];
  /** The move, when the idea is one. */
  move: Action | null;
  line: string;
};
/** `moves`: name the best move. `rules`: online and Face Down. */
export type BulbMode = 'moves' | 'rules';

const them = (v: View) => (v.player === 0 ? 1 : 0) as 0 | 1;
const nextTo = (c: Coord, home: Coord): boolean => hexDistance(c, home) === 1;
const rankOf = (v: View, id: number): number => v.hand.find((c) => c.id === id)?.rank ?? 0;

/** A weak link is worth warning about when they stand next to it and a middling card takes it. */
export const WEAK_LOSS = 4, WEAK_STRENGTH = 5;

/** What is in danger, the worst first. Home before anything else. */
export const dangers = (v: View): Idea[] => {
  if (v.result !== null) return [];
  const out: Idea[] = [];
  const home = homeSides(v, v.player), left = home.openSides - home.taken;
  if (home.taken > 0 && left > 0 && left <= (home.openSides > 3 ? 2 : 1)) {
    const open = allNeighbors(homeCoord(v.player, v.config)).map(coordKey)
      .filter((k) => k in v.board && v.terrain[k] !== 'rock' && v.board[k]?.owner !== them(v));
    out.push({ kind: 'home', tone: 'danger', lit: { t: 'hex', key: home.key }, to: open, falls: [], move: null, line: W.homeLeft(left) });
  }
  const weak = threats(v, v.player).find((t) => {
    const tile = v.board[t.key]!;
    return t.loss >= WEAK_LOSS && tile.strength <= WEAK_STRENGTH
      && allNeighbors(parse(t.key)).some((n) => v.board[coordKey(n)]?.owner === them(v));
  });
  if (weak) out.push({ kind: 'weak', tone: 'danger', lit: { t: 'hex', key: weak.key }, to: [], falls: cutLoss(v, weak.key).filter((k) => k !== weak.key), move: null, line: W.weak(weak.loss) });
  return out;
};
const parse = (key: string): Coord => { const [q, r] = key.split(',').map(Number); return { q: q!, r: r! }; };

/** The tiles of theirs that fall when this move is made (not the one it lands on). */
const fallen = (v: View, a: Action, after: Record<string, unknown>): string[] => {
  const at = new Set(a.t === 'Sprout' ? [coordKey(a.coord)] : a.t === 'PlayFruit' ? [coordKey(a.target)] : a.t === 'Bloom' ? a.hexes.map(coordKey) : []);
  return Object.keys(v.board).filter((k) => v.board[k]?.owner === them(v) && !after[k] && !at.has(k));
};

/** One move, explained: the light, and the best reason for it. */
export const explain = (v: View, a: Action): Idea => {
  const mine = homeCoord(v.player, v.config), theirs = homeCoord(them(v), v.config);
  const idea = (kind: IdeaKind, line: string, o: Partial<Idea> = {}): Idea => ({ kind, tone: 'good', lit: { t: 'none' }, to: [], falls: [], move: a, line, ...o });
  switch (a.t) {
    case 'Draw': {
      const top = v.discard.at(-1);
      if (a.from === 'deck') return idea('draw', top && legalActions(v).some((x) => x.t === 'Draw' && x.from === 'discard') ? W.drawInstead(top.rank) : W.draw, { tone: 'plain', lit: { t: 'deck' } });
      const group = top && bloomGroups([...v.hand, top], v.config.expandedBloom !== false)
        .filter((g) => g.cards.some((c) => c.id === top.id)).sort((x, y) => y.cards.length - x.cards.length)[0];
      const ranks = group?.cards.map((c) => c.rank) ?? [];
      const line = !group ? W.pile(top?.rank ?? 0) : ranks.every((r) => r === ranks[0]) ? W.pileSet(top!.rank, ranks.length) : W.pileRow(top!.rank, ranks);
      return idea('pile', line, { lit: { t: 'discard' }, tone: group ? 'good' : 'plain' });
    }
    case 'Discard': return idea('throw', v.hand.find((c) => c.id === a.card)?.suit === null ? W.tossBomb : W.toss(rankOf(v, a.card)), { tone: 'plain', lit: { t: 'card', id: a.card } });
    case 'Sprout': {
      const key = coordKey(a.coord), r = rankOf(v, a.card), tile = v.board[key] ?? null, sim = simulate(v, a)!;
      const o: Partial<Idea> = { lit: { t: 'card', id: a.card }, to: [key], falls: fallen(v, a, sim.board) };
      if (sim.wins) return idea('win', W.win.grow, o);
      if (tile && tile.owner === v.player) {
        const holds = cutLoss(v, key).length;
        return idea('stronger', holds >= 3 ? W.hold(holds, r) : W.stronger(tile.strength, r), o);
      }
      if (tile) {
        if (sim.botCut > 0) return idea('cut', W.cut(tile.strength, sim.botCut), o);
        if (nextTo(a.coord, mine)) return idea('guard', W.takeByMine(tile.strength), o);
        if (nextTo(a.coord, theirs)) return idea('siege', W.takeByTheirs(tile.strength), o);
        return v.terrain[key] === 'rich' ? idea('gold', W.takeGold(r), o) : idea('take', W.take(r, tile.strength), o);
      }
      const after = { config: v.config, terrain: v.terrain, board: sim.board };
      if (nextTo(a.coord, theirs)) {
        const h = homeSides(after, them(v));
        if (h.openSides > h.taken) return idea('siege', W.siege(h.openSides - h.taken), o);
      }
      if (nextTo(a.coord, mine) && homeSides(v, v.player).taken > 0) return idea('guard', W.guardHome, o);
      if (v.terrain[key] === 'rich') return idea('gold', W.gold, o);
      const before = threats(v, v.player)[0]?.loss ?? 0, now = threats(after, v.player)[0]?.loss ?? 0;
      if (before - now >= 2) return idea('guard', W.secondWay, o);
      const near = Math.min(...Object.keys(v.board).filter((k) => v.board[k]?.owner === v.player).map((k) => hexDistance(parse(k), theirs)));
      return idea('grow', hexDistance(a.coord, theirs) < near ? W.closer(r) : W.grow(r), { ...o, tone: 'plain' });
    }
    case 'PlayFruit': {
      const key = coordKey(a.target), s = v.board[key]?.strength ?? 0, sim = simulate(v, a)!;
      const o: Partial<Idea> = { lit: { t: 'card', id: a.card }, to: [key], falls: fallen(v, a, sim.board) };
      if (sim.wins) return idea('win', W.win.bomb, o);
      if (sim.botCut > 0) return idea('bomb', W.bombCut(s, sim.botCut), o);
      if (nextTo(a.target, mine)) return idea('bomb', W.bombByMine(s), o);
      return idea('bomb', s === 9 ? W.bombTop : W.bomb(s), o);
    }
    case 'MegaBomb': {
      const sim = simulate(v, a)!, falls = Object.keys(v.board).filter((k) => v.board[k] && !sim.board[k]);
      return idea(sim.wins ? 'win' : 'blast', sim.wins ? W.win.blast : W.blast(falls.length), { lit: { t: 'cards', ids: a.cards }, to: [coordKey(a.target)], falls });
    }
    case 'Bloom': {
      const sim = simulate(v, a)!, ranks = a.cards.map((id) => rankOf(v, id)), to = a.hexes.map(coordKey);
      const o: Partial<Idea> = { lit: { t: 'cards', ids: a.cards }, to, falls: fallen(v, a, sim.board) };
      if (sim.wins) return idea('win', W.bloomWin(ranks), o);
      if (sim.botCut > 0) return idea('bloom', W.bloomCut(ranks, sim.botCut), o);
      if (sim.taken > 0) return idea('bloom', W.bloomTake(ranks, sim.taken), o);
      return idea('bloom', to.some((k) => v.terrain[k] === 'rich') ? W.bloomGold(ranks) : W.bloom(ranks), o);
    }
    default: return idea('keep', v.sproutsThisTurn > 0 ? W.grown : W.keep, { tone: 'plain', lit: { t: 'end' } });
  }
};

/** The rule of the step in front of the player, and no move. */
export const ruleOf = (v: View, legal: readonly Action[], card: number | null): Idea | null => {
  const step = turnGuideStep(v, legal, card);
  if (!step) return null;
  const rule = (line: string, lit: Lit): Idea => ({ kind: 'rule', tone: 'plain', lit, to: [], falls: [], move: null, line });
  if (step.piles.length) return step.piles.length > 1 ? rule(W.ruleDraw, { t: 'piles' }) : rule(W.ruleDrawOnly, { t: step.piles[0]! });
  if (v.phase === 'DISCARD') return rule(W.ruleThrow, { t: 'cards', ids: step.cards });
  if (step.hexes.length) {
    const held: Card | undefined = v.hand.find((c) => c.id === card);
    return rule(W.rulePlace(held && held.suit !== null ? held.rank : null), { t: 'hexes', keys: step.hexes });
  }
  if (step.bloom) return rule(W.ruleBloom, { t: 'bloom' });
  if (step.cards.length) return rule(W.ruleGrow, { t: 'cards', ids: step.cards });
  return rule(W.ruleSkip, { t: 'end' });
};

/** Does this move already see to that danger? */
const answers = (v: View, a: Action, d: Idea): boolean => {
  const sim = simulate(v, a);
  if (!sim) return false;
  const still = dangers({ ...v, board: sim.board }).find((x) => x.kind === d.kind);
  return !still || (d.kind === 'weak' && still.lit.t === 'hex' && d.lit.t === 'hex' && still.lit.key !== d.lit.key && still.falls.length < d.falls.length);
};

export type BulbAsk = { view: View; legal: readonly Action[]; moves: BulbMoves | null; mode: BulbMode; card: number | null };
/**
 * What the bulb says now, the first thing first. A win comes before everything. A danger comes before a move that does
 * nothing about it, so a warm bulb always shows the danger it is warm for.
 */
export const bulbIdeas = ({ view: v, legal, moves, mode, card }: BulbAsk): Idea[] => {
  const alarm = dangers(v)[0] ?? null;
  if (mode === 'rules' || !moves?.best) {
    const rule = ruleOf(v, legal, card);
    return [alarm, rule].filter((x): x is Idea => !!x).slice(0, 2);
  }
  const best = explain(v, moves.best), other = moves.other ? explain(v, moves.other) : null;
  if (best.kind === 'win') return [best];
  if (!alarm || card !== null) return other ? [best, other] : [best];
  if (answers(v, moves.best, alarm)) return [{ ...best, tone: 'danger' }, alarm];
  return [alarm, best];
};

export type BulbGlow = 'dark' | 'soft' | 'warm';
/** Kinds worth a soft light: things a player can miss. A plain Grow is not one. */
const NEWS: ReadonlySet<IdeaKind> = new Set(['win', 'bloom', 'cut', 'blast', 'pile', 'siege']);
/** How the bulb stands: it says that there is something, never what. `known`: ideas this player uses by themselves. */
export const bulbGlow = (ideas: readonly Idea[], known: ReadonlySet<IdeaKind> = new Set()): BulbGlow =>
  ideas.some((i) => i.tone === 'danger') ? 'warm'
    : ideas.some((i) => i.tone === 'good' && NEWS.has(i.kind) && (i.kind === 'win' || !known.has(i.kind))) ? 'soft' : 'dark';
