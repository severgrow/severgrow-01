// LATE, LOST AND DOUBLED ANSWERS (2026-12-30). A phone on a train gets its answers late, twice or never.
// Each case here is one that used to sign the player out, replay their own turn at them, lock a key or
// say something untrue. No server, no network.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyAs, CURRENT_RULES_VERSION, legalActions, newGame, viewFor } from '../../src/engine/index.js';
import type { Event, State } from '../../src/engine/index.js';
import { DuelClient, DuelError } from '../../server/src/client.js';
import type { FetchLike, KeyValue } from '../../server/src/client.js';
import type { MatchViewPayload } from '../../server/src/protocol.js';
import { createFakeChannel, createIdentityStore, createOnlineDriver, createSyncEngine } from '../src/online/index.js';
import { IDENTITY_STORAGE_KEY } from '../src/online/identity.js';
import type { IdentityStore } from '../src/online/identity.js';
import { createLiveApi } from '../src/online/live/api.js';
import { openUntil } from '../src/online/live/open-until.js';
import { createQueue } from '../src/feedback/core.js';
import type { FeedbackPayload } from '../src/feedback/core.js';
import { TerritoryChat } from '../src/online/territory-chat.js';
import { growOutcome } from '../src/online/world/grow.js';
import { savedLessonGoesOn } from '../src/lessons/lesson-save.js';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const mem = (): KeyValue => {
  const map = new Map<string, string>();
  return { get: (k) => map.get(k) ?? null, set: (k, v) => void map.set(k, v), remove: (k) => void map.delete(k) };
};
const answer = (status: number, body: unknown) => ({ status, ok: status < 400, json: async () => body });
const refused = answer(401, { ok: false, code: 'UNAUTHORIZED', message: 'A valid token is required.' });
const tick = () => new Promise<void>((r) => setImmediate(r));
const never: FetchLike = (_url, init) => new Promise((_res, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }));

describe('an answer about an OLD sign-in', () => {
  const lobby = (storage: KeyValue, fetch: FetchLike) => {
    let store: IdentityStore | null = null;
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch, storage,
      onUnauthorized: async ({ token }) => { const s = await store!.recover(token); return s.ok ? s.identity.token : null; } });
    store = createIdentityStore({ client, storage });
    return { client, store };
  };
  const put = (storage: KeyValue, token: string, kind: string) =>
    storage.set(IDENTITY_STORAGE_KEY, JSON.stringify({ token, playerId: `p-${token}`, displayName: null, kind }));

  it('never signs the player out of the account they have just signed in to', async () => {
    const storage = mem(); put(storage, 'guest', 'guest');
    const asked: string[] = [];
    let release!: () => void;
    const slow = new Promise<void>((r) => { release = r; });
    const { client } = lobby(storage, async (url) => { asked.push(new URL(url).pathname); await slow; return refused; });
    const list = client.listMatches('guest').then(() => 'ok', (e: DuelError) => e.code);
    put(storage, 'account', 'account'); // the sign-in finishes while the old read is still out
    release();
    expect(await list).toBe('UNAUTHORIZED');
    expect(JSON.parse(storage.get(IDENTITY_STORAGE_KEY)!).token).toBe('account');
    expect(asked).toEqual(['/v1/players/me/matches']); // and no new guest was made
  });

  it('two answers about the same dead sign-in, one after the other, make ONE new guest and both go on', async () => {
    const storage = mem(); put(storage, 'dead', 'guest');
    let guests = 0;
    const { client } = lobby(storage, async (url, init) => {
      if (url.endsWith('/v1/guests')) { guests++; return answer(201, { ok: true, player: { id: 'new', kind: 'guest', displayName: null }, token: `fresh${guests}`, serverNow: 1 }); }
      return init.headers.authorization === 'Bearer fresh1' ? answer(200, { ok: true, matches: [], serverNow: 1 }) : refused;
    });
    await client.listMatches('dead');
    expect((await client.listMatches('dead')).matches).toEqual([]);
    expect(guests).toBe(1);
  });
});

/** A real game a few moves in, as the server would send it to seat 0 on its own turn. */
const payload = (state: State, revision: number, events: Event[] = [], over: Partial<MatchViewPayload> = {}): MatchViewPayload => {
  const view = viewFor(state, 0);
  return { matchId: 'm1', rulesVersion: CURRENT_RULES_VERSION, status: 'active', revision, turnStartRevision: 0, seat: 0,
    startingPlayer: 0, turnPlayer: view.turnPlayer, actor: view.actor, view, legalActions: legalActions(view), events,
    turnDeadlineAt: null, graceUsed: [0, 0], gracePeriods: 1, opponent: { seat: 1, playerId: 'opp', displayName: 'PineFox' },
    result: null, serverNow: 1, ...over };
};
const mine = (): State => { let seed = 1; let s = newGame(seed); while (s.actor !== 0) s = newGame(++seed); return s; };

describe('a match on a slow connection', () => {
  it('a refused move asks only for what this page has not seen', async () => {
    const urls: string[] = [];
    const start = mine();
    const client = new DuelClient({ baseUrl: 'https://api.example', storage: mem(), fetch: async (url, init) => {
      urls.push(`${init.method} ${url.split('/m1')[1]}`);
      return init.method === 'POST' ? answer(409, { ok: false, code: 'STALE_REVISION', message: 'stale' }) : answer(200, { ok: true, player: payload(start, 7), serverNow: 1 });
    } });
    const driver = createOnlineDriver({ client, token: 't', matchId: 'm1', channel: createFakeChannel().channel, initial: payload(start, 7), setTimer: () => 1, clearTimer: () => undefined });
    await driver.start();
    await driver.commitNow({ t: 'Draw', from: 'deck' });
    driver.stop();
    expect(urls.filter((u) => u.startsWith('GET')).every((u) => u.endsWith('since=7')), urls.join(' ')).toBe(true);
  });

  it('my own move is never replayed at me when the news of it arrives before its answer', async () => {
    const start = mine();
    const drawn = applyAs(start, 0, legalActions(viewFor(start, 0)).find((a) => a.t === 'Draw')!);
    const event = { t: 'Draw', player: 0, from: 'deck' } as unknown as Event;
    let release!: () => void, moved = false;
    const slow = new Promise<void>((r) => { release = r; });
    const client = new DuelClient({ baseUrl: 'https://api.example', storage: mem(), fetch: async (url, init) => {
      if (init.method === 'POST') { moved = true; await slow; return answer(200, { ok: true, replayed: false, player: payload(drawn, 2, [event]), serverNow: 1 }); }
      if (!moved) return answer(200, { ok: true, player: payload(start, 1), serverNow: 1 });
      return answer(200, { ok: true, player: url.endsWith('since=1') ? payload(drawn, 2, [event]) : payload(drawn, 2), serverNow: 1 });
    } });
    const driver = createOnlineDriver({ client, token: 't', matchId: 'm1', channel: createFakeChannel().channel, initial: payload(start, 1), setTimer: () => 1, clearTimer: () => undefined });
    await driver.start();
    const move = driver.commitNow({ t: 'Draw', from: 'deck' });
    await tick();
    await driver.sync().refresh(); // the server's own ping about my move
    release();
    expect((await move).ok).toBe(true);
    await tick();
    expect(driver.pendingEvents()).toEqual([]);
    expect(driver.snapshot().revision).toBe(2);
    driver.stop();
  });

  it('but an answer of the opponent that arrived meanwhile is shown, right after', async () => {
    const start = mine();
    const drawn = applyAs(start, 0, legalActions(viewFor(start, 0)).find((a) => a.t === 'Draw')!);
    const theirs = { t: 'Draw', player: 1, from: 'deck' } as unknown as Event;
    let release!: () => void, moved = false;
    const slow = new Promise<void>((r) => { release = r; });
    const client = new DuelClient({ baseUrl: 'https://api.example', storage: mem(), fetch: async (url, init) => {
      if (init.method === 'POST') { moved = true; await slow; return answer(200, { ok: true, replayed: false, player: payload(drawn, 2), serverNow: 1 }); }
      if (!moved) return answer(200, { ok: true, player: payload(start, 1), serverNow: 1 });
      return answer(200, { ok: true, player: payload(drawn, 3, url.endsWith('since=2') ? [theirs] : [{ t: 'Draw', player: 0, from: 'deck' } as unknown as Event, theirs]), serverNow: 1 });
    } });
    const driver = createOnlineDriver({ client, token: 't', matchId: 'm1', channel: createFakeChannel().channel, initial: payload(start, 1), setTimer: () => 1, clearTimer: () => undefined });
    await driver.start();
    const move = driver.commitNow({ t: 'Draw', from: 'deck' });
    await tick();
    await driver.sync().refresh();
    expect(driver.snapshot().revision).toBe(1); // held while my move is on its way
    release();
    await move; await tick(); await tick();
    expect(driver.snapshot().revision).toBe(3);
    expect(driver.pendingEvents()).toEqual([theirs]);
    driver.stop();
  });

  it('keeps asking even when the very first picture of the match cannot be shown', async () => {
    const timers: (() => void)[] = [];
    let reads = 0;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const client = new DuelClient({ baseUrl: 'https://api.example', storage: mem(), fetch: async () => { reads++; return answer(200, { ok: true, player: payload(mine(), 1), serverNow: 1 }); } });
    const sync = createSyncEngine({ client, token: 't', matchId: 'm1', channel: createFakeChannel().channel,
      setTimer: (fn) => timers.push(fn), clearTimer: () => undefined, onView: () => { if (reads === 1) throw new Error('broken picture'); } });
    await sync.start().catch(() => undefined);
    timers.at(-1)?.(); await tick();
    sync.stop(); quiet.mockRestore();
    expect(reads).toBe(2);
  });
});

describe('a request that never comes back lets go', () => {
  const client = () => new DuelClient({ baseUrl: 'https://api.example', storage: mem(), fetch: never });
  const cases: [string, () => Promise<unknown>][] = [
    ['your matches', () => client().listMatches('t')],
    ['one match', () => client().getMatch('t', 'm1')],
    ['the picture of a match', () => client().openView('t', 'm1')],
    ['a finished game to watch again', () => client().replay('t', 'm1')],
    ['growing a tile', () => client().claimWorld('t', 'c', 'r')],
    ['selling a tile', () => client().sellWorld('t', 'c', 'r')],
    ['a world message', () => client().territoryChatSend('t', 'hi', 'r')],
    ...(['accept', 'decline', 'cancel', 'leave'] as const).map((k): [string, () => Promise<unknown>] =>
      [`a Blitz ${k}`, () => createLiveApi({ baseUrl: 'https://api.example', token: () => 't', fetch: never })[k]('id')]),
  ];
  it.each(cases)('%s', async (_name, ask) => {
    vi.useFakeTimers();
    let state = 'waiting';
    void ask().then(() => { state = 'answered'; }, () => { state = 'let go'; });
    await vi.advanceTimersByTimeAsync(12_500);
    expect(state).toBe('let go');
    expect(vi.getTimerCount()).toBe(0);
  });
  it('a write is sent once, never a second copy beside it', async () => {
    vi.useFakeTimers();
    let sent = 0;
    const c = new DuelClient({ baseUrl: 'https://api.example', storage: mem(), fetch: (u, i) => { sent++; return never(u, i); } });
    void c.claimWorld('t', 'c', 'r').catch(() => undefined);
    await vi.advanceTimersByTimeAsync(12_500);
    expect(sent).toBe(1);
  });
});

describe('a game that has begun is opened, or the player is told', () => {
  it('asks again after a lost read, and stops once it is open', async () => {
    const answers = [false, false, true, true]; let asked = 0;
    expect(await openUntil(async () => answers[asked++]!, { waits: [0, 0, 0] })).toBe(true);
    expect(asked).toBe(3);
  });
  it('says no after the last try, whether it was refused or threw', async () => {
    let asked = 0;
    expect(await openUntil(async () => { asked++; throw new Error('x'); }, { waits: [0, 0] })).toBe(false);
    expect(asked).toBe(3);
  });
});

describe('growing a tile, told truthfully', () => {
  const gone = new DuelError('CELL_TAKEN', 'taken', 409);
  const lost = new TypeError('Failed to fetch');
  it('a clear no is final: nothing was taken', async () => {
    let asked = 0;
    expect(await growOutcome(async () => { asked++; throw gone; })).toBe('refused');
    expect(asked).toBe(1);
  });
  it('no answer is asked once more, with the same request, before anything is said', async () => {
    let asked = 0;
    expect(await growOutcome(async () => { if (++asked === 1) throw lost; })).toBe('grown');
    expect(asked).toBe(2);
  });
  it('still nothing: the page says it does not know', async () => {
    expect(await growOutcome(async () => { throw new DuelError('HTTP_ERROR', 'x', 503); })).toBe('unknown');
  });
});

describe('world chat: Try again sends what is in the box', () => {
  const chatWith = (send: (token: string, text: string, id: string) => Promise<unknown>) => {
    vi.stubGlobal('document', { hidden: false, getElementById: () => null });
    const chat: any = Object.create(TerritoryChat.prototype);
    Object.assign(chat, { open: false, busy: false, pending: null, input: { value: 'first words' }, token: () => 'me', cancelPoll: () => undefined,
      feed: { replace: () => undefined }, say: () => undefined, paint: () => undefined, client: { territoryChatSend: send } });
    return chat;
  };
  it('an edited line is a new message; the same line keeps its id, so it can never appear twice', async () => {
    const sent: [string, string][] = [];
    const chat = chatWith(async (_t, text, id) => { sent.push([text, id]); throw new TypeError('lost'); });
    await chat.send(); await chat.send();
    chat.input.value = 'better words'; await chat.send();
    expect(sent.map(([t]) => t)).toEqual(['first words', 'first words', 'better words']);
    expect(sent[1]![1]).toBe(sent[0]![1]);
    expect(sent[2]![1]).not.toBe(sent[0]![1]);
  });
  it('after a clear no from the server, the next try is a new message', async () => {
    const ids: string[] = [];
    const chat = chatWith(async (_t, _x, id) => { ids.push(id); throw new DuelError('RATE_LIMITED', 'slow', 429); });
    await chat.send(); await chat.send();
    expect(new Set(ids).size).toBe(2);
  });
});

describe('feedback that waited for a connection', () => {
  const report = (message: string): FeedbackPayload => ({ kind: 'idea', message, build: 'b', context: {} }) as unknown as FeedbackPayload;
  it('is sent once when two chances come at the same moment, and what is written meanwhile stays', async () => {
    const queue = createQueue(mem());
    queue.push(report('a')); queue.push(report('b'));
    const sent: string[] = []; let release!: () => void;
    const slow = new Promise<void>((r) => { release = r; });
    const send = async (p: FeedbackPayload) => { sent.push(p.message); await slow; return p.message === 'b' ? 'retry' as const : 'ok' as const; };
    const one = queue.flush(send), two = queue.flush(send);
    await tick(); queue.push(report('c')); release();
    await one; await two;
    expect(sent).toEqual(['a', 'b']);
    expect(queue.items().map((p) => p.message)).toEqual(['b', 'c']);
  });
});

it('a saved lesson is offered only when it can go on (a changed lesson starts over, so nothing says Continue)', () => {
  const lesson = { level: 1, version: 5 } as Parameters<typeof savedLessonGoesOn>[1];
  expect(savedLessonGoesOn(JSON.stringify({ level: 1, version: 5, seen: [] }), lesson)).toBe(true);
  expect(savedLessonGoesOn(JSON.stringify({ level: 1, version: 4, seen: [] }), lesson)).toBe(false);
  expect(savedLessonGoesOn(null, lesson)).toBe(false);
  expect(savedLessonGoesOn(null, null)).toBe(true); // a level with no lesson
});
