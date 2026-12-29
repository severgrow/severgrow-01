// RANKED — the search, the match it makes, and what it did to your rank (docs/game/RANKED.md).
//
// A ranked match is an ordinary live duel (live/service.ts owns its clock, its autoplay and its ending);
// only how it starts and what its result is for are new. The rating is written once per match, the first
// time anybody asks after it ends, and always before a player's next search. The number behind a rank never
// leaves the server.
import { matchSetup, stateFromSetup } from '../../../src/engine/index.js';
import type { Player } from '../../../src/engine/index.js';
import { RANKED } from '../../../src/ranked/rating.js';
import type { Rank, Rated } from '../../../src/ranked/rating.js';
import type { ServerConfig } from '../config.js';
import { ApiError } from '../errors.js';
import { newId, newInviteCode, newSeed } from '../ids.js';
import type { LiveConfig } from '../live/config.js';
import { LiveError } from '../live/errors.js';
import type { LiveNotifier } from '../live/notifier.js';
import type { MatchRecord, PlayerRecord, Storage } from '../storage/types.js';
import type { RankedStore } from './types.js';

const HOUR_MS = 60 * 60 * 1000;
/** The page beats every few seconds; one that has been quiet this long is not there. */
export const RANKED_PRESENT_MS = 10_000;

export type SearchWire = { state: 'waiting'; waitedMs: number } | { state: 'matched'; matchId: string };
export type StandingWire = { rank: Rank | null; games: number; /** Games until a rank shows. */ left: number; /** Online games finished, of any kind. */ online: number };
export type RankedMatchWire = { ranked: false } | {
  ranked: true;
  rank: Rank | null;
  theirRank: Rank | null;
  result: { rated: boolean; won: boolean | null; before: Rank | null; after: Rank | null; left: number } | null;
};

const left = (r: Rated): number => Math.max(0, RANKED.placement - r.games);

export type RankedServiceOptions = {
  store: RankedStore;
  storage: Storage;
  server: ServerConfig;
  liveConfig: LiveConfig;
  now: () => number;
  notifier?: LiveNotifier;
  /** The live layer: a clock that ran out while nobody looked is decided before the result is read. */
  live?: { tickMatch(matchId: string, now?: number): Promise<boolean> };
};

export class RankedService {
  constructor(private readonly o: RankedServiceOptions) {}

  private build(now: number): MatchRecord {
    const { server, liveConfig } = this.o;
    const setup = matchSetup(newSeed(), server.rulesVersion);
    const state = stateFromSetup(setup);
    return {
      id: newId(), inviteCode: newInviteCode(server.inviteCodeLength), rulesVersion: setup.rulesVersion, seed: setup.seed,
      config: setup.config, startingPlayer: setup.startingPlayer, status: 'active', revision: 0, state, result: null,
      createdAt: now, updatedAt: now, finishedAt: null,
      turnTimeoutMs: liveConfig.turnMs + liveConfig.replayAllowanceMs, turnDeadlineAt: now + liveConfig.turnMs + liveConfig.entryAllowanceMs,
      graceUsed: [0, 0], gracePeriods: server.gracePeriodsPerPlayer, graceExtensionMs: server.graceExtensionMs,
      turnStartRevision: 0, turnStartState: state, expiresAt: null, openQueue: false,
    };
  }

  private async limit(bucket: string, max: number): Promise<void> {
    const now = this.o.now();
    const hit = await this.o.storage.hitRateLimit(bucket, Math.floor(now / HOUR_MS) * HOUR_MS, max);
    if (!hit.ok) throw new ApiError('RATE_LIMITED', 'Too many requests. Try again later.');
  }

  /** Count every finished game this player has not been told about, oldest first. */
  private async catchUp(playerId: string): Promise<void> {
    for (const id of await this.o.store.unsettled(playerId)) await this.o.store.settle(id, this.o.now());
  }

  async search(player: PlayerRecord): Promise<SearchWire> {
    if (player.kind !== 'account') throw new ApiError('ACCOUNT_NEEDED', 'Ranked needs an account.');
    await this.limit(`ranked:search:${player.id}`, this.o.server.rateLimits.searchHeartbeatPerPlayerPerHour);
    await this.catchUp(player.id);
    const now = this.o.now();
    const step = await this.o.store.search({
      playerId: player.id, now, presentSince: now - RANKED_PRESENT_MS, maxOpenMatches: this.o.server.maxOpenMatchesPerPlayer,
      liveLimitMs: this.o.liveConfig.turnMs, match: this.build(now),
    });
    if (step.kind === 'refused') {
      if (step.code === 'BUSY_LIVE') throw new LiveError('BUSY_LIVE');
      throw new ApiError('TOO_MANY_MATCHES', 'Finish or leave a match before starting another.');
    }
    if (step.kind === 'waiting') return { state: 'waiting', waitedMs: Math.max(0, now - step.since) };
    // Both pages listen for "your live game changed" (live/center.ts); a lost ping is caught by the next beat.
    if (step.fresh) {
      await Promise.all([step.opponentId, player.id].map((id) =>
        this.o.notifier?.publish(`player:${id}`, { kind: 'presence' }).catch(() => undefined)));
    }
    return { state: 'matched', matchId: step.matchId };
  }

  async stop(player: PlayerRecord): Promise<{ stopped: boolean; matchId: string | null }> {
    return this.o.store.stop(player.id);
  }

  async me(player: PlayerRecord): Promise<StandingWire> {
    if (player.kind === 'account') await this.catchUp(player.id);
    const [r, online] = await Promise.all([this.o.store.player(player.id), this.o.store.finished(player.id)]);
    return { rank: r.rank, games: r.games, left: left(r), online };
  }

  async match(player: PlayerRecord, matchId: string): Promise<RankedMatchWire> {
    const seats = await this.o.storage.participantsOf(matchId);
    const mine = seats.find((p) => p.playerId === player.id);
    const theirs = seats.find((p) => p.playerId !== player.id);
    if (!mine || !theirs || !(await this.o.store.isRanked(matchId))) return { ranked: false };
    await this.o.live?.tickMatch(matchId);
    const done = await this.o.store.settle(matchId, this.o.now());
    const [me, them] = await Promise.all([this.o.store.player(player.id), this.o.store.player(theirs.playerId)]);
    const seat: Player = mine.seat;
    const change = done?.changes[seat] ?? null;
    return {
      ranked: true, rank: me.rank, theirRank: them.rank,
      result: done && change
        ? { rated: done.rated, won: done.winner === null ? null : done.winner === seat, before: change.before.rank, after: change.after.rank, left: left(change.after) }
        : null,
    };
  }
}
