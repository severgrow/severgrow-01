// THE INBOX on REAL Postgres (migration 0040): every query of inbox/postgres.ts, closed to the public roles, gone with the
// account. Runs only with REQUIRE_DATABASE=1 and a DATABASE_URL pointing at a throwaway database (never production).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { erasePlayerData } from '../src/accounts/erase.js';
import { postgresInboxStore } from '../src/inbox/postgres.js';
import { InboxService } from '../src/inbox/service.js';
import type { InboxStore } from '../src/inbox/types.js';
import { poolFromUrl } from '../src/storage/pg-pool.js';
import { postgresStorage } from '../src/storage/postgres.js';
import type { PgPool } from '../src/storage/postgres.js';

const url = process.env.DATABASE_URL, enabled = process.env.REQUIRE_DATABASE === '1' && !!url;
const NOW = 1_800_200_000_000, HOUR = 3_600_000;

describe.skipIf(!enabled)('the inbox on real Postgres', () => {
  let pool: PgPool & { end?: () => Promise<void> }, store: InboxStore;
  const made: string[] = [], keys: string[] = [], matches: string[] = [];
  beforeAll(() => { pool = poolFromUrl(url!) as typeof pool; store = postgresInboxStore(pool); });
  afterAll(async () => {
    await pool.query('delete from inbox_messages where dedupe_key = any($1::text[])', [keys]);
    await pool.query('delete from matches where id = any($1::uuid[])', [matches]);
    await pool.query('delete from world_claims where owner_id = any($1::uuid[])', [made]);
    await pool.query('delete from players where id = any($1::uuid[])', [made]);
    await pool.end?.();
  });
  const account = async (name: string, at = 1): Promise<string> => {
    const id = randomUUID(); made.push(id);
    await pool.query(`insert into players (id, kind, display_name, created_at, upgraded_at) values ($1, 'account', $2, $3, $3)`, [id, name, at]);
    return id;
  };
  const add = (playerId: string | null, title: string, createdAt = NOW, key: string = randomUUID()) => {
    keys.push(key);
    return store.add({ id: randomUUID(), playerId, kind: 'note', title, body: 'x', dedupeKey: key, sentBy: null, createdAt });
  };

  it('keeps, orders and counts messages; a key is sent once; a look only moves forward', async () => {
    const a = await account('A'), b = await account('B'), key = randomUUID();
    expect(await add(a, 'one', NOW, key)).toBe(true);
    expect(await add(a, 'one again', NOW, key)).toBe(false);
    await add(null, 'all', NOW + 1);
    expect((await store.messages(a, 0, 10)).map((m) => m.title)).toEqual(['all', 'one']);
    expect((await store.messages(b, 0, 10)).map((m) => m.title)).toEqual(['all']);
    expect(await store.seenAt(a)).toBeNull();
    await store.see(a, NOW + 1); await store.see(a, 5);
    expect(await store.seenAt(a)).toBe(NOW + 1);
    const sent = await store.sent(50), all = sent.find((m) => m.title === 'all')!;
    expect(sent.find((m) => m.title === 'one')).toMatchObject({ playerId: a, playerName: 'A', read: 1, of: 1 });
    expect(all.read).toBe(1); expect(all.of).toBeGreaterThanOrEqual(2);
    expect((await store.remove(all.id))?.title).toBe('all');
    expect(await store.remove(all.id)).toBeNull();
  });

  it('reads the challenges and the matches that ended while away', async () => {
    const a = await account('Fern'), b = await account('Moss'), m = randomUUID(); matches.push(m);
    await pool.query(`insert into matches (id, invite_code, rules_version, seed, config, starting_player, status, revision, state, result, created_at, updated_at, finished_at)
      values ($1, $2, 'x', 1, '{}'::jsonb, 0, 'finished', 1, '{}'::jsonb, '{"winner":1,"reason":"timeout","scores":[1,2]}'::jsonb, 1, 1, $3)`, [m, m.slice(0, 8), NOW]);
    await pool.query('insert into match_participants (match_id, player_id, seat, joined_at, last_seen_at) values ($1,$2,0,1,$4),($1,$3,1,1,$5)', [m, a, b, NOW - HOUR, NOW]);
    expect(await store.matches(a, 0, 10)).toEqual([{ id: m, other: 'Moss', won: false, reason: 'timeout', at: NOW }]);
    expect(await store.matches(b, 0, 10)).toEqual([]);
    const cell = `test-${m.slice(0, 6)}`, c = randomUUID();
    await pool.query(`insert into world_claims (cell_id, owner_id, claimed_at, source) values ($1,$2,1,'legacy')`, [cell, a]);
    await pool.query(`insert into world_challenges (id, cell_id, challenger_id, defender_id, status, stake, request_key, created_at, expires_at) values ($1,$2,$3,$4,'pending',1,$7,$5,$6)`, [c, cell, b, a, NOW - 2, NOW + HOUR, c]);
    expect(await store.tiles(a, 0, 10)).toMatchObject([{ id: c, mine: 'defender', other: 'Moss', status: 'pending', won: null, staked: false }]);
    expect(await store.tiles(b, 0, 10)).toMatchObject([{ id: c, mine: 'challenger', other: 'Fern' }]);
    const view = await new InboxService(store, () => NOW + 1).view((await postgresStorage(pool).playerById(a))!);
    expect(view.messages.map((x) => x.title)).toEqual(['Moss beat you', 'Moss wants your tile', 'Welcome, Fern']);
  });

  it('is closed to the public roles and goes with the account', async () => {
    const { rows } = await pool.query(`select relname, relrowsecurity from pg_class where relname in ('inbox_messages','inbox_reads') order by 1`);
    expect(rows).toEqual([{ relname: 'inbox_messages', relrowsecurity: true }, { relname: 'inbox_reads', relrowsecurity: true }]);
    const a = await account('Gone');
    await add(a, 'mine'); await store.see(a, NOW);
    await erasePlayerData(pool, { playerId: a, now: NOW });
    expect(await store.messages(a, 0, 10)).toEqual([]);
    expect(await store.seenAt(a)).toBeNull();
  });
});
