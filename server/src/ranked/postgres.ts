// RANKED — Postgres adapter. One advisory lock serialises the search; inside it rows are locked in the
// live layer's order (match, then players by id), so neither side can wait on the other.
import { newcomer } from '../../../src/ranked/rating.js';
import type { Rank, Rated } from '../../../src/ranked/rating.js';
import type { Player } from '../../../src/engine/index.js';
import type { OnlineGameResult } from '../protocol.js';
import { INSERT_MATCH_SQL, isInviteCodeCollision, matchInsertValues } from '../storage/postgres.js';
import type { PgClient, PgPool, PgRow } from '../storage/postgres.js';
import { changesFor, choose, counts, dayOf, playedByServer } from './types.js';
import type { Change, RankedResult, RankedStore, SearchInput, SearchStep } from './types.js';

/** Its own lock, apart from Find Opponent's (storage/postgres.ts): the two searches never wait on each other. */
const RANKED_LOCK_KEY = 724_202_505;

const num = (v: unknown): number => Number(v);
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) as T : v as T);
const toRated = (row: PgRow | undefined): Rated =>
  row && row.rating != null ? { rating: num(row.rating), games: num(row.games), rank: row.rank == null ? null : num(row.rank) as Rank } : newcomer();
const toResult = (row: PgRow): RankedResult => ({
  matchId: String(row.match_id),
  winner: row.winner == null ? null : num(row.winner) as Player,
  rated: row.rated === true || row.rated === 't',
  changes: [row.seat0 == null ? null : json<Change>(row.seat0), row.seat1 == null ? null : json<Change>(row.seat1)],
});

const inOneStep = async <T>(pool: PgPool, fn: (c: PgClient) => Promise<T>): Promise<T> => {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (error) {
    await c.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    c.release?.();
  }
};

const search = (pool: PgPool, input: SearchInput): Promise<SearchStep> => inOneStep(pool, async (c): Promise<SearchStep> => {
  const { playerId: me, now } = input;
  await c.query('select pg_advisory_xact_lock($1)', [RANKED_LOCK_KEY]);
  const mine = (await c.query(
    `select s.since, s.seen_at, s.match_id, m.status,
            (select p.player_id from match_participants p where p.match_id = s.match_id and p.player_id <> $1) as opponent
       from ranked_searches s left join matches m on m.id = s.match_id where s.player_id = $1`, [me])).rows[0];
  if (mine?.match_id != null && mine.status === 'active') {
    return { kind: 'matched', matchId: String(mine.match_id), opponentId: String(mine.opponent ?? ''), fresh: false };
  }
  const refuse = async (code: 'BUSY_LIVE' | 'TOO_MANY_MATCHES'): Promise<SearchStep> => {
    await c.query('delete from ranked_searches where player_id = $1', [me]);
    return { kind: 'refused', code };
  };
  const state = (await c.query(
    `select p.live_match_id, coalesce(r.rating, $2::int) as rating,
            (select count(*)::int from matches m join match_participants x on x.match_id = m.id
              where x.player_id = p.id and m.status <> 'finished') as open
       from players p left join ranked_players r on r.player_id = p.id where p.id = $1`, [me, newcomer().rating])).rows[0];
  if (state?.live_match_id != null) return refuse('BUSY_LIVE');
  if (num(state?.open ?? 0) >= input.maxOpenMatches) return refuse('TOO_MANY_MATCHES');

  const since = mine && mine.match_id == null && num(mine.seen_at) >= input.presentSince ? num(mine.since) : now;
  await c.query(
    `insert into ranked_searches (player_id, since, seen_at, match_id) values ($1,$2,$3,null)
     on conflict (player_id) do update set since = excluded.since, seen_at = excluded.seen_at, match_id = null`, [me, since, now]);

  // Everybody here now, not in a live game, and not already sharing an open game (one game per pair).
  const { rows } = await c.query(
    `select s.player_id, s.since, coalesce(r.rating, $3::int) as rating
       from ranked_searches s
       join players p on p.id = s.player_id
       left join ranked_players r on r.player_id = s.player_id
      where s.match_id is null and s.seen_at >= $2 and s.player_id <> $1
        and p.kind = 'account' and p.live_match_id is null
        and not exists (
          select 1 from match_participants a
            join match_participants b on b.match_id = a.match_id
            join matches m on m.id = a.match_id
           where a.player_id = $1 and b.player_id = s.player_id and m.status <> 'finished')`,
    [me, input.presentSince, newcomer().rating]);
  const opponentId = choose(now, { id: me, since, rating: num(state?.rating ?? newcomer().rating) },
    rows.map((r) => ({ id: String(r.player_id), since: num(r.since), rating: num(r.rating) })));
  if (!opponentId) return { kind: 'waiting', since };

  // A Blitz invitation accepted this instant would have taken one of them: read again under their locks.
  const both = [me, opponentId].sort();
  const locked = await c.query('select live_match_id from players where id = any($1::uuid[]) order by id for update', [both]);
  if (locked.rows.some((r) => r.live_match_id != null)) return { kind: 'waiting', since };

  const m = input.match;
  await c.query('savepoint made');
  try {
    await c.query(INSERT_MATCH_SQL, matchInsertValues(m));
  } catch (error) {
    if (!isInviteCodeCollision(error)) throw error;
    await c.query('rollback to savepoint made');
    return { kind: 'waiting', since }; // the next beat brings a fresh code
  }
  await c.query('update matches set ranked = true, live_since = $2, live_limit_ms = $3, live_normal_timeout_ms = $4 where id = $1',
    [m.id, now, input.liveLimitMs, m.graceExtensionMs]);
  await c.query(
    'insert into match_participants (match_id, player_id, seat, joined_at, last_seen_at) values ($1,$2,0,$4,$4), ($1,$3,1,$4,$4)',
    [m.id, opponentId, me, now]);
  await c.query(`update players set live_match_id = $2, presence_status = 'in_live', presence_at = $3, presence_match_id = $2 where id = any($1::uuid[])`,
    [both, m.id, now]);
  await c.query('update ranked_searches set match_id = $2 where player_id = any($1::uuid[])', [both, m.id]);
  return { kind: 'matched', matchId: m.id, opponentId, fresh: true };
});

const settle = (pool: PgPool, matchId: string, now: number): Promise<RankedResult | null> => inOneStep(pool, async (c): Promise<RankedResult | null> => {
  const had = (await c.query('select * from ranked_results where match_id = $1', [matchId])).rows[0];
  if (had) return toResult(had);
  // The match row's lock makes two askers take turns; the second one finds the result.
  const m = (await c.query('select status, result, finished_at from matches where id = $1 and ranked for update', [matchId])).rows[0];
  if (!m || m.status !== 'finished' || m.result == null) return null;
  const again = (await c.query('select * from ranked_results where match_id = $1', [matchId])).rows[0];
  if (again) return toResult(again);
  const seats = (await c.query(
    `select p.player_id, p.seat, pl.kind from match_participants p join players pl on pl.id = p.player_id
      where p.match_id = $1 order by p.seat`, [matchId])).rows;
  if (seats.length !== 2) return null;
  const ids = [String(seats[0]!.player_id), String(seats[1]!.player_id)] as const;
  const day = dayOf(num(m.finished_at ?? now));
  // Two games of the same player ending together also take turns: both records are locked, in id order.
  await c.query('select id from players where id = any($1::uuid[]) order by id for update', [[...ids].sort()]);
  const records = new Map((await c.query('select * from ranked_players where player_id = any($1::uuid[])', [[...ids]])).rows.map((r) => [String(r.player_id), r]));
  const result = json<OnlineGameResult>(m.result);
  const winner = result.winner;
  const loser = winner === null ? null : ids[winner === 0 ? 1 : 0];
  const loserPlayed = loser !== null && (await c.query('select request_id from match_moves where match_id = $1 and player_id = $2', [matchId, loser]))
    .rows.some((r) => !playedByServer(String(r.request_id)));
  const today = (await c.query(
    `select count(*)::int as n from ranked_results
      where rated and day = $1::date and ((player0 = $2 and player1 = $3) or (player0 = $3 and player1 = $2))`, [day, ids[0], ids[1]])).rows[0];
  const rated = counts(result, loserPlayed, num(today?.n ?? 0));
  const changes = changesFor(winner, [toRated(records.get(ids[0])), toRated(records.get(ids[1]))], rated);
  const kept: [Change | null, Change | null] = [null, null];
  for (const seat of [0, 1] as const) {
    // An erased player's row is a renamed guest: nothing new is written about them.
    if (seats[seat]!.kind !== 'account') continue;
    kept[seat] = changes[seat];
    const { rating, games, rank } = changes[seat].after;
    if (rated) {
      await c.query(
        `insert into ranked_players (player_id, rating, games, rank, updated_at) values ($1,$2,$3,$4,$5)
         on conflict (player_id) do update set rating = excluded.rating, games = excluded.games, rank = excluded.rank, updated_at = excluded.updated_at`,
        [ids[seat], rating, games, rank, now]);
    }
  }
  await c.query(
    `insert into ranked_results (match_id, day, player0, player1, winner, rated, seat0, seat1, created_at)
     values ($1,$2::date,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9)`,
    [matchId, day, ids[0], ids[1], winner, rated, kept[0] && JSON.stringify(kept[0]), kept[1] && JSON.stringify(kept[1]), now]);
  return { matchId, winner, rated, changes: kept };
});

export const postgresRankedStore = (pool: PgPool): RankedStore => ({
  search: (input) => search(pool, input),
  stop: (playerId) => inOneStep(pool, async (c) => {
    await c.query('select pg_advisory_xact_lock($1)', [RANKED_LOCK_KEY]);
    const row = (await c.query(
      `select s.match_id from ranked_searches s join matches m on m.id = s.match_id and m.status = 'active' where s.player_id = $1`, [playerId])).rows[0];
    if (row) return { stopped: false, matchId: String(row.match_id) };
    const gone = await c.query('delete from ranked_searches where player_id = $1 returning player_id', [playerId]);
    return { stopped: gone.rows.length > 0, matchId: null };
  }),
  async player(playerId) {
    return toRated((await pool.query('select * from ranked_players where player_id = $1', [playerId])).rows[0]);
  },
  async finished(playerId) {
    const { rows } = await pool.query(
      `select count(*)::int as n from matches m join match_participants p on p.match_id = m.id where p.player_id = $1 and m.status = 'finished'`, [playerId]);
    return num(rows[0]?.n ?? 0);
  },
  async isRanked(matchId) {
    return (await pool.query('select 1 from matches where id = $1 and ranked', [matchId])).rows.length > 0;
  },
  settle: (matchId, now) => settle(pool, matchId, now),
  async unsettled(playerId) {
    const { rows } = await pool.query(
      `select m.id from matches m join match_participants p on p.match_id = m.id
        where p.player_id = $1 and m.ranked and m.status = 'finished' and m.result is not null
          and not exists (select 1 from ranked_results r where r.match_id = m.id)
        order by m.finished_at asc`, [playerId]);
    return rows.map((r) => String(r.id));
  },
});
