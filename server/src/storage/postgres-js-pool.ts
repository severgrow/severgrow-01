// PgPool adapter for postgres.js (Deno Edge / transaction pooler). Uses prepare: false and
// reserved connections so BEGIN / FOR UPDATE / COMMIT stay on one physical connection.
import type { PgClient, PgPool, PgQueryResult, PgRow } from './postgres.js';

/** Minimal surface of `postgres` (postgres.js) that we need. */
export type PostgresJsSql = {
  unsafe(text: string, values?: readonly unknown[]): Promise<readonly PgRow[]>;
  reserve(): Promise<PostgresJsReserved>;
};

export type PostgresJsReserved = {
  unsafe(text: string, values?: readonly unknown[]): Promise<readonly PgRow[]>;
  release(): void;
};

const asResult = (rows: readonly PgRow[]): PgQueryResult => ({ rows: [...rows] });

/**
 * At most `max` things at a time: a plain query holds a place while it runs, a reserved connection
 * (a transaction) from reserve to release. FIFO, so nothing waits behind later arrivals.
 */
const createGate = (max: number) => {
  let used = 0;
  const waiting: (() => void)[] = [];
  const acquire = (): Promise<void> => {
    if (used < max) { used++; return Promise.resolve(); }
    return new Promise<void>((resolve) => waiting.push(() => { used++; resolve(); }));
  };
  const release = (): void => {
    used = Math.max(0, used - 1);
    const next = waiting.shift();
    if (next) next();
  };
  return { acquire, release };
};

/**
 * Wrap a postgres.js client as the structural PgPool used by postgresStorage.
 *
 * NEVER PIPELINED (launch wave test, 2026-11-23). postgres.js sends a query down a connection that is
 * still busy with another (pipelining). Supabase's transaction pooler splits such a pipelined,
 * parameterised query across server connections, and it hangs ('active', ClientRead, in
 * pg_stat_activity) until the stall guard recycles the isolate's connections: ten Planet map reads at
 * once took 10-30 s or failed on the real server, while a value-less `select 1` (one simple message)
 * never did. With `max` set to the client's own connection count, the adapter keeps one query per
 * connection in flight; the rest wait here, in order (tests/postgres-js-one-at-a-time.test.ts).
 */
export const poolFromPostgresJs = (sql: PostgresJsSql, options: { max?: number } = {}): PgPool => {
  const gate = createGate(Math.max(1, Math.floor(options.max ?? Number.POSITIVE_INFINITY)));
  return {
    async query(text: string, values?: readonly unknown[]): Promise<PgQueryResult> {
      await gate.acquire();
      try {
        return asResult(await sql.unsafe(text, values ?? []));
      } finally {
        gate.release();
      }
    },
    async connect(): Promise<PgClient> {
      await gate.acquire();
      let reserved: PostgresJsReserved;
      try {
        reserved = await sql.reserve();
      } catch (error) {
        gate.release();
        throw error;
      }
      let released = false;
      return {
        async query(text: string, values?: readonly unknown[]): Promise<PgQueryResult> {
          return asResult(await reserved.unsafe(text, values ?? []));
        },
        release(): void {
          if (released) return;
          released = true;
          reserved.release();
          gate.release();
        },
      };
    },
  };
};
