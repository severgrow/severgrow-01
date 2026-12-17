// PACT bots (docs/PACT.md section 12): when a bot plays Call It, and what it names. At the start of
// its own turn it reads the other seat's sealed plate (read.ts); once one pact on the table is sure
// enough it names it. Each rival keeps its character: Strangler Fig calls sooner on less, Night
// Bloom waits to be surer. It only ever sees what a person sees.
import { ownTurnOf } from '../../pact/index.js';
import type { SeatLedger } from '../../pact/index.js';
import type { Player, View } from '../../engine/index.js';
import { stateFromView } from './play.js';
import { plateFeatures, readPlate, ruledOut } from './read.js';
import type { ReaderModel } from './read.js';

/** What a bot knows when it may call: the table, the other plate's back, the public ledgers. */
export type CallSeen = {
  offer: readonly [string, string, string];
  /** The other seat's plate is gold (a person sees that too). */
  theirGold: boolean;
  /** Both seats' public ledgers. */
  ledgers: readonly [SeatLedger, SeatLedger];
  startingPlayer: Player;
};

/** From which own turn, and how sure, each bot calls (the measured best, moved by character). */
export const callRule = (level: number, base: { from: number; sure: number }): { from: number; sure: number } => {
  if (level === 11) return { from: Math.max(2, base.from - 1), sure: Math.max(0.6, base.sure - 0.05) };
  if (level === 12) return { from: base.from + 1, sure: Math.min(0.98, base.sure + 0.03) };
  return base;
};

/**
 * The pact the bot names now, or null to wait. Ask only when the match layer allows a call
 * (`canCall`: its own turn, no call yet, their plate sealed).
 */
export const callFor = (v: View, level: number, seen: CallSeen, model: ReaderModel, base: { from: number; sure: number }): string | null => {
  const rule = callRule(level, base);
  const s = stateFromView(v, { startingPlayer: seen.startingPlayer, deckFinal: null });
  const me = v.player;
  const them: Player = me === 0 ? 1 : 0;
  const turn = ownTurnOf(s, me);
  if (turn < rule.from) return null;
  const L = seen.ledgers[them];
  const post = readPlate(model, seen.offer, seen.theirGold, plateFeatures(L, s, them), turn, ruledOut(L, s, them));
  let top = 0;
  for (let i = 1; i < post.length; i++) if (post[i]! > post[top]!) top = i;
  return post[top]! >= rule.sure ? seen.offer[top]! : null;
};
