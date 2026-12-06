// Applies the pending SQL in server/migrations to a database this machine can only reach through
// an HTTP "run this SQL" endpoint: Supabase's Management API, with the access token the server
// deploy already holds. The same files, order, checksums and `schema_migrations` bookkeeping as
// `npm run server:migrate` (migrate.ts), which needs a direct connection (DATABASE_URL) instead.
//
//   SUPABASE_ACCESS_TOKEN=... PROJECT_REF=... npm run server:migrate-api               # apply
//   ... npm run server:migrate-api -- --status     # applied / pending, changes nothing
//   ... npm run server:migrate-api -- --dry-run    # what would run, changes nothing
//
// WHY IT IS BUILT THIS WAY (owner, 2026-12-06: "use the key GitHub already has"). The endpoint runs
// one request on one connection and then lets it go, so a transaction cannot span requests. Each
// pending migration therefore goes as ONE request: a guard, the migration, its record. Postgres
// runs the statements of one request as one transaction, so it is all applied and recorded, or not
// at all. The guard is the proof, not an assumption: it raises before the migration's first
// statement if the request is NOT one transaction.
//
// It looks before it writes, and refuses (writing nothing) when the bookkeeping does not make sense:
// no `schema_migrations` table or an empty one (this never starts a database from zero), an applied
// migration that has since changed, a pending migration older than an applied one, a recorded
// migration this commit does not have (an older commit must never run against a newer database), a
// migration that manages its own transaction, or a connection that writes as a different role than
// the one that owns the earlier tables (the server could not read tables made by a stranger).
import { pathToFileURL } from 'node:url';
import { loadMigrations } from './migrate.js';

type Migration = ReturnType<typeof loadMigrations>[number];

/** Runs one SQL request and resolves with the rows of its last statement; rejects with the database's message. */
export type RunSql = (query: string) => Promise<unknown>;

export type ApiMigrateResult = { applied: string[]; skipped: string[]; pending: string[]; role: string };

/** Nothing was written: the database or the migrations are not in a state this runner will touch. */
export class MigrationRefused extends Error {
  constructor(message: string) {
    super(`${message} Nothing was applied.`);
    this.name = 'MigrationRefused';
  }
}

const TABLE = 'schema_migrations';
const GUARD_SETTING = 'futasaku.migrate_tx';

/** One row: who this connection writes as, who owns the bookkeeping table, and what it records. */
export const STATE_QUERY =
  `select current_user as role, ` +
  `(select pg_get_userbyid(c.relowner) from pg_class c where c.oid = to_regclass('${TABLE}')) as owner, ` +
  `(select coalesce(json_agg(json_build_object('version', m.version, 'checksum', m.checksum) order by m.version), '[]'::json) from ${TABLE} m) as applied`;

/** True when the SQL begins, commits or rolls back by itself (a do-block's `begin` / `end` is not that). */
export const hasTransactionControl = (sql: string): boolean =>
  /^\s*(begin|commit|rollback)(\s+(transaction|work))?\s*;|^\s*start\s+transaction\b/im.test(sql.replace(/--.*$/gm, ''));

/**
 * One request that applies a migration and records it, or does neither. The guard comes first: a
 * setting that lives only as long as the transaction it was made in, compared in the next
 * statement. Were the statements not one transaction, it raises before the migration starts.
 */
export const migrationBatch = (migration: Pick<Migration, 'version' | 'sql' | 'checksum'>, appliedAt: number): string => {
  if (!/^[0-9A-Za-z][0-9A-Za-z_.-]*$/.test(migration.version)) throw new Error(`Migration name "${migration.version}" has characters this runner will not write into SQL.`);
  if (!/^[0-9a-f]{64}$/.test(migration.checksum)) throw new Error(`Migration ${migration.version}: the checksum is not a SHA-256 in hex.`);
  if (!Number.isSafeInteger(appliedAt) || appliedAt < 0) throw new Error(`Migration ${migration.version}: the applied-at time is not a whole number.`);
  return [
    `select set_config('${GUARD_SETTING}', txid_current()::text, true);`,
    `do $futasaku_guard$ begin`,
    `  if current_setting('${GUARD_SETTING}', true) is distinct from txid_current()::text then`,
    `    raise exception 'futasaku-migrate: this request is not running as one transaction, so nothing was started';`,
    `  end if;`,
    `end $futasaku_guard$;`,
    migration.sql,
    // On its own line: the migration may end in a `--` comment or without a semicolon.
    `;`,
    `insert into ${TABLE} (version, checksum, applied_at) values ('${migration.version}', '${migration.checksum}', ${appliedAt});`,
  ].join('\n');
};

type State = { role: string; owner: string | null; applied: Map<string, string> };

const readState = async (run: RunSql): Promise<State> => {
  const rows = await run(STATE_QUERY);
  const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
  if (!row || typeof row.role !== 'string') throw new Error(`The database did not answer the state question in the expected shape: ${JSON.stringify(rows)?.slice(0, 300)}`);
  const list: unknown = typeof row.applied === 'string' ? JSON.parse(row.applied) : row.applied;
  if (!Array.isArray(list)) throw new Error('The database did not list its applied migrations in the expected shape.');
  const applied = new Map<string, string>();
  for (const entry of list as Record<string, unknown>[]) applied.set(String(entry.version), String(entry.checksum));
  return { role: row.role, owner: typeof row.owner === 'string' ? row.owner : null, applied };
};

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** The state, or a refusal that says why it could not even be read. */
const lookFirst = async (run: RunSql): Promise<State> => {
  try {
    return await readState(run);
  } catch (error) {
    if (/schema_migrations/.test(message(error)) && /does not exist/.test(message(error))) {
      throw new MigrationRefused(`The database has no ${TABLE} table, so there is no record of what was applied to it.`);
    }
    throw new MigrationRefused(`The database could not be read: ${message(error)}.`);
  }
};

export type ApiMigrateOptions = { now?: () => number; dryRun?: boolean; dir?: string; log?: (line: string) => void };

export const migrateOverApi = async (run: RunSql, options: ApiMigrateOptions = {}): Promise<ApiMigrateResult> => {
  const { now = () => Date.now(), dryRun = false, log = () => undefined } = options;
  const migrations = options.dir === undefined ? loadMigrations() : loadMigrations(options.dir);
  const state = await lookFirst(run);
  const result: ApiMigrateResult = { applied: [], skipped: [], pending: [], role: state.role };

  if (state.applied.size === 0) throw new MigrationRefused(`The database records no migration at all. This runner only adds to a database that is already set up.`);
  const known = new Set(migrations.map((m) => m.version));
  for (const version of state.applied.keys()) {
    if (!known.has(version)) throw new MigrationRefused(`The database records ${version}, which this commit does not have: it is older than the database.`);
  }
  const pending: Migration[] = [];
  for (const migration of migrations) {
    const recorded = state.applied.get(migration.version);
    if (recorded === undefined) pending.push(migration);
    else if (recorded !== migration.checksum) {
      throw new MigrationRefused(
        `Migration ${migration.version} was already applied but its contents changed (recorded ${recorded.slice(0, 12)}…, now ${migration.checksum.slice(0, 12)}…). Add a new migration instead of editing an applied one.`,
      );
    } else result.skipped.push(migration.version);
  }
  const newestApplied = [...state.applied.keys()].sort((a, b) => a.localeCompare(b)).at(-1)!;
  for (const migration of pending) {
    if (migration.version.localeCompare(newestApplied) < 0) {
      throw new MigrationRefused(`Pending migration ${migration.version} is older than ${newestApplied}, which is already applied: the record has a gap.`);
    }
    if (hasTransactionControl(migration.sql)) {
      throw new MigrationRefused(`Migration ${migration.version} manages its own transaction, so it cannot be applied and recorded as one request.`);
    }
  }
  if (pending.length > 0 && state.owner !== state.role) {
    throw new MigrationRefused(`This connection writes as "${state.role}", but the earlier tables belong to "${state.owner ?? 'nobody'}": the server might not be able to use tables made this way.`);
  }
  if (dryRun) {
    result.pending = pending.map((m) => m.version);
    return result;
  }

  for (const migration of pending) {
    try {
      await run(migrationBatch(migration, now()));
    } catch (error) {
      // The request failed, or its answer was lost on the way back. Either way the record decides:
      // a batch is all or nothing, so "recorded" means applied and anything else means untouched.
      const after = await readState(run).catch(() => null);
      if (after?.applied.get(migration.version) !== migration.checksum) {
        const before = result.applied.length > 0 ? result.applied.join(', ') : 'none';
        throw new Error(`Migration ${migration.version} failed and none of it was applied: ${message(error)}. Applied before it: ${before}.`);
      }
      log(`  (the answer for ${migration.version} was lost, but the database records it)`);
    }
    result.applied.push(migration.version);
    log(`  applied  ${migration.version}`);
  }

  if (result.applied.length > 0) {
    const after = await readState(run);
    const missing = result.applied.filter((version) => !after.applied.has(version));
    if (missing.length > 0) throw new Error(`The database does not record ${missing.join(', ')} after applying. Check it by hand before anything else runs.`);
  }
  return result;
};

export type SupabaseSqlOptions = { projectRef: string; token: string; fetcher?: typeof fetch; apiBase?: string };

/** {@link RunSql} over Supabase's Management API ("Run sql query"). Errors never contain the token. */
export const supabaseSql = ({ projectRef, token, fetcher = fetch, apiBase = 'https://api.supabase.com' }: SupabaseSqlOptions): RunSql => {
  if (!/^[a-z0-9]{10,40}$/.test(projectRef)) throw new Error('The Supabase project reference is missing or is not one.');
  if (token.trim().length === 0) throw new Error('The Supabase access token is missing.');
  const scrub = (text: string): string => text.split(token).join('[token]');
  return async (query) => {
    let response: Response;
    try {
      response = await fetcher(`${apiBase}/v1/projects/${projectRef}/database/query`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ query, read_only: false }),
      });
    } catch (error) {
      throw new Error(scrub(`the request did not get through (${message(error)})`));
    }
    const text = await response.text();
    if (!response.ok) {
      let detail = text;
      try {
        const parsed = JSON.parse(text) as { message?: unknown };
        if (typeof parsed.message === 'string') detail = parsed.message;
      } catch {
        /* not JSON: the raw text is the detail */
      }
      throw new Error(scrub(`HTTP ${response.status}: ${detail.replace(/\s+/g, ' ').slice(0, 600)}`));
    }
    return text.length === 0 ? [] : (JSON.parse(text) as unknown);
  };
};

const main = async (): Promise<void> => {
  const token = (process.env.SUPABASE_ACCESS_TOKEN ?? '').trim();
  const projectRef = (process.env.PROJECT_REF ?? process.env.SUPABASE_PROJECT_REF ?? '').trim();
  if (token.length === 0 || projectRef.length === 0) {
    console.error('SUPABASE_ACCESS_TOKEN and PROJECT_REF must both be set.');
    process.exit(2);
  }
  const args = new Set(process.argv.slice(2));
  const run = supabaseSql({ projectRef, token });
  console.log(`target: Supabase project ${projectRef} (Management API)`);
  const statusOnly = args.has('--status');
  const dryRun = statusOnly || args.has('--dry-run');
  const result = await migrateOverApi(run, { dryRun, log: (line) => console.log(line) });
  console.log(`writing as: ${result.role}`);
  if (statusOnly) {
    for (const version of result.skipped) console.log(`  applied  ${version}`);
    for (const version of result.pending) console.log(`  pending  ${version}`);
    return;
  }
  for (const version of result.pending) console.log(`  would apply  ${version}`);
  console.log(
    dryRun
      ? `dry run: ${result.pending.length} pending, ${result.skipped.length} already applied`
      : `done: ${result.applied.length} applied, ${result.skipped.length} already applied`,
  );
  if (process.env.GITHUB_ACTIONS && result.applied.length > 0) {
    console.log(`::notice title=Database migrations applied::${result.applied.join(', ')}`);
  }
};

const isEntryPoint = (): boolean => {
  const entry = process.argv[1];
  return entry !== undefined && import.meta.url === pathToFileURL(entry).href;
};

if (isEntryPoint()) {
  void main().catch((error: unknown) => {
    const text = message(error).replace(/\s+/g, ' ');
    console.error(process.env.GITHUB_ACTIONS ? `::error title=Database migrations::${text}` : text);
    process.exit(1);
  });
}
