// "Here today", milestones and first source on REAL Postgres (migration 0032).
// REQUIRE_DATABASE=1 DATABASE_URL=postgres://postgres@127.0.0.1:55432/futal2 PGSSL=disable
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { poolFromUrl } from '../src/storage/pg-pool.js';
import type { PgPool } from '../src/storage/postgres.js';
import { postgresStorage } from '../src/storage/postgres.js';

const url = process.env.DATABASE_URL;
const enabled = process.env.REQUIRE_DATABASE === '1' && !!url;

describe.skipIf(!enabled)('player activity on real Postgres', () => {
  let pool: PgPool;
  beforeAll(() => { pool = poolFromUrl(url!); });
  afterAll(async () => { await (pool as PgPool & { end?: () => Promise<void> }).end?.(); });

  it('records each day and milestone once, keeps the first time and the first source', async () => {
    const storage = postgresStorage(pool);
    const id = randomUUID();
    await pool.query(`insert into players (id, kind, created_at, is_test) values ($1, 'guest', 1, true)`, [id]);
    await storage.recordActivity(id, { days: ['2026-11-26', '2026-11-27'], milestones: [{ name: 'opened', at: 100 }, { name: 'lesson1_started', at: 200 }], source: 'playmygame', referrer: 'reddit.com' }, 1_000);
    await storage.recordActivity(id, { days: ['2026-11-27'], milestones: [{ name: 'opened', at: 50 }, { name: 'lesson1_done', at: 300 }], source: 'tiktok', referrer: null }, 2_000);
    const days = (await pool.query(`select to_char(day, 'YYYY-MM-DD') as d from player_days where player_id = $1 order by day`, [id])).rows.map((r) => r.d);
    expect(days).toEqual(['2026-11-26', '2026-11-27']);
    const marks = Object.fromEntries((await pool.query(`select milestone, at from player_milestones where player_id = $1`, [id])).rows.map((r) => [r.milestone, Number(r.at)]));
    expect(marks).toEqual({ opened: 100, lesson1_started: 200, lesson1_done: 300 });
    const source = (await pool.query(`select source, referrer, first_at from player_sources where player_id = $1`, [id])).rows[0]!;
    expect({ ...source, first_at: Number(source.first_at) }).toEqual({ source: 'playmygame', referrer: 'reddit.com', first_at: 1_000 });
    // deleting the player deletes everything recorded about them
    await pool.query(`delete from players where id = $1`, [id]);
    expect((await pool.query(`select count(*)::int as n from player_days where player_id = $1`, [id])).rows[0]!.n).toBe(0);
    expect((await pool.query(`select count(*)::int as n from player_sources where player_id = $1`, [id])).rows[0]!.n).toBe(0);
  });
});
