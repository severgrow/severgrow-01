// The one-request migration batch on a REAL Postgres (skipped unless LIVE_DATABASE_URL is set and
// REQUIRE_DATABASE=1; scripts/throwaway-db.sh, .github/workflows/database.yml). It never touches the
// suites' shared database: it makes its own (`futa_migrate_api`) on the same throwaway server.
//
// The fake in migrate-over-api.test.ts proves the rules; this proves the SQL. Each request is sent
// the way Supabase's endpoint sends it: a fresh connection, the whole text as one simple query, and
// the connection is closed. So "one request is one transaction" is measured here, not assumed:
//   * a database at 0034 gets exactly this repository's later migrations, each recorded;
//   * a migration that fails half-way leaves nothing behind, not its first table and not its record;
//   * the guard raises when its statements arrive as separate requests.
import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadMigrations, migrate } from '../scripts/migrate.js';
import { migrateOverApi, migrationBatch } from '../scripts/migrate-over-api.js';
import type { RunSql } from '../scripts/migrate-over-api.js';
import { poolFromUrl } from '../src/storage/pg-pool.js';

const URL_ = (process.env.LIVE_DATABASE_URL ?? '').trim();
const optedIn = process.env.REQUIRE_DATABASE === '1';
const enabled = URL_.length > 0 && optedIn;
const suite = describe.skipIf(!enabled);
if (!enabled && optedIn) throw new Error('MIGRATE-OVER-API POSTGRES TESTS SKIPPED — LIVE_DATABASE_URL is not set (REQUIRE_DATABASE=1).');

const DB = 'futa_migrate_api';
const REAL_DIR = fileURLToPath(new URL('../migrations', import.meta.url));
const LAST_ALREADY_LIVE = '0034_alerts_cron.sql';
const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'futasaku-mig-api-pg-'));
  dirs.push(dir);
  return dir;
};

const urlFor = (database: string): string => {
  const url = new URL(URL_);
  url.pathname = `/${database}`;
  return url.toString();
};
const ssl = process.env.PGSSL === 'disable' ? false : undefined;

/** One request, as the endpoint makes it: connect, send the text as one simple query, disconnect. */
const requestRunner = (searchPath: string): RunSql => async (query) => {
  const client = new pg.Client({ connectionString: urlFor(DB), ssl, options: `-c search_path=${searchPath}` });
  await client.connect();
  try {
    const result = (await client.query(query)) as unknown as pg.QueryResult | pg.QueryResult[];
    return (Array.isArray(result) ? result.at(-1)! : result).rows;
  } finally {
    await client.end();
  }
};

const admin = async (database: string, sql: string): Promise<pg.QueryResult> => {
  const client = new pg.Client({ connectionString: urlFor(database), ssl });
  await client.connect();
  try {
    return await client.query(sql);
  } finally {
    await client.end();
  }
};

suite('migrateOverApi on a real Postgres', () => {
  beforeAll(async () => {
    const home = new URL(URL_).pathname.slice(1);
    await admin(home, `drop database if exists ${DB}`);
    await admin(home, `create database ${DB}`);
  }, 60_000);

  afterAll(async () => {
    while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
    if (enabled) await admin(new URL(URL_).pathname.slice(1), `drop database if exists ${DB}`);
  });

  it('brings a database at 0034 up to this commit, one recorded request per migration', async () => {
    // The state the live database is in: everything up to 0034, applied by the direct runner. As in
    // the other suites on this plain Postgres, 0005 and 0007 (pg_cron / pg_net) are left out of both
    // folders; 0034 and 0038 skip their own scheduled job where there is no pg_cron.
    const all = tempDir();
    const upTo34 = tempDir();
    for (const name of readdirSync(REAL_DIR)) {
      if (!name.endsWith('.sql') || /^(0005|0007)_/.test(name)) continue;
      cpSync(join(REAL_DIR, name), join(all, name));
      if (name.localeCompare(LAST_ALREADY_LIVE) <= 0) cpSync(join(REAL_DIR, name), join(upTo34, name));
    }
    const pool = poolFromUrl(urlFor(DB)) as ReturnType<typeof poolFromUrl> & { end?: () => Promise<void> };
    try {
      await migrate(pool, () => 1, false, upTo34);
    } finally {
      await pool.end?.();
    }

    const later = loadMigrations().map((m) => m.version).filter((version) => version.localeCompare(LAST_ALREADY_LIVE) > 0);
    expect(later.length).toBeGreaterThanOrEqual(4);
    const run = requestRunner('public');
    const result = await migrateOverApi(run, { dir: all, now: () => 2 });
    expect(result.applied).toEqual(later);

    const recorded = await admin(DB, `select version from schema_migrations where applied_at = 2 order by version`);
    expect(recorded.rows.map((row: { version: string }) => row.version)).toEqual(later);
    const tables = await admin(DB, `select tablename from pg_tables where schemaname = 'public' and tablename in ('player_skin_ownership', 'speed_reports') order by 1`);
    expect(tables.rows.map((row: { tablename: string }) => row.tablename)).toEqual(['player_skin_ownership', 'speed_reports']);
    const check = (await admin(DB, `select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'player_tile_skins_skin_id_check'`)).rows[0].def as string;
    expect(check).toContain("'void'");
    expect(check).not.toContain("'kingdom'");

    // Again: nothing to do, nothing written.
    const again = await migrateOverApi(run, { dir: all, now: () => 3 });
    expect(again.applied).toEqual([]);
    expect((await admin(DB, `select count(*)::int as n from schema_migrations where applied_at = 3`)).rows[0].n).toBe(0);
  }, 120_000);

  it('a migration that fails half-way leaves nothing: not its first table, not its record', async () => {
    await admin(DB, `create schema scratch; create table scratch.schema_migrations (version text primary key, checksum text not null, applied_at bigint not null)`);
    const dir = tempDir();
    writeFileSync(join(dir, '0001_first.sql'), 'create table one (id int);');
    writeFileSync(join(dir, '0002_good.sql'), 'create table two (id int);\ninsert into two values (1) -- no final semicolon');
    writeFileSync(join(dir, '0003_breaks.sql'), 'create table three (id int);\ninsert into three values (1);\nselect * from table_that_is_not_there;');
    const [first] = loadMigrations(dir);
    await admin(DB, `create table scratch.one (id int); insert into scratch.schema_migrations values ('${first!.version}', '${first!.checksum}', 1)`);

    const run = requestRunner('scratch');
    await expect(migrateOverApi(run, { dir, now: () => 5 })).rejects.toThrow(/0003_breaks\.sql failed.*table_that_is_not_there.*Applied before it: 0002_good\.sql/s);

    const tables = await admin(DB, `select tablename from pg_tables where schemaname = 'scratch' order by 1`);
    expect(tables.rows.map((row: { tablename: string }) => row.tablename)).toEqual(['one', 'schema_migrations', 'two']);
    const recorded = await admin(DB, `select version from scratch.schema_migrations order by 1`);
    expect(recorded.rows.map((row: { version: string }) => row.version)).toEqual(['0001_first.sql', '0002_good.sql']);
    expect((await admin(DB, `select count(*)::int as n from scratch.two`)).rows[0].n).toBe(1);
  }, 60_000);

  it('the guard raises when its statements do not share one transaction', async () => {
    const run = requestRunner('scratch');
    const batch = migrationBatch({ version: '0009_never.sql', sql: 'create table never_made (id int);', checksum: 'c'.repeat(64) }, 9);
    const guardEnd = batch.indexOf('end $futasaku_guard$;') + 'end $futasaku_guard$;'.length;
    const firstStatementEnd = batch.indexOf(';') + 1;
    await run(batch.slice(0, firstStatementEnd)); // the setting, in a request of its own
    await expect(run(batch.slice(firstStatementEnd, guardEnd))).rejects.toThrow(/not running as one transaction/);
    await expect(run(batch)).resolves.toBeDefined(); // whole, it passes and applies
    expect((await admin(DB, `select count(*)::int as n from scratch.schema_migrations where version = '0009_never.sql'`)).rows[0].n).toBe(1);
  }, 60_000);
});
