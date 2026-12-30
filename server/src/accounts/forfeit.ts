// DELETE MY ACCOUNT: the player's unfinished games end at once (owner, 2026-12-14: "ok do all
// please", item 9). Before this an erased player's game in progress sat there until the turn clock
// ran out, so the opponent waited up to a day for a win that was already certain.
//
// Each ACTIVE game ends the way the player could have ended it themselves, so the opponent sees the
// usual ending and gets the usual win, Seeds and ping:
//   - a live duel is LEFT (live/service.ts `leave`: the leaver loses, both players are freed);
//   - any other active game is RESIGNED (service.ts `resign`).
// Waiting lobbies are deleted by the erase itself (erase.ts). Best effort per game: one that cannot
// be ended is skipped, and its turn clock still ends it as before.
import type { MatchService } from '../service.js';
import type { PlayerRecord, Storage } from '../storage/types.js';
import { ApiError } from '../errors.js';

export type ForfeitDeps = {
  service: Pick<MatchService, 'resign'>;
  storage: Pick<Storage, 'listMatchesForPlayer'>;
  /** The live-duel service where the server runs live duels; its `leave` throws a live error for a game that is not live. */
  live?: { leave(player: PlayerRecord, matchId: string): Promise<unknown> } | null;
};

export const forfeitOpenMatches = (deps: ForfeitDeps) => async (player: PlayerRecord): Promise<number> => {
  const rows = await deps.storage.listMatchesForPlayer(player.id, 0);
  let ended = 0;
  for (const row of rows) {
    if (row.match.status !== 'active') continue;
    try {
      if (deps.live) {
        try {
          await deps.live.leave(player, row.match.id);
          ended += 1;
          continue;
        } catch (error) {
          // Not a live duel (or no longer one): resign it the ordinary way below.
          if (!(error instanceof ApiError)) throw error;
        }
      }
      await deps.service.resign(player, row.match.id);
      ended += 1;
    } catch {
      // Skipped: the turn clock still ends this game.
    }
  }
  return ended;
};
