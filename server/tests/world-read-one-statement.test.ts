// THE PLANET MAP IS ONE STATEMENT (launch wave test, 2026-11-23). On the real server, ten map reads at
// once took 10-20 s or failed (503) while ten chat, challenge or presence reads at once answered in
// under 1.5 s: the map was the one hot read that took a reserved connection for a transaction (BEGIN,
// a FOR SHARE lock, the claims, COMMIT) out of an isolate's two. A stalled transaction recycled the
// isolate's connections and failed every other request on it. One statement reads the revision and the
// claims from the same snapshot (READ COMMITTED gives each statement one snapshot), so the pair still
// always matches, and it borrows a connection for one round trip only.
import { describe, expect, it } from 'vitest';
import { postgresWorldEconomyStore } from '../src/seeds/postgres.js';
import type { PgPool } from '../src/storage/postgres.js';

describe('GET /v1/world reads the map in one statement', () => {
  it('no transaction, no reserved connection, revision and claims from one query', async () => {
    const statements: string[] = [];
    let reserved = 0;
    const pool: PgPool = {
      query: async (text: string) => {
        statements.push(text.replace(/\s+/g, ' ').trim());
        if (/information_schema|to_regclass|pg_class/i.test(text)) return { rows: [{ ok: true, exists: true, present: true }] } as never;
        return { rows: [
          { revision: 7, cell_id: 'a1', owner_id: 'p1', claimed_at: 10, owner_name: 'Maple', owner_level: 3, colour_id: null, skin_id: null },
          { revision: 7, cell_id: 'b2', owner_id: 'p2', claimed_at: 11, owner_name: null, owner_level: null, colour_id: 2, skin_id: 'ash' },
        ] } as never;
      },
      connect: async () => { reserved++; throw new Error('the map must not reserve a connection'); },
    };
    const world = await postgresWorldEconomyStore(pool).world();
    expect(reserved).toBe(0);
    const reads = statements.filter((s) => /world_claims/.test(s));
    expect(reads).toHaveLength(1);
    expect(reads[0]).toMatch(/world_meta/);
    expect(statements.some((s) => /^(begin|commit)$/i.test(s))).toBe(false);
    expect(world.revision).toBe(7);
    expect(world.claims.map((c) => c.cellId)).toEqual(['a1', 'b2']);
  });

  it('an empty map still has its revision', async () => {
    const pool: PgPool = {
      query: async (text: string) => (/world_claims/.test(text)
        ? { rows: [{ revision: 3, cell_id: null }] }
        : { rows: [{ ok: true, exists: true, present: true }] }) as never,
      connect: async () => { throw new Error('no reserve'); },
    };
    expect(await postgresWorldEconomyStore(pool).world()).toEqual({ revision: 3, claims: [] });
  });
});

// The deploy above did not end the hang: ten map reads at once still took 10-20 s, and only 11 of 20
// reached the map query. Every map read first ran the lazy challenge expiry, and that opened a
// transaction (BEGIN, SELECT ... FOR UPDATE, COMMIT) on a reserved connection EVERY time, even with
// nothing due, which is nearly always. Now a plain check comes first; the transaction is opened only
// when something is actually due.
describe('the lazy challenge expiry on every map read', () => {
  it('opens no transaction when nothing is due', async () => {
    let reserved = 0;
    const statements: string[] = [];
    const pool: PgPool = {
      query: async (text: string) => { statements.push(text); return { rows: [{ due: false }] } as never; },
      connect: async () => { reserved++; throw new Error('no transaction when nothing is due'); },
    };
    expect(await postgresWorldEconomyStore(pool).expireChallenges(Date.now())).toBe(0);
    expect(reserved).toBe(0);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(/world_challenges/);
  });

  it('runs the locked transaction when something is due', async () => {
    let reserved = 0;
    const pool: PgPool = {
      query: async () => ({ rows: [{ due: true }] }) as never,
      connect: async () => {
        reserved++;
        return { query: async () => ({ rows: [] }) as never, release: () => undefined };
      },
    };
    expect(await postgresWorldEconomyStore(pool).expireChallenges(Date.now())).toBe(0);
    expect(reserved).toBe(1);
  });
});
