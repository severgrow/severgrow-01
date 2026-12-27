// RANKED on REAL Postgres (migration 0039): what only a database can prove. Racing searches make one match,
// racing readers count a result once, the tables are closed to the public roles, and erasing an account
// takes its record with it. Runs only with REQUIRE_DATABASE=1 and a DATABASE_URL pointing at a throwaway
// database (never production), like the other *.integration suites.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { erasePlayerData } from '../src/accounts/erase.js';
import { createLiveRuntime } from '../src/live/runtime.js';
import { postgresLiveStore } from '../src/live/postgres.js';
import { postgresRankedStore } from '../src/ranked/postgres.js';
import { RankedService } from '../src/ranked/service.js';
import { MatchService } from '../src/service.js';
import { poolFromUrl } from '../src/storage/pg-pool.js';
import { postgresStorage } from '../src/storage/postgres.js';
import type { PgPool } from '../src/storage/postgres.js';
import type { PlayerRecord } from '../src/storage/types.js';
import { DAY, liveTestConfig, serverTestConfig } from './live-harness.js';

const url = process.env.DATABASE_URL;
const enabled = process.env.REQUIRE_DATABASE === '1' && !!url;

describe.skipIf(!enabled)('ranked on real Postgres', () => {
  let pool: PgPool & { end?: () => Promise<void> };
  let clock = 1_800_100_000_000;
  let ranked: RankedService;
  let live: ReturnType<typeof createLiveRuntime>;
  let service: MatchService;
  const made: string[] = [];

  beforeAll(() => {
    pool = poolFromUrl(url!) as typeof pool;
    const server = serverTestConfig();
    live = createLiveRuntime({ storage: postgresStorage(pool), live: postgresLiveStore(pool), server, config: liveTestConfig(), now: () => clock });
    service = new MatchService({ storage: live.storage, config: server, now: () => clock });
    ranked = new RankedService({ store: postgresRankedStore(pool), storage: live.storage, live: live.service, server, liveConfig: liveTestConfig(), now: () => clock });
  });
  afterAll(async () => {
    await pool.query('delete from matches where id in (select match_id from match_participants where player_id = any($1::uuid[]))', [made]);
    await pool.query('delete from players where id = any($1::uuid[])', [made]);
    await pool.query('delete from rate_limits where window_start >= $1', [Math.floor(1_800_100_000_000 / 3_600_000) * 3_600_000]);
    await pool.end?.();
  });
  // Nobody left over from the test before: every search here is this test's own.
  const fresh = async () => { clock += 60_000; };

  const account = async (rating?: number): Promise<PlayerRecord> => {
    const id = randomUUID();
    made.push(id);
    await pool.query(`insert into players (id, kind, display_name, created_at, is_test) values ($1, 'account', 'R', 1, true)`, [id]);
    if (rating !== undefined) await pool.query('insert into ranked_players (player_id, rating, games, rank, updated_at) values ($1,$2,40,5,1)', [id, rating]);
    return (await postgresStorage(pool).playerById(id))!;
  };
  const paired = async (a: PlayerRecord, b: PlayerRecord): Promise<string> => {
    for (let i = 0; i < 12; i++) {
      await ranked.search(a);
      const r = await ranked.search(b);
      if (r.state === 'matched') return r.matchId;
      clock += 3_000;
    }
    throw new Error('not paired');
  };
  const record = async (p: PlayerRecord) => (await pool.query('select rating, games, rank from ranked_players where player_id = $1', [p.id])).rows[0];

  it('the match it makes is a live duel both can play, marked ranked; every other match is not', async () => {
    await fresh();
    const [a, b] = [await account(), await account()];
    const id = await paired(a, b);
    const row = (await pool.query('select status, ranked, open_queue, live_since, live_limit_ms, turn_deadline_at from matches where id = $1', [id])).rows[0]!;
    expect(row).toMatchObject({ status: 'active', ranked: true, open_queue: false });
    expect(Number(row.live_since)).toBe(clock);
    expect(Number(row.turn_deadline_at)).toBe(clock + liveTestConfig().turnMs + liveTestConfig().entryAllowanceMs);
    const v = await service.viewPayload(a, id);
    const actor = v.actor === v.seat ? a : b;
    const mine = await service.viewPayload(actor, id);
    const draw = mine.legalActions.find((x) => x.t === 'Draw')!;
    await service.submitAction(actor, id, { expectedRevision: mine.revision, requestId: 'r1', action: draw });
    const other = await service.createMatch(await account());
    expect((await pool.query('select ranked from matches where id = $1', [other.match.matchId])).rows[0]!.ranked).toBe(false);
    await live.service.leave(a, id);
  });

  it('eight people pressing at the same moment become four matches, nobody twice', async () => {
    await fresh();
    const all = await Promise.all(Array.from({ length: 8 }, () => account()));
    await Promise.all(all.map((p) => ranked.search(p)));
    const seen = await Promise.all(all.map((p) => ranked.search(p)));
    const ids = seen.map((s) => (s.state === 'matched' ? s.matchId : null));
    expect(ids).not.toContain(null);
    expect(new Set(ids).size).toBe(4);
    const open = await pool.query('select player_id, count(*)::int as n from match_participants where player_id = any($1::uuid[]) group by 1', [all.map((p) => p.id)]);
    expect(open.rows.map((r) => r.n)).toEqual(Array(8).fill(1));
  });

  it('a result asked for by both pages at once is counted once', async () => {
    await fresh();
    const [a, b] = [await account(1200), await account(1200)];
    const id = await paired(a, b);
    await live.service.leave(b, id);
    const got = await Promise.all([ranked.match(a, id), ranked.match(b, id), ranked.match(a, id), ranked.me(a), ranked.me(b)]);
    expect(got[0]).toMatchObject({ result: { rated: true, won: true } });
    expect(got[1]).toMatchObject({ result: { rated: true, won: false } });
    expect(await record(a)).toMatchObject({ rating: 1212, games: 41 });
    expect(await record(b)).toMatchObject({ rating: 1188, games: 41 });
  });

  it('the third game of a pair in one day is played, not counted; tomorrow counts', async () => {
    await fresh();
    const [a, b] = [await account(), await account()];
    for (const rated of [true, true, false]) {
      const id = await paired(a, b);
      await live.service.leave(b, id);
      expect(await ranked.match(a, id)).toMatchObject({ result: { rated } });
    }
    clock += DAY;
    const id = await paired(a, b);
    await live.service.leave(b, id);
    expect(await ranked.match(a, id)).toMatchObject({ result: { rated: true } });
    expect((await record(a))!.games).toBe(3);
  });

  it('a result outlives its match (old games are pruned)', async () => {
    await fresh();
    const [a, b] = [await account(), await account()];
    const id = await paired(a, b);
    await live.service.leave(b, id);
    await ranked.me(a);
    await pool.query('delete from matches where id = $1', [id]);
    expect((await pool.query('select count(*)::int as n from ranked_results where match_id = $1', [id])).rows[0]!.n).toBe(1);
    expect((await ranked.me(a)).games).toBe(1);
  });

  it('erasing an account takes its rank and its numbers; the opponent keeps theirs', async () => {
    await fresh();
    const [a, b] = [await account(), await account()];
    const id = await paired(a, b);
    await live.service.leave(b, id);
    await ranked.match(a, id);
    await erasePlayerData(pool, { playerId: b.id, now: clock });
    expect(await record(b)).toBeUndefined();
    const row = (await pool.query('select * from ranked_results where match_id = $1', [id])).rows[0]!;
    expect([row.player0 === b.id ? row.seat0 : row.seat1, row.player0 === a.id ? row.seat0 : row.seat1]).toEqual([null, expect.anything()]);
    expect((await record(a))!.games).toBe(1);
  });

  it('P-21: the three tables are closed to the public roles', async () => {
    const tables = ['ranked_players', 'ranked_results', 'ranked_searches'];
    const { rows } = await pool.query(`select relname, relrowsecurity from pg_class where relkind = 'r' and relname = any($1::text[]) order by relname`, [tables]);
    expect(rows).toEqual(tables.map((relname) => ({ relname, relrowsecurity: true })));
    const grants = await pool.query(`select 1 from information_schema.role_table_grants where grantee in ('anon','authenticated') and table_name = any($1::text[])`, [tables]);
    expect(grants.rows).toEqual([]);
  });
});
