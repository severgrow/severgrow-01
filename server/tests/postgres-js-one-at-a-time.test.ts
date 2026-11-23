// ONE QUERY PER CONNECTION AT A TIME (launch wave test, 2026-11-23). On the real server, ten Planet map
// reads at once took 10-30 s or failed while a plain `select 1` never did. pg_stat_activity showed the
// stuck statements 'active' with wait ClientRead: the database had the start of a query and waited
// for the rest. postgres.js PIPELINES (sends a second query down a connection before the first has
// answered), and Supabase's transaction pooler splits a pipelined, parameterised query across server
// connections; it then hangs until the 10 s stall guard recycles everything on the isolate. A query
// without values goes as one simple message, which is why the health ping never hung.
// The adapter now keeps at most `max` queries in flight (one per connection), and a reserved
// connection (a transaction) holds its place until it is released.
import { describe, expect, it } from 'vitest';
import { poolFromPostgresJs, type PostgresJsSql } from '../src/storage/postgres-js-pool.js';

const fakeSql = () => {
  let inFlight = 0;
  let peak = 0;
  const pending: (() => void)[] = [];
  const run = async () => {
    inFlight++; peak = Math.max(peak, inFlight);
    await new Promise<void>((r) => pending.push(r));
    inFlight--;
    return [{ ok: 1 }];
  };
  const sql: PostgresJsSql = {
    unsafe: () => run(),
    reserve: async () => ({ unsafe: () => run(), release: () => undefined }),
  };
  const flush = async () => { while (pending.length) { pending.shift()!(); await new Promise((r) => setTimeout(r, 0)); } };
  return { sql, peak: () => peak, inFlight: () => inFlight, pending, flush };
};

describe('the postgres.js adapter never pipelines', () => {
  it('ten queries at once on a pool of two: never more than two in flight, all ten answered', async () => {
    const f = fakeSql();
    const pool = poolFromPostgresJs(f.sql, { max: 2 });
    const all = Promise.all(Array.from({ length: 10 }, () => pool.query('select $1', [1])));
    await new Promise((r) => setTimeout(r, 0));
    expect(f.inFlight()).toBe(2);
    await f.flush();
    expect((await all)).toHaveLength(10);
    expect(f.peak()).toBe(2);
  });

  it('a reserved connection holds its place until released', async () => {
    const f = fakeSql();
    const pool = poolFromPostgresJs(f.sql, { max: 2 });
    const a = await pool.connect();
    const b = await pool.connect();
    let third = false;
    const q = pool.query('select $1', [1]).then(() => { third = true; });
    await new Promise((r) => setTimeout(r, 0));
    expect(f.inFlight()).toBe(0); // the plain query waits for a free connection
    a.release?.();
    await new Promise((r) => setTimeout(r, 0));
    expect(f.inFlight()).toBe(1);
    await f.flush();
    await q;
    expect(third).toBe(true);
    b.release?.();
  });

  it('a failed query frees its place', async () => {
    const sql: PostgresJsSql = { unsafe: async () => { throw new Error('boom'); }, reserve: async () => ({ unsafe: async () => [], release: () => undefined }) };
    const pool = poolFromPostgresJs(sql, { max: 1 });
    await expect(pool.query('x')).rejects.toThrow('boom');
    await expect(pool.query('y')).rejects.toThrow('boom'); // not stuck behind the first
  });

  it('a release called twice frees one place only', async () => {
    const f = fakeSql();
    const pool = poolFromPostgresJs(f.sql, { max: 1 });
    const a = await pool.connect();
    a.release?.(); a.release?.();
    const b = await pool.connect();
    let second = false;
    void pool.connect().then(() => { second = true; });
    await new Promise((r) => setTimeout(r, 0));
    expect(second).toBe(false);
    b.release?.();
  });
});
