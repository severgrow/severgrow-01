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
import { postgresTerritoryChatStore } from '../src/chat/territory.js';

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

  it('alerts: reads the facts (test accounts left out) and claims each kind once per hour', async () => {
    const now = Date.now();
    const admin = postgresAdminStore(pool);
    const real = randomUUID();
    const bot = randomUUID();
    await pool.query(`insert into players (id, kind, created_at, is_test, display_name) values ($1, 'guest', $2, false, 'Maple'), ($3, 'guest', $2, true, 'Bot')`, [real, now - 1000, bot]);
    await pool.query(`insert into feedback_reports (id, created_at, kind, player_id, message, context) values ($1, $2, 'report', $3, 'froze', '{}'), ($4, $2, 'report', $5, 'test noise', '{}'), ($6, $2, 'crash', $3, E'TypeError: q\n at', '{}')`,
      [randomUUID(), now - 500, real, randomUUID(), bot, randomUUID()]);
    const f = await admin.alertFacts({ now, chatSince: now - 3_600_000, feedbackSince: now - 3_600_000 });
    expect(f.feedback.map((r) => r.message)).toContain('froze');
    expect(f.feedback.map((r) => r.message)).not.toContain('test noise');
    expect(f.crashesLastHour).toBeGreaterThanOrEqual(1);
    const kind = 'feedback' as const;
    await pool.query(`delete from alert_log where kind = $1`, [kind]);
    expect(await admin.claimAlert(kind, now, 3_600_000, 'x')).toBe(true);
    expect(await admin.claimAlert(kind, now + 60_000, 3_600_000, 'x')).toBe(false);
    expect(await admin.claimAlert(kind, now + 3_600_000, 3_600_000, 'x')).toBe(true);
    expect((await admin.alertLastSent())[kind]).toBe(now + 3_600_000);
    await pool.query(`delete from alert_log where kind = $1`, [kind]);
    await pool.query(`delete from feedback_reports where player_id = any($1::uuid[])`, [[real, bot]]);
    await pool.query(`delete from players where id = any($1::uuid[])`, [[real, bot]]);
  });

  it('a player\'s chat report is on Problems at once (no delay, no cache), and can be marked handled', async () => {
    const now = Date.now();
    const admin = postgresAdminStore(pool);
    const chat = postgresTerritoryChatStore(pool);
    const sender = randomUUID();
    const reporter = randomUUID();
    await pool.query(`insert into players (id, kind, created_at, is_test, display_name) values ($1, 'guest', $3, false, 'Nasty'), ($2, 'guest', $3, false, 'Maple')`, [sender, reporter, now - 1000]);
    await chat.send(sender, 'you are trash', randomUUID(), now);
    const msg = (await chat.history(reporter, now)).messages.find((m) => m.text === 'you are trash')!;
    await chat.report(reporter, msg.id, 'abuse', now);
    const open = (await admin.chatReports(now)).find((r) => r.messageId === msg.id);
    expect(open).toMatchObject({ kind: 'planet', text: 'you are trash', reason: 'abuse', senderName: 'Nasty', reporters: ['Maple'], handledAt: null });
    const facts = await admin.alertFacts({ now: now + 1, chatSince: now - 60_000, feedbackSince: now - 60_000 });
    expect(facts.chatReports.some((r) => r.text === 'you are trash')).toBe(true);
    expect(facts.feedback.some((r) => r.message.startsWith('Territory chat'))).toBe(false);
    expect(await admin.handleChatReport({ kind: 'planet', messageId: msg.id, actorId: reporter, now })).toBe(true);
    expect((await admin.chatReports(now)).find((r) => r.messageId === msg.id)?.handledAt).toBe(now);
    await pool.query(`delete from territory_chat_reports where message_id = $1`, [msg.id]);
    await pool.query(`delete from territory_messages where sender_id = $1`, [sender]);
    await pool.query(`delete from feedback_reports where player_id = any($1::uuid[])`, [[sender, reporter]]);
    await pool.query(`delete from players where id = any($1::uuid[])`, [[sender, reporter]]);
  });
});
