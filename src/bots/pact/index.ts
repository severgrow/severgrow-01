// PACT bots (docs/PACT.md section 12): what a bot does in a PACT match, with its learned data bound in.
// Every call is pure and deterministic and reads only what its player may know.
//   pactPick   at the start of its own turn 3: one of the three
//   pactBluff  right after: whether it opens playing like another pact on the table (its own secret)
//   pactAction every move: its own bot, going for its pact while the plate is sealed
//   pactCall   at the start of its own turn (when `canCall` allows): a pact to name, or null
//   pactRaise  at the start of its own turn (when `canRaise` allows): whether it doubles its own pact
//   pactAnswer when the other player has raised: a pact to call, or null to let it stand
import type { Action, View } from '../../engine/index.js';
import { mulberry32 } from '../../engine/index.js';
import { CALL_SCHEDULE, callFor } from './call.js';
import type { CallSeen } from './call.js';
import { CHANCE, ODDS, READER } from './model.js';
import { chooseBluff, choosePact } from './pick.js';
import type { Bluff } from './pick.js';
import { pactAction as play, stateFromView } from './play.js';
import type { PactSeen } from './play.js';
import { answerFor, raiseFor } from './raise.js';
import type { RaiseSeen } from './raise.js';

export type { CallSeen } from './call.js';
export type { RaiseSeen } from './raise.js';
export type { PactSeen } from './play.js';
export type { Bluff } from './pick.js';
export { stateFromView } from './play.js';

/** The odds a bot picks with: its own when measured, else level 9's. */
const oddsOf = (level: number) => ODDS[level] ?? ODDS[9] ?? {};

export const pactPick = (v: View, level: number, seen: RaiseSeen, seed: number): string =>
  choosePact(level, seen.offer, seed, oddsOf(level), { me: seen.ledgers[v.player], s: stateFromView(v, seen), seat: v.player });

/** The bot's bluff for a match (`seed`: its own, apart from the pick's), passed to every move as `PactSeen.bluff`. */
export const pactBluff = (level: number, offer: readonly string[], pick: string, seed: number): Bluff | null => chooseBluff(level, offer, pick, seed);

export const pactAction = (v: View, level: Parameters<typeof play>[1], seed: number, seen: PactSeen): Action => play(v, level, seed, seen);

/** Call It on the shipped schedule (call.ts: `CALL_SCHEDULE`; the trainer's own line is `CALL` in model.ts). */
export const pactCall = (v: View, level: number, seen: CallSeen): string | null => callFor(v, level, seen, READER, CALL_SCHEDULE);

export const pactRaise = (v: View, level: number, seen: RaiseSeen & { mine: string }, seed: number): boolean =>
  raiseFor(v, level, seen, READER, CHANCE, mulberry32(seed ^ 0x4a15e0)());

export const pactAnswer = (v: View, level: number, seen: RaiseSeen): string | null => answerFor(v, level, seen, READER, CHANCE);
