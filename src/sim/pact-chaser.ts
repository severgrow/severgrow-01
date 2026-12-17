// PACT balance (docs/PACT.md, Phase 1): a level-7 player that chases one pact. A measuring tool for
// src/sim/pact-balance.ts, not a shipped bot. It ranks moves exactly like level 7 (GreedyBot's
// rankActions) and adds one pact term, in points, to each candidate:
//   GOAL  the move meets it: + the stake; otherwise a shaping term for getting closer;
//   END   the change in how well the final board would hold it, weighted up as the deck runs down;
//   VOW   the move breaks it: - the stake.
// The stake is what the plate swings: V for a normal plate, 3V for gold (+2V kept against -V lost).
// With its plate no longer sealed it plays plain level 7. Deterministic: no randomness at all.
import { apply, bestMeldPartition, coordKey, hexDistance, homeCoord, legalActions, parseKey, viewFor } from '../engine/index.js';
import type { Action, Card, Player, State } from '../engine/index.js';
import { WEIGHTS, rankActions, scoreBoardMove } from '../bots/GreedyBot.js';
import type { Scored, Weights } from '../bots/GreedyBot.js';
import { NEVER } from '../bots/tactics.js';
import { botSeed, configFor, decideLevelAction, decideWithConfig } from '../bots/levels.js';
import type { BotLevel, LevelConfig } from '../bots/levels.js';
import { PACT_NUMBERS as N, pactById, ringKeys, sideCorners, stepLedger, tilesOf } from '../pact/index.js';
import type { PactDef, PactStatus, SeatLedger } from '../pact/index.js';

export type Chase = { pact: string; gold: boolean };

const other = (p: Player): Player => (p === 0 ? 1 : 0);
const CENTRE = '0,0';
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** The plate's swing between done and not done. */
export const stakeOf = (def: PactDef, gold: boolean): number => def.value * (gold ? 3 : 1);

const ownTurn = (s: State, seat: Player) => Math.floor((s.turnNumber + (seat === (s.startingPlayer ?? 0) ? 1 : 0)) / 2);
const homeDist = (s: State, seat: Player, k: string) => hexDistance(parseKey(k), homeCoord(seat, s.config));
const nearestTo = (s: State, seat: Player, target: string): number => {
  let best = 6;
  for (const [k] of tilesOf(s, seat)) best = Math.min(best, hexDistance(parseKey(k), parseKey(target)));
  return best;
};

/**
 * How close the seat is to its pact, 0..1 (1 = done / held). Public facts only: the ledger and the
 * board. Pacts with no useful in-between (one move does it, or the other side breaks it) read 0.
 */
export const shapeOf = (id: string, me: SeatLedger, s: State, seat: Player): number => {
  const tiles = tilesOf(s, seat);
  switch (id) {
    case 'root-cutter': return clamp01(me.mostCutInOneMove / N.rootCutter);
    case 'thief': return clamp01(me.takes / N.thief);
    case 'grand-bloom': return clamp01(me.bloomMax / N.grandBloom);
    case 'harden': return clamp01(me.strengthens / N.harden);
    case 'gold-rush': return clamp01(me.goldInOneMove / N.goldRush);
    case 'sprint': return ownTurn(s, seat) <= N.sprintTurn ? clamp01(tiles.length / N.sprintTiles) : 0;
    case 'heartwood': return s.board[CENTRE]?.owner === seat ? 1 : 0.3 * (1 - nearestTo(s, seat, CENTRE) / 6);
    case 'low-road': {
      const over = tiles.filter(([, st]) => st > N.lowRoad).length;
      return 0.5 * clamp01(tiles.length / N.lowRoadTiles) + 0.5 * (over === 0 ? 1 : clamp01(1 - over / 3));
    }
    case 'high-ground': return clamp01(tiles.filter(([, st]) => st >= N.highGround).length / N.highGroundTiles);
    case 'siege': {
      const inRing = ringKeys(s, other(seat)).filter((k) => s.board[k]?.owner === seat).length;
      return 0.85 * clamp01(inRing / N.siege) + 0.15 * (1 - nearestTo(s, seat, coordKey(homeCoord(other(seat), s.config))) / 6);
    }
    case 'stronghold': {
      const ring = ringKeys(s, seat);
      return ring.length ? ring.filter((k) => s.board[k]?.owner === seat).length / ring.length : 1;
    }
    case 'onslaught': return me.lastTakeTurn >= ownTurn(s, seat) - 1 ? clamp01(me.takeStreak / N.streak) : 0;
    case 'bastion': return clamp01(ringKeys(s, seat).filter((k) => s.board[k]?.owner === seat && s.board[k]!.strength >= N.guardStrength).length / N.guards);
    case 'tight-knot': {
      const out = tiles.filter(([k]) => homeDist(s, seat, k) > N.knot).length;
      const inside = tiles.length - out;
      return 0.5 * clamp01(inside / N.knotTiles) + 0.5 * (out === 0 ? 1 : clamp01(1 - out / 3));
    }
    case 'compass': {
      const corners = sideCorners(s);
      const held = corners.filter((k) => s.board[k]?.owner === seat).length;
      const near = corners.filter((k) => s.board[k]?.owner !== seat).map((k) => nearestTo(s, seat, k)).sort((x, y) => x - y);
      const missing = Math.max(0, N.corners - held);
      const reach = missing ? near.slice(0, missing).reduce((x, d) => x + (1 - d / 6), 0) / missing : 1;
      return 0.8 * clamp01(held / N.corners) + 0.2 * reach;
    }
    default: return 0;
  }
};

/** How ready the hand is for the pact, 0..1 (drives throws and throw-pile draws). */
export const handShapeOf = (id: string, hand: readonly Card[]): number => {
  const suited = hand.filter((c) => c.suit !== null);
  const byRank = new Map<number, number>();
  for (const c of suited) byRank.set(c.rank, (byRank.get(c.rank) ?? 0) + 1);
  const maxSet = Math.max(0, ...byRank.values());
  const longestRun = () => {
    let best = 0;
    for (const suit of new Set(suited.map((c) => c.suit))) {
      const ranks = new Set(suited.filter((c) => c.suit === suit).map((c) => c.rank));
      for (const r of ranks) {
        if (ranks.has(r - 1)) continue;
        let n = 1;
        while (ranks.has(r + n)) n++;
        best = Math.max(best, n);
      }
    }
    return best;
  };
  switch (id) {
    case 'grand-bloom': return clamp01(Math.max(maxSet, longestRun()) / N.grandBloom);
    case 'twin-bloom': return clamp01(bestMeldPartition(hand).melds.length / 2);
    case 'thief':
    case 'onslaught': return clamp01(suited.filter((c) => c.rank >= 7).length / 3);
    case 'harden':
    case 'bastion':
    case 'high-ground': return clamp01(suited.filter((c) => c.rank >= N.highGround).length / 3);
    case 'gold-rush':
    case 'sprint': return clamp01(bestMeldPartition(hand).melds.length);
    case 'root-cutter': return clamp01(hand.filter((c) => c.suit === null).length / 2);
    case 'low-road':
    case 'low-hand': return clamp01(suited.filter((c) => c.rank <= N.lowHand).length / 5);
    default: return 0;
  }
};

/** Pacts that change how much the bot cares about its weak spots or the other side's. */
const weightsFor = (id: string): Weights => {
  if (id === 'stronghold' || id === 'tight-knot' || id === 'bastion') return { ...WEIGHTS, exposure: WEIGHTS.exposure * 2.5 };
  if (id === 'root-cutter' || id === 'siege' || id === 'thief' || id === 'onslaught') return { ...WEIGHTS, pressure: WEIGHTS.pressure * 3 };
  return WEIGHTS;
};

/** Pacts that need Blooms the quick shortlist may leave out (a 5-card one, a set of 4, two gold hexes). */
const BLOOM_PACTS = new Set(['grand-bloom', 'twin-bloom', 'gold-rush', 'sprint']);

const SHAPE_W = 0.35;
const HAND_W = 0.3;


/** The chaser's bot knobs: the defensive pacts care more about weak spots, the attacking ones about theirs. */
const tuneFor = (id: string, c: LevelConfig): LevelConfig => {
  const w = weightsFor(id);
  return { ...c, dangerWeight: c.dangerWeight * (w.exposure / WEIGHTS.exposure), pressureWeight: c.pressureWeight * (w.pressure / WEIGHTS.pressure) };
};

const key = (a: Action) => JSON.stringify(a);

/**
 * The chaser's move. `ledgers` are both seats' pact ledgers before this move and `status` the
 * seat's plate status; `deckStart` is the draw pile's size when the match began. `bot` is the
 * player it is built on (7: GreedyBot; 8-12 through the bots' own decision with the pact term added
 * before their turn search), `i` the action index within the match (the bots' seed).
 */
export const chaseAction = (
  s: State, seat: Player, ledgers: readonly [SeatLedger, SeatLedger], status: PactStatus, chase: Chase, deckStart: number, bot: BotLevel = 7, i = 0,
): Action => {
  const v = viewFor(s, seat);
  const def = pactById(chase.pact);
  const live = status === 'sealed' && (def.id !== 'sprint' || ownTurn(s, seat) <= N.sprintTurn);
  const seed = botSeed(s.seed, bot, s.turnNumber, i);
  if (!live && bot !== 7) return decideLevelAction(v, bot, seed).action;
  let ranked: Scored[] = bot === 7 ? rankActions(v, live ? { weights: weightsFor(def.id) } : {}) : [];
  if (bot === 7 && (!live || ranked.length <= 1)) return ranked[0]!.action;
  const stake = stakeOf(def, chase.gold);
  const me = ledgers[seat];
  const shape0 = shapeOf(def.id, me, s, seat);
  const hand0 = handShapeOf(def.id, s.hands[seat]);
  const late = clamp01(1 - s.deck.length / Math.max(1, deckStart));
  const endW = 0.35 + 0.65 * late;
  const term = (a: Action): number => {
    if (a.t === 'Draw' && a.from === 'deck') return 0; // the card is unknown until drawn
    const after = apply(s, a);
    const L = stepLedger(ledgers, s, a, after)[seat];
    let x = 0;
    if (def.kind === 'goal') x += def.met(L, after, seat) ? stake * 0.9 : SHAPE_W * stake * (shapeOf(def.id, L, after, seat) - shape0);
    else if (def.kind === 'vow') x += def.broken(L, after, seat) ? -stake : SHAPE_W * stake * (shapeOf(def.id, L, after, seat) - shape0);
    else {
      const held = (def.held(L, after, seat) ? 1 : 0) - (def.held(me, s, seat) ? 1 : 0);
      x += endW * stake * (0.5 * held + 0.5 * (shapeOf(def.id, L, after, seat) - shape0));
    }
    if (a.t === 'Discard' || (a.t === 'Draw' && a.from === 'discard')) x += HAND_W * stake * (handShapeOf(def.id, after.hands[seat]) - hand0);
    return x;
  };

  if (bot !== 7) {
    const c = tuneFor(def.id, configFor(bot));
    if (v.phase === 'ACT') return decideWithConfig(v, c, seed, (r) => term(r.action)).action;
    const base = decideWithConfig(v, c, seed).action;
    if (v.phase !== 'DRAW' && v.phase !== 'DISCARD') return base;
    // a draw or a throw: leave the bot's choice only when the pact gains more than level 7's
    // own scoring says the switch costs
    const rs = new Map(rankActions(v).map((r) => [key(r.action), r.score]));
    const sb = rs.get(key(base)) ?? 0;
    const tb = term(base);
    let pick = base;
    let bestGain = 0.25;
    for (const a of legalActions(v)) {
      const gain = term(a) - tb - Math.max(0, sb - (rs.get(key(a)) ?? sb));
      if (gain > bestGain) {
        bestGain = gain;
        pick = a;
      }
    }
    return pick;
  }

  if (BLOOM_PACTS.has(def.id) && v.phase === 'ACT') {
    const seen = new Set(ranked.map((r) => key(r.action)));
    const extra = legalActions(v).filter((a) => a.t === 'Bloom' && !seen.has(key(a)));
    if (extra.length) ranked = [...ranked, ...extra.map((a) => scoreBoardMove(v, a as Extract<Action, { t: 'Bloom' }>))].sort((x, y) => y.score - x.score);
  }
  const maxUp = def.kind === 'vow' ? stake * 0.3 : stake * 1.4;
  let best: Scored | null = null;
  let bestVal = -Infinity;
  for (const r of ranked) {
    if (r.score >= WEIGHTS.win / 2) return r.action;
    if (r.score <= NEVER / 2) continue;
    if (r.score + maxUp < bestVal) break;
    const val = r.score + term(r.action);
    if (val > bestVal) {
      bestVal = val;
      best = r;
    }
  }
  return (best ?? ranked[0]!).action;
};
