// TODAY's facts on REAL Postgres (migrations 0032/0033): an offline-only player is counted, a test
// account is not, and the facts reach the page in one call.
// REQUIRE_DATABASE=1 DATABASE_URL=postgres://postgres@127.0.0.1:55432/futal2 PGSSL=disable
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { poolFromUrl } from '../src/storage/pg-pool.js';
import type { PgPool } from '../src/storage/postgres.js';
import { postgresStorage } from '../src/storage/postgres.js';
import { postgresAdminStore } from '../src/admin/postgres.js';
import { shapeToday } from '../src/admin/today.js';

const url = process.env.DATABASE_URL;
const enabled = process.env.REQUIRE_DATABASE === '1' && !!url;

describe.skipIf(!enabled)('Today on real Postgres', () => {
  let pool: PgPool;
  beforeAll(() => { pool = poolFromUrl(url!); });
  afterAll(async () => { await (pool as PgPool & { end?: () => Promise<void> }).end?.(); });

  it('counts the lesson-only player, leaves the test account out', async () => {
    const now = Date.now();
    const storage = postgresStorage(pool);
    const admin = postgresAdminStore(pool);
    const real = randomUUID();
    const bot = randomUUID();
    await pool.query(`insert into players (id, kind, created_at, is_test) values ($1, 'guest', $2, false), ($3, 'guest', $2, true)`, [real, now - 1000, bot]);
    const today = new Date(now).toISOString().slice(0, 10);
    for (const id of [real, bot]) {
      await storage.recordActivity(id, { days: [today], milestones: [{ name: 'opened', at: now }, { name: 'lesson1_done', at: now }], source: 'loadtest-check', referrer: null }, now);
    }
    const facts = await admin.todayFacts(now);
    expect(facts.players.some((p) => p.id === real)).toBe(true);
    expect(facts.players.some((p) => p.id === bot)).toBe(false);
    expect(facts.days.some((d) => d.playerId === bot)).toBe(false);
    expect(facts.sources.find((s) => s.playerId === real)?.source).toBe('loadtest-check');
    const t = shapeToday({ ...facts, dbMs: 10 }, now);
    expect(t.sources.today.find((s) => s.label === 'loadtest-check')?.count).toBe(1);
    await pool.query(`delete from players where id = any($1::uuid[])`, [[real, bot]]);
  });
});
