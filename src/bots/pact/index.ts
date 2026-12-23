// PACT bots (docs/PACT.md section 7): what a bot says at the table. It plays every ordinary move as the
// bot it already is (level 9 or a rival); this only picks its power, spends it and guesses yours. Every
// call is pure and deterministic and reads only what its player may know.
//   pactPick   at the start of its own turn 3: one of the three
//   pactUse    at each step of its Grow and Throw: spend the power now, on which tile, or wait
//   pactGuess  at the start of its own turn: a power to name, or null
import { legalActions, mulberry32 } from '../../engine/index.js';
import type { Card, Player, State, View } from '../../engine/index.js';
import { applyPower, couldHold, ownTurn, targetsOf } from '../../pact/index.js';
import type { Offer, PactState, PowerId } from '../../pact/index.js';
import { rankActions } from '../GreedyBot.js';
import { GUESS, NEED, PICK } from './tuning.js';
import { worthOf } from './worth.js';

/** What a player knows at the table besides their View: the public facts only. */
export type TableSeen = {
  offer: Offer;
  /** The powers the other player may still hold (empty: they hold none). */
  couldHold: readonly PowerId[];
  /** The number of this player's own turn. */
  ownTurn: number;
  startingPlayer: Player;
  deckFinal: State['deckFinal'];
};

const other = (p: Player): Player => (p === 0 ? 1 : 0);

export const tableSeen = (ps: PactState, s: State, seat: Player): TableSeen => ({
  offer: ps.offer, couldHold: couldHold(ps, seat), ownTurn: ownTurn(s, seat), startingPlayer: s.startingPlayer ?? 0, deckFinal: s.deckFinal ?? null,
});

/** Blank cards for what a player cannot see (ids below zero never clash with a real card). */
const blanks = (n: number, from: number): Card[] => Array.from({ length: n }, (_, i) => ({ id: from - i, suit: null, rank: 0 }));

/** A game rebuilt from a player's View: the other hand and the pile are blank cards of the right number. */
export const stateFromView = (v: View, seen: Pick<TableSeen, 'startingPlayer' | 'deckFinal'>): State => {
  const theirs = blanks(v.opponentHandCount, -1);
  return {
    seed: 0, config: v.config, board: v.board, terrain: v.terrain,
    hands: v.player === 0 ? [v.hand, theirs] : [theirs, v.hand],
    deck: blanks(v.deckCount, -1 - v.opponentHandCount), discard: v.discard,
    turnPlayer: v.turnPlayer, startingPlayer: seen.startingPlayer, actor: v.actor, phase: v.phase,
    drawnFromDiscard: v.drawnFromDiscard, fruitPlayed: v.fruitPlayed, fruitKnown: [0, 0],
    strengthenUsed: [...v.strengthenUsed] as [number, number], finalTurn: v.finalTurn, deckFinal: seen.deckFinal ?? null,
    rotPick: v.rotPick, turnNumber: v.turnNumber, result: v.result, lastResolution: v.lastResolution, sproutsThisTurn: v.sproutsThisTurn,
  };
};

/** The best tile for a power and what it is worth now, in points (null: no tile for it). */
export const bestTarget = (s: State, seat: Player, power: PowerId): { key: string; gain: number } | null => {
  const now = worthOf(s, seat);
  let best: { key: string; gain: number } | null = null;
  for (const key of targetsOf(s, seat, power)) {
    const after = applyPower({ ...s, phase: 'ACT', actor: seat, turnPlayer: seat }, seat, power, key);
    const gain = after.result ? (after.result.winner === seat ? 1000 : -1000) : worthOf(after, seat) - now;
    if (!best || gain > best.gain) best = { key, gain };
  }
  return best;
};

/** How far the match still has to run, 1 (the start) to 0 (the pile is empty). */
const left = (v: Pick<View, 'deckCount'>): number => Math.min(1, v.deckCount / 45);
const need = (power: PowerId, v: View): number => { const [early, late] = NEED[power]; return late + (early - late) * left(v); };

const growable = (v: View): number => {
  const best = rankActions({ ...v, phase: 'ACT', sproutsThisTurn: 0 }).find((r) => r.action.t !== 'EndAct');
  return best ? best.score : 0;
};
const biggestBloom = (v: View): number =>
  legalActions({ ...v, phase: 'ACT' }).reduce((n, a) => (a.t === 'Bloom' ? Math.max(n, a.cards.length) : n), 0);

/** Whether to spend `power` at this step, and on which tile. */
export const pactUse = (v: View, power: PowerId, seen: TableSeen): { key: string | null } | null => {
  if (v.phase !== 'ACT' && v.phase !== 'DISCARD') return null;
  if (power === 'hold') return null;
  if (power === 'double') {
    // the turn's own Grow comes first; then once more, when a second one is worth it
    if (v.phase === 'ACT' && v.sproutsThisTurn < 1) return null;
    return growable(v) >= need(power, v) ? { key: null } : null;
  }
  if (power === 'fresh') {
    if (v.deckCount < 1 || v.phase !== 'ACT') return null;
    const loose = v.hand.filter((c) => c.suit !== null);
    if (biggestBloom(v) > 0 || v.hand.length - loose.length > 0) return null;
    return v.hand.length >= need(power, v) ? { key: null } : null;
  }
  const best = bestTarget(stateFromView(v, seen), v.player, power);
  return best && best.gain >= need(power, v) ? { key: best.key } : null;
};

/** What each power on the table promises from here, in rough points. */
export const promise = (s: State, seat: Player, power: PowerId): number => {
  const [base, now] = PICK[power];
  if (power === 'steal' || power === 'bridge' || power === 'wall') return base + now * Math.max(0, bestTarget(s, seat, power)?.gain ?? 0);
  return base;
};

export const pactPick = (v: View, seen: TableSeen, seed: number): PowerId => {
  const rng = mulberry32(seed);
  const s = stateFromView(v, seen);
  let best = seen.offer[0];
  let top = -Infinity;
  for (const id of seen.offer) {
    const x = promise(s, v.player, id) + PICK.spread * (rng() - 0.5);
    if (x > top) { top = x; best = id; }
  }
  return best;
};

/**
 * What the other player probably holds: what they would have liked at the pick, less the powers that
 * would have been spent by now. Shares that add up to 1.
 */
export const readPower = (v: View, seen: TableSeen): { power: PowerId; p: number }[] => {
  const s = stateFromView(v, seen);
  const them = other(v.player);
  const w = seen.couldHold.map((id) => {
    const like = Math.max(0.05, 1 + (promise(s, them, id) - 2) / PICK.spread);
    return { power: id, p: like * GUESS.still[id][Math.min(GUESS.still[id].length - 1, Math.max(0, seen.ownTurn - 3))]! };
  });
  const sum = w.reduce((a, x) => a + x.p, 0);
  return w.map((x) => ({ power: x.power, p: sum ? x.p / sum : 0 }));
};

/** Names a power when it is sure enough; the less its own is still worth, the less sure it needs to be. */
export const pactGuess = (v: View, seen: TableSeen): PowerId | null => {
  if (!seen.couldHold.length || seen.ownTurn < GUESS.from) return null;
  const read = readPower(v, seen).sort((a, b) => b.p - a.p)[0]!;
  const [early, late] = GUESS.sure;
  return read.p >= late + (early - late) * left(v) ? read.power : null;
};
