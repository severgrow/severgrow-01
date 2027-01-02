// THE INBOX (owner, 2027-01-01): "a simple icon for inbox where we send notifications and messages ... make sure in /admin I
// can send messages to all or individual players and we have some automated ones for important actions - only for logged in
// players." Driven over HTTP with the dev server's own stores.
import { describe, expect, it } from 'vitest';
import { memoryAdminStore } from '../src/admin/memory.js';
import { createAdminRouter } from '../src/admin/router.js';
import { ADMIN_GRANT_MAX } from '../src/admin/types.js';
import { DEFAULT_SERVER_CONFIG } from '../src/config.js';
import { MemoryFeedbackStore, chainRouters } from '../src/feedback/feedback.js';
import { createFetchApp } from '../src/fetch-app.js';
import { hashToken, newId, newToken } from '../src/ids.js';
import { MemoryInboxStore } from '../src/inbox/memory.js';
import { createInboxRouter } from '../src/inbox/router.js';
import { InboxService } from '../src/inbox/service.js';
import { INBOX_BODY_MAX, INBOX_KEEP_MS, INBOX_MAX, INBOX_TITLE_MAX } from '../src/inbox/types.js';
import { TEAM, matchItem, tileItem, timeLeft } from '../src/inbox/words.js';
import type { TileFact } from '../src/inbox/words.js';
import { MemoryWorldEconomyStore } from '../src/seeds/memory.js';
import type { WorldChallenge } from '../src/seeds/types.js';
import { MatchService } from '../src/service.js';
import { MemoryStorage } from '../src/storage/memory.js';
import type { PlayerRecord } from '../src/storage/types.js';

const ADMIN = '37e3d4d0-a34c-45b3-bc61-992fcf392912', START = 1_798_000_000_000, MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
type Body = { ok?: boolean; error?: { code: string }; code?: string; messages?: any[]; unread?: number; seenAt?: number | null; replayed?: boolean } & Record<string, any>;

const setup = () => {
  let now = START;
  const storage = new MemoryStorage(), economy = new MemoryWorldEconomyStore(storage), feedback = new MemoryFeedbackStore();
  const config = { ...DEFAULT_SERVER_CONFIG, corsOrigins: ['*'], adminPlayerIds: [ADMIN] };
  const service = new MatchService({ storage, config, now: () => now }), authenticate = (t: string | null) => service.authenticate(t);
  const store = new MemoryInboxStore({ storage, economy, feedback }), admin = memoryAdminStore({ storage, feedback, economy, links: null as never });
  const audits: { action: string; targetType: string; targetId: string }[] = [];
  const router = createAdminRouter({
    store: { ...admin, audit: async (e) => { audits.push(e); await admin.audit(e); } }, economy, authenticate, config, now: () => now, rulesVersion: service.rulesVersion, storage, log: () => undefined, inbox: store,
  });
  const app = createFetchApp({ service, config, live: chainRouters(createInboxRouter({ inbox: new InboxService(store, () => now), authenticate, now: () => now }), router) });
  const player = async (name: string, o: { id?: string; kind?: 'guest' | 'account'; at?: number } = {}) => {
    const p: PlayerRecord = { id: o.id ?? newId(), kind: o.kind ?? 'account', displayName: name, createdAt: o.at ?? START - DAY, upgradedAt: o.kind === 'guest' ? null : o.at ?? START - DAY };
    await storage.createPlayer(p);
    const token = newToken();
    await storage.issueToken({ id: newId(), playerId: p.id, tokenHash: hashToken(token), createdAt: now, revokedAt: null });
    const call = async (method: string, path: string, body?: unknown): Promise<{ status: number; body: Body }> => {
      const res = await app(new Request(`http://x${path}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
      return { status: res.status, body: await res.json() as Body };
    };
    return { id: p.id, call, inbox: async () => (await call('GET', '/v1/inbox')).body, titles: async () => (await call('GET', '/v1/inbox')).body.messages!.map((m) => m.title as string) };
  };
  return { storage, economy, feedback, store, audits, app, player, pass: (ms: number) => { now += ms; }, now: () => now };
};
const SEND = '/v1/admin/inbox';
let n = 0;
const note = (to: string, title = 'Hello', body = 'A word from us.') => ({ to, title, body, requestId: `request-${++n}-abc` });

describe('an inbox is for players with an account', () => {
  it('nobody without a token, and no guest', async () => {
    const t = setup(), guest = await t.player('Moss', { kind: 'guest' });
    expect((await t.app(new Request('http://x/v1/inbox'))).status).toBe(401);
    expect((await guest.call('GET', '/v1/inbox')).status).toBe(403);
    expect((await guest.call('POST', '/v1/inbox/seen', { at: 1 })).status).toBe(403);
  });
  it('starts with a welcome, new until it has been looked at', async () => {
    const t = setup(), fern = await t.player('Fern');
    expect(await fern.inbox()).toMatchObject({ ok: true, unread: 1, seenAt: null, messages: [{ id: 'welcome', title: 'Welcome, Fern', unread: true, open: null }] });
    expect((await fern.call('POST', '/v1/inbox/seen', { at: t.now() })).status).toBe(200);
    expect(await fern.inbox()).toMatchObject({ unread: 0, messages: [{ unread: false }] });
  });
  it('looking can never mark what has not come yet', async () => {
    const t = setup(), fern = await t.player('Fern'), me = await t.player('RYK', { id: ADMIN });
    await fern.call('POST', '/v1/inbox/seen', { at: t.now() + 10 * DAY });
    await fern.call('POST', '/v1/inbox/seen', { at: 5 }); // (and never goes back)
    t.pass(MIN);
    await me.call('POST', SEND, note(fern.id));
    expect((await fern.inbox()).unread).toBe(1);
  });
});

describe('messages from the team', () => {
  it('to one player: only they have it', async () => {
    const t = setup(), me = await t.player('RYK', { id: ADMIN }), fern = await t.player('Fern'), moss = await t.player('Moss');
    expect((await me.call('POST', SEND, note(fern.id, 'Well played', 'That last\nmatch was something.'))).status).toBe(200);
    expect((await fern.inbox()).messages![0]).toMatchObject({ kind: 'note', title: 'Well played', body: 'That last\nmatch was something.', unread: true });
    expect(await moss.titles()).toEqual(['Welcome, Moss']);
    expect(t.audits).toMatchObject([{ action: 'inbox.send', targetType: 'player', targetId: fern.id }]);
  });
  it('to everyone: every account that was there, and nobody who came later', async () => {
    const t = setup(), me = await t.player('RYK', { id: ADMIN }), fern = await t.player('Fern');
    await me.call('POST', SEND, note('everyone', 'A new skin'));
    t.pass(HOUR);
    const late = await t.player('Reed', { at: t.now() });
    expect(await fern.titles()).toEqual(['A new skin', 'Welcome, Fern']);
    expect(await late.titles()).toEqual(['Welcome, Reed']);
  });
  it('the same press twice is one message', async () => {
    const t = setup(), me = await t.player('RYK', { id: ADMIN }), fern = await t.player('Fern'), same = note(fern.id);
    expect((await me.call('POST', SEND, same)).body.replayed).toBe(false);
    expect((await me.call('POST', SEND, same)).body.replayed).toBe(true);
    expect(await fern.titles()).toEqual(['Hello', 'Welcome, Fern']);
    expect(t.audits).toHaveLength(1);
  });
  it('the admin page sees who has read it, and can take it back', async () => {
    const t = setup(), me = await t.player('RYK', { id: ADMIN }), fern = await t.player('Fern');
    await t.player('Moss');
    await me.call('POST', SEND, note('everyone'));
    await fern.call('POST', '/v1/inbox/seen', { at: t.now() });
    const [sent] = (await me.call('GET', SEND)).body.messages!;
    expect(sent).toMatchObject({ title: 'Hello', playerId: null, read: 1, of: 3 });
    expect((await me.call('POST', `${SEND}/${sent.id}/remove`)).status).toBe(200);
    expect(await fern.titles()).toEqual(['Welcome, Fern']);
    expect((await me.call('POST', `${SEND}/${sent.id}/remove`)).status).toBe(404);
    expect(t.audits.map((a) => a.action)).toEqual(['inbox.send', 'inbox.remove']);
  });
  it('nobody else can send, read the list or take back', async () => {
    const t = setup(), fern = await t.player('Fern');
    expect((await fern.call('POST', SEND, note('everyone'))).status).toBe(403);
    expect((await fern.call('GET', SEND)).status).toBe(403);
    expect((await fern.call('POST', `${SEND}/${newId()}/remove`)).status).toBe(403);
    expect(t.store.rows).toEqual([]);
  });
  it('says what is wrong with a message', async () => {
    const t = setup(), me = await t.player('RYK', { id: ADMIN }), fern = await t.player('Fern'), guest = await t.player('Moss', { kind: 'guest' });
    const bad = async (body: unknown) => (await me.call('POST', SEND, body)).status;
    expect(await bad({ ...note(fern.id), title: '  ' })).toBe(400);
    expect(await bad({ ...note(fern.id), title: 'x'.repeat(INBOX_TITLE_MAX + 1) })).toBe(400);
    expect(await bad({ ...note(fern.id), body: 'x'.repeat(INBOX_BODY_MAX + 1) })).toBe(400);
    expect(await bad({ ...note(fern.id), requestId: '' })).toBe(400);
    expect(await bad(note('somebody'))).toBe(400);
    expect(await bad(note(newId()))).toBe(404);
    expect(await bad(note(guest.id))).toBe(400);
    expect(t.store.rows).toEqual([]);
  });
});

describe('what happened by itself', () => {
  it('a gift, a skin, a paused chat, a new name and an answered report are told once', async () => {
    const t = setup(), me = await t.player('RYK', { id: ADMIN }), fern = await t.player('Fern'), base = `/v1/admin/players/${fern.id}`, grant = { amount: 50, reason: 'launch', requestId: 'grant-0001' };
    expect(ADMIN_GRANT_MAX).toBeGreaterThanOrEqual(50);
    await me.call('POST', `${base}/seeds`, grant); await me.call('POST', `${base}/seeds`, grant);
    await me.call('POST', `${base}/skins`, { skin: 'sakura', reason: 'launch' }); await me.call('POST', `${base}/skins`, { skin: 'sakura', reason: 'launch' });
    t.pass(1);
    await me.call('POST', `${base}/moderation`, { chat: 'silence-24h', name: 'reset' });
    t.pass(1);
    await me.call('POST', `${base}/moderation`, { chat: 'lift' });
    const report = { id: newId(), createdAt: t.now(), kind: 'report' as const, playerId: fern.id, message: 'It stopped', context: {}, build: null, userAgent: null };
    await t.feedback.insert(report);
    await me.call('POST', `/v1/admin/reports/${report.id}/triage`, { status: 'resolved' }); await me.call('POST', `/v1/admin/reports/${report.id}/triage`, { status: 'resolved' });
    const titles = (await fern.titles()).slice(0, -1); // (all but the welcome)
    expect(titles).toHaveLength(6);
    for (const want of [TEAM.report.title, TEAM.chatBack.title, 'You got 50 Seeds', 'Sakura is yours', 'Your chat is paused']) expect(titles).toContain(want);
    expect(titles.some((x) => x.startsWith('Your name is now '))).toBe(true);
  });
  it('an inbox that is out of order never stops what it tells of', async () => {
    const t = setup(), me = await t.player('RYK', { id: ADMIN }), fern = await t.player('Fern');
    t.store.add = async () => { throw new Error('down'); };
    expect((await me.call('POST', `/v1/admin/players/${fern.id}/seeds`, { amount: 5, reason: 'launch', requestId: 'grant-0002' })).status).toBe(200);
    expect((await t.economy.wallet(fern.id)).balance).toBe(5);
  });
  it('a server whose database has no inbox yet says so, and nothing else breaks', async () => {
    const t = setup(), me = await t.player('RYK', { id: ADMIN }), fern = await t.player('Fern');
    t.store.messages = t.store.sent = async () => { throw Object.assign(new Error('relation does not exist'), { code: '42P01' }); };
    expect((await fern.call('GET', '/v1/inbox')).status).toBe(404);
    expect((await me.call('GET', SEND)).status).toBe(503);
  });
  it('a tile somebody wants is there while it can be answered, and then says what became of it', async () => {
    const t = setup(), fern = await t.player('Fern'), moss = await t.player('Moss');
    const c: WorldChallenge = { id: newId(), cellId: 'x', challengerId: moss.id, defenderId: fern.id, status: 'pending', stake: 1, stakeCellId: null, requestKey: 'k', createdAt: t.now(), expiresAt: t.now() + 48 * HOUR, respondedAt: null, matchId: null, winnerId: null, resolvedAt: null } as unknown as WorldChallenge;
    t.economy.challenges.set(c.id, c);
    t.pass(HOUR);
    expect((await fern.inbox()).messages![0]).toMatchObject({ kind: 'tile', open: 'planet', title: 'Moss wants your tile', body: 'Answer on the Planet within 47 hours, or the tile is theirs.' });
    expect(await moss.titles()).toEqual(['Welcome, Moss']); // (they know: they asked)
    Object.assign(c, { status: 'expired', winnerId: moss.id, resolvedAt: t.now() });
    expect((await fern.titles())[0]).toBe('Moss took your tile');
    expect((await moss.titles())[0]).toBe('The tile is yours');
  });
  it('a match that ended while you were away is told; one you watched end, and a live one, are not', async () => {
    const t = setup(), fern = await t.player('Fern'), moss = await t.player('Moss'), at = t.now();
    const match = async (id: string, seen: number, over: object = {}) => {
      (t.storage as any).matches.set(id, { id, status: 'finished', kind: 'duel', liveManaged: false, finishedAt: at, result: { winner: 1, reason: 'timeout', scores: [1, 2] }, ...over });
      (t.storage as any).participants.set(id, [{ matchId: id, playerId: fern.id, seat: 0, joinedAt: 1, lastSeenAt: seen }, { matchId: id, playerId: moss.id, seat: 1, joinedAt: 1, lastSeenAt: at }]);
    };
    await match('away', at - HOUR); await match('there', at); await match('live', at - HOUR, { liveManaged: true });
    expect((await fern.inbox()).messages!.filter((m) => m.kind === 'match')).toMatchObject([{ id: 'match:away', title: 'Moss beat you', body: 'You ran out of time.', open: 'match:away' }]);
    expect(await moss.titles()).toEqual(['Welcome, Moss']);
  });
  it('keeps sixty days and never more than it shows', async () => {
    const t = setup(), me = await t.player('RYK', { id: ADMIN }), fern = await t.player('Fern', { at: START - 2 * INBOX_KEEP_MS });
    await me.call('POST', SEND, note(fern.id, 'Old'));
    t.pass(INBOX_KEEP_MS + 1);
    for (let i = 0; i < INBOX_MAX + 5; i++) { await t.store.add({ id: newId(), playerId: fern.id, kind: 'note', title: `New ${i}`, body: '', dedupeKey: `k${i}`, sentBy: null, createdAt: t.now() + i - 100 }); }
    const titles = await fern.titles();
    expect(titles).toHaveLength(INBOX_MAX);
    expect(titles).not.toContain('Old');
    expect(titles[0]).toBe(`New ${INBOX_MAX + 4}`);
  });
});

describe('the words', () => {
  const fact = (o: Partial<TileFact>): TileFact => ({ id: 'c', status: 'resolved', mine: 'defender', other: 'Moss', won: true, staked: true, matchId: 'm', createdAt: 1, expiresAt: 2, respondedAt: 3, resolvedAt: 4, ...o });
  it('both sides of one game for a tile agree', () => {
    const both = (won: boolean | null) => [tileItem(fact({ won }), 9)!.title, tileItem(fact({ mine: 'challenger', other: 'Fern', won: won === null ? null : !won }), 9)!.title];
    expect(both(true)).toEqual(['You kept your tile', 'Fern kept the tile']);
    expect(both(false)).toEqual(['Moss won your tile', 'You won a tile from Fern']);
    expect(both(null)).toEqual(['You kept your tile', 'Fern kept the tile']);
  });
  it('an accepted challenge opens its match; what moved nothing says nothing', () => {
    expect(tileItem(fact({ status: 'accepted', mine: 'challenger', won: null }), 9)).toMatchObject({ title: 'Moss said yes', open: 'match:m', at: 3 });
    for (const status of ['accepted', 'declined', 'stale'] as const) expect(tileItem(fact({ status, won: null }), 9)).toBeNull();
    expect(tileItem(fact({ status: 'pending', expiresAt: 5 }), 9)).toBeNull();
  });
  it('time left is never more than there is', () => {
    expect([timeLeft(48 * HOUR), timeLeft(48 * HOUR - 1), timeLeft(HOUR), timeLeft(HOUR - 1), timeLeft(1)]).toEqual(['2 days', '47 hours', '1 hour', '59 minutes', '1 minute']);
  });
  it('a player whose account is gone has no name, and a draw is a draw', () => {
    expect(matchItem({ id: 'm', other: null, won: null, reason: 'score', at: 1 })).toMatchObject({ title: 'A draw against Another player' });
    expect(matchItem({ id: 'm', other: 'Moss', won: true, reason: 'resigned', at: 1 })).toMatchObject({ title: 'You beat Moss', body: 'They resigned.' });
    expect(matchItem({ id: 'm', other: 'Moss', won: false, reason: 'resigned', at: 1 })).toBeNull(); // (they did it themselves)
  });
});
