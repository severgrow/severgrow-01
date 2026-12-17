// PACT balance (docs/PACT.md, Phase 1): the measuring player that chases one pact. Since Phase 2 it
// is the shipped pact bot (src/bots/pact/play.ts) fed from the full game: the bot sees only its own
// View and the public pact facts, so the balance numbers measure the player people meet.
import { viewFor } from '../engine/index.js';
import type { Action, Player, State } from '../engine/index.js';
import { botSeed } from '../bots/levels.js';
import type { BotLevel } from '../bots/levels.js';
import { pactAction } from '../bots/pact/play.js';
import type { PactStatus, SeatLedger } from '../pact/index.js';

export { handShapeOf, shapeOf, stakeOf } from '../bots/pact/play.js';

export type Chase = { pact: string; gold: boolean };

/**
 * The chaser's move. `ledgers` are both seats' pact ledgers before this move and `status` the
 * seat's plate status; `deckStart` is the draw pile's size when the match began. `bot` is the
 * player it is built on (7: GreedyBot; 8-12 through the bots' own decision with the pact term added
 * before their turn search), `i` the action index within the match (the bots' seed).
 */
export const chaseAction = (
  s: State, seat: Player, ledgers: readonly [SeatLedger, SeatLedger], status: PactStatus, chase: Chase, deckStart: number, bot: BotLevel = 7, i = 0,
): Action =>
  pactAction(viewFor(s, seat), bot, botSeed(s.seed, bot, s.turnNumber, i), {
    pick: chase, status, ledgers, deckStart, startingPlayer: s.startingPlayer ?? 0, deckFinal: s.deckFinal ?? null,
  });
