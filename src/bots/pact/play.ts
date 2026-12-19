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
import { apply, hexDistance, homeCoord, legalActions, parseKey } from '../../engine/index.js';
import type { Action, Card, Player, State, View } from '../../engine/index.js';
import { WEIGHTS, rankActions, scoreBoardMove } from '../GreedyBot.js';
import type { Scored, Weights } from '../GreedyBot.js';
import { NEVER } from '../tactics.js';
import { configFor, decideLevelAction, decideWithConfig } from '../levels.js';
import type { BotLevel, LevelConfig } from '../levels.js';
import { CENTRE_KEY, PACT_NUMBERS as N, aroundCentre, pactById, ringKeys, stepLedger, tilesOf } from '../../pact/index.js';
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
  /**
   * A bluff (the bot's own secret, `pactBluff` in pick.ts): up to its own turn `until` it also plays
   * towards `decoy`, one of the other pacts on the table, and only lightly towards its own, so its
   * early play reads like the wrong plate. Its own vow is never broken for a bluff.
   */
  bluff?: { decoy: string; until: number } | null;
};

const other = (p: Player): Player => (p === 0 ? 1 : 0);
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

/**
 * How hard the bot leans on its plate: what the plate would swing if it paid `COMMIT` more. Owner,
 * 2026-12-19: pacts pay 3-6, three less than in pact-0.8 ("16 points can change the game too
 * obviously"); the bots keep playing their plate as visibly as before, so a person still has a plan
 * to read and Call It stays a read.
 */
export const COMMIT = 3;
/** The plate's swing between done and not done, as the bot weighs it (gold: +2V kept against -V lost). */
export const stakeOf = (def: PactDef, gold: boolean): number => (def.value + COMMIT) * (gold ? 3 : 1);

const ownTurn = (s: State, seat: Player) => Math.floor((s.turnNumber + (seat === (s.startingPlayer ?? 0) ? 1 : 0)) / 2);

/**
 * How close the seat is to its pact, 0..1 (1 = done / held). Public facts only: the ledger and the
 * board. Pacts with no useful in-between (one move does it, or the other side breaks it) read 0.
 */
export const shapeOf = (id: string, me: SeatLedger, s: State, seat: Player): number => {
  const tiles = tilesOf(s, seat);
  const them = other(seat);
  const inTheirRing = () => ringKeys(s, them).filter((k) => s.board[k]?.owner === seat).length;
  switch (id) {
    case 'harden': return clamp01(me.strengthens / N.harden);
    case 'invader': {
      const own = homeCoord(seat, s.config);
      const theirs = homeCoord(them, s.config);
      return clamp01(tiles.filter(([k]) => hexDistance(parseKey(k), theirs) < hexDistance(parseKey(k), own)).length / N.invader);
    }
    case 'topple': return clamp01(me.topTakes / N.topTakes);
    case 'breach': return clamp01(inTheirRing() / N.breach);
    case 'doorstep': return clamp01(inTheirRing() / N.doorstep);
    case 'crown': {
      const around = aroundCentre(s).filter((k) => s.board[k]?.owner === seat).length;
      return 0.5 * (s.board[CENTRE_KEY]?.owner === seat ? 1 : 0) + 0.5 * clamp01(around / N.crownAround);
    }
    case 'hardwood': {
      const low = tiles.filter(([, st]) => st < N.hardwood).length;
      return 0.5 * clamp01((tiles.length - low) / N.hardwoodTiles) + 0.5 * (low === 0 ? 1 : clamp01(1 - low / 3));
    }
    case 'hearth': {
      // past its turn, HEARTH can no longer be met: nothing left to steer for
      if (me.ringClosedTurn === null && ownTurn(s, seat) > N.hearthBy) return 0;
      const ring = ringKeys(s, seat);
      return ring.length ? ring.filter((k) => s.board[k]?.owner === seat).length / ring.length : 1;
    }
    case 'onslaught': return me.lastTakeTurn >= ownTurn(s, seat) - 1 ? clamp01(me.takeStreak / N.streak) : 0;
    case 'bastion': return clamp01(ringKeys(s, seat).filter((k) => s.board[k]?.owner === seat && s.board[k]!.strength >= N.guardStrength).length / N.guards);
    default: return 0;
  }
};

/** How ready the hand is for the pact, 0..1 (drives throws and throw-pile draws). */
export const handShapeOf = (id: string, hand: readonly Card[]): number => {
  const suited = hand.filter((c) => c.suit !== null);
  switch (id) {
    case 'onslaught':
    case 'topple': return clamp01(suited.filter((c) => c.rank >= 7).length / 3);
    case 'harden':
    case 'bastion': return clamp01(suited.filter((c) => c.rank >= N.guardStrength).length / 3);
    case 'hardwood': return clamp01(suited.filter((c) => c.rank >= N.hardwood).length / 5) - 0.2 * suited.filter((c) => c.rank < N.hardwood).length;
    default: return 0;
  }
};

/** Pacts that change how much the bot cares about its weak spots or the other side's. */
const weightsFor = (id: string): Weights => {
  if (id === 'bastion' || id === 'hearth') return { ...WEIGHTS, exposure: WEIGHTS.exposure * 2.5 };
  if (ATTACK_PACTS.has(id)) return { ...WEIGHTS, pressure: WEIGHTS.pressure * 3 };
  return WEIGHTS;
};
/** The pacts that point at the other player: the bot leans on their weak spots. */
const ATTACK_PACTS = new Set(['invader', 'onslaught', 'topple', 'breach', 'doorstep']);

/** Pacts that need Blooms the quick shortlist may leave out (a long reach onto their side). */
const BLOOM_PACTS = new Set(['invader', 'breach']);

const SHAPE_W = 0.35;
const HAND_W = 0.3;
/** While bluffing, how much of its own goal or end pact the bot still plays for. */
export const BLUFF_OWN = 0.35;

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
  const ownNow = ownTurn(s, seat);
  const decoy = live && seen.bluff && ownNow <= seen.bluff.until && seen.bluff.decoy !== def.id ? pactById(seen.bluff.decoy) : null;
  // a decoy already met or broken has nothing left to show: the bluff is over
  const bluff = decoy && !(decoy.kind === 'goal' && decoy.met(me, s, seat)) && !(decoy.kind === 'vow' && decoy.broken(me, s, seat)) ? decoy : null;
  /** What a move is worth to one pact at one stake (`real`: its own plate, whose goal it may meet). */
  const termOf = (d: PactDef, st: number, after: State, L: SeatLedger, real: boolean): number => {
    const shape0d = d === def ? shape0 : shapeOf(d.id, me, s, seat);
    if (d.kind === 'goal') {
      // a decoy goal is shown, never finished: a bluff is a few turns of looking like it, not
      // points spent on a plate the bot does not hold
      if (d.met(L, after, seat)) return real ? st * 0.9 : -st;
      return SHAPE_W * st * (shapeOf(d.id, L, after, seat) - shape0d);
    }
    if (d.kind === 'vow') return d.broken(L, after, seat) ? -st : SHAPE_W * st * (shapeOf(d.id, L, after, seat) - shape0d);
    const held = (d.held(L, after, seat) ? 1 : 0) - (d.held(me, s, seat) ? 1 : 0);
    return endW * st * (0.5 * held + 0.5 * (shapeOf(d.id, L, after, seat) - shape0d));
  };
  const term = (a: Action): number => {
    if (a.t === 'Draw' && a.from === 'deck') return 0; // the card is unknown until drawn
    const after = apply(s, a);
    const L = stepLedger(ledgers, s, a, after)[seat];
    let x = termOf(def, stake, after, L, true);
    // bluffing: its own goal or end pact only lightly, the decoy fully. Its own vow keeps its full
    // weight, and a move that meets its own goal is still taken (a punched plate ends the bluff)
    if (bluff) {
      const full = def.kind === 'vow' || (def.kind === 'goal' && def.met(L, after, seat));
      x = (full ? x : BLUFF_OWN * x) + termOf(bluff, bluff.value, after, L, false);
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
