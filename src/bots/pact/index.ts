// PACT bots (docs/PACT.md section 12): the three things a bot does in a PACT match, with its learned
// data bound in. Every call is pure and deterministic and reads only what its player may know.
//   pactPick   during the Who-starts ritual: one of the three, normal or gold
//   pactBluff  right after: whether it opens playing like another pact on the table (its own secret)
//   pactAction every move: its own bot, going for its pact while the plate is sealed
//   pactCall   at the start of its own turn (when `canCall` allows): a pact to name, or null
import type { Action, View } from '../../engine/index.js';
import type { PactPick } from '../../pact/index.js';
import { CALL_SCHEDULE, callFor } from './call.js';
import type { CallSeen } from './call.js';
import { ODDS, READER } from './model.js';
import { chooseBluff, choosePact } from './pick.js';
import type { Bluff } from './pick.js';
import { pactAction as play } from './play.js';
import type { PactSeen } from './play.js';

export type { CallSeen } from './call.js';
export type { PactSeen } from './play.js';
export type { Bluff } from './pick.js';
export { stateFromView } from './play.js';

/** The odds a bot picks with: its own when measured, else level 9's. */
const oddsOf = (level: number) => ODDS[level] ?? ODDS[9] ?? {};

export const pactPick = (level: number, offer: readonly string[], seed: number): PactPick => choosePact(level, offer, seed, oddsOf(level));

/** The bot's bluff for a match (`seed`: its own, apart from the pick's), passed to every move as `PactSeen.bluff`. */
export const pactBluff = (level: number, offer: readonly string[], pick: PactPick, seed: number): Bluff | null => chooseBluff(level, offer, pick, seed);

export const pactAction = (v: View, level: Parameters<typeof play>[1], seed: number, seen: PactSeen): Action => play(v, level, seed, seen);

/** Call It on the shipped schedule (call.ts: `CALL_SCHEDULE`; the trainer's own line is `CALL` in model.ts). */
export const pactCall = (v: View, level: number, seen: CallSeen): string | null => callFor(v, level, seen, READER, CALL_SCHEDULE);
