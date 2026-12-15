// DELETE MY ACCOUNT / DELETE MY DATA on REAL Postgres (official launch, owner 2026-12-14).
// A throwaway local database only, never production (scripts/throwaway-db.sh):
//
//   REQUIRE_DATABASE=1 LIVE_DATABASE_URL=postgres://postgres@127.0.0.1:55432/futalive PGSSL=disable \
//     npx vitest run server/tests/erase-postgres.integration.test.ts
//
// Proves: after the erase no table holds the player except what is kept on purpose (the players row
// as "Deleted", the finished/active match seats, a challenge it lost, a report OTHERS made about it);
// every token is dead; land is released and the world revision moves; another player's escrowed
// Seeds come back; a waiting lobby is gone; the opponent still sees the match, against "Deleted";
// the account-deletion route ends the games still being played first (forfeit.ts), so the opponent
// wins at once; and the sweeper deletes reports older than 12 months.
import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { poolFromUrl } from '../src/storage/pg-pool.js';
import { postgresStorage } from '../src/storage/postgres.js';
import type { PgPool } from '../src/storage/postgres.js';
import { MatchService } from '../src/service.js';
import { DEFAULT_SERVER_CONFIG } from '../src/config.js';
import { erasePlayerData } from '../src/accounts/erase.js';
import { forfeitOpenMatches } from '../src/accounts/forfeit.js';
import { postgresLiveStore } from '../src/live/postgres.js';
import { createLiveRuntime } from '../src/live/runtime.js';
import { REPORT_RETENTION_MS } from '../src/report-retention.js';
import { migrate } from '../scripts/migrate.js';

const URL_ = (process.env.LIVE_DATABASE_URL ?? '').trim();
const enabled = URL_.length > 0 && process.env.REQUIRE_DATABASE === '1';
const CLOCK = 1_810_000_000_000; // a future time no real row has

describe.skipIf(!enabled)('erase a player (real Postgres)', () => {
  let pool: PgPool & { end?: () => Promise<void> };
  let service: MatchService;
  const q = (text: string, values: unknown[] = []) => pool.query(text, values);

  beforeAll(async () => {
    pool = poolFromUrl(URL_) as typeof pool;
    const dir = mkdtempSync(join(tmpdir(), 'futa-erase-mig-'));
    const src = fileURLToPath(new URL('../migrations', import.meta.url));
    for (const f of readdirSync(src)) if (f.endsWith('.sql') && !f.startsWith('0005') && !f.startsWith('0007')) copyFileSync(join(src, f), join(dir, f));
    await migrate(pool, () => 1, false, dir);
    const config = {
      ...DEFAULT_SERVER_CONFIG,
      corsOrigin: '*',
      rateLimits: { ...DEFAULT_SERVER_CONFIG.rateLimits, guestPerIpPerHour: 1e6, createPerPlayerPerHour: 1e6, createPerIpPerHour: 1e6, joinPerPlayerPerHour: 1e6, joinPerIpPerHour: 1e6 },
    };
    service = new MatchService({ storage: postgresStorage(pool), config, now: () => CLOCK });
  });
  afterAll(async () => { await pool?.end?.(); });

  const cell = () => `e${randomUUID().slice(0, 10)}`;
  const claim = (owner: string, id: string) =>
    q(`insert into world_claims (cell_id, owner_id, claimed_at, purchase_request_key, source) values ($1,$2,1,null,'purchase')`, [id, owner]);
  const challenge = (cellId: string, challenger: string, defender: string, stake: number, stakeCell: string | null) =>
    q(`insert into world_challenges (cell_id, challenger_id, defender_id, status, stake, request_key, created_at, expires_at, stake_cell_id)
       values ($1,$2,$3,'pending',$4,$5,1,$6,$7) returning id`, [cellId, challenger, defender, stake, randomUUID(), CLOCK + 86_400_000, stakeCell]);

  /** Every (table, column) that points at players(id), read from the live schema, not a list. */
  const playerColumns = async () => (await q(
    `select tc.table_name as t, kcu.column_name as c
       from information_schema.table_constraints tc
       join information_schema.key_column_usage kcu on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
       join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
      where tc.constraint_type = 'FOREIGN KEY' and ccu.table_name = 'players' and tc.table_schema = 'public'`)).rows as { t: string; c: string }[];

  it('leaves nothing of the player behind except what is kept on purpose', async () => {
    const e = await service.createGuest();
    const o = await service.createGuest();
    const c = await service.createGuest();
    const E = e.player.id; const O = o.player.id; const C = c.player.id;
    await q(`update players set kind = 'account', display_name = 'Erin', upgraded_at = 1 where id = $1`, [E]);
    await q(`insert into player_identities (provider, subject, player_id, created_at) values ('google', $1, $2, 1)`, [`erase-${E}`, E]);
    await q(`insert into player_tokens (player_id, token_hash, created_at) values ($1, $2, 1)`, [E, randomUUID()]);
    await q(`insert into player_countries (player_id, country, updated_at) values ($1, 'GB', 1)`, [E]);
    await q(`insert into account_prefs (player_id, doc, updated_at) values ($1, '{"music":0.3}'::jsonb, 1)`, [E]);
    await q(`insert into device_link_codes (code_hash, player_id, created_at, expires_at) values ($1, $2, 1, $3)`, [randomUUID(), E, CLOCK + 60_000]);

    // A match in progress against O, and a lobby nobody joined.
    const active = await service.createMatch(await service.authenticate(e.token));
    await service.joinMatch(await service.authenticate(o.token), active.match.inviteCode);
    const lobby = await service.createMatch(await service.authenticate(e.token));
    await q(`insert into match_messages (id, match_id, sender_id, text, request_id, created_at) values ($1,$2,$3,'hello',$4,1)`, [randomUUID(), active.match.matchId, E, randomUUID()]);
    await q(`insert into match_chat_blocks (blocker_id, blocked_id) values ($1, $2)`, [E, O]);

    // Territory chat: E's line, O's report about it (kept), E's report about O (erased).
    const eLine = randomUUID(); const oLine = randomUUID();
    await q(`insert into territory_messages (id, sender_id, text, request_id, created_at) values ($1,$2,'hi all',$3,1)`, [eLine, E, randomUUID()]);
    await q(`insert into territory_messages (id, sender_id, text, request_id, created_at) values ($1,$2,'hey',$3,1)`, [oLine, O, randomUUID()]);
    await q(`insert into territory_chat_reports (message_id, reporter_id, sender_id, text, reason, created_at) values ($1,$2,$3,'hi all','spam',$4)`, [eLine, O, E, CLOCK]);
    await q(`insert into territory_chat_reports (message_id, reporter_id, sender_id, text, reason, created_at) values ($1,$2,$3,'hey','other',$4)`, [oLine, E, O, CLOCK]);
    const report = (await q(`insert into feedback_reports (created_at, kind, player_id, message) values ($1,'report',$2,'it froze') returning id`, [CLOCK, E])).rows[0]!.id;

    // Seeds and land. C escrowed 30 Seeds (a legacy Seed stake) to challenge E's tile; E staked a
    // tile to challenge O's.
    await q(`insert into seed_wallets (player_id, balance, lifetime_earned) values ($1, 100, 100)`, [E]);
    await q(`insert into seed_ledger (id, player_id, delta, balance_after, category, source_key, economy_version, created_at) values ($1,$2,100,100,'reward','t:1',1,1)`, [randomUUID(), E]);
    const [e1, e2, o1] = [cell(), cell(), cell()];
    await claim(E, e1); await claim(E, e2); await claim(O, o1);
    const fromC = (await challenge(e1, C, E, 30, null)).rows[0]!.id as string;
    const fromE = (await challenge(o1, E, O, 1, e2)).rows[0]!.id as string;
    const revision = Number((await q('select revision from world_meta where version = 1')).rows[0]!.revision);

    expect(await erasePlayerData(pool, { playerId: E, now: CLOCK })).toEqual({ tiles: 2 });

    // What is kept, on purpose.
    const kept: Record<string, number> = {
      'players.id': 1, // not a FK column; listed for clarity
      'match_participants.player_id': 1, // the match in progress (the lobby is gone)
      'world_challenges.challenger_id': 1, // E's challenge on O's tile, closed as stale
      'territory_chat_reports.sender_id': 1, // O's report about E, until the 12-month sweep
    };
    const left: Record<string, number> = {};
    for (const { t, c: col } of await playerColumns()) {
      const n = Number((await q(`select count(*)::int as n from ${t} where ${col} = $1`, [E])).rows[0]!.n);
      if (n > 0) left[`${t}.${col}`] = n;
    }
    expect(left).toEqual(Object.fromEntries(Object.entries(kept).filter(([k]) => k !== 'players.id')));

    const row = (await q('select kind, display_name, upgraded_at from players where id = $1', [E])).rows[0]!;
    expect(row).toMatchObject({ kind: 'guest', display_name: 'Deleted', upgraded_at: null });
    await expect(service.authenticate(e.token)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect((await q('select 1 from matches where id = $1', [lobby.match.matchId])).rows).toHaveLength(0);
    expect((await q(`select status from world_challenges where id = $1`, [fromE])).rows[0]!.status).toBe('stale');
    expect((await q(`select 1 from world_challenges where id = $1`, [fromC])).rows).toHaveLength(0); // its tile is gone
    expect(Number((await q('select revision from world_meta where version = 1')).rows[0]!.revision)).toBe(revision + 1);
    expect((await q('select owner_id from world_claims where cell_id = $1', [o1])).rows[0]!.owner_id).toBe(O);
    // C's escrow came back, with its ledger line.
    expect(Number((await q('select balance from seed_wallets where player_id = $1', [C])).rows[0]!.balance)).toBe(30);
    expect((await q('select delta from seed_ledger where player_id = $1 and source_key = $2', [C, `world-challenge:${fromC}:refund`])).rows).toHaveLength(1);
    // The report stays, without the player; O's own line and O's own things are untouched.
    expect((await q('select player_id from feedback_reports where id = $1', [report])).rows[0]!.player_id).toBeNull();
    expect((await q('select 1 from territory_messages where id = $1', [oLine])).rows).toHaveLength(1);
    // O still has the match, against "Deleted".
    const theirs = await service.listMyMatches(await service.authenticate(o.token));
    const match = theirs.find((m) => m.matchId === active.match.matchId) as unknown as Record<string, unknown> | undefined;
    expect(match).toBeDefined();
    expect(JSON.stringify(match)).toContain('Deleted');
    expect(JSON.stringify(match)).not.toContain('Erin');

    // A second erase finds nothing more to do and does not fail.
    expect(await erasePlayerData(pool, { playerId: E, now: CLOCK })).toEqual({ tiles: 0 });
    expect(await erasePlayerData(pool, { playerId: randomUUID(), now: CLOCK })).toBeNull();
  });

  it('the games still being played end first: the opponent wins at once (resigned), through the real live service', async () => {
    const config = { ...DEFAULT_SERVER_CONFIG, corsOrigin: '*', rateLimits: { ...DEFAULT_SERVER_CONFIG.rateLimits, guestPerIpPerHour: 1e6, createPerPlayerPerHour: 1e6, createPerIpPerHour: 1e6, joinPerPlayerPerHour: 1e6, joinPerIpPerHour: 1e6 } };
    const rt = createLiveRuntime({ storage: postgresStorage(pool), live: postgresLiveStore(pool), server: config, now: () => CLOCK });
    const svc = new MatchService({ storage: rt.storage, config, now: () => CLOCK });
    const e = await svc.createGuest();
    const o = await svc.createGuest();
    const E = await svc.authenticate(e.token);
    const active = await svc.createMatch(E);
    await svc.joinMatch(await svc.authenticate(o.token), active.match.inviteCode);
    const lobby = await svc.createMatch(E);

    expect(await forfeitOpenMatches({ service: svc, storage: rt.storage, live: rt.service })(E)).toBe(1);
    const row = await postgresStorage(pool).matchById(active.match.matchId);
    expect(row?.status).toBe('finished');
    expect(row?.result).toMatchObject({ winner: 1, reason: 'resigned' });
    // The lobby is left for the erase, which deletes it.
    expect((await q('select status from matches where id = $1', [lobby.match.matchId])).rows[0]!.status).toBe('waiting');
    await erasePlayerData(pool, { playerId: E.id, now: CLOCK });
    expect((await q('select 1 from matches where id = $1', [lobby.match.matchId])).rows).toHaveLength(0);
    // O keeps the finished match, against "Deleted".
    const theirs = await svc.listMyMatches(await svc.authenticate(o.token));
    expect(theirs.find((m) => m.matchId === active.match.matchId)).toMatchObject({ status: 'finished', opponentName: 'Deleted' });
  });

  it('the sweeper deletes problem reports and reported chat copies older than 12 months', async () => {
    const a = await service.createGuest();
    const b = await service.createGuest();
    const old = CLOCK - REPORT_RETENTION_MS - 1;
    const recent = CLOCK - REPORT_RETENTION_MS + 60_000;
    const oldReport = (await q(`insert into feedback_reports (created_at, kind, message) values ($1,'report','old') returning id`, [old])).rows[0]!.id;
    const newReport = (await q(`insert into feedback_reports (created_at, kind, message) values ($1,'report','new') returning id`, [recent])).rows[0]!.id;
    const [m1, m2] = [randomUUID(), randomUUID()];
    await q(`insert into territory_chat_reports (message_id, reporter_id, sender_id, text, reason, created_at) values ($1,$2,$3,'x','spam',$4)`, [m1, a.player.id, b.player.id, old]);
    await q(`insert into territory_chat_reports (message_id, reporter_id, sender_id, text, reason, created_at) values ($1,$2,$3,'y','spam',$4)`, [m2, a.player.id, b.player.id, recent]);
    await postgresStorage(pool).sweep(CLOCK, 30 * 86_400_000);
    expect((await q('select id from feedback_reports where id = any($1::uuid[])', [[oldReport, newReport]])).rows.map((r) => r.id)).toEqual([newReport]);
    expect((await q('select message_id from territory_chat_reports where message_id = any($1::uuid[])', [[m1, m2]])).rows.map((r) => r.message_id)).toEqual([m2]);
  });
});
