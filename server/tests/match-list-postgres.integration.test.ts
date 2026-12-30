// THE MATCH LIST on REAL Postgres (release review, 2026-12-30): the bounded query gives what the in-memory store
// gives, and chooses its rows without reading every board (match-list-cost.test.ts holds the rules).
// Runs only with REQUIRE_DATABASE=1 and a DATABASE_URL pointing at a throwaway database (never production).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MatchService } from '../src/service.js';
import { poolFromUrl } from '../src/storage/pg-pool.js';
import { postgresStorage } from '../src/storage/postgres.js';
import type { PgPool } from '../src/storage/postgres.js';
import type { PlayerRecord, Storage } from '../src/storage/types.js';
import { serverTestConfig } from './live-harness.js';

const url = process.env.DATABASE_URL;
const enabled = process.env.REQUIRE_DATABASE === '1' && !!url;

describe.skipIf(!enabled)('the match list on real Postgres', () => {
  let pool: PgPool & { end?: () => Promise<void> };
  let storage: Storage;
  let service: MatchService;
  let clock = 1_800_400_000_000;
  const made: string[] = [];
  const guest = async (): Promise<PlayerRecord> => {
    const g = await service.createGuest();
    made.push(g.player.id);
    return service.authenticate(g.token);
  };

  beforeAll(() => {
    pool = poolFromUrl(url!) as typeof pool;
    storage = postgresStorage(pool);
    service = new MatchService({ storage, config: serverTestConfig(), now: () => clock });
  });
  afterAll(async () => {
    await pool.query('delete from matches where id in (select match_id from match_participants where player_id = any($1::uuid[]))', [made]);
    await pool.query('delete from players where id = any($1::uuid[])', [made]);
    await pool.query('delete from rate_limits where window_start >= $1', [1_800_399_000_000]);
    await pool.end?.();
  });

  it('every open game, the newest finished ones, and an old one whose rematch waits', async () => {
    const a = await guest(), b = await guest(), other = await guest();
    const finished: string[] = [];
    for (let i = 0; i < 8; i++) {
      clock += 4 * 60_000;
      const m = await service.createMatch(a);
      await service.joinMatch(b, m.match.inviteCode!);
      clock += 1000;
      await service.resign(a, m.match.matchId);
      finished.push(m.match.matchId);
    }
    const waiting = (await service.createMatch(a)).match.matchId;
    const playing = (await service.createMatch(a)).match;
    await service.joinMatch(other, playing.inviteCode!);

    const ids = async (n?: number) => (await storage.listMatchesForPlayer(a.id, n)).map((r) => r.match.id).sort();
    expect(await ids()).toEqual([...finished, waiting, playing.matchId].sort());
    expect(await ids(3)).toEqual([...finished.slice(-3), waiting, playing.matchId].sort());
    expect(await ids(0)).toEqual([waiting, playing.matchId].sort());
    expect(await storage.countOpenMatches(a.id)).toBe(2);
    expect(await storage.countOpenMatches(b.id)).toBe(0);

    await service.rematch(b, finished[0]!);
    const rows = await storage.listMatchesForPlayer(a.id, 3);
    expect(rows.filter((r) => r.rematch).map((r) => [r.match.id, r.rematch])).toEqual([[finished[0], 'theirs']]);
    expect((await storage.listMatchesForPlayer(b.id, 0)).filter((r) => r.rematch).map((r) => r.rematch)).toEqual(['mine']);
    const row = rows.find((r) => r.match.id === playing.matchId)!;
    expect([row.opponentId, row.opponentName, row.mySeat]).toEqual([other.id, other.displayName, 0]);
    expect(rows.find((r) => r.match.id === waiting)!.opponentId).toBeNull();

    const list = await service.listMyMatches(a);
    expect(list.find((m) => m.matchId === finished[0])!.rematch).toBe('theirs');
    expect(list.map((m) => m.matchId)).toHaveLength(10);
  });

  it('a seat in a match cancelled in the same instant is a taken seat, not a broken server', async () => {
    const a = await guest();
    expect(await storage.addParticipant({ matchId: '00000000-0000-4000-8000-00000000dead', playerId: a.id, seat: 1, joinedAt: clock, lastSeenAt: clock }))
      .toMatchObject({ ok: false, code: 'SEAT_TAKEN' });
  });
});
