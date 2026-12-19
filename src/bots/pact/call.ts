// PACT bots (docs/PACT.md section 12): when a bot plays Call It, and what it names. At the start of
// its own turn it reads the other seat's sealed plate (read.ts); once one pact on the table is sure
// enough it names it (CALL_SCHEDULE: a strong read, not a guess). Each rival keeps its
// character: Strangler Fig calls sooner on less, Night Bloom waits to be surer. It only ever sees
// what a person sees.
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

/**
 * When a bot calls: from own turn `from`, once one pact is `sure` likely; the bar falls `step` each own
 * turn after `from`, never under `floor`. Without `step` the bar stays at `sure` (the trainer's form,
 * `CALL` in model.ts).
 */
export type CallSchedule = { from: number; sure: number; step?: number; floor?: number };

/**
 * THE SHIPPED SCHEDULE (owner, 2026-12-18: "Call It in about half of matches, only on a strong read,
 * so a call feels like an event"). From own turn 5, and only when one pact is 97% likely; the bar
 * never falls. The reader is often 90% sure early and wrong, so the old falling bar (from turn 3 at
 * 85%, down to 55%) called in 88-98% of matches between bots and was right only 58-71% of the time.
 * Measured on the pact-0.8 pool (.tmp-probe/call-policy.ts, 40 matches per bot against itself, 60
 * against a pact-blind player): calls in 38-73% of matches between bots (bot 9: 60%, Ironwood 55%,
 * Strangler Fig 73%, Night Bloom 38%), right 66-79%; against a pact-blind player 22-43%.
 */
export const CALL_SCHEDULE: CallSchedule = { from: 5, sure: 0.97 };

/** How sure the bot must be at this own turn. */
export const sureNeeded = (rule: CallSchedule, turn: number): number =>
  Math.max(rule.floor ?? rule.sure, rule.sure - (rule.step ?? 0) * Math.max(0, turn - rule.from));

/** Each rival's character on the schedule: Strangler Fig calls sooner on less, Night Bloom later and surer. */
export const callRule = (level: number, base: CallSchedule): CallSchedule => {
  const floor = (f: (x: number) => number) => (base.floor === undefined ? {} : { floor: Math.round(f(base.floor) * 100) / 100 });
  if (level === 11) return { ...base, from: Math.max(2, base.from - 1), sure: Math.round(Math.max(0.6, base.sure - 0.05) * 100) / 100, ...floor((x) => Math.max(0.5, x - 0.05)) };
  if (level === 12) return { ...base, from: base.from + 1, sure: Math.round(Math.min(0.98, base.sure + 0.03) * 100) / 100, ...floor((x) => Math.min(0.9, x + 0.05)) };
  return base;
};

/**
 * The pact the bot names now, or null to wait. Ask only when the match layer allows a call
 * (`canCall`: its own turn, no call yet, their plate sealed).
 */
export const callFor = (v: View, level: number, seen: CallSeen, model: ReaderModel, base: CallSchedule): string | null => {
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
  return post[top]! >= sureNeeded(rule, turn) ? seen.offer[top]! : null;
};
