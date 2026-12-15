// ANONYMOUS SPEED REPORTS (owner, 2026-12-05): the server end. A phone posts a small note of how a
// stretch of play felt (web/src/logic/speed-report.ts). The server keeps only fields it knows, in the
// ranges they can have, with no player, no IP address and no browser string, and refuses floods. The
// admin page reads a summary per release.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MatchService } from '../src/service.js';
import { MemoryStorage } from '../src/storage/memory.js';
import { DEFAULT_SERVER_CONFIG } from '../src/config.js';
import { chainRouters } from '../src/feedback/feedback.js';
import { createFetchApp } from '../src/fetch-app.js';
import { MemorySpeedStore, cleanSpeedReport, createSpeedRouter, shapeSpeed, SPEED_LIMITS, type SpeedRow } from '../src/speed/speed.js';

const NOW = 1_765_000_000_000;

const report = (over: Record<string, unknown> = {}) => ({
  v: 1, build: 'assets/main-AB12.js', channel: 'futa05', site: 'test', part: 1, seconds: 312,
  device: { os: 'ios', osVersion: 18, engine: 'webkit', form: 'phone', dpr: 3, cores: 6, memory: null, homeApp: true },
  inputs: 12, inp: 96, worst: { ms: 180, name: 'pointerup', target: 'card', delay: 8, work: 120, paint: 52 },
  slowInputs: 0, slowTargets: [], freezes: null, worstFreeze: null, startup: { ready: 800, painted: 1200, visible: 1300 },
  ...over,
});

const setup = (perHour: number = SPEED_LIMITS.perIpPerHour) => {
  const storage = new MemoryStorage();
  const config = { ...DEFAULT_SERVER_CONFIG, corsOrigin: '*' };
  const service = new MatchService({ storage, config });
  const store = new MemorySpeedStore();
  const router = createSpeedRouter({ store, storage, now: () => NOW, perIpPerHour: perHour });
  const app = createFetchApp({ service, config, live: chainRouters(async () => null, router) });
  const post = (body: unknown, ip = '8.8.8.8', raw?: string) =>
    app(new Request('http://x/v1/speed', {
      method: 'POST',
      // What navigator.sendBeacon sends for a string: plain text, so the browser skips the preflight.
      headers: { 'content-type': 'text/plain;charset=UTF-8', 'x-forwarded-for': ip, 'user-agent': 'Mozilla/5.0 (iPhone) Secret/1', authorization: 'Bearer quokka-bearer-token' },
      body: raw ?? JSON.stringify(body),
    }));
  return { store, post };
};

describe('POST /v1/speed', () => {
  it('keeps a report as sent, plain text and all', async () => {
    const t = setup();
    const res = await t.post(report());
    expect(res.status).toBe(202);
    const [row] = t.store.rows;
    expect(row).toMatchObject({ createdAt: NOW, site: 'test', build: 'assets/main-AB12.js' });
    expect(row!.report).toMatchObject({ inputs: 12, inp: 96, device: { os: 'ios', osVersion: 18 }, startup: { visible: 1300 } });
  });

  it('keeps no player, no address and no browser string, whatever the request carries', async () => {
    const t = setup();
    await t.post(report({ playerId: 'p-1', token: 'SECRET', device: { ...report().device, userAgent: 'Mozilla/5.0 Secret', ip: '1.2.3.4' } }));
    const text = JSON.stringify(t.store.rows);
    for (const leak of ['p-1', 'SECRET', 'Mozilla', '8.8.8.8', '1.2.3.4', 'quokka-bearer-token']) expect(text.includes(leak), leak).toBe(false);
  });

  it('keeps each number in the range it can have, and each label to its plain letters', async () => {
    const t = setup();
    await t.post(report({
      inputs: -5, inp: 9e9, part: 400, seconds: 'long',
      worst: { ms: 180, name: '<img onerror>', target: 'card"><script>', delay: -1, work: 120, paint: 52 },
      slowTargets: ['card', '#menu-play', '.x', 'four', 'five'],
      startup: { visible: 1300, evil: 5 },
      device: { os: 'plan9', osVersion: 1e6, engine: 'trident', form: 'phone', dpr: 99, cores: 1000, memory: 8, homeApp: 'yes' },
    }));
    const r = t.store.rows[0]!.report;
    expect(r.inputs).toBe(0);
    expect(r.inp).toBe(60_000);
    expect(r.part).toBe(20);
    expect(r.seconds).toBe(0);
    expect(r.worst).toEqual({ ms: 180, name: 'imgonerror', target: 'cardscript', delay: 0, work: 120, paint: 52 });
    expect(r.slowTargets).toEqual(['card', '#menu-play', '.x']);
    expect(r.startup).toEqual({ visible: 1300 });
    expect(r.device).toEqual({ os: 'other', osVersion: null, engine: 'other', form: 'phone', dpr: 5, cores: 16, memory: 8, homeApp: false });
  });

  it('refuses what is not a speed report, with a stable code', async () => {
    const t = setup();
    for (const bad of [{ v: 2 }, [], 'x']) {
      const res = await t.post(bad);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe('INVALID_REQUEST');
    }
    expect((await t.post(null, undefined, '{not json')).status).toBe(400);
    expect((await t.post(null, undefined, 'x'.repeat(20_000))).status).toBe(400);
    expect(t.store.rows).toHaveLength(0);
  });

  it('a flood from one address is refused; another address is not held up', async () => {
    const t = setup(3);
    for (let i = 0; i < 3; i++) expect((await t.post(report())).status).toBe(202);
    expect((await t.post(report())).status).toBe(429);
    expect((await t.post(report(), '9.9.9.9')).status).toBe(202);
    expect(t.store.rows).toHaveLength(4);
  });
});

describe('cleanSpeedReport', () => {
  it('a report without frame timing (Safari) keeps its freezes unknown, not zero', () => {
    expect(cleanSpeedReport(report({ freezes: null, worstFreeze: null }))!.freezes).toBeNull();
    expect(cleanSpeedReport(report({ freezes: 2, worstFreeze: { ms: 300, blocking: 250, script: 'main-AB12.js render' } }))!.worstFreeze)
      .toEqual({ ms: 300, blocking: 250, script: 'main-AB12.js render' });
  });
});

describe('the admin summary', () => {
  const row = (over: Record<string, unknown>, at = NOW - 3_600_000): SpeedRow => {
    const r = cleanSpeedReport(report(over))!;
    return { id: String(Math.random()), createdAt: at, site: r.site, build: r.build, report: r };
  };

  it('per release and site, newest first: reports, taps, the 75th-percentile typical worst tap, slow share, start-up', () => {
    const rows = [
      row({ inp: 80 }), row({ inp: 120 }), row({ inp: 260, slowInputs: 2, slowTargets: ['card'] }), row({ inp: 90, part: 2, startup: {} }),
      row({ build: 'assets/main-OLD1.js', inp: 400 }, NOW - 5 * 86_400_000),
    ];
    const s = shapeSpeed(rows, NOW);
    expect(s.groups.map((g) => g.build)).toEqual(['assets/main-AB12.js', 'assets/main-OLD1.js']);
    const g = s.groups[0]!;
    expect(g).toMatchObject({ site: 'test', reports: 4, taps: 48, inpP75: 120, slowShare: 0.25, visibleP75: 1300 });
    expect(g.slowTargets).toEqual([{ target: 'card', n: 2 }]);
    expect(g.devices[0]).toMatchObject({ os: 'ios', engine: 'webkit', reports: 4 });
  });

  it('only the last seven days', () => {
    const s = shapeSpeed([row({}, NOW - 8 * 86_400_000)], NOW);
    expect(s.groups).toEqual([]);
    expect(s.days).toBe(7);
  });
});

describe('migration 0038_speed_reports.sql', () => {
  const sql = readFileSync(new URL('../migrations/0038_speed_reports.sql', import.meta.url), 'utf8');
  it('one table with no player column, locked away from the public roles, deleted after 90 days', () => {
    expect(sql).toMatch(/create table if not exists speed_reports/);
    expect(sql).not.toMatch(/player_id|user_agent|\bip\b/);
    expect(sql).toMatch(/enable row level security/);
    expect(sql).toMatch(/revoke all on speed_reports from %I/);
    expect(sql).toMatch(/futasaku-speed-retention/);
    expect(sql).toMatch(/90 \* 86400000/);
  });
});

describe('GET /v1/admin/speed', () => {
  const ADMIN_ID = '37e3d4d0-a34c-45b3-bc61-992fcf392912';
  const adminSetup = async (withSpeed: boolean) => {
    const { hashToken, newId, newToken } = await import('../src/ids.js');
    const { memoryAdminStore } = await import('../src/admin/memory.js');
    const { createAdminRouter } = await import('../src/admin/router.js');
    const { MemoryWorldEconomyStore } = await import('../src/seeds/memory.js');
    const storage = new MemoryStorage();
    const config = { ...DEFAULT_SERVER_CONFIG, corsOrigins: ['*'], adminPlayerIds: [ADMIN_ID] };
    const economy = new MemoryWorldEconomyStore();
    const service = new MatchService({ storage, config, now: () => NOW });
    const speed = new MemorySpeedStore();
    const admin = createAdminRouter({
      store: memoryAdminStore({ storage, feedback: null as never, economy, links: null as never }), economy,
      authenticate: (t) => service.authenticate(t), config, now: () => NOW, rulesVersion: service.rulesVersion, storage,
      log: () => undefined, ...(withSpeed ? { speed } : {}),
    });
    const app = createFetchApp({ service, config, live: chainRouters(async () => null, createSpeedRouter({ store: speed, storage, now: () => NOW }), admin) });
    const token = async (id: string) => {
      await storage.createPlayer({ id, kind: 'account', displayName: 'P', createdAt: NOW, upgradedAt: NOW });
      const t = newToken();
      await storage.issueToken({ id: newId(), playerId: id, tokenHash: hashToken(t), createdAt: NOW, revokedAt: null });
      return t;
    };
    const get = async (t?: string) => app(new Request('http://x/v1/admin/speed', t ? { headers: { authorization: `Bearer ${t}` } } : {}));
    return { app, token, get, newId };
  };

  it('is admin-only', async () => {
    const t = await adminSetup(true);
    expect((await t.get()).status).toBe(401);
    expect((await t.get(await t.token(t.newId()))).status).toBe(403);
  });

  it('summarises what phones sent, per release', async () => {
    const t = await adminSetup(true);
    await t.app(new Request('http://x/v1/speed', { method: 'POST', headers: { 'x-forwarded-for': '7.7.7.7' }, body: JSON.stringify(report()) }));
    const res = await t.get(await t.token(ADMIN_ID));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; days: number; reports: number; groups: { build: string; inpP75: number }[] };
    expect(body).toMatchObject({ ok: true, days: 7, reports: 1 });
    expect(body.groups[0]).toMatchObject({ build: 'assets/main-AB12.js', inpP75: 96 });
  });

  it('a server without the store says so', async () => {
    const t = await adminSetup(false);
    expect((await t.get(await t.token(ADMIN_ID))).status).toBe(404);
  });
});
