// THE ADMIN'S TODAY PAGE (launch readiness, 2026-11-23): one request, plain numbers. The shaping is
// pure (server/src/admin/today.ts); the stores only gather facts, with test accounts already left out.
import { describe, expect, it } from 'vitest';
import { shapeToday, type TodayFacts } from '../src/admin/today.js';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 27, 15, 0, 0); // Fri 27 Nov, 15:00 UTC
const day = (offset: number) => new Date(NOW + offset * DAY).toISOString().slice(0, 10);
const at = (offset: number, hours = 10) => Date.UTC(2026, 10, 27 + offset, hours);

const empty = (): TodayFacts => ({
  players: [], days: [], milestones: [], sources: [], finishedMatches: [], reports: [], crashes: [], openReports: 0, dbMs: 40,
});

describe('Today', () => {
  it('counts a player who only played offline (lessons, Practice): their "here today" is enough', () => {
    const f = empty();
    f.players.push({ id: 'p1', createdAt: at(0) });
    f.days.push({ playerId: 'p1', day: day(0) });
    f.milestones.push({ playerId: 'p1', name: 'opened' }, { playerId: 'p1', name: 'lesson1_done' });
    const t = shapeToday(f, NOW);
    expect(t.numbers.newPlayers).toEqual({ today: 1, yesterday: 0 });
    expect(t.numbers.playersToday).toEqual({ today: 1, yesterday: 0 });
    expect(t.funnel.steps.find((s) => s.key === 'lesson1')!.count).toBe(1);
  });

  it('came back from yesterday: here yesterday and here today', () => {
    const f = empty();
    for (const id of ['a', 'b', 'c']) { f.players.push({ id, createdAt: at(-1) }); f.days.push({ playerId: id, day: day(-1) }); }
    f.days.push({ playerId: 'a', day: day(0) });
    const t = shapeToday(f, NOW);
    expect(t.numbers.cameBack.today).toBe(1);
    expect(t.numbers.cameBackLine).toBe('1 of 3 players from yesterday came back today (33%)');
  });

  it('online games played today and yesterday', () => {
    const f = empty();
    f.finishedMatches.push({ finishedAt: at(0) }, { finishedAt: at(0, 2) }, { finishedAt: at(-1) });
    expect(shapeToday(f, NOW).numbers.onlineGames).toEqual({ today: 2, yesterday: 1 });
  });

  it('new players by source, today and over seven days; no source reads as "Direct"', () => {
    const f = empty();
    f.players.push({ id: 'a', createdAt: at(0) }, { id: 'b', createdAt: at(0) }, { id: 'c', createdAt: at(-3) }, { id: 'd', createdAt: at(-9) });
    f.sources.push({ playerId: 'a', source: 'playmygame', referrer: 'reddit.com' }, { playerId: 'c', source: null, referrer: 'reddit.com' }, { playerId: 'd', source: 'webgames', referrer: null });
    const t = shapeToday(f, NOW);
    expect(t.sources.today).toEqual([{ label: 'playmygame', count: 1 }, { label: 'Direct', count: 1 }]);
    expect(t.sources.week).toEqual([{ label: 'playmygame', count: 1 }, { label: 'reddit.com', count: 1 }, { label: 'Direct', count: 1 }]);
  });

  it('the funnel is the last seven days of new players, with the biggest drop in words', () => {
    const f = empty();
    for (let i = 0; i < 10; i++) {
      const id = `p${i}`;
      f.players.push({ id, createdAt: at(-1) });
      f.milestones.push({ playerId: id, name: 'opened' });
      if (i < 8) f.milestones.push({ playerId: id, name: 'lesson1_done' });
      if (i < 2) f.milestones.push({ playerId: id, name: 'lesson3_done' });
      if (i < 6) f.milestones.push({ playerId: id, name: 'stayed_60s' });
    }
    const t = shapeToday(f, NOW);
    expect(t.funnel.steps.map((s) => [s.key, s.count])).toEqual([
      ['opened', 10], ['lesson1', 8], ['lesson3', 2], ['lesson10', 0], ['practice', 0], ['online', 0], ['signedIn', 0],
    ]);
    expect(t.funnel.biggestDrop).toBe('Most people stop after lesson 1: 6 of 8 never finish lesson 3.');
    expect(t.funnel.leftFast).toBe('Left within a minute: 4 of 10 (40%).');
  });

  it('day-1 and day-7 return by source, only for complete days', () => {
    const f = empty();
    // joined yesterday: day 1 is today, not complete -> not shown
    f.players.push({ id: 'y', createdAt: at(-1) });
    // joined 3 days ago: day 1 complete, day 7 not
    f.players.push({ id: 'a', createdAt: at(-3) }, { id: 'b', createdAt: at(-3) });
    f.days.push({ playerId: 'a', day: day(-2) });
    // joined 9 days ago: both complete
    f.players.push({ id: 'c', createdAt: at(-9) });
    f.days.push({ playerId: 'c', day: day(-8) }, { playerId: 'c', day: day(-2) });
    f.sources.push({ playerId: 'a', source: 'playmygame', referrer: null }, { playerId: 'b', source: 'playmygame', referrer: null });
    const t = shapeToday(f, NOW);
    const pmg = t.returns.find((r) => r.label === 'playmygame')!;
    expect(pmg.day1).toEqual({ came: 1, of: 2, line: 'came back the next day: 1 of 2 (50%)' });
    expect(pmg.day7).toBeNull();
    const direct = t.returns.find((r) => r.label === 'Direct')!;
    expect(direct.day1).toEqual({ came: 1, of: 1, line: 'came back the next day: 1 of 1 (100%)' });
    expect(direct.day7).toEqual({ came: 1, of: 1, line: 'came back a week later: 1 of 1 (100%)' });
    // the player who joined yesterday is in no return figure yet
    expect(t.returns.reduce((n, r) => n + (r.day1?.of ?? 0), 0)).toBe(3);
  });

  it('says "Everything OK", or exactly what is wrong', () => {
    expect(shapeToday(empty(), NOW).health).toEqual({ ok: true, line: 'Everything OK' });
    const f = empty();
    f.dbMs = 2_400;
    for (let i = 0; i < 12; i++) f.crashes.push({ id: `c${i}`, at: NOW - 10 * 60_000, message: 'TypeError: x is undefined\n at y', build: 'index-A.js' });
    const t = shapeToday(f, NOW);
    expect(t.health.ok).toBe(false);
    expect(t.health.line).toContain('Slow responses');
    expect(t.health.line).toContain('12 errors in the last hour');
  });

  it('lists the latest feedback and the new error types of the last 24 hours, one line each', () => {
    const f = empty();
    f.reports.push({ id: 'r1', at: NOW - 3_600_000, message: 'The bot cheated!\nmore text', playerName: 'MapleFox' });
    f.reports.push({ id: 'r0', at: NOW - 2 * DAY, message: 'old', playerName: null });
    f.crashes.push(
      { id: 'c1', at: NOW - 60_000, message: 'TypeError: a is null\n at f', build: 'index-B.js' },
      { id: 'c2', at: NOW - 120_000, message: 'TypeError: a is null\n at g', build: 'index-B.js' },
      { id: 'c3', at: NOW - 5 * DAY, message: 'RangeError: old', build: 'index-A.js' },
    );
    const t = shapeToday(f, NOW);
    expect(t.feedback).toEqual([{ id: 'r1', at: NOW - 3_600_000, line: 'MapleFox: The bot cheated!' }]);
    expect(t.errors).toEqual([{ id: 'c1', line: 'TypeError: a is null', count: 2, firstAt: NOW - 120_000 }]);
  });
});

import { DEFAULT_SERVER_CONFIG } from '../src/config.js';
import { hashToken, newId, newToken } from '../src/ids.js';
import { MatchService } from '../src/service.js';
import { MemoryStorage } from '../src/storage/memory.js';
import { MemoryFeedbackStore, chainRouters, createFeedbackRouter } from '../src/feedback/feedback.js';
import { MemoryWorldEconomyStore } from '../src/seeds/memory.js';
import { MemoryIdentityLinkStore } from '../src/accounts/accounts.js';
import { memoryAdminStore } from '../src/admin/memory.js';
import { createAdminRouter } from '../src/admin/router.js';
import { createFetchApp } from '../src/fetch-app.js';

describe('GET /v1/admin/today and /v1/admin/problems', () => {
  it('answer an admin in one request each, refuse everyone else, and count an offline-only player', async () => {
    const storage = new MemoryStorage();
    const adminId = '00000000-0000-4000-8000-000000000001';
    const config = { ...DEFAULT_SERVER_CONFIG, corsOrigins: ['*'], adminPlayerIds: [adminId] };
    const feedback = new MemoryFeedbackStore();
    const service = new MatchService({ storage, config, now: () => NOW });
    const store = memoryAdminStore({ storage, feedback, economy: new MemoryWorldEconomyStore(), links: new MemoryIdentityLinkStore() });
    const admin = createAdminRouter({ store, authenticate: (t) => service.authenticate(t), config, now: () => NOW, rulesVersion: service.rulesVersion, storage, log: () => undefined });
    const feedbackRouter = createFeedbackRouter({ store: feedback, storage, authenticate: (t) => service.authenticate(t), now: () => NOW });
    const app = createFetchApp({ service, config, live: chainRouters(async () => null, feedbackRouter, admin) });
    const mint = async (id: string, kind: 'account' | 'guest', isTest = false): Promise<string> => {
      await storage.createPlayer({ id, kind, displayName: id.slice(-4), createdAt: NOW - 1000, upgradedAt: null, ...(isTest ? { isTest: true } : {}) });
      const token = newToken();
      await storage.issueToken({ id: newId(), playerId: id, tokenHash: hashToken(token), createdAt: NOW, revokedAt: null });
      return token;
    };
    const adminToken = await mint(adminId, 'account', true);
    const guestToken = await mint('00000000-0000-4000-8000-000000000002', 'guest');
    await mint('00000000-0000-4000-8000-000000000003', 'guest', true);
    // The lesson-only guest reports its visit; the test account never appears.
    await app(new Request('http://x/v1/players/me/activity', { method: 'POST', headers: { authorization: `Bearer ${guestToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ milestones: [{ name: 'opened', at: NOW }, { name: 'lesson1_done', at: NOW }], source: 'playmygame' }) }));

    expect((await app(new Request('http://x/v1/admin/today', { headers: { authorization: `Bearer ${guestToken}` } }))).status).toBe(403);
    const res = await app(new Request('http://x/v1/admin/today', { headers: { authorization: `Bearer ${adminToken}` } }));
    expect(res.status).toBe(200);
    const body = await res.json() as { numbers: { newPlayers: { today: number } }; sources: { today: { label: string; count: number }[] }; funnel: { steps: { key: string; count: number }[] }; health: { ok: boolean } };
    expect(body.numbers.newPlayers.today).toBe(1);
    expect(body.sources.today).toEqual([{ label: 'playmygame', count: 1 }]);
    expect(body.funnel.steps.find((s) => s.key === 'lesson1')!.count).toBe(1);
    expect(body.health.ok).toBe(true);

    const problems = await app(new Request('http://x/v1/admin/problems', { headers: { authorization: `Bearer ${adminToken}` } }));
    expect(problems.status).toBe(200);
    expect(await problems.json()).toMatchObject({ ok: true, chatReports: [], errors: [] });
  });
});
