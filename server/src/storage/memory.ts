// In-memory storage: the reference implementation of the Storage atomicity contract, used for
// local development and tests. `commitMove` runs entirely synchronously (no await between the
// checks and the writes), so in Node's single-threaded model it is atomic, exactly like the
// row lock the Postgres adapter takes.
import { mergeAccountGuide, type AccountGuideWire } from '../account-guide.js';
import { EMPTY_PREFS, mergePrefs, type PrefsDoc } from '../account-prefs.js';
import type { ActivityInput } from '../activity.js';
import type { Player } from '../../../src/engine/index.js';
import { scores } from '../../../src/engine/index.js';
import { hasGrace, spendGrace } from '../grace.js';
import { prunableMatches } from '../retention.js';
import type { RetentionRow } from '../retention.js';
import {
  furtherAheadWire,
  type AccountCampaignProgressWire,
} from '../account-campaign-progress.js';
import type { HeadToHead, OfflineCounters, OfflineSummary, OnlineGameResult } from '../protocol.js';
import { aggregateOfflineStats, mergeOfflineCounters } from '../offline.js';
import type {
  CommitBatchInput,
  CommitInput,
  CommitResult,
  DeviceLinkCode,
  Fail,
  MatchListRow,
  MatchRecord,
  MoveRecord,
  OpenQueueSeat,
  Participant,
  PlayerRecord,
  Storage,
  SweepResult,
  TokenRecord,
} from './types.js';

/** Every read and write crosses a copy boundary, so callers can never mutate stored state. */
const copy = <T>(value: T): T => structuredClone(value);

const timeoutResult = (match: MatchRecord): OnlineGameResult => {
  const actor = match.state.actor;
  const winner: Player = actor === 0 ? 1 : 0;
  return { winner, reason: 'timeout', scores: scores(match.state) };
};

const finishTimeout = (match: MatchRecord, now: number): MatchRecord => ({
  ...match,
  status: 'finished',
  result: timeoutResult(match),
  turnDeadlineAt: null,
  expiresAt: null,
  turnStartState: copy(match.state),
  turnStartRevision: match.revision,
  updatedAt: now,
  finishedAt: now,
});

const finishExpiredWaiting = (match: MatchRecord, now: number): MatchRecord => ({
  ...match,
  status: 'finished',
  result: null,
  turnDeadlineAt: null,
  expiresAt: null,
  updatedAt: now,
  finishedAt: now,
});

export class MemoryStorage implements Storage {
  private readonly players = new Map<string, PlayerRecord>();
  private readonly tokensByHash = new Map<string, TokenRecord>();
  private readonly matches = new Map<string, MatchRecord>();
  private readonly inviteIndex = new Map<string, string>();
  private readonly participants = new Map<string, Participant[]>();
  private readonly moves = new Map<string, MoveRecord[]>();
  private readonly rateLimits = new Map<string, { windowStart: number; count: number }>();
  private readonly linkCodes = new Map<string, DeviceLinkCode>();
  /** player id → device id → that device's cumulative offline counters (migration 0022). */
  private readonly offlineByPlayer = new Map<string, Map<string, OfflineCounters>>();
  /** player id → further-ahead campaign progress snapshot (migration 0023). */
  private readonly campaignProgressByPlayer = new Map<string, AccountCampaignProgressWire>();
  private readonly guideByPlayer = new Map<string, AccountGuideWire>();
  private readonly prefsByPlayer = new Map<string, PrefsDoc>();
  /** Migration 0032's three tables (server/src/activity.ts): days, milestones, first source. */
  readonly activityDays = new Map<string, Set<string>>();
  readonly activityMilestones = new Map<string, Map<string, number>>();
  readonly activitySources = new Map<string, { source: string | null; referrer: string | null; firstAt: number }>();

  /** Synchronous copy boundary for the local chat adapter; no async gap before its write. */
  chatAuthority(id: string): { match: MatchRecord | null; participants: Participant[] } {
    return { match: copy(this.matches.get(id) ?? null), participants: copy(this.participants.get(id) ?? []) };
  }

  // ---- players and tokens ----

  async createPlayer(player: PlayerRecord): Promise<void> {
    this.players.set(player.id, copy(player));
  }

  async playerById(id: string): Promise<PlayerRecord | null> {
    const player = this.players.get(id);
    return player ? copy(player) : null;
  }

  async updatePlayer(player: PlayerRecord): Promise<void> {
    this.players.set(player.id, copy(player));
  }

  async issueToken(token: TokenRecord): Promise<void> {
    this.tokensByHash.set(token.tokenHash, copy(token));
  }

  async playerByTokenHash(tokenHash: string): Promise<PlayerRecord | null> {
    const token = this.tokensByHash.get(tokenHash);
    if (!token || token.revokedAt !== null) return null;
    const player = this.players.get(token.playerId);
    return player ? copy(player) : null;
  }

  /** Accounts (docs/online/ACCOUNTS.md): sign a player out of every device but one. */
  async revokeTokensOfPlayer(playerId: string, keepTokenHash: string, now: number): Promise<number> {
    let n = 0;
    for (const t of this.tokensByHash.values()) {
      if (t.playerId === playerId && t.tokenHash !== keepTokenHash && t.revokedAt === null) {
        t.revokedAt = now;
        n += 1;
      }
    }
    return n;
  }

  // ---- offline record (migration 0022) ----

  async offlineSummaryOf(playerId: string): Promise<OfflineSummary> {
    return aggregateOfflineStats([...(this.offlineByPlayer.get(playerId)?.values() ?? [])]);
  }

  async mergeOfflineStats(playerId: string, counters: OfflineCounters, _now: number): Promise<OfflineSummary> {
    // No await between the read and the write, so the merge is atomic exactly like the SQL upsert.
    const devices = this.offlineByPlayer.get(playerId) ?? new Map<string, OfflineCounters>();
    const stored = devices.get(counters.deviceId);
    devices.set(counters.deviceId, copy(stored ? mergeOfflineCounters(stored, counters) : counters));
    this.offlineByPlayer.set(playerId, devices);
    return aggregateOfflineStats([...devices.values()]);
  }

  async accountCampaignProgressOf(playerId: string): Promise<AccountCampaignProgressWire | null> {
    const stored = this.campaignProgressByPlayer.get(playerId);
    return stored ? copy(stored) : null;
  }

  async accountGuideOf(playerId: string): Promise<AccountGuideWire | null> {
    const stored = this.guideByPlayer.get(playerId);
    return stored ? copy(stored) : null;
  }

  async mergeAccountGuide(playerId: string, incoming: AccountGuideWire, _now: number): Promise<AccountGuideWire> {
    const stored = this.guideByPlayer.get(playerId);
    const kept = stored ? mergeAccountGuide(stored, incoming) : mergeAccountGuide({ seen: [], games: 0 }, incoming);
    this.guideByPlayer.set(playerId, copy(kept));
    return copy(kept);
  }

  async accountPrefsOf(playerId: string): Promise<PrefsDoc | null> {
    const stored = this.prefsByPlayer.get(playerId);
    return stored ? copy(stored) : null;
  }

  async mergeAccountPrefs(playerId: string, incoming: PrefsDoc, now: number): Promise<PrefsDoc> {
    const kept = mergePrefs(this.prefsByPlayer.get(playerId) ?? EMPTY_PREFS, incoming, now);
    this.prefsByPlayer.set(playerId, copy(kept));
    return copy(kept);
  }

  async recordActivity(playerId: string, input: ActivityInput, now: number): Promise<void> {
    if (!this.players.has(playerId)) return;
    const days = this.activityDays.get(playerId) ?? new Set<string>();
    for (const day of input.days) days.add(day);
    this.activityDays.set(playerId, days);
    const marks = this.activityMilestones.get(playerId) ?? new Map<string, number>();
    for (const m of input.milestones) if (!marks.has(m.name)) marks.set(m.name, m.at);
    this.activityMilestones.set(playerId, marks);
    if (!this.activitySources.has(playerId)) {
      this.activitySources.set(playerId, { source: input.source, referrer: input.referrer, firstAt: now });
    }
  }

  async mergeAccountCampaignProgress(
    playerId: string,
    incoming: AccountCampaignProgressWire,
    _now: number,
  ): Promise<AccountCampaignProgressWire> {
    const stored = this.campaignProgressByPlayer.get(playerId);
    const kept = stored ? furtherAheadWire(stored, incoming) : incoming;
    if (stored && kept === stored) return copy(stored);
    this.campaignProgressByPlayer.set(playerId, copy(kept));
    return copy(kept);
  }

  // ---- matches ----

  async createMatch(match: MatchRecord): Promise<{ ok: true } | Fail> {
    if (this.inviteIndex.has(match.inviteCode)) return { ok: false, code: 'DUPLICATE_INVITE_CODE', reason: 'Invite code already exists.' };
    this.matches.set(match.id, copy({ ...match, openQueue: !!match.openQueue }));
    this.inviteIndex.set(match.inviteCode, match.id);
    this.participants.set(match.id, []);
    this.moves.set(match.id, []);
    return { ok: true };
  }

  /** finished match id → its rematch's id (migration 0015's unique `matches.rematch_of`). */
  private readonly rematches = new Map<string, string>();

  async createRematch(match: MatchRecord, rematchOf: string, playerId: string, now: number): Promise<{ ok: true } | Fail> {
    // No await between the check and the writes: Node's event loop makes this all-or-nothing, the
    // same guarantee the Postgres store gets from its transaction and unique index.
    if (this.rematches.has(rematchOf)) return { ok: false, code: 'REMATCH_EXISTS', reason: 'A rematch already exists.' };
    if (this.inviteIndex.has(match.inviteCode)) return { ok: false, code: 'DUPLICATE_INVITE_CODE', reason: 'Invite code already exists.' };
    this.matches.set(match.id, copy({ ...match, openQueue: !!match.openQueue }));
    this.inviteIndex.set(match.inviteCode, match.id);
    this.participants.set(match.id, [{ matchId: match.id, playerId, seat: 0, joinedAt: now, lastSeenAt: now }]);
    this.moves.set(match.id, []);
    this.rematches.set(rematchOf, match.id);
    return { ok: true };
  }

  async rematchOf(finishedMatchId: string): Promise<MatchRecord | null> {
    const id = this.rematches.get(finishedMatchId);
    const match = id ? this.matches.get(id) : undefined;
    return match ? copy(match) : null;
  }

  async findOpenQueueMatch(playerId: string): Promise<MatchRecord | null> {
    const waiting = [...this.matches.values()]
      .filter((m) => m.status === 'waiting' && m.openQueue)
      .sort((a, b) => a.createdAt - b.createdAt);
    for (const match of waiting) {
      const parts = this.participants.get(match.id) ?? [];
      if (parts.some((p) => p.playerId === playerId)) continue;
      if (parts.length === 1) return copy(match);
    }
    return null;
  }

  /** Raw (non-copied) own-parked lookup for the synchronous critical sections below. */
  private ownParked(playerId: string): MatchRecord | null {
    const own = [...this.matches.values()]
      .filter((m) => m.status === 'waiting' && m.openQueue)
      .filter((m) => (this.participants.get(m.id) ?? []).some((p) => p.playerId === playerId))
      .sort((a, b) => a.createdAt - b.createdAt);
    return own[0] ?? null;
  }

  async openQueueMatchOfPlayer(playerId: string): Promise<MatchRecord | null> {
    const own = this.ownParked(playerId);
    return own ? copy(own) : null;
  }

  private openMatchCountFor(playerId: string): number {
    let count = 0;
    for (const [matchId, list] of this.participants) {
      if (!list.some((p) => p.playerId === playerId)) continue;
      const match = this.matches.get(matchId);
      if (match && match.status !== 'finished') count += 1;
    }
    return count;
  }

  // Atomic in memory: no await runs between the checks and the writes (Node is single-threaded),
  // exactly like the Postgres adapter's advisory-locked transaction.
  async claimOpenQueueOrPark(input: {
    playerId: string;
    parked: MatchRecord;
    now: number;
    turnTimeoutMs: number;
    maxOpenMatches: number;
    presentSince?: number;
    liveWindowMs?: number;
    resumeMatchId?: string | null;
  }): Promise<OpenQueueSeat> {
    // 0. Lazily expire parked searches past their window so an expired search is never matched.
    for (const [id, match] of this.matches) {
      if (match.status === 'waiting' && match.expiresAt !== null && input.now > match.expiresAt) {
        this.matches.set(id, copy(finishExpiredWaiting(match, input.now)));
      }
    }

    // 1. RESUME (owner, 2026-11-12: "FIND OPPONENT ... both sat searching and never paired"): a
    // search that has already become an ACTIVE game is this player's game. Parking again here left
    // one device polling a brand-new empty match while its opponent sat in the real one. A game
    // that began as an INVITE is never resumed: an open invite is how a player still meets a
    // stranger, and one-game-per-pair is scoped to that pair, never global.
    // ONLY THE GAME THIS SEARCH JUST MADE (owner report, 2026-11-13: "Find opponent ... opens my
    // existing game with someone offline"): once this player has moved in it, it is an ordinary game
    // and a new Find starts a new search.
    const fromSearch = [...this.matches.values()]
      .filter((m) => m.status === 'active' && m.openQueue
        && (this.participants.get(m.id) ?? []).some((p) => p.playerId === input.playerId)
        && (input.resumeMatchId === undefined
          ? !(this.moves.get(m.id) ?? []).some((mv) => mv.playerId === input.playerId)
          : m.id === input.resumeMatchId))
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (fromSearch) {
      // A leftover solo search (rows the old behaviour left behind) is a duplicate of a search that
      // already paired: retire it so no stranger is ever seated in a game nobody will watch.
      const stale = this.ownParked(input.playerId);
      if (stale) {
        this.matches.delete(stale.id);
        this.inviteIndex.delete(stale.inviteCode);
        this.participants.delete(stale.id);
        this.moves.delete(stale.id);
      }
      const seat = (this.participants.get(fromSearch.id) ?? []).find((p) => p.playerId === input.playerId)!.seat;
      return { ok: true, match: copy(fromSearch), seat, paired: true, resumed: true };
    }

    const presentSince = input.presentSince ?? -Infinity;
    /** Waiting open-queue games this player may be seated in, oldest first. */
    const joinable = (present: boolean, exclude: string | null): MatchRecord[] =>
      [...this.matches.values()]
        .filter((m) => m.status === 'waiting' && m.openQueue && m.id !== exclude && (!present || m.updatedAt >= presentSince))
        .sort((a, b) => a.createdAt - b.createdAt)
        .filter((match) => {
          const parts = this.participants.get(match.id) ?? [];
          if (parts.length !== 1 || parts.some((p) => p.playerId === input.playerId)) return false;
          // ONE GAME PER PAIR (owner, 2026-11-09): never pair two players who already share an open game.
          const opener = parts[0]!.playerId;
          return ![...this.matches.values()].some((m) => m.id !== match.id && m.status !== 'finished'
            && (this.participants.get(m.id) ?? []).some((p) => p.playerId === input.playerId)
            && (this.participants.get(m.id) ?? []).some((p) => p.playerId === opener));
        });
    const othersWaiting = (exclude: string | null) =>
      [...this.matches.values()].filter((m) => m.status === 'waiting' && m.openQueue && m.id !== exclude
        && (this.participants.get(m.id) ?? []).length === 1
        && !(this.participants.get(m.id) ?? []).some((p) => p.playerId === input.playerId)).length;
    const seatInto = (match: MatchRecord): OpenQueueSeat => {
      const parts = this.participants.get(match.id) ?? [];
      const seat: Player = parts.some((p) => p.seat === 0) ? 1 : 0;
      this.participants.set(match.id, [
        ...parts,
        { matchId: match.id, playerId: input.playerId, seat, joinedAt: input.now, lastSeenAt: input.now },
      ]);
      const activated: MatchRecord = {
        ...match,
        status: 'active',
        updatedAt: input.now,
        turnTimeoutMs: input.turnTimeoutMs,
        turnDeadlineAt: input.now + input.turnTimeoutMs,
        turnStartRevision: match.revision,
        turnStartState: copy(match.state),
        expiresAt: null,
      };
      this.matches.set(match.id, copy(activated));
      return { ok: true, match: copy(activated), seat, paired: true };
    };

    // Fresh taps and already parked searchers must use the same shared-game continuation.
    const continueShared = (): OpenQueueSeat | null => {
      for (const match of [...this.matches.values()].filter(m => m.status === 'waiting' && m.openQueue).sort((a,b) => a.createdAt - b.createdAt)) {
        // Only a searcher who is HERE now (owner report, 2026-11-13): a search left hours ago by someone
        // this player already plays must not send a fresh Find into their old game.
        if (match.updatedAt < presentSince) continue;
        const parts = this.participants.get(match.id) ?? [];
        if (parts.length !== 1 || parts.some((p) => p.playerId === input.playerId)) continue;
        const opener = parts[0]!.playerId;
        const shared = [...this.matches.values()]
          .filter((m) => m.id !== match.id && m.status !== 'finished'
            && (this.participants.get(m.id) ?? []).some((p) => p.playerId === input.playerId)
            && (this.participants.get(m.id) ?? []).some((p) => p.playerId === opener))
          .sort((x, y) => y.updatedAt - x.updatedAt)[0];
        if (!shared) continue;
        this.matches.delete(match.id);
        this.inviteIndex.delete(match.inviteCode);
        this.participants.delete(match.id);
        this.moves.delete(match.id);
        const own = this.ownParked(input.playerId);
        if (own) {
          this.matches.delete(own.id);
          this.inviteIndex.delete(own.inviteCode);
          this.participants.delete(own.id);
          this.moves.delete(own.id);
        }
        const touched: MatchRecord = { ...shared, updatedAt: input.now };
        this.matches.set(shared.id, copy(touched));
        const seat = (this.participants.get(shared.id) ?? []).find((p) => p.playerId === input.playerId)!.seat;
        return { ok: true, match: copy(touched), seat, paired: true, continued: true, wakeMatchIds: own ? [match.id,own.id] : [match.id] };
      }
      return null;
    };

    // 2. Already parked: this repeat Find is the HEARTBEAT. It refreshes the search (the player is
    // here), and once the live window has passed it may join an open game someone left earlier,
    // retiring its own search in the same step. Otherwise the same search comes back: a re-tap never
    // creates a second entry.
    const own = this.ownParked(input.playerId);
    if (own) {
      const touched: MatchRecord = { ...own, updatedAt: Math.max(own.updatedAt, input.now) };
      this.matches.set(own.id, copy(touched));
      const live = input.liveWindowMs !== undefined && input.now - own.createdAt < input.liveWindowMs;
      const other = joinable(live, own.id)[0];
      if (other) {
        this.matches.delete(own.id);
        this.inviteIndex.delete(own.inviteCode);
        this.participants.delete(own.id);
        this.moves.delete(own.id);
        return seatInto(other);
      }
      const continued = continueShared();
      if (continued) return continued;
      const seat = (this.participants.get(own.id) ?? []).find((p) => p.playerId === input.playerId)!.seat;
      return { ok: true, match: copy(touched), seat, paired: false, othersWaiting: othersWaiting(own.id) };
    }

    // 3. CAP, read once: the limit forbids joining a FRESH search or parking (both add an open
    // match). It never forbids continuing a game the searchers already share (step 4b below).
    const atCap = this.openMatchCountFor(input.playerId) >= input.maxOpenMatches;

    // 4. Join the oldest PRESENT waiting open-queue match with one free seat (FIFO), atomically. A
    // fresh search never joins a game whose owner is away: that waits for the heartbeat after the
    // live window (step 2).
    const first = joinable(input.liveWindowMs !== undefined, null)[0];
    if (first) {
      if (atCap) {
        return { ok: false, code: 'TOO_MANY_MATCHES', reason: 'Finish or leave a match before starting another.' };
      }
      return seatInto(first);
    }

    const continued = continueShared();
    if (continued) return continued;

    // 5. Nobody is waiting: park the player's search (unless the cap forbids one more open game).
    if (atCap) {
      return { ok: false, code: 'TOO_MANY_MATCHES', reason: 'Finish or leave a match before starting another.' };
    }
    if (this.inviteIndex.has(input.parked.inviteCode)) {
      return { ok: false, code: 'DUPLICATE_INVITE_CODE', reason: 'Invite code already exists.' };
    }
    const parked = { ...input.parked, openQueue: true };
    this.matches.set(parked.id, copy(parked));
    this.inviteIndex.set(parked.inviteCode, parked.id);
    this.participants.set(parked.id, [
      { matchId: parked.id, playerId: input.playerId, seat: 0, joinedAt: input.now, lastSeenAt: input.now },
    ]);
    this.moves.set(parked.id, []);
    return { ok: true, match: copy(parked), seat: 0, paired: false, othersWaiting: othersWaiting(parked.id) };
  }

  async cancelOpenQueueMatch(playerId: string, _now: number): Promise<boolean> {
    const own = this.ownParked(playerId);
    if (!own) return false;
    const parts = this.participants.get(own.id) ?? [];
    if (parts.length !== 1 || !parts.some((p) => p.playerId === playerId)) return false;
    this.matches.delete(own.id);
    this.inviteIndex.delete(own.inviteCode);
    this.participants.delete(own.id);
    this.moves.delete(own.id);
    return true;
  }

  async cancelWaitingMatch(playerId: string, matchId: string): Promise<boolean> {
    const match = this.matches.get(matchId);
    // Only a WAITING match the caller is the sole participant of: never an active/finished match
    // and never somebody else's. Retiring also drops the invite-code index entry, so no later join
    // can resolve the code.
    if (!match || match.status !== 'waiting') return false;
    const parts = this.participants.get(matchId) ?? [];
    if (parts.length !== 1 || parts[0]?.playerId !== playerId) return false;
    this.matches.delete(matchId);
    this.inviteIndex.delete(match.inviteCode);
    this.participants.delete(matchId);
    this.moves.delete(matchId);
    return true;
  }

  async discardUnplayed(matchId: string): Promise<boolean> {
    const match = this.matches.get(matchId);
    if (!match || match.revision !== 0 || match.status === 'finished') return false;
    this.matches.delete(matchId);
    this.inviteIndex.delete(match.inviteCode);
    this.participants.delete(matchId);
    this.moves.delete(matchId);
    return true;
  }

  async matchById(id: string): Promise<MatchRecord | null> {
    const match = this.matches.get(id);
    return match ? copy(match) : null;
  }

  async matchByInviteCode(code: string): Promise<MatchRecord | null> {
    const id = this.inviteIndex.get(code);
    if (!id) return null;
    return this.matchById(id);
  }

  async matchesOfPlayer(playerId: string): Promise<MatchRecord[]> {
    const out: MatchRecord[] = [];
    for (const [matchId, list] of this.participants) {
      if (!list.some((p) => p.playerId === playerId)) continue;
      const match = this.matches.get(matchId);
      if (match) out.push(copy(match));
    }
    return out;
  }

  async countOpenMatches(playerId: string): Promise<number> {
    return (await this.matchesOfPlayer(playerId)).filter((m) => m.status !== 'finished').length;
  }

  async listMatchesForPlayer(playerId: string, finished?: number): Promise<MatchListRow[]> {
    const out: MatchListRow[] = [];
    for (const [matchId, list] of this.participants) {
      const mine = list.find((p) => p.playerId === playerId);
      if (!mine) continue;
      const match = this.matches.get(matchId);
      if (!match) continue;
      const opp = list.find((p) => p.playerId !== playerId) ?? null;
      const oppPlayer = opp ? this.players.get(opp.playerId) : null;
      const again = match.status === 'finished' ? await this.rematchOf(matchId) : null;
      const waiting = again?.status === 'waiting' ? ((await this.participantOf(again.id, playerId)) ? 'mine' as const : 'theirs' as const) : null;
      out.push({
        ...(waiting ? { rematch: waiting } : {}),
        match: copy(match),
        mySeat: mine.seat,
        lastSeenAt: mine.lastSeenAt,
        opponentId: opp?.playerId ?? null,
        opponentName: oppPlayer?.displayName ?? null,
      });
    }
    if (finished === undefined) return out;
    const newest = new Set(out.filter((r) => r.match.status === 'finished').sort((a, b) => b.match.updatedAt - a.match.updatedAt).slice(0, finished));
    return out.filter((r) => r.match.status !== 'finished' || r.rematch !== undefined || newest.has(r));
  }

  async headToHead(viewerId: string, opponentId: string): Promise<HeadToHead> {
    const seen = new Set<string>();
    let games = 0;
    let youWins = 0;
    let themWins = 0;
    let draws = 0;
    for (const [matchId, list] of this.participants) {
      if (seen.has(matchId)) continue;
      const me = list.find((p) => p.playerId === viewerId);
      const them = list.find((p) => p.playerId === opponentId);
      if (!me || !them || list.length !== 2) continue;
      const match = this.matches.get(matchId);
      if (!match || match.status !== 'finished' || !match.result) continue;
      seen.add(matchId);
      games += 1;
      const winner = match.result.winner;
      if (winner === null) draws += 1;
      else if (winner === me.seat) youWins += 1;
      else themWins += 1;
    }
    return { games, youWins, themWins, draws };
  }

  async addParticipant(participant: Participant): Promise<{ ok: true } | Fail> {
    const list = this.participants.get(participant.matchId) ?? [];
    if (list.some((p) => p.playerId === participant.playerId)) return { ok: false, code: 'ALREADY_JOINED', reason: 'Already in this match.' };
    if (list.some((p) => p.seat === participant.seat)) return { ok: false, code: 'SEAT_TAKEN', reason: 'That seat is taken.' };
    if (list.length >= 2) return { ok: false, code: 'MATCH_FULL', reason: 'This match is full.' };
    list.push(copy(participant));
    this.participants.set(participant.matchId, list);
    return { ok: true };
  }

  async participantsOf(matchId: string): Promise<Participant[]> {
    return copy(this.participants.get(matchId) ?? []);
  }

  async activateMatch(matchId: string, now: number, turnTimeoutMs: number): Promise<MatchRecord | null> {
    const match = this.matches.get(matchId);
    if (!match) return null;
    if (match.status !== 'waiting') return copy(match);
    const next: MatchRecord = {
      ...match,
      status: 'active',
      updatedAt: now,
      turnTimeoutMs,
      turnDeadlineAt: now + turnTimeoutMs,
      turnStartRevision: match.revision,
      turnStartState: copy(match.state),
      expiresAt: null,
    };
    this.matches.set(matchId, copy(next));
    return copy(next);
  }

  async participantOf(matchId: string, playerId: string): Promise<Participant | null> {
    const found = (this.participants.get(matchId) ?? []).find((p) => p.playerId === playerId);
    return found ? copy(found) : null;
  }

  async touchParticipant(matchId: string, playerId: string, now: number): Promise<void> {
    const list = this.participants.get(matchId);
    if (!list) return;
    const idx = list.findIndex((p) => p.playerId === playerId);
    if (idx < 0) return;
    list[idx] = { ...list[idx]!, lastSeenAt: now };
  }

  async ping(): Promise<void> {
    // In-memory: nothing to reach; always "healthy".
  }

  async movesOf(matchId: string, sinceRevision: number): Promise<MoveRecord[]> {
    return copy((this.moves.get(matchId) ?? []).filter((m) => m.revision > sinceRevision));
  }

  async movesOfMatches(matchIds: readonly string[]): Promise<MoveRecord[]> {
    // One pass over the requested matches, mirroring the single `= any(...)` statement.
    return copy(matchIds.flatMap((id) => this.moves.get(id) ?? []));
  }

  async applyExpiry(matchId: string, now: number): Promise<MatchRecord | null> {
    const match = this.matches.get(matchId);
    if (!match) return null;
    const next = this.expiryDecision(match, now);
    if (next !== match) this.matches.set(matchId, copy(next));
    return copy(next);
  }

  private expiryDecision(match: MatchRecord, now: number): MatchRecord {
    if (match.status === 'active' && !match.liveManaged && match.turnDeadlineAt !== null && now > match.turnDeadlineAt) {
      // The single decision point: spare the seat its first timeout, or finish on a later one.
      const seat = match.state.actor;
      return hasGrace(match, seat) ? spendGrace(match, seat, now) : finishTimeout(match, now);
    }
    if (match.status === 'waiting' && match.expiresAt !== null && now > match.expiresAt) {
      return finishExpiredWaiting(match, now);
    }
    return match;
  }

  async resignMatch(matchId: string, playerId: string, now: number, result: OnlineGameResult): Promise<MatchRecord | null> {
    const match = this.matches.get(matchId);
    if (!match) return null;
    const participants = this.participants.get(matchId) ?? [];
    if (!participants.some((p) => p.playerId === playerId)) return null;
    if (match.status === 'finished') return copy(match);
    const next: MatchRecord = {
      ...match,
      status: 'finished',
      result,
      turnDeadlineAt: null,
      expiresAt: null,
      turnStartState: copy(match.state),
      turnStartRevision: match.revision,
      updatedAt: now,
      finishedAt: now,
    };
    this.matches.set(matchId, copy(next));
    return copy(next);
  }

  /**
   * Admin/dev-only listings. Deliberately NOT part of the `Storage` port: the game never lists
   * every player or every match, and widening the port for a dashboard would invite exactly that.
   * Used by the in-memory admin store (`server/src/admin/memory.ts`) and the local dev server.
   */
  allPlayers(): PlayerRecord[] {
    return [...this.players.values()].map(copy);
  }

  allMatches(): MatchRecord[] {
    return [...this.matches.values()].map(copy);
  }

  /**
   * Rewrite ONE match's turn deadline (and mark it active). A test/e2e helper for shaping "an
   * overdue match" without waiting real time — the production deadline is owned by the service, and
   * nothing in `src/` or `server/src/` outside tests calls this.
   */
  async setTurnDeadline(matchId: string, deadline: number): Promise<void> {
    const match = this.matches.get(matchId);
    if (!match) return;
    this.matches.set(matchId, copy({ ...match, status: 'active', turnDeadlineAt: deadline }));
  }

  async sweep(now: number, guestMaxAgeMs: number): Promise<SweepResult> {
    let timedOut = 0;
    let expiredWaiting = 0;
    const graceExtendedIds: string[] = [];
    const timedOutIds: string[] = [];
    for (const [id, match] of this.matches) {
      const next = this.expiryDecision(match, now);
      if (next === match) continue;
      this.matches.set(id, copy(next));
      if (next.status === 'finished' && match.status === 'active') {
        timedOut += 1;
        timedOutIds.push(id);
      } else if (next.status === 'finished' && match.status === 'waiting') {
        expiredWaiting += 1;
        timedOutIds.push(id);
      } else if (match.status === 'active' && next.graceUsed[0] !== match.graceUsed[0]) graceExtendedIds.push(id);
      else if (match.status === 'active' && next.graceUsed[1] !== match.graceUsed[1]) graceExtendedIds.push(id);
    }
    let deletedGuests = 0;
    for (const [id, player] of [...this.players]) {
      if (player.kind !== 'guest') continue;
      if (now - player.createdAt < guestMaxAgeMs) continue;
      const inMatch = [...this.participants.values()].some((list) => list.some((p) => p.playerId === id));
      if (inMatch) continue;
      this.players.delete(id);
      this.activityDays.delete(id);
      this.activityMilestones.delete(id);
      this.activitySources.delete(id);
      for (const [hash, token] of [...this.tokensByHash]) {
        if (token.playerId === id) this.tokensByHash.delete(hash);
      }
      deletedGuests += 1;
    }
    // Housekeeping also trims finished matches — but never a player's newest ten, and never one
    // younger than the age floor (server/src/retention.ts owns the rule).
    const prunedMatches = await this.pruneFinished(now);
    return { timedOut, expiredWaiting, deletedGuests, graceExtended: graceExtendedIds.length, graceExtendedIds, timedOutIds, prunedMatches };
  }

  async finishedMatches(): Promise<RetentionRow[]> {
    const rows: RetentionRow[] = [];
    for (const match of this.matches.values()) {
      if (match.status !== 'finished' || match.finishedAt === null) continue;
      rows.push({
        id: match.id,
        finishedAt: match.finishedAt,
        players: (this.participants.get(match.id) ?? []).map((p) => p.playerId),
      });
    }
    return rows;
  }

  async deleteFinished(ids: readonly string[]): Promise<number> {
    let deleted = 0;
    for (const id of ids) {
      const match = this.matches.get(id);
      // Scoped: the retention rule only ever offers finished matches, and this refuses anything
      // else even if a caller gets it wrong.
      if (!match || match.status !== 'finished') continue;
      this.matches.delete(id);
      this.inviteIndex.delete(match.inviteCode);
      this.participants.delete(id);
      this.moves.delete(id);
      deleted += 1;
    }
    return deleted;
  }

  /** The one retention pass, shared in shape with the Postgres adapter. */
  private async pruneFinished(now: number): Promise<number> {
    const rows = await this.finishedMatches();
    const doomed = prunableMatches(rows, now);
    return doomed.length ? this.deleteFinished(doomed) : 0;
  }

  /**
   * TEST/e2e helper: mark a match finished at `at` without playing it out, so the retention rule can
   * be exercised on a fifteen-match history without fifteen real games. Nothing outside tests calls
   * it (the same shape as `setTurnDeadline` above).
   */
  async seedFinished(matchId: string, at: number): Promise<void> {
    const match = this.matches.get(matchId);
    if (!match) return;
    this.matches.set(matchId, copy({ ...match, status: 'finished', finishedAt: at, turnDeadlineAt: null, updatedAt: at }));
  }

  async hitRateLimit(bucket: string, windowStart: number, max: number): Promise<{ ok: boolean; count: number }> {
    const key = `${bucket}@${windowStart}`;
    const cur = this.rateLimits.get(key) ?? { windowStart, count: 0 };
    const count = cur.count + 1;
    this.rateLimits.set(key, { windowStart, count });
    return { ok: count <= max, count };
  }

  async createLinkCode(code: DeviceLinkCode): Promise<void> {
    this.linkCodes.set(code.codeHash, copy(code));
  }

  async redeemLinkCode(codeHash: string, now: number): Promise<{ playerId: string } | null> {
    const row = this.linkCodes.get(codeHash);
    if (!row || row.usedAt !== null || now > row.expiresAt) return null;
    this.linkCodes.set(codeHash, { ...row, usedAt: now });
    return { playerId: row.playerId };
  }

  /** Live duels (server/src/live/memory.ts): a synchronous read and clock write for its atomic step. */
  livePeek = (id: string): MatchRecord | null => this.matches.get(id) ?? null;
  liveSetClock(id: string, patch: Partial<Pick<MatchRecord, 'turnTimeoutMs' | 'turnDeadlineAt' | 'liveManaged'>>): void {
    const m = this.matches.get(id);
    if (m) this.matches.set(id, copy({ ...m, ...patch }));
  }

  // ---- the atomic commit pipeline (no awaits inside: one synchronous critical section) ----

  async commitMove(input: CommitInput): Promise<CommitResult> {
    return this.runCommit({
      matchId: input.matchId,
      playerId: input.playerId,
      expectedRevision: input.expectedRevision,
      requestId: input.requestId,
      now: input.now,
      batch: false,
      steps: 1,
      decideAt: (match, seat) => input.decide({ match, seat }),
    });
  }

  async commitBatch(input: CommitBatchInput): Promise<CommitResult> {
    return this.runCommit({
      matchId: input.matchId,
      playerId: input.playerId,
      expectedRevision: input.expectedRevision,
      requestId: input.requestId,
      now: input.now,
      batch: true,
      steps: input.actions.length,
      decideAt: (match, seat, index) => input.decideOne({ match, seat, action: input.actions[index]! }),
    });
  }

  private runCommit(input: {
    matchId: string;
    playerId: string;
    expectedRevision: number;
    requestId: string;
    now: number;
    batch: boolean;
    steps: number;
    decideAt: (match: MatchRecord, seat: Player, index: number) => import('./types.js').Decision;
  }): CommitResult {
    let stored = this.matches.get(input.matchId);
    if (!stored) return { ok: false, code: 'MATCH_NOT_FOUND', reason: 'Unknown match.' };

    // ONE expiry decision point inside the lock.
    stored = this.expiryDecision(stored, input.now);
    this.matches.set(input.matchId, copy(stored));

    // Identity and idempotency come BEFORE the lifecycle checks: a client that retries the very
    // request that ended the game (its requestId is stable) must get the stored outcome back, not a
    // confusing MATCH_FINISHED. A *new* request on a finished match is still rejected below.
    const participants = this.participants.get(input.matchId) ?? [];
    const participant = participants.find((p) => p.playerId === input.playerId);
    if (!participant) return { ok: false, code: 'NOT_A_PARTICIPANT', reason: 'You are not in this match.' };
    const seat: Player = participant.seat;

    const log = this.moves.get(input.matchId) ?? [];
    const priorKey = input.batch ? `${input.requestId}#0` : input.requestId;
    const prior = log.find((m) => m.requestId === priorKey);
    if (prior) {
      if (prior.seat !== seat) return { ok: false, code: 'REQUEST_ID_CONFLICT', reason: 'That request id belongs to another move.' };
      const batchMoves = input.batch
        ? log.filter((m) => m.requestId.startsWith(`${input.requestId}#`))
        : [prior];
      const last = batchMoves[batchMoves.length - 1]!;
      return { ok: true, replayed: true, match: copy(stored), move: copy(last), moves: copy(batchMoves) };
    }

    if (stored.status === 'finished' && stored.result?.reason === 'timeout') {
      return { ok: false, code: 'TIMED_OUT', reason: 'This turn timed out.' };
    }
    if (stored.status === 'finished') {
      return { ok: false, code: 'MATCH_FINISHED', reason: 'This match is over.' };
    }
    if (stored.status === 'waiting') {
      return { ok: false, code: 'MATCH_NOT_ACTIVE', reason: 'Waiting for an opponent to join.' };
    }

    for (const m of log) {
      if (m.requestId === input.requestId || m.requestId.startsWith(`${input.requestId}#`)) {
        if (m.seat !== seat) return { ok: false, code: 'REQUEST_ID_CONFLICT', reason: 'That request id belongs to another move.' };
      }
    }

    if (stored.revision !== input.expectedRevision) {
      return { ok: false, code: 'STALE_REVISION', reason: `Expected revision ${input.expectedRevision}, current is ${stored.revision}.` };
    }

    const applied: MoveRecord[] = [];
    let current = stored;

    for (let i = 0; i < input.steps; i++) {
      // The game can end *inside* a batch: the browser sends [...draft, EndAct], and a
      // Strangle-winning Bloom is a draft action. Apply the move that ended the game and drop
      // the rest of the turn instead of rejecting the whole batch (which lost the winning move
      // and left the match active forever). A batch that starts on a finished match is still
      // rejected above, before the loop.
      if (current.status === 'finished') break;
      const decision = input.decideAt(copy(current), seat, i);
      if (decision.kind === 'reject') return { ok: false, code: decision.code, reason: decision.reason };

      const revision = current.revision + 1;
      const requestId = input.batch ? `${input.requestId}#${i}` : input.requestId;
      const move: MoveRecord = {
        matchId: input.matchId,
        revision,
        seat,
        playerId: input.playerId,
        action: decision.action,
        events: decision.events,
        requestId,
        createdAt: input.now,
      };
      applied.push(move);

      let turnDeadlineAt = current.turnDeadlineAt;
      let turnStartRevision = current.turnStartRevision;
      let turnStartState = current.turnStartState;
      if (decision.status === 'finished') {
        turnDeadlineAt = null;
        turnStartRevision = revision;
        turnStartState = copy(decision.nextState);
      } else {
        if (decision.advanceTurnBoundary) {
          turnStartRevision = revision;
          turnStartState = copy(decision.nextState);
        }
        if (decision.refreshDeadline) {
          turnDeadlineAt = input.now + current.turnTimeoutMs;
        }
      }

      current = {
        ...current,
        revision,
        state: decision.nextState,
        status: decision.status,
        result: decision.result,
        updatedAt: input.now,
        finishedAt: decision.status === 'finished' ? input.now : current.finishedAt,
        turnDeadlineAt,
        turnStartRevision,
        turnStartState,
      };
    }

    this.matches.set(input.matchId, copy(current));
    this.moves.set(input.matchId, [...log, ...applied.map(copy)]);
    const last = applied[applied.length - 1]!;
    return { ok: true, replayed: false, match: copy(current), move: copy(last), moves: copy(applied) };
  }
}
