// PACT bots (docs/PACT.md section 12): how a bot plays a match while it holds a pact. It is the bot
// it already is (level 9 or a rival) with one extra term, in points, added to each move it weighs:
//   GOAL  the move meets it: + the stake; otherwise a shaping term for getting closer;
//   END   the change in how well the final board would hold it, weighted up as the deck runs down;
//   VOW   the move breaks it: - the stake.
// The stake is what the plate swings: V for a normal plate, 3V for gold (+2V kept against -V lost).
// Once its plate is no longer sealed it plays exactly as the plain bot.
//
// It reads only what its player may know: its own View, its own pick, and the public pact facts
// (both ledgers, who started, the deck's final turns). To try a move it rebuilds a game from that
// view with blank cards standing in for the other hand and the deck (`stateFromView`), so a move's
// worth can never depend on a hidden card. Pure and deterministic: the same inputs, the same move.
import { apply, bestMeldPartition, hexDistance, homeCoord, legalActions, parseKey } from '../../engine/index.js';
import type { Action, Card, Player, State, View } from '../../engine/index.js';
import { WEIGHTS, rankActions, scoreBoardMove } from '../GreedyBot.js';
import type { Scored, Weights } from '../GreedyBot.js';
import { NEVER } from '../tactics.js';
import { configFor, decideLevelAction, decideWithConfig } from '../levels.js';
import type { BotLevel, LevelConfig } from '../levels.js';
import { PACT_NUMBERS as N, pactById, ringKeys, sideCorners, stepLedger, tilesOf } from '../../pact/index.js';
import type { PactDef, PactPick, PactStatus, SeatLedger } from '../../pact/index.js';

/** What a pact bot knows besides its View: its own pick and the public pact facts. */
export type PactSeen = {
  /** The bot's own pick (its own secret). */
  pick: PactPick;
  /** Its own plate. */
  status: PactStatus;
  /** Both seats' public ledgers before this move. */
  ledgers: readonly [SeatLedger, SeatLedger];
  /** The draw pile's size when the match began. */
  deckStart: number;
  /** Who took turn one (public). */
  startingPlayer: Player;
  /** The deck's final turns, when they have begun (public). */
  deckFinal: State['deckFinal'];
};

const other = (p: Player): Player => (p === 0 ? 1 : 0);
const CENTRE = '0,0';
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Blank cards for what the bot cannot see (ids below zero never clash with a real card). */
const blanks = (n: number, from: number): Card[] => Array.from({ length: n }, (_, i) => ({ id: from - i, suit: null, rank: 0 }));

/**
 * A game rebuilt from a player's View and the public facts: its own hand, the board, the throw pile
 * and the counts are real; the other hand and the deck are blank cards of the right number. The bot
 * tries moves on it, never on the real game.
 */
export const stateFromView = (v: View, seen: Pick<PactSeen, 'startingPlayer' | 'deckFinal'>): State => {
  const theirs = blanks(v.opponentHandCount, -1);
  return {
    seed: 0,
    config: v.config,
    board: v.board,
    terrain: v.terrain,
    hands: v.player === 0 ? [v.hand, theirs] : [theirs, v.hand],
    deck: blanks(v.deckCount, -1 - v.opponentHandCount),
    discard: v.discard,
    turnPlayer: v.turnPlayer,
    startingPlayer: seen.startingPlayer,
    actor: v.actor,
    phase: v.phase,
    drawnFromDiscard: v.drawnFromDiscard,
    fruitPlayed: v.fruitPlayed,
    fruitKnown: [0, 0],
    strengthenUsed: [...v.strengthenUsed] as [number, number],
    finalTurn: v.finalTurn,
    deckFinal: seen.deckFinal ?? null,
    rotPick: v.rotPick,
    turnNumber: v.turnNumber,
    result: v.result,
    lastResolution: v.lastResolution,
    sproutsThisTurn: v.sproutsThisTurn,
  };
};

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
    case 'thief': return clamp01(me.takes / N.thief);
    case 'harden': return clamp01(me.strengthens / N.harden);
    case 'gold-vein': return clamp01(tiles.filter(([k]) => s.terrain[k] === 'rich').length / N.goldVein);
    case 'crown': {
      const c = s.board[CENTRE];
      if (c?.owner !== seat) return 0.2 * (1 - Math.min(3, nearestTo(s, seat, CENTRE)) / 3);
      return 0.4 + 0.4 * clamp01(me.centreRun / N.crown) + 0.2 * (c.strength / 9);
    }
    case 'nine-lives': return clamp01(tiles.filter(([, st]) => st === 9).length / N.nineLives);
    case 'gentle': return 1 - me.takes / (N.gentle + 1);
    case 'mercy': return 1 - me.cutsMade / (N.mercy + 1);
    case 'low-hand': return 1 - me.ninesPlaced / (N.lowHand + 1);
    case 'hoard': return clamp01(tiles.filter(([k]) => s.terrain[k] === 'rich').length / N.hoard);
    case 'invader': {
      const own = homeCoord(seat, s.config);
      const theirs = homeCoord(other(seat), s.config);
      return clamp01(tiles.filter(([k]) => hexDistance(parseKey(k), theirs) < hexDistance(parseKey(k), own)).length / N.invader);
    }
    case 'heartwood': return s.board[CENTRE]?.owner === seat ? 1 : 0.3 * (1 - nearestTo(s, seat, CENTRE) / 6);
    case 'hardwood': {
      const low = tiles.filter(([, st]) => st < N.hardwood).length;
      return 0.5 * clamp01((tiles.length - low) / N.hardwoodTiles) + 0.5 * (low === 0 ? 1 : clamp01(1 - low / 3));
    }
    case 'hearth':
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
  switch (id) {
    case 'twin-bloom': return clamp01(bestMeldPartition(hand).melds.length / 2);
    case 'thief':
    case 'onslaught': return clamp01(suited.filter((c) => c.rank >= 7).length / 3);
    case 'harden':
    case 'bastion': return clamp01(suited.filter((c) => c.rank >= N.guardStrength).length / 3);
    case 'nine-lives': return clamp01(suited.filter((c) => c.rank === 9).length / 2);
    case 'hardwood': return clamp01(suited.filter((c) => c.rank >= N.hardwood).length / 5) - 0.2 * suited.filter((c) => c.rank < N.hardwood).length;
    case 'high-hand': return clamp01(suited.filter((c) => c.rank >= N.highHand).length / 5) - 0.2 * suited.filter((c) => c.rank < N.highHand).length;
    case 'gold-vein': return clamp01(bestMeldPartition(hand).melds.length);
    default: return 0;
  }
};

/** Pacts that change how much the bot cares about its weak spots or the other side's. */
const weightsFor = (id: string): Weights => {
  if (id === 'stronghold' || id === 'tight-knot' || id === 'bastion' || id === 'crown' || id === 'hearth' || id === 'hoard') return { ...WEIGHTS, exposure: WEIGHTS.exposure * 2.5 };
  if (id === 'invader' || id === 'thief' || id === 'onslaught') return { ...WEIGHTS, pressure: WEIGHTS.pressure * 3 };
  return WEIGHTS;
};

/** Pacts that need Blooms the quick shortlist may leave out (a 5-card one, a set of 4, two gold hexes). */
const BLOOM_PACTS = new Set(['twin-bloom', 'gold-vein', 'invader']);

const SHAPE_W = 0.35;
const HAND_W = 0.3;

/** The bot's knobs while it holds a pact: the defensive pacts care more about weak spots, the attacking ones about theirs. */
const tuneFor = (id: string, c: LevelConfig): LevelConfig => {
  const w = weightsFor(id);
  return { ...c, dangerWeight: c.dangerWeight * (w.exposure / WEIGHTS.exposure), pressureWeight: c.pressureWeight * (w.pressure / WEIGHTS.pressure) };
};

const key = (a: Action) => JSON.stringify(a);

/**
 * The hand a throw or a throw-pile draw leaves, from what the player knows: a throw is weighed on the
 * cards kept, before the refill from the deck (those cards are unknown until drawn).
 */
const handAfter = (v: View, a: Action): Card[] | null => {
  if (a.t === 'Discard') return v.hand.filter((c) => c.id !== a.card);
  if (a.t === 'Draw' && a.from === 'discard' && v.discard.length) return [...v.hand, v.discard[v.discard.length - 1]!];
  return null;
};

/**
 * The pact bot's move. `level` is the bot it is built on (7: GreedyBot; 8-12 through the bots' own
 * decision with the pact term added before their turn search) and `seed` the bot's seed for this
 * step (`botSeed`, exactly as for the plain bot).
 */
export const pactAction = (v: View, level: BotLevel, seed: number, seen: PactSeen): Action => {
  const seat = v.player;
  const def = pactById(seen.pick.pact);
  const live = seen.status === 'sealed';
  if (!live && level !== 7) return decideLevelAction(v, level, seed).action;
  let ranked: Scored[] = level === 7 ? rankActions(v, live ? { weights: weightsFor(def.id) } : {}) : [];
  if (level === 7 && (!live || ranked.length <= 1)) return ranked[0]!.action;
  const s = stateFromView(v, seen);
  const ledgers = seen.ledgers;
  const stake = stakeOf(def, seen.pick.gold);
  const me = ledgers[seat];
  const shape0 = shapeOf(def.id, me, s, seat);
  const hand0 = handShapeOf(def.id, v.hand);
  const late = clamp01(1 - v.deckCount / Math.max(1, seen.deckStart));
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
    const hand = handAfter(v, a);
    if (hand) x += HAND_W * stake * (handShapeOf(def.id, hand) - hand0);
    return x;
  };

  if (level !== 7) {
    const c = tuneFor(def.id, configFor(level));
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
    const seenKeys = new Set(ranked.map((r) => key(r.action)));
    const extra = legalActions(v).filter((a) => a.t === 'Bloom' && !seenKeys.has(key(a)));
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
