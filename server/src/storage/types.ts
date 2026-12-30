// The storage port. Every implementation must provide the same atomicity contract for
// `commitMove`: no two moves may be applied on the same revision, and a repeated requestId must
// return the original outcome without applying again.
import type { Action, Event, Player, RulesConfig, State } from '../../../src/engine/index.js';
import type { AccountCampaignProgressWire } from '../account-campaign-progress.js';
import type { AccountGuideWire } from '../account-guide.js';
import type { PrefsDoc } from '../account-prefs.js';
import type { ActivityInput } from '../activity.js';
import type { HeadToHead, MatchStatus, OfflineCounters, OfflineSummary, OnlineGameResult, PlayerSummary } from '../protocol.js';
import type { RetentionRow } from '../retention.js';

export type PlayerRecord = {
  id: string;
  kind: 'guest' | 'account';
  displayName: string | null;
  createdAt: number;
  upgradedAt: number | null;
  /**
   * Permanent "test/verification traffic" marker (migration 0013). Read-only here: the game never
   * sets it, the admin dashboard hides marked rows, and only `server/scripts` tooling flips it by
   * direct SQL. Absent/false means a real player.
   */
  isTest?: boolean;
  /**
   * Why `isTest` was set, written by the tool that set it (a harness at creation, or the backfill
   * that recognised a CI burst). Shown beside the account on the Bots tab so the owner can judge it.
   * Null when nothing recorded a reason; never invented.
   */
  testReason?: string | null;
  /**
   * The owner's correction (migration 0016): `false` = always a real person, `true` = always a bot,
   * absent/null = follow `isTest`. Every admin read treats this as part of the test marker.
   */
  testOverride?: boolean | null;
  /**
   * Chat paused by the owner until this time (migration 0025, server/src/chat/silence.ts). Absent or
   * null: chat is open. Written only by the admin moderation route; play is never affected.
   */
  chatSilencedUntil?: number | null;
};

export type TokenRecord = {
  id: string;
  playerId: string;
  tokenHash: string;
  createdAt: number;
  revokedAt: number | null;
};

export type MatchRecord = {
  id: string;
  inviteCode: string;
  /** Immutable: the ruleset this match was created under. Never reinterpreted later. */
  rulesVersion: string;
  /** Immutable: server-chosen seed the deal follows from. */
  seed: number;
  /** Immutable: the opening configuration snapshot. */
  config: RulesConfig;
  /** Immutable: the seat that moves first, from the engine lottery. */
  startingPlayer: Player;
  status: MatchStatus;
  /** Monotonic revision; incremented by exactly one per committed move. */
  revision: number;
  /** AUTHORITATIVE state. Never sent to a client; only `viewFor` projections are. */
  state: State;
  result: OnlineGameResult | null;
  createdAt: number;
  updatedAt: number;
  finishedAt: number | null;
  /** Epoch ms when the acting seat's clock expires; null when waiting/finished. */
  turnDeadlineAt: number | null;
  /** Snapshot of the turn timeout used for this match (config changes never alter it). */
  turnTimeoutMs: number;
  /** Per-seat count of grace periods already spent in this match (index = seat). */
  graceUsed: [number, number];
  /** Snapshot of the per-player grace allowance for this match. */
  gracePeriods: number;
  /** Snapshot of how far one grace extends the deadline (defaults to turnTimeoutMs). */
  graceExtensionMs: number;
  /** Revision of the last completed turn boundary. */
  turnStartRevision: number;
  /** Authoritative state at the last turn boundary (server-only; drives opponent views). */
  turnStartState: State | null;
  /** When a waiting match expires unused. */
  expiresAt: number | null;
  /** Phase 7: waiting match is in the Find Opponent pool (not invite-only). */
  openQueue: boolean;
  /** Live duels own this match's deadline (server/src/live/): the 24-hour grace/timeout rule skips it. */
  liveManaged?: boolean;
  /**
   * Permanent "test/verification traffic" marker (migration 0013). Same rules as
   * `PlayerRecord.isTest`: never written by the game, only read by the admin dashboard.
   */
  isTest?: boolean;
  /**
   * What kind of duel this is (migration 0014): `duel` is the ordinary match, `territory` is the
   * linked duel a Territory challenge creates. Absent on historical rows means `duel`.
   */
  kind?: 'duel' | 'territory';
};

export type Participant = {
  matchId: string;
  playerId: string;
  seat: Player;
  joinedAt: number;
  lastSeenAt: number;
};

export type MoveRecord = {
  matchId: string;
  revision: number;
  seat: Player;
  playerId: string;
  action: Action;
  /** The raw events of this move (server-side). Filtered per player before sending. */
  events: Event[];
  requestId: string;
  createdAt: number;
};

export type DeviceLinkCode = {
  id: string;
  codeHash: string;
  playerId: string;
  createdAt: number;
  expiresAt: number;
  usedAt: number | null;
};

export type Fail = { ok: false; code: string; reason: string };

/**
 * The outcome of one atomic Find-Opponent step (Phase 7 open queue).
 *
 * `paired` is true when the player joined an existing parked search; false when they parked
 * (a brand-new parked match) or were already parked (their own match is returned unchanged, so a
 * repeated tap is idempotent and never creates a second entry).
 */
export type OpenQueueSeat =
  | { ok: true; match: MatchRecord; seat: Player; paired: boolean;
      /** The searcher met someone they already share an open game with: `match` is THAT game. */
      continued?: boolean;
      /** Retired search topics to wake, so their pages can read and open the continued game. */
      wakeMatchIds?: readonly string[];
      /** The player's earlier search has already become `match` (an active game); nothing new was
       * created. A repeat Find from either device lands here instead of starting a second search. */
      resumed?: boolean;
      /** Other open-queue games waiting for a second player (not this player's, one seat filled). */
      othersWaiting?: number }
  | Fail;

/** What the rules layer decided for one submitted action, computed inside the atomic section. */
export type Decision =
  | { kind: 'reject'; code: string; reason: string }
  | {
      kind: 'apply';
      nextState: State;
      events: Event[];
      action: Action;
      status: MatchStatus;
      result: OnlineGameResult | null;
      /** When true, refresh turn_deadline_at from now + turnTimeoutMs for the new actor. */
      refreshDeadline: boolean;
      /** When true, replace turn_start_state/revision with the post-action state. */
      advanceTurnBoundary: boolean;
    };

export type CommitInput = {
  matchId: string;
  playerId: string;
  expectedRevision: number;
  /** Base request id (batch uses `${requestId}#${index}` for each move row). */
  requestId: string;
  now: number;
  /**
   * Called inside the lock after the participant, idempotency and revision checks. Must be
   * synchronous so the whole decision+write is one atomic step.
   */
  decide: (ctx: { match: MatchRecord; seat: Player }) => Decision;
};

export type CommitBatchInput = {
  matchId: string;
  playerId: string;
  expectedRevision: number;
  requestId: string;
  now: number;
  actions: readonly Action[];
  decideOne: (ctx: { match: MatchRecord; seat: Player; action: Action }) => Decision;
};

export type CommitResult =
  | { ok: true; replayed: boolean; match: MatchRecord; move: MoveRecord; moves: MoveRecord[] }
  | Fail;

export type SweepResult = {
  timedOut: number;
  expiredWaiting: number;
  deletedGuests: number;
  /** Active matches whose deadline was pushed forward by a spent grace (not finished). */
  graceExtended: number;
  /** The ids of those matches, so the caller can publish the state change. */
  graceExtendedIds: string[];
  /**
   * The ids of the matches this sweep just FINISHED by timeout, so the caller publishes the terminal
   * status on the same ping path a completed turn uses. Without it a timeout is only discovered by
   * each device's own poll, so a device could sit on a stale board until its next fetch.
   */
  timedOutIds: string[];
  /**
   * Finished matches housekeeping deleted under the replay retention rule this pass (never a
   * player's newest ten — see server/src/retention.ts). Additive: a caller that does not know the
   * field yet is unaffected.
   */
  prunedMatches?: number;
};

export type MatchListRow = {
  match: MatchRecord;
  mySeat: Player;
  lastSeenAt: number;
  opponentId: string | null;
  opponentName: string | null;
  /** A finished match whose rematch waits for its second player: whose press it waits on. */
  rematch?: 'mine' | 'theirs';
};

export interface Storage {
  createPlayer(player: PlayerRecord): Promise<void>;
  playerById(id: string): Promise<PlayerRecord | null>;
  updatePlayer(player: PlayerRecord): Promise<void>;
  issueToken(token: TokenRecord): Promise<void>;
  playerByTokenHash(tokenHash: string): Promise<PlayerRecord | null>;

  /**
   * The caller's OFFLINE record over every device (migration 0022), in ONE aggregate read: games,
   * wins and draws summed, `longestStreak` taken as the maximum per-device best. A player with no
   * rows reads all zeroes, and reading never creates a row.
   */
  offlineSummaryOf(playerId: string): Promise<OfflineSummary>;
  /**
   * Store ONE device's cumulative offline snapshot and return the fresh account aggregate. This is
   * an upsert that never lets a counter go down (`greatest`): counters are running totals, so a
   * stale or racing request may repeat progress but must not erase it.
   */
  mergeOfflineStats(playerId: string, counters: OfflineCounters, now: number): Promise<OfflineSummary>;

  /**
   * The account's campaign progress snapshot (migration 0023), or null when none was ever posted.
   * Never invents a place.
   */
  accountCampaignProgressOf(playerId: string): Promise<AccountCampaignProgressWire | null>;
  /**
   * Keep the further-ahead of the stored snapshot and `incoming`. Returns the stored row after the
   * merge. Seeds / Territory / achievements are untouched.
   */
  mergeAccountCampaignProgress(
    playerId: string,
    incoming: AccountCampaignProgressWire,
    now: number,
  ): Promise<AccountCampaignProgressWire>;

  /** The in-game guide's progress for this account (migration 0024), or null when none was posted. */
  accountGuideOf(playerId: string): Promise<AccountGuideWire | null>;
  /** Join `incoming` into the stored row (union of beats, higher count) and return the result. */
  mergeAccountGuide(playerId: string, incoming: AccountGuideWire, now: number): Promise<AccountGuideWire>;

  /** Settings, lesson progress and tips that follow the account (migration 0030), or null before a POST. */
  accountPrefsOf(playerId: string): Promise<PrefsDoc | null>;
  /** Join `incoming` into the stored copy (account-prefs.ts rules) and return the result. */
  mergeAccountPrefs(playerId: string, incoming: PrefsDoc, now: number): Promise<PrefsDoc>;

  /**
   * "Here today" days, first-session milestones and the first visit's source (migration 0032,
   * server/src/activity.ts). Idempotent: a day or milestone already recorded is kept (its first time),
   * and the source is written once, never overwritten.
   */
  recordActivity(playerId: string, input: ActivityInput, now: number): Promise<void>;

  createMatch(match: MatchRecord): Promise<{ ok: true } | Fail>;
  /**
   * Oldest waiting open-queue match that `playerId` is not already in, or null.
   * Read-only helper (used to assert the pool is empty); the pairing itself goes through
   * `claimOpenQueueOrPark`, which is one atomic step.
   */
  findOpenQueueMatch(playerId: string): Promise<MatchRecord | null>;

  /**
   * Phase 7 Find Opponent, atomic and race-safe. Inside one serialized section (in Postgres, a
   * transaction holding an advisory lock; in memory, a synchronous critical section):
   *
   *   1. an ACTIVE open-queue game the player is a seat of — the search they already started has
   *      been paired, so that game is returned with `paired: true, resumed: true` and no second
   *      search is created (owner, 2026-11-12: a repeat Find must never strand one device in a
   *      fresh empty match while its opponent sits in the real one). Games that began as INVITES
   *      are not resumed: an open invite must not stop a player meeting a stranger;
   *   2. else the player's own `waiting` open-queue match, if any — returned as-is so a repeated
   *      tap never creates a second parked entry (pairing with self is impossible);
   *   3. else the oldest `waiting` open-queue match with one free seat (FIFO) — the player is
   *      seated in the free seat and the match is activated in the same step, so two simultaneous
   *      searchers can never both claim it or both end up waiting;
   *   4. else, when the only waiting searcher already shares an open game with the player (owner,
   *      2026-11-11: one game per pair must not leave them waiting for each other forever), that
   *      search is retired, the shared game's `updatedAt` is set to now, and it is returned with
   *      `paired: true, continued: true`;
   *   5. else `parked` is inserted and the player is seated in seat 0.
   *
   * `maxOpenMatches` is the per-player cap on unfinished matches; a player at the cap is refused
   * (case 3 and 5) rather than silently parked or matched. Continuing or resuming a game creates
   * no match, so the cap never blocks it. `expiresAt` on `parked` is the parked-search expiry, set
   * by the caller from `waitingExpireMs`.
   */
  claimOpenQueueOrPark(input: {
    playerId: string;
    parked: MatchRecord;
    now: number;
    turnTimeoutMs: number;
    maxOpenMatches: number;
    /**
     * TIERS (owner, 2026-11-12). A waiting search whose `updatedAt` is at or after `presentSince` is
     * PRESENT (its page re-sent Find lately). A fresh search, and a search younger than
     * `liveWindowMs`, joins only a present one; an older search's repeat Find (the heartbeat) may
     * join any open game, retiring its own. A repeat Find refreshes the search's `updatedAt`.
     * Absent: every waiting search counts as present (the behaviour before tiers).
     */
    presentSince?: number;
    liveWindowMs?: number;
    /** null: fresh Find; id: recover only that search; absent: compatibility with older pages. */
    resumeMatchId?: string | null;
  }): Promise<OpenQueueSeat>;

  /** The player's own `waiting` open-queue match, or null. Used by cancel and idempotent re-taps. */
  openQueueMatchOfPlayer(playerId: string): Promise<MatchRecord | null>;

  /**
   * Cancel a parked search: delete the player's `waiting` open-queue match when they are its only
   * participant, so no later searcher can be matched into it. Never touches an `active`/`finished`
   * match. Returns true when a parked search was retired.
   */
  cancelOpenQueueMatch(playerId: string, now: number): Promise<boolean>;

  /**
   * Cancel (retire) ONE of the player's own `waiting` matches by id — the invite screen's
   * "Cancel match" (an invite nobody ever joined, or a parked search). Only the owner may cancel,
   * and only while the match is `waiting` with that player as its SOLE participant, so an `active`
   * or `finished` match (or someone else's match) is never touched. The match row is deleted, so
   * its invite code no longer resolves and a later join cannot land in it. Idempotent: a repeat
   * call — or a match that already activated — is a calm `false` and changes nothing.
   */
  cancelWaitingMatch(playerId: string, matchId: string): Promise<boolean>;
  /** Remove a game made for a challenge that was answered by another one: only while nobody has moved in it and no
   *  challenge names it. */
  discardUnplayed(matchId: string): Promise<boolean>;
  matchById(id: string): Promise<MatchRecord | null>;
  matchByInviteCode(code: string): Promise<MatchRecord | null>;
  /**
   * A standard duel's mutual rematch (migration 0015): create `match`, tag it as the rematch of
   * `rematchOf` and seat `playerId` in seat 0, all at once. At most ONE rematch per finished match:
   * when another already exists it is not created, and `REMATCH_EXISTS` is returned.
   */
  createRematch(match: MatchRecord, rematchOf: string, playerId: string, now: number): Promise<{ ok: true } | Fail>;
  /** The rematch match created for `finishedMatchId`, if any. */
  rematchOf(finishedMatchId: string): Promise<MatchRecord | null>;
  /** Every match the player is a participant of (any status). */
  matchesOfPlayer(playerId: string): Promise<MatchRecord[]>;
  /** How many of the player's matches are not over. Counted, never loaded. */
  countOpenMatches(playerId: string): Promise<number>;
  /**
   * One-query match list with opponent names and waiting rematches (P-15). `finished` bounds how many FINISHED
   * matches come back (the newest; one with a waiting rematch always does): every row carries its whole board, so
   * a player's history is never loaded to show ten of it (2026-12-30). Omitted: all of them.
   */
  listMatchesForPlayer(playerId: string, finished?: number): Promise<MatchListRow[]>;
  /**
   * Finished duels between `viewerId` and `opponentId`, counted from the viewer's seat. Unfinished
   * matches and waiting rows never appear. One bounded aggregate — no per-match fan-out.
   */
  headToHead(viewerId: string, opponentId: string): Promise<HeadToHead>;
  addParticipant(participant: Participant): Promise<{ ok: true } | Fail>;
  /** Moves a waiting match to active once both seats are filled. Returns the updated match. */
  activateMatch(matchId: string, now: number, turnTimeoutMs: number): Promise<MatchRecord | null>;
  participantsOf(matchId: string): Promise<Participant[]>;
  participantOf(matchId: string, playerId: string): Promise<Participant | null>;
  touchParticipant(matchId: string, playerId: string, now: number): Promise<void>;

  /** Committed moves with `revision > sinceRevision`, in ascending revision order. */
  movesOf(matchId: string, sinceRevision: number): Promise<MoveRecord[]>;
  /**
   * EVERY move of MANY matches in ONE read, ordered by match and revision. This is the achievements
   * read's aggregate: it must never become one `movesOf` per finished duel (the N+1 that made the
   * endpoint slow). The `(match_id, revision)` primary key serves the `= any(...)` lookup.
   */
  movesOfMatches(matchIds: readonly string[]): Promise<MoveRecord[]>;
  /** The whole atomic pipeline: participant → idempotency → revision → decide → persist. */
  commitMove(input: CommitInput): Promise<CommitResult>;
  /** Atomic multi-action commit (max 12). Same requestId replays the whole batch. */
  commitBatch(input: CommitBatchInput): Promise<CommitResult>;

  /**
   * ONE decision point for expiry (P-8): inside a row lock, finish an overdue active match
   * (timeout) or an expired waiting match. Idempotent. Returns the (possibly updated) match.
   */
  applyExpiry(matchId: string, now: number, known?: MatchRecord): Promise<MatchRecord | null>;

  /** Finish by resign (not an engine action). */
  resignMatch(matchId: string, playerId: string, now: number, result: OnlineGameResult): Promise<MatchRecord | null>;

  /** Housekeeping: timeouts, waiting expiry, stale guest cleanup. Idempotent. */
  sweep(now: number, guestMaxAgeMs: number): Promise<SweepResult>;

  /**
   * EVERY finished match with its participant ids — the input to the one retention rule
   * (`server/src/retention.ts`). The whole set matters, not only the old rows: a duel played
   * yesterday still occupies one of its players' newest ten, so excluding it would make the rule
   * protect an extra old duel. The set stays small because the rule itself trims it to about ten
   * finished duels per player.
   */
  finishedMatches(): Promise<RetentionRow[]>;

  /**
   * Delete FINISHED matches by id (the cascade removes their moves and participants). The caller is
   * the retention rule; this method itself makes no policy decision, and it refuses to touch a
   * match that is not finished.
   */
  deleteFinished(ids: readonly string[]): Promise<number>;

  /** Postgres rate limit: increment bucket in the current window; ok=false when over max. */
  hitRateLimit(bucket: string, windowStart: number, max: number): Promise<{ ok: boolean; count: number }>;

  createLinkCode(code: DeviceLinkCode): Promise<void>;
  /** Redeem a valid unused code; returns player id or null (same error for wrong/expired). */
  redeemLinkCode(codeHash: string, now: number): Promise<{ playerId: string } | null>;

  /** A real round-trip used by `/v1/health?db=1` (keep-alive / pause detection). */
  ping(): Promise<void>;
}

export const playerSummary = (p: PlayerRecord): PlayerSummary => ({
  id: p.id,
  kind: p.kind,
  displayName: p.displayName,
});
