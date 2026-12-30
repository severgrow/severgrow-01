// Postgres/Supabase storage adapter. It depends only on a tiny structural query interface, so it
// compiles without the `pg` package installed and `pg.Pool` satisfies it at runtime:
//
//   import pg from 'pg';
//   const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
//   const storage = postgresStorage(pool);
//
// Atomicity: `commitMove` takes `SELECT ... FOR UPDATE` on the match row for the whole
// check-and-write, so two concurrent submissions can never both advance the same revision, and a
// repeated request id returns the stored move without applying it again.
//
// Row Level Security: the migrations enable RLS with no anon/authenticated policies, so only the
// service role (the API server) can read authoritative state. This adapter must be given a
// service-role connection; never a client-side key.
import { REPORT_RETENTION_MS } from '../report-retention.js';
import { sha256Hex } from '../sha256.js';
import { foldOnlineBlitz } from '../streaks/postgres.js';
import type { Action, Event, Player, RulesConfig, State } from '../../../src/engine/index.js';
import { scores } from '../../../src/engine/index.js';
import { hasGrace, spendGrace } from '../grace.js';
import { prunableMatches } from '../retention.js';
import type { RetentionRow } from '../retention.js';
import type { AccountCampaignProgressWire } from '../account-campaign-progress.js';
import { mergeAccountGuide, type AccountGuideWire } from '../account-guide.js';
import { EMPTY_PREFS, mergePrefs, parsePrefs, type PrefsDoc } from '../account-prefs.js';
import type { ActivityInput } from '../activity.js';
import { furtherAheadWire } from '../account-campaign-progress.js';
import type { MatchStatus, OfflineCounters, OfflineSummary, OnlineGameResult } from '../protocol.js';
import type {
  CommitBatchInput,
  CommitInput,
  CommitResult,
  Decision,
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

export type PgRow = Record<string, unknown>;
export type PgQueryResult = { rows: PgRow[] };
export type PgClient = {
  query(text: string, values?: readonly unknown[]): Promise<PgQueryResult>;
  release?(): void;
};
export type PgPool = {
  query(text: string, values?: readonly unknown[]): Promise<PgQueryResult>;
  connect(): Promise<PgClient>;
};

const copy = <T>(value: T): T => structuredClone(value);

const asString = (value: unknown): string => String(value);
const asNumber = (value: unknown): number => Number(value);
const asNullableString = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
const asNullableNumber = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const asJson = <T>(value: unknown): T => (typeof value === 'string' ? (JSON.parse(value) as T) : (value as T));

const rowToPlayer = (row: PgRow): PlayerRecord => ({
  id: asString(row.id),
  kind: asString(row.kind) === 'account' ? 'account' : 'guest',
  displayName: asNullableString(row.display_name),
  createdAt: asNumber(row.created_at),
  upgradedAt: asNullableNumber(row.upgraded_at),
  // Migrations 0013/0016. `select *` now carries them; the game never writes them, so they survive
  // updates. The two optionals are only written when a harness tags a row at creation.
  isTest: row.is_test === true || row.is_test === 't',
  testReason: asNullableString(row.test_reason),
  testOverride: row.test_override === true || row.test_override === 't' ? true : row.test_override === false || row.test_override === 'f' ? false : null,
  // Migration 0025. Before it is applied the column is simply absent: chat stays open.
  chatSilencedUntil: asNullableNumber(row.chat_silenced_until),
});

const rowToMatch = (row: PgRow): MatchRecord => ({
  id: asString(row.id),
  inviteCode: asString(row.invite_code),
  rulesVersion: asString(row.rules_version),
  seed: asNumber(row.seed),
  config: asJson<RulesConfig>(row.config),
  startingPlayer: asNumber(row.starting_player) === 1 ? 1 : 0,
  status: asString(row.status) as MatchStatus,
  revision: asNumber(row.revision),
  state: asJson<State>(row.state),
  result: row.result === null || row.result === undefined ? null : asJson<OnlineGameResult>(row.result),
  createdAt: asNumber(row.created_at),
  updatedAt: asNumber(row.updated_at),
  finishedAt: asNullableNumber(row.finished_at),
  turnDeadlineAt: asNullableNumber(row.turn_deadline_at),
  turnTimeoutMs: asNumber(row.turn_timeout_ms ?? 86_400_000),
  turnStartRevision: asNumber(row.turn_start_revision ?? 0),
  turnStartState:
    row.turn_start_state === null || row.turn_start_state === undefined ? null : asJson<State>(row.turn_start_state),
  expiresAt: asNullableNumber(row.expires_at),
  openQueue: row.open_queue === true || row.open_queue === 't' || row.open_queue === 1,
  graceUsed: [asNumber(row.grace_used_seat0 ?? 0), asNumber(row.grace_used_seat1 ?? 0)],
  gracePeriods: asNumber(row.grace_periods ?? 1),
  graceExtensionMs: asNumber(row.grace_extension_ms ?? row.turn_timeout_ms ?? 86_400_000),
  liveManaged: row.live_since != null || row.live_tail_rev != null || row.live_autoplay_rev != null,
  // Migration 0013. Like the player mapper: read-through only, never written by `persistMatch`.
  isTest: row.is_test === true || row.is_test === 't',
  // Migration 0014. A historical row predates the column's default only in a read against an
  // unmigrated database; it is still an ordinary duel.
  kind: row.kind === 'territory' ? 'territory' : 'duel',
});

const rowToParticipant = (row: PgRow): Participant => ({
  matchId: asString(row.match_id),
  playerId: asString(row.player_id),
  seat: asNumber(row.seat) === 1 ? 1 : 0,
  joinedAt: asNumber(row.joined_at),
  lastSeenAt: asNumber(row.last_seen_at ?? row.joined_at ?? 0),
});

/**
 * ONE aggregate read of a player's offline record (migration 0022). Games, wins and draws are sums
 * over the player's device rows; `longest_streak` is the MAX of the per-device bests, because a
 * run on one device is not continued on another and a sum would invent a streak nobody had.
 * `coalesce` makes a player with no rows read all zeroes, and the `::bigint` cast keeps the sums
 * exact before they become JS numbers.
 */
const readOfflineSummary = async (
  query: { query(text: string, values?: readonly unknown[]): Promise<PgQueryResult> },
  playerId: string,
): Promise<OfflineSummary> => {
  const { rows } = await query.query(
    `select coalesce(sum(played), 0)::bigint as games,
            coalesce(sum(wins), 0)::bigint as wins,
            coalesce(sum(draws), 0)::bigint as draws,
            coalesce(max(best_streak), 0)::bigint as longest_streak
       from offline_stats
      where player_id = $1`,
    [playerId],
  );
  const row = rows[0] ?? {};
  return {
    games: asNumber(row.games ?? 0),
    wins: asNumber(row.wins ?? 0),
    draws: asNumber(row.draws ?? 0),
    longestStreak: asNumber(row.longest_streak ?? 0),
  };
};

const rowToMove = (row: PgRow): MoveRecord => ({
  matchId: asString(row.match_id),
  revision: asNumber(row.revision),
  seat: asNumber(row.seat) === 1 ? 1 : 0,
  playerId: asString(row.player_id),
  action: asJson<Action>(row.action),
  events: asJson<Event[]>(row.events),
  requestId: asString(row.request_id),
  createdAt: asNumber(row.created_at),
});

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505';
/** The row this one points at is gone (the host cancelled in the same instant). */
const isMissingParent = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23503';

// ---- replay retention (server/src/retention.ts owns the rule; these are only its two queries) ----

/** EVERY finished match with its participant ids (see `Storage.finishedMatches`). */
const finishedRows = async (pool: PgPool): Promise<RetentionRow[]> => {
  const { rows } = await pool.query(
    `select m.id, m.finished_at,
            coalesce(array_agg(p.player_id) filter (where p.player_id is not null), '{}') as players
       from matches m
       left join match_participants p on p.match_id = m.id
      where m.status = 'finished' and m.finished_at is not null
      group by m.id, m.finished_at
      order by m.finished_at desc`,
  );
  return rows.map((row) => ({
    id: asString(row.id),
    finishedAt: asNullableNumber(row.finished_at),
    players: Array.isArray(row.players) ? (row.players as unknown[]).map(asString) : [],
  }));
};

/** Delete finished matches by id. Scoped to `status = 'finished'` so a stale id can never take an
 *  active duel with it; the FK cascade removes the moves and participants. */
const deleteFinishedRows = async (pool: PgPool, ids: readonly string[]): Promise<number> => {
  if (ids.length === 0) return 0;
  const { rows } = await pool.query("delete from matches where id = any($1::uuid[]) and status = 'finished' returning id", [ids]);
  return rows.length;
};

/** One retention pass: every finished row, the rule, then the delete. */
const pruneFinishedMatches = async (pool: PgPool, now: number): Promise<number> => {
  const rows = await finishedRows(pool);
  const doomed = prunableMatches(rows, now);
  if (doomed.length === 0) return 0;
  // THE ONLINE BLITZ STREAK OUTLIVES ITS MATCHES (owner, 2026-11-18): before a finished match is
  // deleted, its players' streaks fold it in (streaks/postgres.ts). A database without the streak
  // tables yet (migration 0028 not applied) prunes exactly as before.
  const doomedSet = new Set(doomed);
  const players = new Set(rows.filter((row) => doomedSet.has(row.id)).flatMap((row) => row.players));
  for (const playerId of players) {
    try { await foldOnlineBlitz(pool, playerId, now); } catch { /* no streak tables yet: prune as before */ }
  }
  return deleteFinishedRows(pool, doomed);
};
/**
 * True ONLY for a genuine unique violation on `matches.invite_code` — the one failure the service
 * retries with a fresh code. The column's inline `unique` constraint is named
 * `matches_invite_code_key`; any other 23505 (for example `matches_pkey` on the id) is NOT an
 * invite collision and must surface as a real error, never be swallowed as a retry. We match on a
 * constraint name that mentions `invite_code` so a future index rename stays covered.
 */
export const isInviteCodeCollision = (error: unknown): boolean =>
  isUniqueViolation(error) &&
  String((error as { constraint?: unknown }).constraint ?? '').includes('invite_code');

// One row shape for every match insert (createMatch and the Find-Opponent parked path).
export const INSERT_MATCH_SQL = `insert into matches
  (id, invite_code, rules_version, seed, config, starting_player, status, revision, state, result,
   created_at, updated_at, finished_at, turn_deadline_at, turn_timeout_ms, turn_start_revision,
   turn_start_state, expires_at, open_queue, grace_used_seat0, grace_used_seat1, grace_periods,
   grace_extension_ms, kind)
 values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`;

export const matchInsertValues = (match: MatchRecord): unknown[] => [
  match.id,
  match.inviteCode,
  match.rulesVersion,
  match.seed,
  JSON.stringify(match.config),
  match.startingPlayer,
  match.status,
  match.revision,
  JSON.stringify(match.state),
  match.result === null ? null : JSON.stringify(match.result),
  match.createdAt,
  match.updatedAt,
  match.finishedAt,
  match.turnDeadlineAt,
  match.turnTimeoutMs,
  match.turnStartRevision,
  match.turnStartState === null ? null : JSON.stringify(match.turnStartState),
  match.expiresAt,
  !!match.openQueue,
  match.graceUsed[0],
  match.graceUsed[1],
  match.gracePeriods,
  match.graceExtensionMs,
  match.kind ?? 'duel',
];

/**
 * Postgres advisory-lock key for the Find-Opponent section. Taking this inside the transaction
 * serializes every claim/park so two simultaneous searchers can never both create a parked match
 * (the second joins the first's). Arbitrary constant, stable across deploys.
 */
const OPEN_QUEUE_LOCK_KEY = 724_202_504;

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

const expiryDecision = (match: MatchRecord, now: number): MatchRecord => {
  if (match.status === 'active' && !match.liveManaged && match.turnDeadlineAt !== null && now > match.turnDeadlineAt) {
    // The single decision point: spare the seat its first timeout, or finish on a later one.
    const seat = match.state.actor;
    return hasGrace(match, seat) ? spendGrace(match, seat, now) : finishTimeout(match, now);
  }
  if (match.status === 'waiting' && match.expiresAt !== null && now > match.expiresAt) {
    return finishExpiredWaiting(match, now);
  }
  return match;
};

const persistMatch = async (client: PgClient, match: MatchRecord): Promise<void> => {
  await client.query(
    `update matches set
       state = $2,
       revision = $3,
       status = $4,
       result = $5,
       updated_at = $6,
       finished_at = $7,
       turn_deadline_at = $8,
       turn_timeout_ms = $9,
       turn_start_revision = $10,
       turn_start_state = $11,
       expires_at = $12,
       grace_used_seat0 = $13,
       grace_used_seat1 = $14,
       grace_periods = $15,
       grace_extension_ms = $16
     where id = $1`,
    [
      match.id,
      JSON.stringify(match.state),
      match.revision,
      match.status,
      match.result === null ? null : JSON.stringify(match.result),
      match.updatedAt,
      match.finishedAt,
      match.turnDeadlineAt,
      match.turnTimeoutMs,
      match.turnStartRevision,
      match.turnStartState === null ? null : JSON.stringify(match.turnStartState),
      match.expiresAt,
      match.graceUsed[0],
      match.graceUsed[1],
      match.gracePeriods,
      match.graceExtensionMs,
    ],
  );
};

const rollback = async <T extends Fail>(client: PgClient, fail: T): Promise<T> => {
  await client.query('rollback');
  return fail;
};

const applyExpiryOnLockedRow = async (
  client: PgClient,
  match: MatchRecord,
  now: number,
): Promise<{ match: MatchRecord; updated: boolean }> => {
  const next = expiryDecision(match, now);
  const unchanged =
    next.status === match.status &&
    next.revision === match.revision &&
    next.finishedAt === match.finishedAt &&
    next.turnDeadlineAt === match.turnDeadlineAt &&
    next.graceUsed[0] === match.graceUsed[0] &&
    next.graceUsed[1] === match.graceUsed[1];
  if (unchanged) return { match, updated: false };
  await persistMatch(client, next);
  return { match: next, updated: true };
};

const inTransaction = async <T>(pool: PgPool, work: (client: PgClient) => Promise<T>): Promise<T> => {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const out = await work(client);
    await client.query('commit');
    return out;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release?.();
  }
};

const endCommitTx = async <T>(client: PgClient, expiryUpdated: boolean, outcome: T): Promise<T> => {
  await client.query(expiryUpdated ? 'commit' : 'rollback');
  return outcome;
};

const runCommit = async (client: PgClient, input: {
  matchId: string;
  playerId: string;
  expectedRevision: number;
  requestId: string;
  now: number;
  batch: boolean;
  steps: number;
  decideAt: (match: MatchRecord, seat: Player, index: number) => Decision;
}): Promise<CommitResult> => {
  const locked = await client.query('select * from matches where id = $1 for update', [input.matchId]);
  const matchRow = locked.rows[0];
  if (!matchRow) return await rollback(client, { ok: false, code: 'MATCH_NOT_FOUND', reason: 'Unknown match.' });

  let match = rowToMatch(matchRow);
  const expiry = await applyExpiryOnLockedRow(client, match, input.now);
  match = expiry.match;
  const expiryUpdated = expiry.updated;

  // Identity and idempotency come BEFORE the lifecycle checks: a client that retries the very
  // request that ended the game (its requestId is stable) must get the stored outcome back, not a
  // confusing MATCH_FINISHED. A *new* request on a finished match is still rejected below.
  const seatRow = await client.query('select * from match_participants where match_id = $1 and player_id = $2', [
    input.matchId,
    input.playerId,
  ]);
  if (!seatRow.rows[0]) {
    return await endCommitTx(client, expiryUpdated, { ok: false, code: 'NOT_A_PARTICIPANT', reason: 'You are not in this match.' });
  }
  const seat: Player = asNumber(seatRow.rows[0].seat) === 1 ? 1 : 0;

  const priorKey = input.batch ? `${input.requestId}#0` : input.requestId;
  const priorRow = await client.query('select * from match_moves where match_id = $1 and request_id = $2', [input.matchId, priorKey]);
  if (priorRow.rows[0]) {
    const prior = rowToMove(priorRow.rows[0]);
    if (prior.seat !== seat) {
      return await endCommitTx(client, expiryUpdated, {
        ok: false,
        code: 'REQUEST_ID_CONFLICT',
        reason: 'That request id belongs to another move.',
      });
    }
    const batchRows = input.batch
      ? (
          await client.query(
            'select * from match_moves where match_id = $1 and starts_with(request_id, $2) order by revision asc',
            [input.matchId, `${input.requestId}#`],
          )
        ).rows
      : [priorRow.rows[0]];
    const batchMoves = batchRows.map(rowToMove);
    const last = batchMoves[batchMoves.length - 1]!;
    await client.query('commit');
    return { ok: true, replayed: true, match: copy(match), move: copy(last), moves: copy(batchMoves) };
  }

  if (match.status === 'finished' && match.result?.reason === 'timeout') {
    return await endCommitTx(client, true, { ok: false, code: 'TIMED_OUT', reason: 'This turn timed out.' });
  }
  if (match.status === 'finished') {
    return await endCommitTx(client, expiryUpdated, { ok: false, code: 'MATCH_FINISHED', reason: 'This match is over.' });
  }
  if (match.status === 'waiting') {
    return await endCommitTx(client, expiryUpdated, { ok: false, code: 'MATCH_NOT_ACTIVE', reason: 'Waiting for an opponent to join.' });
  }

  const conflictRows = await client.query(
    'select * from match_moves where match_id = $1 and (request_id = $2 or starts_with(request_id, $3))',
    [input.matchId, input.requestId, `${input.requestId}#`],
  );
  for (const row of conflictRows.rows) {
    const move = rowToMove(row);
    if (move.seat !== seat) {
      return await endCommitTx(client, expiryUpdated, {
        ok: false,
        code: 'REQUEST_ID_CONFLICT',
        reason: 'That request id belongs to another move.',
      });
    }
  }

  if (match.revision !== input.expectedRevision) {
    return await endCommitTx(client, expiryUpdated, {
      ok: false,
      code: 'STALE_REVISION',
      reason: `Expected revision ${input.expectedRevision}, current is ${match.revision}.`,
    });
  }

  const applied: MoveRecord[] = [];
  let current = match;

  for (let i = 0; i < input.steps; i++) {
    // The game can end *inside* a batch: the browser sends [...draft, EndAct], and a
    // Strangle-winning Bloom is a draft action. Apply the move that ended the game and drop the
    // rest of the turn instead of rejecting the whole batch (which lost the winning move and left
    // the match active forever). A batch that starts on a finished match is rejected before the loop.
    if (current.status === 'finished') break;
    const decision = input.decideAt(copy(current), seat, i);
    if (decision.kind === 'reject') {
      return await endCommitTx(client, expiryUpdated, { ok: false, code: decision.code, reason: decision.reason });
    }

    const revision = current.revision + 1;
    const requestId = input.batch ? `${input.requestId}#${i}` : input.requestId;
    applied.push({
      matchId: input.matchId,
      revision,
      seat,
      playerId: input.playerId,
      action: decision.action,
      events: decision.events,
      requestId,
      createdAt: input.now,
    });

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

  for (const move of applied) {
    await client.query(
      'insert into match_moves (match_id, revision, seat, player_id, action, events, request_id, created_at) values ($1,$2,$3,$4,$5,$6,$7,$8)',
      [
        move.matchId,
        move.revision,
        move.seat,
        move.playerId,
        JSON.stringify(move.action),
        JSON.stringify(move.events),
        move.requestId,
        move.createdAt,
      ],
    );
  }

  await persistMatch(client, current);
  await client.query('commit');

  const last = applied[applied.length - 1]!;
  return { ok: true, replayed: false, match: copy(current), move: copy(last), moves: copy(applied) };
};

/** The stored name of a rate-limit bucket: a hash, so a bucket named after an IP keeps no address. */
export const rateBucketKey = (bucket: string): string => `h:${sha256Hex(`futasaku-rate:${bucket}`)}`;

export const postgresStorage = (pool: PgPool): Storage => ({
  async createPlayer(player: PlayerRecord): Promise<void> {
    // `is_test` / `test_reason` are written ONLY when the caller supplies them (the automated-harness
    // creation path); an ordinary guest insert leaves them at their defaults, exactly as before.
    await pool.query(
      'insert into players (id, kind, display_name, created_at, upgraded_at, is_test, test_reason) values ($1,$2,$3,$4,$5,$6,$7)',
      [player.id, player.kind, player.displayName, player.createdAt, player.upgradedAt, player.isTest === true, player.testReason ?? null],
    );
  },

  async playerById(id: string): Promise<PlayerRecord | null> {
    const { rows } = await pool.query('select * from players where id = $1', [id]);
    return rows[0] ? rowToPlayer(rows[0]) : null;
  },

  async updatePlayer(player: PlayerRecord): Promise<void> {
    await pool.query('update players set kind = $2, display_name = $3, upgraded_at = $4 where id = $1', [
      player.id,
      player.kind,
      player.displayName,
      player.upgradedAt,
    ]);
  },

  async issueToken(token: TokenRecord): Promise<void> {
    await pool.query('insert into player_tokens (id, player_id, token_hash, created_at, revoked_at) values ($1,$2,$3,$4,$5)', [
      token.id,
      token.playerId,
      token.tokenHash,
      token.createdAt,
      token.revokedAt,
    ]);
  },

  async playerByTokenHash(tokenHash: string): Promise<PlayerRecord | null> {
    const { rows } = await pool.query(
      'select p.* from player_tokens t join players p on p.id = t.player_id where t.token_hash = $1 and t.revoked_at is null',
      [tokenHash],
    );
    return rows[0] ? rowToPlayer(rows[0]) : null;
  },

  async createMatch(match: MatchRecord): Promise<{ ok: true } | Fail> {
    try {
      await pool.query(INSERT_MATCH_SQL, matchInsertValues(match));
      return { ok: true };
    } catch (error) {
      if (isInviteCodeCollision(error)) return { ok: false, code: 'DUPLICATE_INVITE_CODE', reason: 'Invite code already exists.' };
      throw error;
    }
  },

  async createRematch(match: MatchRecord, rematchOf: string, playerId: string, now: number): Promise<{ ok: true } | Fail> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(INSERT_MATCH_SQL, matchInsertValues(match));
      // The unique partial index on rematch_of (migration 0015) is the "one rematch per match" rule.
      await client.query('update matches set rematch_of = $2 where id = $1', [match.id, rematchOf]);
      await client.query(
        'insert into match_participants (match_id, player_id, seat, joined_at, last_seen_at) values ($1,$2,0,$3,$3)',
        [match.id, playerId, now],
      );
      await client.query('commit');
      return { ok: true };
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      if (isInviteCodeCollision(error)) return { ok: false, code: 'DUPLICATE_INVITE_CODE', reason: 'Invite code already exists.' };
      if (isUniqueViolation(error)) return { ok: false, code: 'REMATCH_EXISTS', reason: 'A rematch already exists.' };
      throw error;
    } finally {
      client.release?.();
    }
  },

  async rematchOf(finishedMatchId: string): Promise<MatchRecord | null> {
    const { rows } = await pool.query('select * from matches where rematch_of = $1 limit 1', [finishedMatchId]);
    return rows[0] ? rowToMatch(rows[0]) : null;
  },

  async findOpenQueueMatch(playerId: string): Promise<MatchRecord | null> {
    const { rows } = await pool.query(
      `select m.*
         from matches m
        where m.status = 'waiting'
          and m.open_queue = true
          and not exists (
                select 1 from match_participants p
                 where p.match_id = m.id and p.player_id = $1
              )
          and (
                select count(*)::int from match_participants p2 where p2.match_id = m.id
              ) = 1
        order by m.created_at asc
        limit 1`,
      [playerId],
    );
    return rows[0] ? rowToMatch(rows[0]) : null;
  },

  async openQueueMatchOfPlayer(playerId: string): Promise<MatchRecord | null> {
    const { rows } = await pool.query(
      `select m.*
         from matches m
         join match_participants p on p.match_id = m.id
        where p.player_id = $1 and m.status = 'waiting' and m.open_queue = true
        order by m.created_at asc
        limit 1`,
      [playerId],
    );
    return rows[0] ? rowToMatch(rows[0]) : null;
  },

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
    const client = await pool.connect();
    try {
      await client.query('begin');
      // Serialize every Find-Opponent step: two simultaneous searchers can never both park.
      await client.query('select pg_advisory_xact_lock($1)', [OPEN_QUEUE_LOCK_KEY]);

      // 0. Lazily expire parked searches past their window so an expired search is never matched.
      await client.query(
        `update matches
            set status = 'finished', expires_at = null, updated_at = $1, finished_at = $1
          where status = 'waiting' and open_queue = true and expires_at is not null and expires_at < $1`,
        [input.now],
      );

      // 1. RESUME (owner, 2026-11-12: "FIND OPPONENT ... both sat searching and never paired"): a
      // search that has already become an ACTIVE game is this player's game. Parking again here
      // left one device polling a brand-new empty match while its opponent sat in the real one. A
      // game that began as an INVITE is never resumed: an open invite is how a player still meets a
      // stranger, and one-game-per-pair is scoped to that pair, never global.
      const resume = await client.query(
        `select m.*, p.seat as active_seat
           from matches m
           join match_participants p on p.match_id = m.id
          where p.player_id = $1 and m.status = 'active' and m.open_queue = true
            -- Only the game this search JUST made (owner report, 2026-11-13): once this player has
            -- moved in it, it is an ordinary game and a new Find starts a new search.
            and (($2::boolean and not exists (select 1 from match_moves mv where mv.match_id = m.id and mv.player_id = $1))
                 or m.id = $3::uuid)
          order by m.updated_at desc
          limit 1`,
        [input.playerId, input.resumeMatchId === undefined, input.resumeMatchId ?? null],
      );
      if (resume.rows[0]) {
        // A leftover solo search (rows the old behaviour left behind) is a duplicate of a search
        // that already paired: retire it so no stranger is ever seated in a game nobody watches.
        await client.query(
          `delete from matches
            where id in (
              select m.id
                from matches m
                join match_participants p on p.match_id = m.id
               where p.player_id = $1 and m.status = 'waiting' and m.open_queue = true
                 and (select count(*)::int from match_participants p2 where p2.match_id = m.id) = 1)`,
          [input.playerId],
        );
        await client.query('commit');
        return {
          ok: true,
          match: rowToMatch(resume.rows[0]),
          seat: asNumber(resume.rows[0].active_seat) === 1 ? 1 : 0,
          paired: true,
          resumed: true,
        };
      }

      /**
       * The oldest waiting open-queue game this player may be seated in (one seat filled, not theirs,
       * never a pair that already shares an open game). `present` keeps only searches seen since
       * `presentSince` (tiers, owner 2026-11-12); `exclude` skips the player's own search.
       */
      const presentSince = input.presentSince ?? null;
      const claimable = (present: boolean, exclude: string | null) => client.query(
        `select m.*, p.seat as opener_seat
           from matches m
           join match_participants p on p.match_id = m.id
          where m.status = 'waiting'
            and m.open_queue = true
            and ($2::uuid is null or m.id <> $2::uuid)
            and ($3::bigint is null or m.updated_at >= $3::bigint)
            and not exists (select 1 from match_participants p2 where p2.match_id = m.id and p2.player_id = $1)
            and (select count(*)::int from match_participants p3 where p3.match_id = m.id) = 1
            -- ONE GAME PER PAIR (owner, 2026-11-09): never pair two players who already share an open game.
            and not exists (
              select 1 from match_participants mine
                join match_participants theirs on theirs.match_id = mine.match_id
                join matches shared on shared.id = mine.match_id
               where mine.player_id = $1 and theirs.player_id = p.player_id
                 and shared.status <> 'finished' and shared.id <> m.id)
          order by m.created_at asc
          limit 1
          for update of m skip locked`,
        [input.playerId, exclude, present ? presentSince : null],
      );
      /** Seat the player in a claimed row and activate it (the commit is the caller's). */
      const seatInto = async (row: Record<string, unknown>): Promise<{ match: MatchRecord; seat: Player }> => {
        const matchId = asString(row.id);
        const seat: Player = asNumber(row.opener_seat) === 0 ? 1 : 0;
        await client.query(
          'insert into match_participants (match_id, player_id, seat, joined_at, last_seen_at) values ($1,$2,$3,$4,$5)',
          [matchId, input.playerId, seat, input.now, input.now],
        );
        const activated = await client.query(
          `update matches set
             status = 'active',
             updated_at = $2,
             turn_timeout_ms = $3,
             turn_deadline_at = $4,
             turn_start_revision = revision,
             turn_start_state = state,
             expires_at = null
           where id = $1 and status = 'waiting'
           returning *`,
          [matchId, input.now, input.turnTimeoutMs, input.now + input.turnTimeoutMs],
        );
        return { match: activated.rows[0] ? rowToMatch(activated.rows[0]) : rowToMatch(row as PgRow), seat };
      };
      const othersWaiting = async (exclude: string | null): Promise<number> => {
        const counted = await client.query(
          `select count(*)::int as n from matches m
            where m.status = 'waiting' and m.open_queue = true and ($2::uuid is null or m.id <> $2::uuid)
              and (select count(*)::int from match_participants p3 where p3.match_id = m.id) = 1
              and not exists (select 1 from match_participants p2 where p2.match_id = m.id and p2.player_id = $1)`,
          [input.playerId, exclude],
        );
        return asNumber(counted.rows[0]?.n ?? 0);
      };

      // The heartbeat and a fresh Find share this atomic continuation path.
      const continueShared = async (ownId: string | null = null): Promise<OpenQueueSeat | null> => {
        const cont = await client.query(
          `select m.id as parked_id, shared.id as shared_id, mine.seat as my_seat
             from matches m
             join match_participants p on p.match_id = m.id
             join match_participants theirs on theirs.player_id = p.player_id
             join match_participants mine on mine.match_id = theirs.match_id and mine.player_id = $1
             join matches shared on shared.id = theirs.match_id
            where m.status = 'waiting' and m.open_queue = true
              and p.player_id <> $1
              and (select count(*)::int from match_participants p3 where p3.match_id = m.id) = 1
              and shared.status <> 'finished' and shared.id <> m.id
              -- Only a searcher who is HERE now (owner report, 2026-11-13).
              and ($2::bigint is null or m.updated_at >= $2::bigint)
            order by m.created_at asc, shared.updated_at desc
            limit 1
            for update of m skip locked`,
          [input.playerId, presentSince],
        );
        if (cont.rows[0]) {
          const parkedId = asString(cont.rows[0].parked_id);
          const sharedId = asString(cont.rows[0].shared_id);
          await client.query("delete from matches where id = $1 and status = 'waiting'", [parkedId]);
          if (ownId) await client.query("delete from matches where id = $1 and status = 'waiting' and open_queue = true", [ownId]);
          const touched = await client.query('update matches set updated_at = $2 where id = $1 returning *', [sharedId, input.now]);
          if (touched.rows[0]) {
            return { ok: true, match: rowToMatch(touched.rows[0]), seat: asNumber(cont.rows[0].my_seat) === 1 ? 1 : 0, paired: true, continued: true, wakeMatchIds:ownId ? [parkedId,ownId] : [parkedId] };
          }
          return { ok: false, code: 'MATCH_FULL', reason: 'The shared game moved on; try again.' };
        }
        return null;
      };

      // 2. Already parked: this repeat Find is the HEARTBEAT. It refreshes the search (the player is
      // here), and once the live window has passed it may join an open game someone left earlier,
      // retiring its own search in the same step. Otherwise the same search comes back.
      const own = await client.query(
        `select m.*, p.seat as my_seat
           from matches m
           join match_participants p on p.match_id = m.id
          where p.player_id = $1 and m.status = 'waiting' and m.open_queue = true
          order by m.created_at asc
          limit 1
          for update of m`,
        [input.playerId],
      );
      if (own.rows[0]) {
        const ownId = asString(own.rows[0].id);
        const touched = await client.query('update matches set updated_at = greatest(updated_at, $2) where id = $1 returning *', [ownId, input.now]);
        const live = input.liveWindowMs !== undefined && input.now - asNumber(own.rows[0].created_at) < input.liveWindowMs;
        const other = await claimable(live, ownId);
        if (other.rows[0]) {
          await client.query("delete from matches where id = $1 and status = 'waiting'", [ownId]);
          const seated = await seatInto(other.rows[0]);
          await client.query('commit');
          return { ok: true, match: seated.match, seat: seated.seat, paired: true };
        }
        const continued = await continueShared(ownId);
        if (continued) { await client.query('commit'); return continued; }
        const waiting = await othersWaiting(ownId);
        await client.query('commit');
        return { ok: true, match: rowToMatch(touched.rows[0] ?? own.rows[0]), seat: asNumber(own.rows[0].my_seat) === 1 ? 1 : 0, paired: false, othersWaiting: waiting };
      }

      // 3. CAP, read once: the limit forbids joining a FRESH search or parking (both add an open
      // match). It never forbids continuing a game the searchers already share (step 4b below).
      const cap = await client.query(
        `select count(*)::int as n
           from matches m
           join match_participants p on p.match_id = m.id
          where p.player_id = $1 and m.status <> 'finished'`,
        [input.playerId],
      );
      const atCap = asNumber(cap.rows[0]?.n ?? 0) >= input.maxOpenMatches;

      // 4. Join the oldest PRESENT waiting open-queue match (FIFO), atomically. A fresh search never
      // joins a game whose owner is away: that waits for the heartbeat after the live window (step 2).
      const claim = await claimable(input.liveWindowMs !== undefined, null);
      if (claim.rows[0]) {
        if (atCap) {
          await client.query('rollback');
          return { ok: false, code: 'TOO_MANY_MATCHES', reason: 'Finish or leave a match before starting another.' };
        }
        const seated = await seatInto(claim.rows[0]);
        await client.query('commit');
        return { ok: true, match: seated.match, seat: seated.seat, paired: true };
      }

      const continued = await continueShared();
      if (continued) { await client.query('commit'); return continued; }

      // 5. Nobody is waiting: park the player's search (unless the cap forbids one more open game).
      if (atCap) {
        await client.query('rollback');
        return { ok: false, code: 'TOO_MANY_MATCHES', reason: 'Finish or leave a match before starting another.' };
      }
      try {
        await client.query(INSERT_MATCH_SQL, matchInsertValues({ ...input.parked, openQueue: true }));
      } catch (error) {
        if (isInviteCodeCollision(error)) {
          await client.query('rollback');
          return { ok: false, code: 'DUPLICATE_INVITE_CODE', reason: 'Invite code already exists.' };
        }
        throw error;
      }
      await client.query(
        'insert into match_participants (match_id, player_id, seat, joined_at, last_seen_at) values ($1,$2,0,$3,$3)',
        [input.parked.id, input.playerId, input.now],
      );
      const waiting = await othersWaiting(input.parked.id);
      await client.query('commit');
      return { ok: true, match: copy({ ...input.parked, openQueue: true }), seat: 0, paired: false, othersWaiting: waiting };
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release?.();
    }
  },

  async cancelOpenQueueMatch(playerId: string, _now: number): Promise<boolean> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('select pg_advisory_xact_lock($1)', [OPEN_QUEUE_LOCK_KEY]);
      const { rows } = await client.query(
        `select m.id
           from matches m
           join match_participants p on p.match_id = m.id
          where p.player_id = $1 and m.status = 'waiting' and m.open_queue = true
            and (select count(*)::int from match_participants p2 where p2.match_id = m.id) = 1
          order by m.created_at asc
          limit 1
          for update of m`,
        [playerId],
      );
      if (!rows[0]) {
        await client.query('rollback');
        return false;
      }
      // Scoped delete (status guard): only ever retires this player's parked search.
      await client.query("delete from matches where id = $1 and status = 'waiting'", [asString(rows[0].id)]);
      await client.query('commit');
      return true;
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release?.();
    }
  },

  async cancelWaitingMatch(playerId: string, matchId: string): Promise<boolean> {
    // One guarded statement: the match must be WAITING, the caller must be a participant AND its
    // only participant, so an active/finished match or somebody else's match is never retired.
    // Deleting cascades to participants and moves, and removes the invite code with it, so no
    // later join can resolve the code. A repeat call simply matches no row (calm, idempotent).
    const { rows } = await pool.query(
      `delete from matches m
        where m.id = $1
          and m.status = 'waiting'
          and exists (select 1 from match_participants p where p.match_id = m.id and p.player_id = $2)
          and (select count(*)::int from match_participants p2 where p2.match_id = m.id) = 1
        returning m.id`,
      [matchId, playerId],
    );
    return rows.length > 0;
  },

  async discardUnplayed(matchId: string): Promise<boolean> {
    // "No challenge names it" is asked HERE: a caller whose answer was saved but whose reply was lost cannot know.
    const { rows } = await pool.query(
      `delete from matches m
        where m.id = $1 and m.revision = 0 and m.status <> 'finished'
          and not exists (select 1 from world_challenges w where w.match_id = m.id)
          and not exists (select 1 from live_challenges l where l.new_match_id = m.id)
        returning m.id`,
      [matchId],
    );
    return rows.length > 0;
  },

  async matchById(id: string): Promise<MatchRecord | null> {
    const { rows } = await pool.query('select * from matches where id = $1', [id]);
    return rows[0] ? rowToMatch(rows[0]) : null;
  },

  async matchByInviteCode(code: string): Promise<MatchRecord | null> {
    const { rows } = await pool.query('select * from matches where invite_code = $1', [code]);
    return rows[0] ? rowToMatch(rows[0]) : null;
  },

  async matchesOfPlayer(playerId: string): Promise<MatchRecord[]> {
    const { rows } = await pool.query(
      'select m.* from matches m join match_participants p on p.match_id = m.id where p.player_id = $1',
      [playerId],
    );
    return rows.map(rowToMatch);
  },

  async countOpenMatches(playerId: string): Promise<number> {
    const { rows } = await pool.query(
      "select count(*)::int as n from match_participants p join matches m on m.id = p.match_id where p.player_id = $1 and m.status <> 'finished'",
      [playerId],
    );
    return asNumber(rows[0]!.n);
  },

  async listMatchesForPlayer(playerId: string, finished?: number): Promise<MatchListRow[]> {
    // The ids are chosen first, from the narrow columns: only the rows that are shown bring their boards.
    const { rows } = await pool.query(
      `with mine as (
         select self.match_id, self.seat, self.last_seen_at, m.status, re.id as rematch_id,
                row_number() over (partition by (m.status = 'finished') order by m.updated_at desc, m.id) as nth
           from match_participants self
           join matches m on m.id = self.match_id
           left join matches re on re.rematch_of = m.id and re.status = 'waiting' and m.status = 'finished'
          where self.player_id = $1
       )
       select m.*,
              mine.seat as my_seat,
              mine.last_seen_at as my_last_seen_at,
              opp.player_id as opponent_id,
              opp_p.display_name as opponent_name,
              case when mine.rematch_id is null then null
                   when exists (select 1 from match_participants rp where rp.match_id = mine.rematch_id and rp.player_id = $1) then 'mine'
                   else 'theirs' end as rematch_waits
         from mine
         join matches m on m.id = mine.match_id
         left join match_participants opp on opp.match_id = mine.match_id and opp.player_id <> $1
         left join players opp_p on opp_p.id = opp.player_id
        where mine.status <> 'finished' or mine.rematch_id is not null or $2::int is null or mine.nth <= $2::int`,
      [playerId, finished ?? null],
    );
    return rows.map((row) => ({
      match: rowToMatch(row),
      mySeat: asNumber(row.my_seat) === 1 ? 1 : 0,
      lastSeenAt: asNumber(row.my_last_seen_at),
      opponentId: asNullableString(row.opponent_id),
      opponentName: asNullableString(row.opponent_name),
      ...(row.rematch_waits === 'mine' || row.rematch_waits === 'theirs' ? { rematch: row.rematch_waits } : {}),
    }));
  },

  async headToHead(viewerId: string, opponentId: string) {
    const { rows } = await pool.query(
      `select count(*)::int as games,
              count(*) filter (where (m.result->>'winner')::int = me.seat)::int as you_wins,
              count(*) filter (where (m.result->>'winner')::int = them.seat)::int as them_wins,
              count(*) filter (where (m.result->>'winner') is null)::int as draws
         from matches m
         join match_participants me on me.match_id = m.id and me.player_id = $1
         join match_participants them on them.match_id = m.id and them.player_id = $2
        where m.status = 'finished' and m.result is not null`,
      [viewerId, opponentId],
    );
    const row = rows[0]!;
    return {
      games: asNumber(row.games),
      youWins: asNumber(row.you_wins),
      themWins: asNumber(row.them_wins),
      draws: asNumber(row.draws),
    };
  },

  async addParticipant(participant: Participant): Promise<{ ok: true } | Fail> {
    const { rows } = await pool.query('select player_id, seat from match_participants where match_id = $1', [participant.matchId]);
    if (rows.some((r) => asString(r.player_id) === participant.playerId)) {
      return { ok: false, code: 'ALREADY_JOINED', reason: 'Already in this match.' };
    }
    if (rows.some((r) => (asNumber(r.seat) === 1 ? 1 : 0) === participant.seat)) {
      return { ok: false, code: 'SEAT_TAKEN', reason: 'That seat is taken.' };
    }
    if (rows.length >= 2) return { ok: false, code: 'MATCH_FULL', reason: 'This match is full.' };
    try {
      await pool.query(
        'insert into match_participants (match_id, player_id, seat, joined_at, last_seen_at) values ($1,$2,$3,$4,$5)',
        [participant.matchId, participant.playerId, participant.seat, participant.joinedAt, participant.lastSeenAt],
      );
      return { ok: true };
    } catch (error) {
      if (isUniqueViolation(error) || isMissingParent(error)) return { ok: false, code: 'SEAT_TAKEN', reason: 'That seat is taken.' };
      throw error;
    }
  },

  async participantsOf(matchId: string): Promise<Participant[]> {
    const { rows } = await pool.query('select * from match_participants where match_id = $1 order by seat asc', [matchId]);
    return rows.map(rowToParticipant);
  },

  async activateMatch(matchId: string, now: number, turnTimeoutMs: number): Promise<MatchRecord | null> {
    const deadline = now + turnTimeoutMs;
    const { rows } = await pool.query(
      `update matches set
         status = 'active',
         updated_at = $2,
         turn_timeout_ms = $3,
         turn_deadline_at = $4,
         turn_start_revision = revision,
         turn_start_state = state,
         expires_at = null
       where id = $1 and status = 'waiting'
       returning *`,
      [matchId, now, turnTimeoutMs, deadline],
    );
    if (rows[0]) return rowToMatch(rows[0]);
    return this.matchById(matchId);
  },

  async participantOf(matchId: string, playerId: string): Promise<Participant | null> {
    const { rows } = await pool.query('select * from match_participants where match_id = $1 and player_id = $2', [matchId, playerId]);
    return rows[0] ? rowToParticipant(rows[0]) : null;
  },

  async touchParticipant(matchId: string, playerId: string, now: number): Promise<void> {
    await pool.query('update match_participants set last_seen_at = $3 where match_id = $1 and player_id = $2', [matchId, playerId, now]);
  },

  async ping(): Promise<void> {
    await pool.query('select 1 as ok');
  },

  async movesOf(matchId: string, sinceRevision: number): Promise<MoveRecord[]> {
    const { rows } = await pool.query('select * from match_moves where match_id = $1 and revision > $2 order by revision asc', [
      matchId,
      sinceRevision,
    ]);
    return rows.map(rowToMove);
  },

  /** ONE statement for every move of every requested match (achievements): never per match. */
  async movesOfMatches(matchIds: readonly string[]): Promise<MoveRecord[]> {
    if (matchIds.length === 0) return [];
    const { rows } = await pool.query(
      'select * from match_moves where match_id = any($1::uuid[]) order by match_id, revision asc',
      [matchIds],
    );
    return rows.map(rowToMove);
  },

  async applyExpiry(matchId: string, now: number, known?: MatchRecord): Promise<MatchRecord | null> {
    // FAST PATH (owner, 2026-11-09: Blitz "responsiveness is really bad"): almost every read finds
    // nothing to expire. When the caller has just read the row and the decision leaves it as it is,
    // there is nothing to lock or write, so no transaction (3 database round trips) is opened.
    if (known && known.id === matchId && expiryDecision(known, now) === known) return copy(known);
    const client = await pool.connect();
    try {
      await client.query('begin');
      const locked = await client.query('select * from matches where id = $1 for update', [matchId]);
      if (!locked.rows[0]) {
        await client.query('rollback');
        return null;
      }
      const { match } = await applyExpiryOnLockedRow(client, rowToMatch(locked.rows[0]), now);
      await client.query('commit');
      return copy(match);
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release?.();
    }
  },

  async resignMatch(matchId: string, playerId: string, now: number, result: OnlineGameResult): Promise<MatchRecord | null> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const locked = await client.query('select * from matches where id = $1 for update', [matchId]);
      if (!locked.rows[0]) {
        await client.query('rollback');
        return null;
      }
      const participant = await client.query('select 1 from match_participants where match_id = $1 and player_id = $2', [matchId, playerId]);
      if (!participant.rows[0]) {
        await client.query('rollback');
        return null;
      }
      let match = rowToMatch(locked.rows[0]);
      if (match.status === 'finished') {
        await client.query('commit');
        return copy(match);
      }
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
      await persistMatch(client, next);
      await client.query('commit');
      return copy(next);
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release?.();
    }
  },

  async sweep(now: number, guestMaxAgeMs: number): Promise<SweepResult> {
    let timedOut = 0;
    let expiredWaiting = 0;
    const graceExtendedIds: string[] = [];
    const timedOutIds: string[] = [];
    const { rows: expiring } = await pool.query(
      `select id from matches
        where (status = 'active' and turn_deadline_at is not null and turn_deadline_at < $1)
           or (status = 'waiting' and expires_at is not null and expires_at < $1)`,
      [now],
    );
    for (const row of expiring) {
      // Decided and written under the match's own lock, from the row as it is NOW: a move that landed since the
      // list was read has answered the deadline, and must never be written over (2026-12-30).
      const swept = await inTransaction(pool, async (client) => {
        const locked = (await client.query('select * from matches where id = $1 for update', [asString(row.id)])).rows[0];
        if (!locked) return null;
        const before = rowToMatch(locked);
        return { match: before, next: (await applyExpiryOnLockedRow(client, before, now)).match };
      });
      if (!swept) continue;
      const { match, next } = swept;
      const graceMoved = next.graceUsed[0] !== match.graceUsed[0] || next.graceUsed[1] !== match.graceUsed[1];
      if (next.status === 'finished' && match.status === 'active') {
        timedOut += 1;
        timedOutIds.push(match.id);
      } else if (next.status === 'finished' && match.status === 'waiting') {
        expiredWaiting += 1;
        timedOutIds.push(match.id);
      } else if (graceMoved) graceExtendedIds.push(match.id);
    }

    let deletedGuests = 0;
    const cutoff = now - guestMaxAgeMs;
    const { rows: guests } = await pool.query(
      `select id from players p where p.kind = 'guest' and p.created_at < $1
       and not exists (select 1 from match_participants mp where mp.player_id = p.id)
       and not exists (select 1 from seed_wallets sw where sw.player_id = p.id
         and (sw.balance > 0 or sw.lifetime_earned > 0 or sw.lifetime_spent > 0))
       and not exists (select 1 from seed_reward_receipts sr where sr.player_id = p.id)
       and not exists (select 1 from seed_ledger sl where sl.player_id = p.id)
       and not exists (select 1 from training_seed_tickets st where st.player_id = p.id)
       and not exists (select 1 from world_claims wc where wc.owner_id = p.id)`,
      [cutoff],
    );
    for (const row of guests) {
      await pool.query('delete from players where id = $1', [asString(row.id)]);
      deletedGuests += 1;
    }
    // TWELVE MONTHS (privacy policy, official launch 2026-12-14): problem reports and the copies of
    // reported Territory chat lines are deleted a year after they arrived. Both deletes use the
    // created_at bound only, so a sweep with nothing that old touches no row.
    const reportCutoff = now - REPORT_RETENTION_MS;
    await pool.query('delete from feedback_reports where created_at < $1', [reportCutoff]);
    await pool.query('delete from territory_chat_reports where created_at < $1', [reportCutoff]);
    // Housekeeping also trims finished matches — never a player's newest ten, and never one younger
    // than the age floor (server/src/retention.ts owns the rule for both stores).
    const prunedMatches = await pruneFinishedMatches(pool, now);
    return { timedOut, expiredWaiting, deletedGuests, graceExtended: graceExtendedIds.length, graceExtendedIds, timedOutIds, prunedMatches };
  },

  async finishedMatches(): Promise<RetentionRow[]> {
    return finishedRows(pool);
  },

  async deleteFinished(ids: readonly string[]): Promise<number> {
    return deleteFinishedRows(pool, ids);
  },

  async hitRateLimit(bucket: string, windowStart: number, max: number): Promise<{ ok: boolean; count: number }> {
    // NO ADDRESS AT REST (privacy review, 2026-11-19): several buckets are named after the client IP
    // (`guest:ip:<ip>`, `join:ip:<ip>`, ...). A counter needs a stable name, not the address, so the
    // row stores a one-way hash of it. Nothing reads a bucket back by name; counting is unchanged.
    const stored = rateBucketKey(bucket);
    const { rows } = await pool.query(
      `insert into rate_limits (bucket, window_start, count) values ($1, $2, 1)
       on conflict (bucket, window_start) do update set count = rate_limits.count + 1
       returning count`,
      [stored, windowStart],
    );
    const count = asNumber(rows[0]?.count ?? 1);
    return { ok: count <= max, count };
  },

  async createLinkCode(code: DeviceLinkCode): Promise<void> {
    await pool.query('insert into device_link_codes (id, code_hash, player_id, created_at, expires_at, used_at) values ($1,$2,$3,$4,$5,$6)', [
      code.id,
      code.codeHash,
      code.playerId,
      code.createdAt,
      code.expiresAt,
      code.usedAt,
    ]);
  },

  async redeemLinkCode(codeHash: string, now: number): Promise<{ playerId: string } | null> {
    const { rows } = await pool.query(
      'update device_link_codes set used_at = $2 where code_hash = $1 and used_at is null and expires_at > $2 returning player_id',
      [codeHash, now],
    );
    if (!rows[0]) return null;
    return { playerId: asString(rows[0].player_id) };
  },

  async offlineSummaryOf(playerId: string): Promise<OfflineSummary> {
    return readOfflineSummary(pool, playerId);
  },

  /**
   * A device's cumulative snapshots are stored, never subtracted: `greatest` keeps every counter
   * monotonic in ONE upsert, so a stale or racing request can repeat progress but not erase it.
   * The read and the write share a transaction, so the returned aggregate includes this update.
   */
  async mergeOfflineStats(playerId: string, counters: OfflineCounters, now: number): Promise<OfflineSummary> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(
        `insert into offline_stats(player_id, device_id, played, wins, losses, draws, best_streak, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         on conflict (player_id, device_id) do update set
           played = greatest(offline_stats.played, excluded.played),
           wins = greatest(offline_stats.wins, excluded.wins),
           losses = greatest(offline_stats.losses, excluded.losses),
           draws = greatest(offline_stats.draws, excluded.draws),
           best_streak = greatest(offline_stats.best_streak, excluded.best_streak),
           updated_at = excluded.updated_at`,
        [playerId, counters.deviceId, counters.played, counters.wins, counters.losses, counters.draws, counters.bestStreak, now],
      );
      const summary = await readOfflineSummary(client, playerId);
      await client.query('commit');
      return summary;
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release?.();
    }
  },

  async accountCampaignProgressOf(playerId: string): Promise<AccountCampaignProgressWire | null> {
    const result = await pool.query(
      `select completed, best from account_campaign_progress where player_id = $1`,
      [playerId],
    );
    const row = result.rows[0];
    if (!row) return null;
    const completed = Array.isArray(row.completed) ? row.completed.map(String) : [];
    const best = asJson<AccountCampaignProgressWire['best']>(row.best) ?? {};
    return { completed, best };
  },

  async accountGuideOf(playerId: string): Promise<AccountGuideWire | null> {
    const result = await pool.query(`select seen, games from account_guide where player_id = $1`, [playerId]);
    const row = result.rows[0];
    if (!row) return null;
    const seen = asJson<unknown>(row.seen);
    return { seen: Array.isArray(seen) ? seen.map(String) : [], games: Number(row.games) || 0 };
  },

  async mergeAccountGuide(playerId: string, incoming: AccountGuideWire, now: number): Promise<AccountGuideWire> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const existing = await client.query(`select seen, games from account_guide where player_id = $1 for update`, [playerId]);
      const row = existing.rows[0];
      const storedSeen = row ? asJson<unknown>(row.seen) : [];
      const stored: AccountGuideWire = { seen: Array.isArray(storedSeen) ? storedSeen.map(String) : [], games: row ? Number(row.games) || 0 : 0 };
      const kept = mergeAccountGuide(stored, incoming);
      await client.query(
        `insert into account_guide(player_id, seen, games, updated_at)
         values ($1, $2::jsonb, $3, $4)
         on conflict (player_id) do update set seen = excluded.seen, games = excluded.games, updated_at = excluded.updated_at`,
        // JSON text, like every jsonb write here: a raw array would be sent as a Postgres array literal.
        [playerId, JSON.stringify(kept.seen), kept.games, now],
      );
      await client.query('commit');
      return kept;
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release?.();
    }
  },

  async recordActivity(playerId: string, input: ActivityInput, now: number): Promise<void> {
    // Three idempotent inserts in one statement: a day or milestone already there keeps its first
    // time, and the first visit's source is written once, never overwritten.
    await pool.query(
      `with d as (
         insert into player_days(player_id, day)
         select $1::uuid, x::date from unnest($2::text[]) as x
         on conflict do nothing returning 1
       ), m as (
         insert into player_milestones(player_id, milestone, at)
         select $1::uuid, n, a from unnest($3::text[], $4::bigint[]) as t(n, a)
         on conflict do nothing returning 1
       )
       insert into player_sources(player_id, source, referrer, first_at)
       select $1::uuid, $5, $6, $7
       where exists (select 1 from players where id = $1::uuid)
       on conflict do nothing`,
      [playerId, input.days, input.milestones.map((m) => m.name), input.milestones.map((m) => m.at), input.source, input.referrer, now],
    );
  },

  async accountPrefsOf(playerId: string): Promise<PrefsDoc | null> {
    const row = (await pool.query(`select doc from account_prefs where player_id = $1`, [playerId])).rows[0];
    if (!row) return null;
    const doc = asJson<Record<string, unknown>>(row.doc);
    return doc ? parsePrefs(doc) : null;
  },

  async mergeAccountPrefs(playerId: string, incoming: PrefsDoc, now: number): Promise<PrefsDoc> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const row = (await client.query(`select doc from account_prefs where player_id = $1 for update`, [playerId])).rows[0];
      const storedDoc = row ? asJson<Record<string, unknown>>(row.doc) : null;
      const kept = mergePrefs(storedDoc ? parsePrefs(storedDoc) : EMPTY_PREFS, incoming, now);
      await client.query(
        `insert into account_prefs(player_id, doc, updated_at) values ($1, $2::jsonb, $3)
         on conflict (player_id) do update set doc = excluded.doc, updated_at = excluded.updated_at`,
        [playerId, JSON.stringify(kept), now],
      );
      await client.query('commit');
      return kept;
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release?.();
    }
  },

  async mergeAccountCampaignProgress(
    playerId: string,
    incoming: AccountCampaignProgressWire,
    now: number,
  ): Promise<AccountCampaignProgressWire> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const existing = await client.query(
        `select completed, best from account_campaign_progress where player_id = $1 for update`,
        [playerId],
      );
      const row = existing.rows[0];
      const stored: AccountCampaignProgressWire | null = row
        ? {
            completed: Array.isArray(row.completed) ? row.completed.map(String) : [],
            best: asJson<AccountCampaignProgressWire['best']>(row.best) ?? {},
          }
        : null;
      const kept = stored ? furtherAheadWire(stored, incoming) : incoming;
      // Always upsert the kept (further-ahead) snapshot so a lagging body cannot become the row.
      await client.query(
        `insert into account_campaign_progress(player_id, completed, best, updated_at)
         values ($1, $2::jsonb, $3::jsonb, $4)
         on conflict (player_id) do update set
           completed = excluded.completed,
           best = excluded.best,
           updated_at = excluded.updated_at`,
        // JSON text, like every jsonb write here: a raw array would be sent as a Postgres array literal.
        [playerId, JSON.stringify(kept.completed), JSON.stringify(kept.best), now],
      );
      await client.query('commit');
      return kept;
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release?.();
    }
  },

  async commitMove(input: CommitInput): Promise<CommitResult> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      return await runCommit(client, {
        matchId: input.matchId,
        playerId: input.playerId,
        expectedRevision: input.expectedRevision,
        requestId: input.requestId,
        now: input.now,
        batch: false,
        steps: 1,
        decideAt: (match, seat) => input.decide({ match, seat }),
      });
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release?.();
    }
  },

  async commitBatch(input: CommitBatchInput): Promise<CommitResult> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      return await runCommit(client, {
        matchId: input.matchId,
        playerId: input.playerId,
        expectedRevision: input.expectedRevision,
        requestId: input.requestId,
        now: input.now,
        batch: true,
        steps: input.actions.length,
        decideAt: (match, seat, index) => input.decideOne({ match, seat, action: input.actions[index]! }),
      });
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release?.();
    }
  },
});
