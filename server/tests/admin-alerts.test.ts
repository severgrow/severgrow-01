// OWNER ALERTS (launch readiness, 2026-11-23; owner chose email): a database job calls
// POST /v1/alerts/check every 5 minutes; the server emails the owner at most once per kind per hour.
import { describe, expect, it } from 'vitest';
import { decideAlerts, isErrorSpike, resendSender, type AlertEmail, type AlertFacts } from '../src/admin/alerts.js';
import { DEFAULT_SERVER_CONFIG } from '../src/config.js';
import { MatchService } from '../src/service.js';
import { MemoryStorage } from '../src/storage/memory.js';
import { MemoryFeedbackStore } from '../src/feedback/feedback.js';
import { MemoryWorldEconomyStore } from '../src/seeds/memory.js';
import { MemoryIdentityLinkStore } from '../src/accounts/accounts.js';
import { memoryAdminStore } from '../src/admin/memory.js';
import { createAdminRouter } from '../src/admin/router.js';
import { createFetchApp } from '../src/fetch-app.js';

const quiet = (): AlertFacts => ({ dbMs: 30, crashesLastHour: 0, crashesLastWeek: 0, topCrash: null, chatReports: [], feedback: [] });

describe('which problems are worth an email', () => {
  it('nothing when all is quiet', () => {
    expect(decideAlerts(quiet())).toEqual([]);
  });

  it('an error spike is 10+ in an hour AND over 5x the usual rate', () => {
    expect(isErrorSpike(9, 0)).toBe(false);
    expect(isErrorSpike(10, 0)).toBe(true);
    // 168 a week = 1 an hour as usual: 10 is a spike, 4 is not
    expect(isErrorSpike(10, 168)).toBe(true);
    // 504 a week = 3 an hour as usual: 12 is only 4x, not a spike
    expect(isErrorSpike(12, 504)).toBe(false);
    const a = decideAlerts({ ...quiet(), crashesLastHour: 14, crashesLastWeek: 20, topCrash: 'TypeError: x is null' });
    expect(a.map((x) => x.kind)).toEqual(['error_spike']);
    expect(a[0]!.subject).toBe('FUTASAKU: error spike (14 in the last hour)');
    expect(a[0]!.text).toContain('Most common: TypeError: x is null');
  });

  it('the database not answering, a reported chat message, a problem report', () => {
    const a = decideAlerts({
      ...quiet(),
      dbMs: null,
      chatReports: [{ at: 1, where: 'Planet chat', text: 'you are trash', sender: 'Nasty' }],
      feedback: [{ at: 2, message: 'The bot cheated\nmore', player: null }, { at: 1, message: 'Stuck', player: 'Maple' }],
    });
    expect(a.map((x) => x.kind)).toEqual(['db_down', 'player_report', 'feedback']);
    expect(a[1]!.subject).toBe('FUTASAKU: 1 chat message reported by players');
    expect(a[1]!.text).toContain('- Planet chat, Nasty: "you are trash"');
    expect(a[2]!.subject).toBe('FUTASAKU: 2 new problem reports from players');
    expect(a[2]!.text).toContain('- Anonymous: "The bot cheated"');
  });

  it('sends through Resend with the key in the header, never in the body', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const send = resendSender('re_secret', (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response('{}', { status: 200 }); }) as unknown as typeof fetch);
    await send({ to: 'owner@example.com', from: 'a <b@c.d>', subject: 'S', text: 'T' });
    expect(calls[0]!.url).toBe('https://api.resend.com/emails');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer re_secret');
    expect(String(calls[0]!.init.body)).not.toContain('re_secret');
    const failing = resendSender('k', (async () => new Response('no', { status: 403 })) as unknown as typeof fetch);
    await expect(failing({ to: 'x', from: 'y', subject: 's', text: 't' })).rejects.toThrow('403');
  });
});

describe('POST /v1/alerts/check', () => {
  const setup = (opts: { emailTo?: string | null; failDb?: boolean } = {}) => {
    let now = Date.UTC(2026, 10, 27, 13, 0);
    const storage = new MemoryStorage();
    const feedback = new MemoryFeedbackStore();
    const config = { ...DEFAULT_SERVER_CONFIG, corsOrigins: ['*'], alertEmail: { key: 'k', to: opts.emailTo === undefined ? 'owner@example.com' : opts.emailTo, from: 'FUTASAKU alerts <onboarding@resend.dev>' } };
    const service = new MatchService({ storage, config, now: () => now });
    const store = memoryAdminStore({ storage, feedback, economy: new MemoryWorldEconomyStore(), links: new MemoryIdentityLinkStore() });
    const emails: AlertEmail[] = [];
    const logs: string[] = [];
    const admin = createAdminRouter({
      store, authenticate: (t) => service.authenticate(t), config, now: () => now, rulesVersion: service.rulesVersion, storage,
      pingDb: async () => { if (opts.failDb) throw new Error('down'); },
      log: (l) => logs.push(l),
      sendEmail: async (m) => { emails.push(m); },
    });
    const app = createFetchApp({ service, config, live: admin });
    const check = async () => (await app(new Request('http://x/v1/alerts/check', { method: 'POST' }))).json() as Promise<{ ok: boolean; sent: string[]; held: string[] }>;
    const crash = (n: number) => { for (let i = 0; i < n; i++) feedback.rows.push({ id: `c${feedback.rows.length}`, createdAt: now - 60_000, kind: 'crash', playerId: null, message: 'TypeError: boom\n at x', context: {}, build: 'index-A.js', userAgent: null }); };
    const report = (message: string) => feedback.rows.push({ id: `r${feedback.rows.length}`, createdAt: now - 1000, kind: 'report', playerId: null, message, context: {}, build: null, userAgent: null });
    return { check, crash, report, emails, logs, advance: (ms: number) => { now += ms; } };
  };

  it('emails an error spike once, holds it for an hour, then emails again if it is still happening', async () => {
    const t = setup();
    t.crash(12);
    expect(await t.check()).toMatchObject({ ok: true, sent: ['error_spike'] });
    expect(t.emails[0]).toMatchObject({ to: 'owner@example.com', subject: 'FUTASAKU: error spike (12 in the last hour)' });
    t.advance(5 * 60_000);
    expect(await t.check()).toMatchObject({ sent: [], held: ['error_spike'] });
    t.advance(60 * 60_000);
    t.crash(12);
    expect((await t.check()).sent).toEqual(['error_spike']);
    expect(t.emails).toHaveLength(2);
  });

  it('a new problem report is emailed once; the next one waits for the hour, then comes in the next email', async () => {
    const t = setup();
    t.report('The game froze');
    expect((await t.check()).sent).toEqual(['feedback']);
    t.advance(10 * 60_000);
    t.report('Again');
    expect((await t.check()).held).toEqual(['feedback']);
    t.advance(55 * 60_000);
    expect((await t.check()).sent).toEqual(['feedback']);
    expect(t.emails[1]!.text).toContain('"Again"');
    expect(t.emails[1]!.text).not.toContain('froze');
  });

  it('the database not answering is emailed once an hour', async () => {
    const t = setup({ failDb: true });
    expect((await t.check()).sent).toEqual(['db_down']);
    t.advance(5 * 60_000);
    expect((await t.check()).held).toEqual(['db_down']);
  });

  it('without an address it sends nothing and logs what it would have sent', async () => {
    const t = setup({ emailTo: null });
    t.report('hello');
    expect((await t.check()).sent).toEqual([]);
    expect(t.emails).toEqual([]);
    expect(t.logs.some((l) => l.startsWith('ALERT feedback (no email configured)'))).toBe(true);
  });
});

import { readFileSync } from 'node:fs';
describe('migration 0034_alerts_cron.sql', () => {
  const sql = readFileSync(new URL('../migrations/0034_alerts_cron.sql', import.meta.url), 'utf8');
  const code = sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ');
  it('schedules exactly one named job every 5 minutes that POSTs the alert check, with no secret', () => {
    expect(code).toContain("v_job text := 'futasaku-alerts'");
    expect(code).toContain("cron.schedule(v_job, '*/5 * * * *', v_cmd)");
    expect(code).toContain('cron.unschedule(v_job)');
    expect(code).toMatch(/net\.http_post\( url := '[^']*\/functions\/v1\/duel\/v1\/alerts\/check'/);
    expect(code.toLowerCase()).not.toMatch(/authorization|bearer|apikey|x-futasaku-cron/);
  });
});

import { hashToken, newId, newToken } from '../src/ids.js';
import { memoryServerFlags } from '../src/flags.js';
describe('the admin\'s global chat switch: /v1/admin/flags', () => {
  it('only an admin can read or flip it; each flip is audited', async () => {
    const now = Date.UTC(2026, 10, 27, 13, 0);
    const storage = new MemoryStorage();
    const adminId = '00000000-0000-4000-8000-0000000000a1';
    const config = { ...DEFAULT_SERVER_CONFIG, corsOrigins: ['*'], adminPlayerIds: [adminId] };
    const service = new MatchService({ storage, config, now: () => now });
    const store = memoryAdminStore({ storage, feedback: new MemoryFeedbackStore(), economy: new MemoryWorldEconomyStore(), links: new MemoryIdentityLinkStore() });
    const flags = memoryServerFlags();
    const app = createFetchApp({ service, config, live: createAdminRouter({ store, authenticate: (t) => service.authenticate(t), config, now: () => now, rulesVersion: service.rulesVersion, storage, flags, log: (l) => logs.push(l) }) });
    const logs: string[] = [];
    const mint = async (id: string): Promise<string> => {
      await storage.createPlayer({ id, kind: 'account', displayName: 'x', createdAt: now, upgradedAt: null });
      const token = newToken();
      await storage.issueToken({ id: newId(), playerId: id, tokenHash: hashToken(token), createdAt: now, revokedAt: null });
      return token;
    };
    const admin = await mint(adminId);
    const player = await mint('00000000-0000-4000-8000-0000000000b2');
    const call = (token: string, body?: unknown) => app(new Request('http://x/v1/admin/flags', body === undefined
      ? { headers: { authorization: `Bearer ${token}` } }
      : { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    expect((await call(player)).status).toBe(403);
    expect((await call(player, { globalChatOff: true })).status).toBe(403);
    expect(await flags.globalChatOff(now)).toBe(false);
    expect(await (await call(admin)).json()).toMatchObject({ ok: true, globalChatOff: false });
    expect((await call(admin, { globalChatOff: 'yes' })).status).toBe(400);
    expect(await (await call(admin, { globalChatOff: true })).json()).toMatchObject({ ok: true, globalChatOff: true });
    expect(await flags.globalChatOff(now)).toBe(true);
    expect(logs.some((l) => l.startsWith('ADMIN global chat OFF by'))).toBe(true);
  });
});
