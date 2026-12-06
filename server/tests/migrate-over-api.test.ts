// The migration runner for a database it can only reach through an HTTP "run this SQL" endpoint
// (Supabase's Management API, with the access token the server deploy already holds). Driven by a
// recording fake of that endpoint and a temporary migrations directory, so the rules are proven
// without a database or a network:
//   * it looks before it writes, and writes nothing unless the bookkeeping makes sense;
//   * each pending migration goes as ONE request (the migration, a one-transaction guard, its
//     record), in filename order, so it is all applied and recorded or not at all;
//   * a request that failed, or whose answer was lost, is settled by looking again;
//   * the HTTP client never puts the token in an error.
// The real-Postgres proof of the one-request batch is migrate-over-api-postgres.integration.test.ts.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadMigrations } from '../scripts/migrate.js';
import { STATE_QUERY, hasTransactionControl, migrateOverApi, migrationBatch, supabaseSql } from '../scripts/migrate-over-api.js';
import type { RunSql } from '../scripts/migrate-over-api.js';

const dirs: string[] = [];
const migrationsDir = (files: Record<string, string>): string => {
  const dir = mkdtempSync(join(tmpdir(), 'futasaku-mig-api-'));
  dirs.push(dir);
  for (const [name, sql] of Object.entries(files)) writeFileSync(join(dir, name), sql);
  return dir;
};
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

const THREE = { '0001_a.sql': 'create table a (id int);', '0002_b.sql': 'create table b (id int);', '0003_c.sql': 'create table c (id int);' };
const recorded = (dir: string, ...versions: string[]) =>
  loadMigrations(dir).filter((m) => versions.includes(m.version)).map(({ version, checksum }) => ({ version, checksum }));

/** A fake endpoint: answers the state read from `applied`, and records a batch the way a database would. */
const fakeApi = (start: { role?: string; owner?: string | null; applied?: { version: string; checksum: string }[] }) => {
  const applied = [...(start.applied ?? [])];
  const writes: string[] = [];
  const reads: string[] = [];
  let fail: ((query: string) => 'refuse' | 'lose-answer' | null) | null = null;
  const run: RunSql = async (query) => {
    if (query === STATE_QUERY) {
      reads.push(query);
      if (start.owner === null) throw new Error('HTTP 400: relation "schema_migrations" does not exist');
      return [{ role: start.role ?? 'postgres', owner: start.owner ?? 'postgres', applied }];
    }
    writes.push(query);
    const outcome = fail?.(query) ?? null;
    if (outcome === 'refuse') throw new Error('HTTP 400: syntax error at or near "nope"');
    const record = /insert into schema_migrations \(version, checksum, applied_at\) values \('([^']+)', '([0-9a-f]{64})', (\d+)\)/.exec(query);
    if (record) applied.push({ version: record[1]!, checksum: record[2]! });
    if (outcome === 'lose-answer') throw new Error('fetch failed');
    return [];
  };
  return { run, writes, reads, applied, failWhen: (f: typeof fail) => void (fail = f) };
};

describe('migrateOverApi', () => {
  it('applies only the pending tail, in order, one request each, and confirms it by looking again', async () => {
    const dir = migrationsDir(THREE);
    const api = fakeApi({ applied: recorded(dir, '0001_a.sql') });
    const result = await migrateOverApi(api.run, { dir, now: () => 1234 });

    expect(result).toEqual({ applied: ['0002_b.sql', '0003_c.sql'], skipped: ['0001_a.sql'], pending: [], role: 'postgres' });
    expect(api.writes).toHaveLength(2);
    expect(api.writes[0]).toContain('create table b (id int);');
    expect(api.writes[0]).toContain("values ('0002_b.sql', '" + recorded(dir, '0002_b.sql')[0]!.checksum + "', 1234)");
    expect(api.writes[1]).toContain('create table c (id int);');
    expect(api.reads.length).toBeGreaterThanOrEqual(2); // before, and after to confirm
  });

  it('writes nothing when everything is applied', async () => {
    const dir = migrationsDir(THREE);
    const api = fakeApi({ applied: recorded(dir, '0001_a.sql', '0002_b.sql', '0003_c.sql') });
    const result = await migrateOverApi(api.run, { dir });
    expect(result.applied).toEqual([]);
    expect(result.skipped).toHaveLength(3);
    expect(api.writes).toEqual([]);
  });

  it('a dry run lists what is pending and writes nothing', async () => {
    const dir = migrationsDir(THREE);
    const api = fakeApi({ applied: recorded(dir, '0001_a.sql') });
    const result = await migrateOverApi(api.run, { dir, dryRun: true });
    expect(result.pending).toEqual(['0002_b.sql', '0003_c.sql']);
    expect(result.applied).toEqual([]);
    expect(api.writes).toEqual([]);
  });

  it('refuses, writing nothing, when the bookkeeping table is missing', async () => {
    const dir = migrationsDir(THREE);
    const api = fakeApi({ owner: null });
    await expect(migrateOverApi(api.run, { dir })).rejects.toThrow(/schema_migrations.*nothing was applied/is);
    expect(api.writes).toEqual([]);
  });

  it('refuses, writing nothing, when no migration is recorded (it never starts a database from zero)', async () => {
    const dir = migrationsDir(THREE);
    const api = fakeApi({ applied: [] });
    await expect(migrateOverApi(api.run, { dir })).rejects.toThrow(/records no migration.*nothing was applied/is);
    expect(api.writes).toEqual([]);
  });

  it('refuses when it would write as a different role than the one that owns the earlier tables', async () => {
    const dir = migrationsDir(THREE);
    const api = fakeApi({ role: 'supabase_admin', owner: 'postgres', applied: recorded(dir, '0001_a.sql') });
    await expect(migrateOverApi(api.run, { dir })).rejects.toThrow(/supabase_admin.*postgres.*nothing was applied/is);
    expect(api.writes).toEqual([]);
  });

  it('refuses an applied migration whose contents changed', async () => {
    const dir = migrationsDir(THREE);
    const api = fakeApi({ applied: [{ version: '0001_a.sql', checksum: 'f'.repeat(64) }] });
    await expect(migrateOverApi(api.run, { dir })).rejects.toThrow(/0001_a\.sql.*contents changed/is);
    expect(api.writes).toEqual([]);
  });

  it('refuses a gap: a pending migration older than an applied one', async () => {
    const dir = migrationsDir(THREE);
    const api = fakeApi({ applied: recorded(dir, '0001_a.sql', '0003_c.sql') });
    await expect(migrateOverApi(api.run, { dir })).rejects.toThrow(/0002_b\.sql.*older than.*0003_c\.sql.*nothing was applied/is);
    expect(api.writes).toEqual([]);
  });

  it('refuses when the database records a migration this commit does not have (an older commit)', async () => {
    const dir = migrationsDir(THREE);
    const api = fakeApi({ applied: [...recorded(dir, '0001_a.sql', '0002_b.sql', '0003_c.sql'), { version: '0004_d.sql', checksum: 'a'.repeat(64) }] });
    await expect(migrateOverApi(api.run, { dir })).rejects.toThrow(/0004_d\.sql.*does not have.*nothing was applied/is);
    expect(api.writes).toEqual([]);
  });

  it('refuses a migration that manages its own transaction, before writing anything', async () => {
    const dir = migrationsDir({ ...THREE, '0004_d.sql': 'begin;\ncreate table d (id int);\ncommit;' });
    const api = fakeApi({ applied: recorded(dir, '0001_a.sql') });
    await expect(migrateOverApi(api.run, { dir })).rejects.toThrow(/0004_d\.sql.*transaction.*nothing was applied/is);
    expect(api.writes).toEqual([]);
  });

  it('stops at the first migration the database refuses, and says what did get applied', async () => {
    const dir = migrationsDir(THREE);
    const api = fakeApi({ applied: recorded(dir, '0001_a.sql') });
    api.failWhen((q) => (q.includes('create table c') ? 'refuse' : null));
    await expect(migrateOverApi(api.run, { dir })).rejects.toThrow(/0003_c\.sql failed.*syntax error.*Applied before it: 0002_b\.sql/is);
    expect(api.writes).toHaveLength(2);
    expect(api.applied.map((a) => a.version)).toEqual(['0001_a.sql', '0002_b.sql']);
  });

  it('a lost answer is settled by looking: recorded means applied, and it carries on', async () => {
    const dir = migrationsDir(THREE);
    const api = fakeApi({ applied: recorded(dir, '0001_a.sql') });
    api.failWhen((q) => (q.includes('create table b') ? 'lose-answer' : null));
    const result = await migrateOverApi(api.run, { dir });
    expect(result.applied).toEqual(['0002_b.sql', '0003_c.sql']);
    expect(api.writes).toHaveLength(2); // never sent twice
  });
});

describe('migrationBatch', () => {
  const migration = { version: '0002_b.sql', sql: 'create table b (id int) -- no final semicolon', checksum: 'ab'.repeat(32) };

  it('is the guard, then the migration, then its record, in that order', () => {
    const batch = migrationBatch(migration, 77);
    const guard = batch.indexOf('futasaku.migrate_tx');
    const body = batch.indexOf('create table b');
    const record = batch.indexOf('insert into schema_migrations');
    expect(guard).toBeGreaterThanOrEqual(0);
    expect(body).toBeGreaterThan(guard);
    expect(record).toBeGreaterThan(body);
    expect(batch).toMatch(/raise exception/);
    expect(batch).not.toMatch(/^\s*(begin|commit|rollback)\s*;/im);
  });

  it('a trailing comment in the migration cannot swallow the record', () => {
    const batch = migrationBatch(migration, 77);
    expect(batch).toMatch(/no final semicolon\n;\ninsert into schema_migrations/);
  });

  it('refuses a name, checksum or time it could not write safely as plain text', () => {
    expect(() => migrationBatch({ ...migration, version: "0002_b'; drop table players; --.sql" }, 1)).toThrow(/name/i);
    expect(() => migrationBatch({ ...migration, checksum: 'xyz' }, 1)).toThrow(/checksum/i);
    expect(() => migrationBatch(migration, 1.5)).toThrow(/time/i);
    expect(() => migrationBatch(migration, Number.NaN)).toThrow(/time/i);
  });
});

describe('hasTransactionControl', () => {
  it('sees a migration that begins or commits by itself, not the begin/end of a do-block', () => {
    expect(hasTransactionControl('begin;\nselect 1;\ncommit;')).toBe(true);
    expect(hasTransactionControl('select 1;\n  COMMIT ;')).toBe(true);
    expect(hasTransactionControl('start transaction;\nselect 1;')).toBe(true);
    expect(hasTransactionControl('do $$\nbegin\n  perform 1;\nend $$;')).toBe(false);
    expect(hasTransactionControl('-- begin;\nselect 1;')).toBe(false);
  });

  it('no migration in this repository manages its own transaction, so each can go as one request', () => {
    const dir = new URL('../migrations', import.meta.url);
    const files = readdirSync(dir).filter((name) => name.endsWith('.sql'));
    expect(files.length).toBeGreaterThan(30);
    for (const name of files) {
      expect(hasTransactionControl(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8')), name).toBe(false);
    }
  });
});

describe('supabaseSql', () => {
  const TOKEN = 'sbp_secret-token-value';
  const fakeFetch = (status: number, body: string) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(body, { status });
    }) as typeof fetch;
    return { fetcher, calls };
  };

  it('posts the query to the project and returns the rows', async () => {
    const { fetcher, calls } = fakeFetch(201, '[{"n":1}]');
    const run = supabaseSql({ projectRef: 'abcdefghij', token: TOKEN, fetcher });
    await expect(run('select 1 as n')).resolves.toEqual([{ n: 1 }]);
    expect(calls[0]!.url).toBe('https://api.supabase.com/v1/projects/abcdefghij/database/query');
    expect(calls[0]!.init.method).toBe('POST');
    expect(new Headers(calls[0]!.init.headers).get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ query: 'select 1 as n', read_only: false });
  });

  it('a refusal carries the status and the database message, never the token', async () => {
    const { fetcher } = fakeFetch(400, `{"message":"ERROR: 42601: syntax error (token ${TOKEN})"}`);
    const run = supabaseSql({ projectRef: 'abcdefghij', token: TOKEN, fetcher });
    const error = await run('nope').catch((e: unknown) => e as Error);
    expect(String(error)).toMatch(/HTTP 400/);
    expect(String(error)).toMatch(/syntax error/);
    expect(String(error)).not.toContain(TOKEN);
  });

  it('refuses a project reference that is not one', () => {
    expect(() => supabaseSql({ projectRef: '../other', token: TOKEN })).toThrow(/project/i);
    expect(() => supabaseSql({ projectRef: 'abcdefghij', token: '' })).toThrow(/token/i);
  });
});

describe('the server deploy applies migrations', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/deploy-server.yml', import.meta.url), 'utf8');
  const step = workflow.slice(workflow.indexOf('- name: Apply database migrations'), workflow.indexOf('- name: Deploy\n'));

  it('on every run, before the deploy, not only when the bundle changed', () => {
    expect(step.length).toBeGreaterThan(100);
    expect(step.replace(/^\s*#.*$/gm, '')).not.toContain('steps.changed.outputs.deploy');
    expect(workflow.indexOf('- name: Apply database migrations')).toBeLessThan(workflow.indexOf('- name: Deploy\n'));
    expect(workflow.indexOf('- name: Wait for CI to pass on this commit')).toBeLessThan(workflow.indexOf('- name: Apply database migrations'));
  });

  it('through the direct connection when there is one, otherwise through the deploy token, and a failure is not swallowed', () => {
    const run = step.slice(step.indexOf('run: |'));
    expect(run).toMatch(/if \[ -n "\$DATABASE_URL" \]; then\s+npm run server:migrate\s+elif \[ -n "\$SUPABASE_ACCESS_TOKEN" \]; then\s+npm run -s server:migrate-api\s+else/);
    expect(run).not.toMatch(/\|\| true|exit 0|continue-on-error/);
    expect(step).not.toContain('continue-on-error');
    expect(workflow).toMatch(/\n {2}PROJECT_REF: [a-z0-9]{20}\n/); // the runner reads it from the job's env
  });
});
