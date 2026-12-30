// The typed client: request shape, error mapping and the local session that makes a page refresh
// able to resume a match. Uses a fake fetch, so it runs in Node without a browser or a server.
import { describe, expect, it, vi } from 'vitest';
import { DuelClient, DuelError, lastOpponentTurn } from '../src/client.js';
import type { Event } from '../../src/engine/index.js';
import type { FetchLike, KeyValue } from '../src/client.js';

type Route = { status: number; body: unknown };

const makeFetch = (routes: Record<string, Route>) => {
  const calls: { method: string; url: string; init: { headers: Record<string, string>; body?: string } }[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ method: init.method, url, init });
    const path = new URL(url).pathname + (new URL(url).search ?? '');
    const route = routes[`${init.method} ${path}`];
    const resolved = route ?? { status: 404, body: { ok: false, code: 'NOT_FOUND', message: 'no route' } };
    return { status: resolved.status, ok: resolved.status < 400, json: async () => resolved.body };
  };
  return { fetchImpl, calls };
};

const memoryStore = (): KeyValue => {
  const map = new Map<string, string>();
  return { get: (k) => map.get(k) ?? null, set: (k, v) => void map.set(k, v), remove: (k) => void map.delete(k) };
};

const SESSION_KEY = 'severgrow.duel.session.v1';

describe('DuelClient', () => {
  it('distinguishes a fresh Find from checking a specific parked search, retaining legacy requests',async()=>{
    const {fetchImpl,calls}=makeFetch({'POST /v1/matchmaking/find':{status:200,body:{ok:true}}});
    const client=new DuelClient({baseUrl:'https://api.example',fetch:fetchImpl,storage:memoryStore()});
    await client.findOpponent('token',null);await client.findOpponent('token','search-id');await client.findOpponent('token');
    expect(calls.map(c=>JSON.parse(c.init.body!))).toEqual([{searchMatchId:null},{searchMatchId:'search-id'},{}]);
  });
  it('creates a guest without an Authorization header', async () => {
    const { fetchImpl, calls } = makeFetch({
      'POST /v1/guests': { status: 201, body: { ok: true, player: { id: 'p1', kind: 'guest', displayName: null }, token: 't'.repeat(40) } },
    });
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch: fetchImpl, storage: memoryStore() });
    const created = await client.createGuest('A');
    expect(created.token).toHaveLength(40);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url).toBe('https://api.example/v1/guests');
    expect(calls[0]!.init.headers.authorization).toBeUndefined();
  });

  it('sends the bearer token and the JSON body for a match creation', async () => {
    const { fetchImpl, calls } = makeFetch({
      'POST /v1/matches': { status: 201, body: { ok: true, match: { matchId: 'm1' }, player: { matchId: 'm1', seat: 0, revision: 0 } } },
    });
    const client = new DuelClient({ baseUrl: 'https://api.example/', fetch: fetchImpl, storage: memoryStore() });
    await client.createMatch('secret-token-value');
    expect(calls[0]!.url).toBe('https://api.example/v1/matches');
    expect(calls[0]!.init.headers.authorization).toBe('Bearer secret-token-value');
    expect(calls[0]!.init.headers['content-type']).toBe('application/json');
  });

  it('passes sinceRevision as a query for a view and as a body for a reconnect', async () => {
    const { fetchImpl, calls } = makeFetch({
      'GET /v1/matches/m1/view?since=3': { status: 200, body: { ok: true, player: { matchId: 'm1', seat: 0, revision: 4 } } },
      'POST /v1/matches/m1/reconnect': { status: 200, body: { ok: true, player: { matchId: 'm1', seat: 0, revision: 4 } } },
    });
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch: fetchImpl, storage: memoryStore() });
    await client.getState('tok', 'm1', 3);
    await client.reconnect('tok', 'm1', 3);
    expect(calls[0]!.url).toContain('/v1/matches/m1/view?since=3');
    expect(JSON.parse(calls[1]!.init.body!)).toEqual({ sinceRevision: 3 });
  });

  it('throws a DuelError carrying the server code and message', async () => {
    const { fetchImpl } = makeFetch({
      'POST /v1/matches/m1/actions': { status: 409, body: { ok: false, code: 'STALE_REVISION', message: 'Expected revision 1, current is 2.' } },
    });
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch: fetchImpl, storage: memoryStore() });
    await expect(client.submitAction('tok', 'm1', { expectedRevision: 1, requestId: 'r', action: { t: 'EndAct' } })).rejects.toMatchObject({
      name: 'DuelError',
      code: 'STALE_REVISION',
      status: 409,
    });
    await expect(client.submitAction('tok', 'm1', { expectedRevision: 1, requestId: 'r', action: { t: 'EndAct' } })).rejects.toBeInstanceOf(DuelError);
  });

  // OWNER REPORT (2026-10-27): reopening an online match from the list replayed MORE than the
  // opponent's last move — the whole game — and flickered. The list asked for the full history and
  // the driver replays whatever events a payload carries. Each match now remembers how far THIS
  // device has seen it, so a reopen asks only for the gap.
  it('remembers how far each match was seen, per match, so a reopen asks only for the gap', async () => {
    const store = memoryStore();
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch: makeFetch({}).fetchImpl, storage: store });
    expect(client.seenRevision('m1')).toBeUndefined();
    client.saveSession({ token: 'tok', matchId: 'm1', seat: 0, revision: 12 });
    client.saveSession({ token: 'tok', matchId: 'm2', seat: 1, revision: 4 });
    expect(client.seenRevision('m1')).toBe(12);
    expect(client.seenRevision('m2')).toBe(4);
    // a fresh client on the same storage (a reload) still knows
    const again = new DuelClient({ baseUrl: 'https://api.example', fetch: makeFetch({}).fetchImpl, storage: store });
    expect(again.seenRevision('m1')).toBe(12);
    // never goes backwards (an older view arriving late)
    again.saveSession({ token: 'tok', matchId: 'm1', seat: 0, revision: 10 });
    expect(again.seenRevision('m1')).toBe(12);
  });

  it('keeps the seen list small (the most recent matches only)', () => {
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch: makeFetch({}).fetchImpl, storage: memoryStore() });
    for (let i = 0; i < 80; i++) client.saveSession({ token: 'tok', matchId: `m${i}`, seat: 0, revision: i + 1 });
    expect(client.seenRevision('m79')).toBe(80);
    expect(client.seenRevision('m0')).toBeUndefined();
  });

  it('a match never seen on this device replays only the opponent\'s last turn', () => {
    const events = [
      { t: 'Draw', player: 0 }, { t: 'Sprout', player: 0 }, { t: 'Discard', player: 0 },
      { t: 'Draw', player: 1 }, { t: 'Bloom', player: 1 }, { t: 'Sever', player: 0 }, { t: 'Discard', player: 1 },
      { t: 'Draw', player: 0 }, { t: 'Sprout', player: 0 }, { t: 'Discard', player: 0 },
      { t: 'Draw', player: 1 }, { t: 'Sprout', player: 1 }, { t: 'Discard', player: 1 },
    ] as never[];
    expect(lastOpponentTurn(events, 0)).toEqual(events.slice(10));
    // it is the opponent's own turn now (my turn was the last one): nothing of theirs to show
    expect(lastOpponentTurn(events.slice(0, 10), 0)).toEqual([]);
    expect(lastOpponentTurn([], 0)).toEqual([]);
  });

  it('the turn is whole when they drew new cards at its end, or drew several times (2026-12-30)', () => {
    const at = { q: 0, r: 0 };
    const mine: Event[] = [{ t: 'Draw', player: 0, from: 'deck', card: 1 }, { t: 'Discard', player: 0, card: 1 }, { t: 'Draw', player: 0, from: 'deck', card: 2 }];
    const theirs: Event[] = [
      { t: 'Draw', player: 1, from: 'deck' }, { t: 'Sprout', player: 1, card: 3, coord: at }, { t: 'Sever', player: 0, coords: [at] },
      { t: 'Discard', player: 1, card: 4 }, { t: 'Draw', player: 1, from: 'deck' }, { t: 'Draw', player: 1, from: 'deck' },
    ];
    expect(lastOpponentTurn([...mine, ...theirs], 0)).toEqual(theirs);
    expect(lastOpponentTurn(theirs, 0)).toEqual(theirs); // they went first
    // What my own turn did to them is not their turn.
    expect(lastOpponentTurn([...theirs, ...mine, { t: 'Sever', player: 1, coords: [at] }], 0)).toEqual([]);
  });

  it('reopening asks for the gap since the seen revision, and withholds history it cannot place', async () => {
    const view = (revision: number, events: unknown[]) => ({ status: 200, body: { ok: true, serverNow: 1, player: { matchId: 'm1', revision, seat: 0, status: 'active', events } } });
    const { fetchImpl, calls } = makeFetch({
      'GET /v1/matches/m1/view?since=12': view(14, [{ t: 'EndAct' }]),
      'GET /v1/matches/m1/view': view(14, [{ t: 'A' }, { t: 'B' }, { t: 'EndAct' }]),
    });
    const store = memoryStore();
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch: fetchImpl, storage: store });
    const unknown = await client.openView('tok', 'm1');
    expect(calls.at(-1)!.url).toBe('https://api.example/v1/matches/m1/view');
    // no Draw by the opponent in this history: nothing to place, nothing replayed
    expect(unknown.player.events).toEqual([]);
    client.saveSession({ token: 'tok', matchId: 'm1', seat: 0, revision: 12 });
    const gap = await client.openView('tok', 'm1');
    expect(calls.at(-1)!.url).toBe('https://api.example/v1/matches/m1/view?since=12');
    expect(gap.player.events).toEqual([{ t: 'EndAct' }]);
  });

  it('round-trips the session so a refresh can resume, and clears it on demand', async () => {
    const store = memoryStore();
    const { fetchImpl } = makeFetch({
      'POST /v1/matches/m1/reconnect': { status: 200, body: { ok: true, player: { matchId: 'm1', seat: 1, revision: 9, view: { hand: [] } } } },
    });
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch: fetchImpl, storage: store });
    client.saveSession({ token: 'tok', matchId: 'm1', seat: 1 });
    expect(store.get(SESSION_KEY)).toContain('m1');

    const resumed = await client.resume();
    expect(resumed?.player.revision).toBe(9);
    expect(resumed?.session.seat).toBe(1);

    client.clearSession();
    expect(store.get(SESSION_KEY)).toBeNull();
    expect(client.loadSession()).toBeNull();
  });

  it('ignores a corrupt stored session instead of throwing', () => {
    const store = memoryStore();
    store.set(SESSION_KEY, '{not json');
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch: makeFetch({}).fetchImpl, storage: store });
    expect(client.loadSession()).toBeNull();
  });
});

describe('a blip never reaches the player as an error (2026-11-12)', () => {
  // Owner: "Could not read the map. Try again." / "Chat is not reachable right now." should never
  // show for a moment's trouble. A READ (GET) is retried quietly on a dropped connection or a
  // 502/503/504 (a cold or redeploying Edge function); a write is never retried by the transport.
  const flaky = (failures: Array<'network' | number>, ok: unknown) => {
    const calls: string[] = [];
    const fetchImpl: FetchLike = async (url, init) => {
      calls.push(`${init.method} ${new URL(url).pathname}`);
      const next = failures.shift();
      if (next === 'network') throw new TypeError('Failed to fetch');
      if (typeof next === 'number') return { status: next, ok: false, json: async () => { throw new Error('not json'); } };
      return { status: 200, ok: true, json: async () => ok };
    };
    return { fetchImpl, calls };
  };
  const world = { ok: true, world: { version: 3, revision: 1, cells: [] } };

  it('a read survives a dropped connection and a 503, and the player sees the answer', async () => {
    const { fetchImpl, calls } = flaky(['network', 503], world);
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch: fetchImpl, storage: memoryStore(), retryDelaysMs: [0, 0] });
    await expect(client.worldMap()).resolves.toBeDefined();
    expect(calls).toEqual(['GET /v1/world', 'GET /v1/world', 'GET /v1/world']);
  });

  it('gives up after two retries, so a real outage still surfaces', async () => {
    const { fetchImpl, calls } = flaky([503, 503, 503, 503], world);
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch: fetchImpl, storage: memoryStore(), retryDelaysMs: [0, 0] });
    await expect(client.worldMap()).rejects.toBeDefined();
    expect(calls).toHaveLength(3);
  });

  it('only the polled reads retry: any other read fails fast, so a refresh is never held up by it', async () => {
    const { fetchImpl, calls } = flaky([503, 503, 503], { ok: true, wallet: { balance: 1 } });
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch: fetchImpl, storage: memoryStore(), retryDelaysMs: [0, 0] });
    await expect(client.seedWallet('t')).rejects.toBeDefined();
    expect(calls).toHaveLength(1);
    const chat = flaky(['network'], { messages: [] });
    const c2 = new DuelClient({ baseUrl: 'https://api.example', fetch: chat.fetchImpl, storage: memoryStore(), retryDelaysMs: [0, 0] });
    await expect(c2.territoryChat('t')).resolves.toBeDefined();
    expect(chat.calls).toEqual(['GET /v1/territory/chat', 'GET /v1/territory/chat']);
  });

  it('never retries a write, and never retries a real answer (a 4xx or a 500)', async () => {
    const post = flaky([503], { ok: true });
    const client = new DuelClient({ baseUrl: 'https://api.example', fetch: post.fetchImpl, storage: memoryStore(), retryDelaysMs: [0, 0] });
    await expect(client.createGuest('A')).rejects.toBeDefined();
    expect(post.calls).toHaveLength(1);
    for (const status of [400, 404, 500]) {
      const get = flaky([status], world);
      const c = new DuelClient({ baseUrl: 'https://api.example', fetch: get.fetchImpl, storage: memoryStore(), retryDelaysMs: [0, 0] });
      await expect(c.worldMap()).rejects.toBeDefined();
      expect(get.calls, String(status)).toHaveLength(1);
    }
  });
});

it('releases a world read when the transport never settles, so a later read can retry', async () => {
  vi.useFakeTimers();
  try {
    const signals: AbortSignal[] = [];
    const client = new DuelClient({
      baseUrl: 'https://api.example', storage: memoryStore(),
      fetch: async (_url, init) => {
        signals.push(init.signal!);
        return new Promise(() => {});
      },
    });
    const first = client.worldMap();
    const failed = expect(first).rejects.toThrow(/timed out/i);
    await vi.advanceTimersByTimeAsync(12_000);
    await failed;
    expect(signals[0]?.aborted).toBe(true);
    // Two copies of the silent first read (the second at 3 s), both cancelled; the retry is a new one.
    expect(signals).toHaveLength(2);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    const second = client.worldMap();
    expect(signals).toHaveLength(3);
    const failedAgain = expect(second).rejects.toThrow(/timed out/i);
    await vi.advanceTimersByTimeAsync(12_000);
    await failedAgain;
  } finally {
    vi.useRealTimers();
  }
});

it('releases a stalled guest mint so a fresh private session can retry identity', async () => {
  vi.useFakeTimers();
  try {
    let aborted = false;
    const client = new DuelClient({
      baseUrl: 'https://api.example', storage: memoryStore(),
      fetch: async (_url, init) => {
        init.signal?.addEventListener('abort', () => { aborted = true; });
        return new Promise(() => {});
      },
    });
    const mint = client.createGuest();
    const failed = expect(mint).rejects.toThrow(/timed out/i);
    await vi.advanceTimersByTimeAsync(12_000);
    await failed;
    expect(aborted).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

// COLD START ON THE REAL SERVER (2026-11-18): measured on futasaku.com, the server sometimes never
// answers at all (wallet, challenges, chat, guest creation; health stays fast). Every read a Planet
// screen waits on must settle, or the screen behind it waits for ever.
it('releases every Planet private read when the transport never settles', async () => {
  vi.useFakeTimers();
  try {
    const signals: AbortSignal[] = [];
    const client = new DuelClient({
      baseUrl: 'https://api.example', storage: memoryStore(),
      fetch: async (_url, init) => { signals.push(init.signal!); return new Promise(() => {}); },
    });
    const reads = [client.seedWallet('t'), client.worldChallenges('t'), client.achievements('t'), client.worldColour('t')];
    const failed = reads.map((read) => expect(read).rejects.toThrow(/timed out/i));
    await vi.advanceTimersByTimeAsync(12_000);
    await Promise.all(failed);
    // Each silent read is asked twice (the second copy at 3 s); all copies are cancelled.
    expect(signals).toHaveLength(8);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it('a slow read that answers inside the bound is never cut off', async () => {
  vi.useFakeTimers();
  try {
    const client = new DuelClient({
      baseUrl: 'https://api.example', storage: memoryStore(),
      fetch: async () => new Promise((resolve) => setTimeout(() => resolve({ ok: true, status: 200, json: async () => ({ ok: true, wallet: { balance: 7 } }) } as never), 9_000)),
    });
    const read = client.seedWallet('t');
    await vi.advanceTimersByTimeAsync(9_000);
    await expect(read).resolves.toMatchObject({ balance: 7 });
  } finally {
    vi.useRealTimers();
  }
});

// A SILENT REQUEST IS ASKED AGAIN AT 3 s (owner, 2026-11-18, on 25 s to chat in the slow-server
// check: "how is that fixed?"). The real server answers in under 3 s or not at all, so waiting the
// full 12 s on a silent request wastes 9 s. A second copy goes out beside it; the first answer wins.
describe('a silent request is asked again after 3 s', () => {
  const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as never;
  it('the second copy answers and the read resolves at once, the silent one is cancelled', async () => {
    vi.useFakeTimers();
    try {
      const signals: AbortSignal[] = [];
      const client = new DuelClient({ baseUrl: 'https://api.example', storage: memoryStore(),
        fetch: async (_url, init) => { signals.push(init.signal!); return signals.length === 1 ? new Promise(() => {}) : ok({ ok: true, wallet: { balance: 9 } }); } });
      const read = client.seedWallet('t');
      await vi.advanceTimersByTimeAsync(2_999);
      expect(signals).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      await expect(read).resolves.toMatchObject({ balance: 9 });
      expect(signals).toHaveLength(2);
      expect(signals[0]!.aborted).toBe(true);
    } finally { vi.useRealTimers(); }
  });
  it('an answer inside 3 s sends nothing more', async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const client = new DuelClient({ baseUrl: 'https://api.example', storage: memoryStore(),
        fetch: async () => { calls++; return new Promise((resolve) => setTimeout(() => resolve(ok({ ok: true, wallet: { balance: 1 } })), 2_500)); } });
      const read = client.seedWallet('t');
      await vi.advanceTimersByTimeAsync(2_500);
      await expect(read).resolves.toMatchObject({ balance: 1 });
      await vi.advanceTimersByTimeAsync(20_000);
      expect(calls).toBe(1);
    } finally { vi.useRealTimers(); }
  });
  it('guest creation: one identity comes back even when both copies answer', async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const client = new DuelClient({ baseUrl: 'https://api.example', storage: memoryStore(),
        fetch: async () => { const n = ++calls; return new Promise((resolve) => setTimeout(() => resolve({ ok: true, status: 201,
          json: async () => ({ ok: true, player: { id: `p${n}`, kind: 'guest', displayName: 'G' }, token: `t${n}`, serverNow: 0 }) } as never), n === 1 ? 5_000 : 1_000)); } });
      const mint = client.createGuest();
      await vi.advanceTimersByTimeAsync(4_000);
      await expect(mint).resolves.toMatchObject({ token: 't2' });
      expect(calls).toBe(2);
    } finally { vi.useRealTimers(); }
  });
  it('a real error from the first copy is not hidden by waiting on the second', async () => {
    vi.useFakeTimers();
    try {
      const client = new DuelClient({ baseUrl: 'https://api.example', storage: memoryStore(),
        fetch: async () => ({ ok: false, status: 401, json: async () => ({ ok: false, code: 'UNAUTHORIZED', message: 'no' }) }) as never });
      const read = client.seedWallet('t');
      const failed = expect(read).rejects.toMatchObject({ status: 401 });
      await vi.advanceTimersByTimeAsync(0);
      await failed;
    } finally { vi.useRealTimers(); }
  });
  it('the chat page is asked again too, and closing chat cancels both copies', async () => {
    vi.useFakeTimers();
    try {
      const signals: AbortSignal[] = [];
      const client = new DuelClient({ baseUrl: 'https://api.example', storage: memoryStore(),
        fetch: async (_url, init) => { signals.push(init.signal!); return new Promise(() => {}); } });
      const closing = new AbortController();
      const page = client.territoryChat('t', closing.signal);
      const failed = expect(page).rejects.toBeTruthy();
      await vi.advanceTimersByTimeAsync(3_000);
      expect(signals).toHaveLength(2);
      closing.abort();
      await failed;
      expect(signals.every((s) => s.aborted)).toBe(true);
    } finally { vi.useRealTimers(); }
  });
});
