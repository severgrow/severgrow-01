// FAIR PLAY AND SAFE WRITES on REAL Postgres (release review, 2026-12-30). Every case here was a real hole that
// the in-memory store could not show: SQL patterns, two statements with a gap between them, a lock not taken.
// Runs only with REQUIRE_DATABASE=1 and a DATABASE_URL pointing at a throwaway database (never production).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Action } from '../../src/engine/index.js';
import { erasePlayerData } from '../src/accounts/erase.js';
import { postgresWorldEconomyStore } from '../src/seeds/postgres.js';
import { MatchService } from '../src/service.js';
import { poolFromUrl } from '../src/storage/pg-pool.js';
import { postgresStorage } from '../src/storage/postgres.js';
import type { PgClient, PgPool } from '../src/storage/postgres.js';
import type { PlayerRecord } from '../src/storage/types.js';
import { WORLD_CELLS, worldNeighbours } from '../src/world.js';
import { DAY, serverTestConfig } from './live-harness.js';

const url = process.env.DATABASE_URL;
const enabled = process.env.REQUIRE_DATABASE === '1' && !!url;
const START = 1_800_300_000_000;

describe.skipIf(!enabled)('fair play on real Postgres', () => {
  let pool: PgPool & { end?: () => Promise<void> };
  let clock = START;
  let n = 0;
  const made: string[] = [];
  const on = (p: PgPool): MatchService => new MatchService({ storage: postgresStorage(p), config: serverTestConfig(), now: () => clock });
  let service: MatchService;

  beforeAll(() => { pool = poolFromUrl(url!) as typeof pool; service = on(pool); });
  afterAll(async () => {
    await pool.query('delete from world_claims where owner_id = any($1::uuid[])', [made]);
    await pool.query('delete from world_challenges where challenger_id = any($1::uuid[]) or defender_id = any($1::uuid[])', [made]);
    await pool.query('delete from matches where id in (select match_id from match_participants where player_id = any($1::uuid[]))', [made]);
    await pool.query('delete from seed_ledger where player_id = any($1::uuid[])', [made]);
    await pool.query('delete from players where id = any($1::uuid[])', [made]);
    await pool.query('delete from rate_limits where window_start >= $1', [Math.floor(START / 3_600_000) * 3_600_000 - DAY]);
    await pool.end?.();
  });

  const guest = async (): Promise<PlayerRecord> => {
    const g = await service.createGuest();
    made.push(g.player.id);
    return service.authenticate(g.token);
  };
  /** A fresh duel; `first` is the player whose turn it is. */
  const duel = async () => {
    const a = await guest(), b = await guest();
    const created = await service.createMatch(a);
    const id = created.match.matchId;
    await service.joinMatch(b, created.match.inviteCode!);
    const view = await service.viewPayload(a, id);
    return { id, first: view.actor === view.seat ? a : b, second: view.actor === view.seat ? b : a };
  };
  /** Draw, skip Grow, Throw the lowest card: one turn, as the page sends it. */
  const turn = async (player: PlayerRecord, id: string): Promise<{ expectedRevision: number; actions: Action[] }> => {
    const v = await service.viewPayload(player, id);
    const card = [...v.view.hand].map((c) => c.id).sort((x, y) => x - y)[0]!;
    return { expectedRevision: v.revision, actions: [{ t: 'Draw', from: 'deck' }, { t: 'EndAct' }, { t: 'Discard', card }] };
  };

  const hold = (cell: string, owner: PlayerRecord) =>
    pool.query("insert into world_claims (cell_id, owner_id, claimed_at, purchase_request_key, source) values ($1,$2,1,null,'purchase')", [cell, owner.id]);
  const freeCells = async (): Promise<Set<string>> => {
    const held = new Set((await postgresWorldEconomyStore(pool).world()).claims.map((c) => c.cellId));
    return new Set(WORLD_CELLS.map((c) => c.id).filter((id) => !held.has(id)));
  };

  it('a request id is never a pattern: repeating one never answers with the other player\'s hand', async () => {
    for (const id of ['%', '_', 'a_c']) {
      const { id: match, first, second } = await duel();
      const mine = { requestId: id, ...(await turn(first, match)) };
      const sent = await service.submitAction(first, match, mine).then((r) => r, (e: { code?: string }) => e.code);
      // Refused outright, or accepted as plain text. Either way the opponent's own turn never answers it.
      if (sent === 'INVALID_REQUEST') continue;
      await service.submitAction(second, match, { requestId: id === 'a_c' ? 'abc' : randomUUID(), ...(await turn(second, match)) });
      const again = await service.submitAction(first, match, mine);
      expect(again.replayed).toBe(true);
      const own = await service.viewPayload(first, match);
      expect(again.player.seat).toBe(own.seat);
      expect(again.player.view.hand).toEqual(own.view.hand);
    }
  });

  it('the daily sweep never writes over a move that landed while it was working', async () => {
    const { id, first } = await duel();
    const move = await turn(first, id);
    clock += 25 * 60 * 60 * 1000; // past the deadline, with the first timeout still spared
    let moved = false;
    /** The player's move lands in the gap: right after the sweep has read what is overdue. */
    const gap: PgPool = {
      ...pool,
      connect: () => pool.connect(),
      query: async (sql: string, params?: unknown[]) => {
        const r = await pool.query(sql, params as never);
        if (!moved && /turn_deadline_at </.test(sql)) { moved = true; await service.submitAction(first, id, { requestId: `mid-${n++}`, ...move }); }
        return r;
      },
    } as PgPool;
    await postgresStorage(gap).sweep(clock, 10_000 * DAY);
    expect(moved).toBe(true);
    const row = (await pool.query('select revision, status, (select count(*)::int from match_moves where match_id = $1) as moves from matches where id = $1', [id])).rows[0]!;
    expect(Number(row.revision)).toBe(Number(row.moves));
    expect(row.status).toBe('active');
  });

  it('a sale and an edit or an erase of the same tile that lock each other out both finish', async () => {
    const free = await freeCells();
    for (const other of ['edit', 'erase'] as const) {
      const a = await guest();
      const cell = [...free][0]!;
      free.delete(cell);
      await postgresWorldEconomyStore(pool).wallet(a.id);
      await hold(cell, a);
      let go!: () => void, tries = 0;
      const wait = new Promise<void>((done) => { go = done; });
      let held!: () => void;
      const reached = new Promise<void>((done) => { held = done; });
      /** The sale stands still holding the tile, before it asks for the map. */
      const slow: PgPool = {
        ...pool,
        query: (sql: string, params?: unknown[]) => pool.query(sql, params as never),
        connect: async () => {
          const client = await pool.connect();
          return {
            query: async (sql: string, params?: unknown[]) => {
              const r = await client.query(sql, params as never);
              if (/from world_claims where cell_id=\$1 for update/.test(sql)) { tries++; held(); await wait; }
              return r;
            },
            release: () => client.release?.(),
          } as PgClient;
        },
      } as PgPool;
      const sale = postgresWorldEconomyStore(slow).sell(a.id, cell, `sale-${randomUUID()}`, clock);
      await reached;
      const second = other === 'edit'
        ? postgresWorldEconomyStore(pool).adminSetCell({ cellId: cell, ownerId: null, actorId: a.id, reason: 'test', now: clock } as never)
        : erasePlayerData(pool, { playerId: a.id, now: clock });
      setTimeout(go, 300);
      const [sold, done] = await Promise.all([sale.then((r) => r.ok || r.code, (e: { code?: string }) => e.code), second.then(() => 'done', (e: { code?: string }) => e.code)]);
      expect([true, 'NOT_OWNED'], other).toContain(sold);
      expect(done, other).toBe('done');
      expect(tries).toBeGreaterThan(0);
      expect((await pool.query('select 1 from world_claims where cell_id = $1', [cell])).rows).toEqual([]);
    }
  });

  it('a tile cannot be sold while it is being put at stake, by either side', async () => {
    const world = postgresWorldEconomyStore(pool);
    const free = await freeCells();
    for (const side of ['stake', 'target'] as const) {
      const a = await guest(), b = await guest();
      const cell = [...free].find((c) => worldNeighbours(c).some((x) => free.has(x)))!;
      const near = worldNeighbours(cell).find((x) => free.has(x))!;
      free.delete(cell); free.delete(near);
      await world.wallet(a.id); await world.wallet(b.id);
      for (const [c, p] of [[near, a], [cell, b]] as const) await hold(c, p);
      let release!: () => void;
      const wait = new Promise<void>((done) => { release = done; });
      let inserted!: () => void;
      const reached = new Promise<void>((done) => { inserted = done; });
      /** The challenge stands still between writing its row and saving it. */
      const slow: PgPool = {
        ...pool,
        query: (sql: string, params?: unknown[]) => pool.query(sql, params as never),
        connect: async () => {
          const client = await pool.connect();
          return {
            query: async (sql: string, params?: unknown[]) => {
              const r = await client.query(sql, params as never);
              if (/insert into world_challenges/.test(sql)) { inserted(); await wait; }
              return r;
            },
            release: () => client.release?.(),
          } as PgClient;
        },
      } as PgPool;
      const sent = postgresWorldEconomyStore(slow).sendChallenge({ challengerId: a.id, cellId: cell, requestId: `req-${randomUUID()}`, now: clock });
      await reached;
      const seller = side === 'stake' ? a : b;
      const sale = world.sell(seller.id, side === 'stake' ? near : cell, `sale-${randomUUID()}`, clock);
      setTimeout(release, 300);
      expect((await sent).ok).toBe(true);
      expect(await sale).toMatchObject({ ok: false, code: 'CELL_BUSY' });
      const owner = (await pool.query('select owner_id from world_claims where cell_id = $1', [side === 'stake' ? near : cell])).rows[0];
      expect(String(owner?.owner_id)).toBe(seller.id);
    }
  });

  it('settles a finished duel however many older ones are still being played', async () => {
    const world = postgresWorldEconomyStore(pool);
    const a = await guest(), b = await guest();
    const { id: open } = await duel();
    const { id: done, first } = await duel();
    await service.resign(first, done);
    const cells = [...(await freeCells())];
    const row = async (match: string, i: number) => (await hold(cells[i]!, b), pool.query(
      `insert into world_challenges (id, cell_id, challenger_id, defender_id, status, stake, stake_cell_id, request_key, created_at, expires_at, match_id, responded_at)
       values ($1,$2,$3,$4,'accepted',0,$2,$5,$6,$7,$8,$6)`,
      [randomUUID(), cells[i]!, a.id, b.id, `old-${randomUUID()}`, 1_000 + i, clock + DAY, match]));
    for (let i = 0; i < 55; i++) await row(open, i);
    await row(done, 55);
    expect((await world.challengesAwaitingSettlement()).map((c) => c.matchId)).toContain(done);
    expect((await world.challengesAwaitingSettlement()).map((c) => c.matchId)).not.toContain(open);
  });
});
