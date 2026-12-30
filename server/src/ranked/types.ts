// RANKED — data shapes and the storage port (docs/game/RANKED.md). Two adapters: memory (dev, tests) and
// Postgres. The rating rules are src/ranked/rating.ts; nothing here decides what a win is worth.
import { RANKED, afterMatch, pickOpponent } from '../../../src/ranked/rating.js';
import type { Rated, Searcher } from '../../../src/ranked/rating.js';
import type { Player } from '../../../src/engine/index.js';
import type { OnlineGameResult } from '../protocol.js';
import { SERVER_TURN_ID } from '../ids.js';
import type { MatchRecord } from '../storage/types.js';

/** One player's record before and after one ranked match. */
export type Change = { before: Rated; after: Rated };

export type RankedResult = {
  matchId: string;
  winner: Player | null;
  /** False: played, not counted (a third game of the pair today, or an opponent who never arrived). */
  rated: boolean;
  /** By seat; null for a player who has erased their account. */
  changes: [Change | null, Change | null];
};

export type SearchInput = {
  playerId: string;
  now: number;
  /** A search whose page last spoke at or after this is present. */
  presentSince: number;
  maxOpenMatches: number;
  liveLimitMs: number;
  /** The match to use when somebody is there: complete, active, its clock running. */
  match: MatchRecord;
};

export type SearchStep =
  | { kind: 'waiting'; since: number }
  | { kind: 'matched'; matchId: string; opponentId: string; fresh: boolean }
  | { kind: 'refused'; code: 'BUSY_LIVE' | 'TOO_MANY_MATCHES' };

export interface RankedStore {
  /** One locked step: join someone who is searching, or keep (or start) this player's own search. */
  search(input: SearchInput): Promise<SearchStep>;
  /** Leave the search. When a match was just made, nothing is undone and its id comes back. */
  stop(playerId: string): Promise<{ stopped: boolean; matchId: string | null }>;
  player(playerId: string): Promise<Rated>;
  /** Online games finished, of any kind: Ranked opens after a few (web/src/logic/unlocks.ts). */
  finished(playerId: string): Promise<number>;
  /** Is this a ranked match? */
  isRanked(matchId: string): Promise<boolean>;
  /** Write a finished ranked match's result, once. Null while it is not finished (or not ranked). */
  settle(matchId: string, now: number): Promise<RankedResult | null>;
  /** This player's finished ranked matches that have no result yet, oldest first. */
  unsettled(playerId: string): Promise<string[]>;
}

/** The request id of a turn the server played for somebody who was away (live/service.ts autoplay). */
export const playedByServer = (requestId: string): boolean => requestId.startsWith(SERVER_TURN_ID);

/** Does a finished ranked match count? */
export const counts = (r: Pick<OnlineGameResult, 'reason'>, loserPlayed: boolean, ratedToday: number): boolean =>
  ratedToday < RANKED.perPairADay && !(r.reason === 'timeout' && !loserPlayed);

export const changesFor = (winner: Player | null, before: readonly [Rated, Rated], rated: boolean): [Change, Change] => {
  const one = (seat: Player): Change => ({
    before: before[seat],
    after: rated ? afterMatch(before[seat], before[seat === 0 ? 1 : 0].rating, winner === null ? 'draw' : winner === seat ? 'win' : 'loss') : before[seat],
  });
  return [one(0), one(1)];
};

/** Who `me` meets among the present searches. */
export const choose = (now: number, me: { id: string; since: number; rating: number }, others: readonly { id: string; since: number; rating: number }[]): string | null => {
  const s = (p: { id: string; since: number; rating: number }): Searcher => ({ id: p.id, rating: p.rating, waitedMs: Math.max(0, now - p.since) });
  return pickOpponent(s(me), others.map(s))?.id ?? null;
};

export const dayOf = (at: number): string => new Date(at).toISOString().slice(0, 10);
