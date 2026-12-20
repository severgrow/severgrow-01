// THE ACCOUNT HALF OF THE MENU'S CAMPAIGN SUGGESTION (owner brief, 2026-11-01; the lamps it was
// written for were removed on 2026-11-02, and the account answer is still what the suggestion and the
// account-place rule read).
//
// The account answer is the UNION partner of this device's campaign progress. These tests pin the
// account half's promises without a browser:
//
//   1. the derivation is `campaignHighestLevel` → levels 1..N (levels unlock in order);
//   2. a guest / signed-out device is NEVER asked;
//   3. one bounded read per player per session, cached by player id (a second open costs nothing);
//   4. a failed read is `unavailable` — no cache write, no thrown error, no effect on the device;
//   5. no polling and no repeating timer. The single deadline around the request is not a loop;
//   6. the source is the account's furthest verified level, never `campaign_clears`.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KeyValue } from '../../server/src/client.js';
import { CAMPAIGN_LEVELS, currentLevel, reconcileProgress } from '../../src/campaign/index.js';
import {
  ACCOUNT_CLEARS_DEADLINE_MS,
  ACCOUNT_CLEARS_KEY,
  cachedAccountClearsForThisDevice,
  fetchAccountHighestLevel,
  forgetAccountClears,
  levelsFromHighest,
  loadAccountClears,
  normaliseLevels,
  readCachedAccountClears,
  writeCachedAccountClears,
} from '../src/menu/account-clears.js';
import { IDENTITY_STORAGE_KEY } from '../src/online/identity.js';
import { functionSource, mainSource as mainSourceText } from './helpers/main-source.js';

// A unit test has no build variables, so the endpoint the build would bake in is supplied here; the
// rest of the config module is the real one. Only `fetchAccountHighestLevel` reads it.
const TEST_API = 'https://duel.test/functions/v1/duel';
vi.mock('../src/online/config.js', async (original) => ({
  ...(await original<typeof import('../src/online/config.js')>()),
  duelApiUrl: () => 'https://duel.test/functions/v1/duel',
  duelRegion: () => null,
}));

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const mainSource = mainSourceText();
const moduleSource = read('../src/menu/account-clears.ts');
const clientSource = read('../../server/src/client.ts');
const postgresSource = read('../../server/src/seeds/postgres.ts');

/** The account's own storage, without a browser: one plain map per test. */
const kv = (initial: Record<string, string> = {}): KeyValue => {
  const map = new Map(Object.entries(initial));
  return {
    get: (key) => map.get(key) ?? null,
    set: (key, value) => { map.set(key, value); },
    remove: (key) => { map.delete(key); },
  };
};
const identity = (kind: 'guest' | 'account', playerId = 'player-1', token = `token-${kind}`) => JSON.stringify({
  token, playerId, displayName: null, kind,
});
const signedIn = (playerId = 'player-1') => kv({ [IDENTITY_STORAGE_KEY]: identity('account', playerId) });

describe('the account answer is its furthest verified level, expanded in order', () => {
  it('derives chapter-1 levels 1..N, because the campaign unlocks in order', () => {
    // No receipt at all (or a malformed/absent answer) has cleared nothing.
    for (const none of [null, undefined, 0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(levelsFromHighest(none)).toEqual([]);
    }
    expect(levelsFromHighest(1)).toEqual([1]);
    expect(levelsFromHighest(7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(levelsFromHighest(10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // A player deeper in the campaign is simply complete for chapter 1.
    expect(levelsFromHighest(36).slice(0, 10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(levelsFromHighest(36)).toHaveLength(36);
    // A corrupt answer cannot allocate without bound.
    expect(levelsFromHighest(1_000_000)).toHaveLength(200);
  });

  it('normalises a cached list (positive integers, unique, sorted)', () => {
    expect(normaliseLevels([3, 1, 3, 0, -2, 1.5, '4', Number.NaN, 10])).toEqual([1, 3, 10]);
  });

  it('the same one answer also places the account on a new device', () => {
    // One read serves both consumers: this list is the suggestion's half, and `highest` is the
    // existing account-place rule's half. A level-36 account lands on level 37, with chapter 1
    // complete.
    const fresh = { version: 1 as const, unlocked: 1, completed: [], best: {} };
    const after = reconcileProgress(fresh, 36);
    expect(currentLevel(after).number).toBe(37);
    expect(after.completed).toEqual(CAMPAIGN_LEVELS.slice(0, 36).map((level) => level.id));
    expect(levelsFromHighest(36).filter((level) => level <= 10)).toHaveLength(10);
  });
});

describe('the cache is a per-player optimisation, never the truth', () => {
  it('reads a cache only for the SAME player, and drops malformed values', () => {
    const store = kv();
    writeCachedAccountClears(store, 'player-1', [1, 2, 10]);
    expect(readCachedAccountClears(store, 'player-1')).toEqual([1, 2, 10]);
    // Another account on the same device must not borrow it.
    expect(readCachedAccountClears(store, 'player-2')).toBeNull();
    store.set(ACCOUNT_CLEARS_KEY, '{not json');
    expect(readCachedAccountClears(store, 'player-1')).toBeNull();
    // v1 (an exact set from the old reward-proof read) is not read: its meaning is different.
    store.set(ACCOUNT_CLEARS_KEY, JSON.stringify({ version: 1, playerId: 'player-1', levels: [1, 3, 10] }));
    expect(readCachedAccountClears(store, 'player-1')).toBeNull();
    store.set(ACCOUNT_CLEARS_KEY, JSON.stringify({ version: 2, playerId: 'player-1', levels: 'nope' }));
    expect(readCachedAccountClears(store, 'player-1')).toBeNull();
  });

  it('exposes the cache only to the signed-in account on this device', () => {
    const account = signedIn();
    writeCachedAccountClears(account, 'player-1', [1, 2, 3]);
    expect(cachedAccountClearsForThisDevice(account)).toEqual([1, 2, 3]);
    // A guest identity never sees an account answer, even if a cache lingers.
    const guest = kv({ [IDENTITY_STORAGE_KEY]: identity('guest') });
    writeCachedAccountClears(guest, 'player-1', [1, 2, 3]);
    expect(cachedAccountClearsForThisDevice(guest)).toBeNull();
    expect(cachedAccountClearsForThisDevice(kv())).toBeNull();
  });

  it('forgetting the answer makes the next read ask again', async () => {
    const store = signedIn();
    writeCachedAccountClears(store, 'player-1', [1, 2, 3]);
    forgetAccountClears(store);
    let asked = 0;
    const result = await loadAccountClears({
      storage: store,
      attempted: new Set(),
      fetchHighest: async () => { asked += 1; return 4; },
    });
    expect(asked).toBe(1);
    expect(result).toEqual({ status: 'ok', highest: 4, levels: [1, 2, 3, 4] });
  });
});

describe('one bounded read, signed-in only, at most once per session', () => {
  it('a guest never asks, and answers signed-out', async () => {
    let asked = 0;
    const result = await loadAccountClears({
      storage: kv({ [IDENTITY_STORAGE_KEY]: identity('guest') }),
      attempted: new Set(),
      fetchHighest: async () => { asked += 1; return 7; },
    });
    expect(asked).toBe(0);
    expect(result).toEqual({ status: 'signed-out' });
  });

  it('no identity, or a blocked store, never asks either', async () => {
    let asked = 0;
    for (const storage of [kv(), null]) {
      const result = await loadAccountClears({
        storage,
        attempted: new Set(),
        fetchHighest: async () => { asked += 1; return 1; },
      });
      expect(result).toEqual({ status: 'signed-out' });
    }
    expect(asked).toBe(0);
  });

  it('a signed-in account is read ONCE, then the cache serves every later open', async () => {
    const store = signedIn();
    const attempted = new Set<string>();
    let asked = 0;
    const fetchHighest = async (token: string) => {
      expect(token).toBe('token-account');
      asked += 1;
      return 7;
    };
    const first = await loadAccountClears({ storage: store, attempted, fetchHighest });
    expect(first).toEqual({ status: 'ok', highest: 7, levels: [1, 2, 3, 4, 5, 6, 7] });
    expect(asked).toBe(1);
    // A second menu open (a reload, in effect) reads the cached value and makes NO request.
    const second = await loadAccountClears({ storage: store, attempted: new Set(), fetchHighest });
    expect(second).toEqual(first);
    expect(asked).toBe(1);
    expect(readCachedAccountClears(store, 'player-1')).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('a genuine “nothing cleared” answer is cached, never retried in the session', async () => {
    const store = signedIn();
    const attempted = new Set<string>();
    let asked = 0;
    const fetchHighest = async () => { asked += 1; return null; };
    expect(await loadAccountClears({ storage: store, attempted, fetchHighest }))
      .toEqual({ status: 'ok', highest: null, levels: [] });
    expect(readCachedAccountClears(store, 'player-1')).toEqual([]);
    expect(await loadAccountClears({ storage: store, attempted, fetchHighest }))
      .toEqual({ status: 'ok', highest: null, levels: [] });
    expect(asked).toBe(1);
  });

  it('a FAILED read is unavailable, writes no cache, and is not retried in the session', async () => {
    const store = signedIn();
    const attempted = new Set<string>();
    let asked = 0;
    const fetchHighest = async (): Promise<number | null> => {
      asked += 1;
      throw new Error('network down');
    };
    expect(await loadAccountClears({ storage: store, attempted, fetchHighest })).toEqual({ status: 'unavailable' });
    // The device's truth is untouched: there is simply no account answer to union in.
    expect(readCachedAccountClears(store, 'player-1')).toBeNull();
    expect(await loadAccountClears({ storage: store, attempted, fetchHighest })).toEqual({ status: 'unavailable' });
    expect(asked).toBe(1);
  });

  it('two concurrent callers share the one request', async () => {
    const store = signedIn();
    let asked = 0;
    const fetchHighest = async () => {
      asked += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return 3;
    };
    const attempted = new Set<string>();
    const [a, b] = await Promise.all([
      loadAccountClears({ storage: store, attempted, fetchHighest }),
      loadAccountClears({ storage: store, attempted, fetchHighest }),
    ]);
    expect(a).toEqual(b);
    expect(asked).toBe(1);
  });
});

describe('the source keeps the efficiency promises', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** The production read (`fetchAccountHighestLevel`) against a fake network, on fake timers. */
  const online = (answer: (url: string, init: { signal?: AbortSignal }) => Promise<unknown>) => {
    vi.useFakeTimers();
    const asked: string[] = [];
    vi.stubGlobal('fetch', (url: string, init: { signal?: AbortSignal }) => { asked.push(url); return answer(url, init); });
    return asked;
  };

  it('has no polling, no render loop, no repeating timer and no per-level request', async () => {
    expect(moduleSource).not.toMatch(/setInterval|requestAnimationFrame/);
    const asked = online(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, campaign: { highestLevel: 7 } }) }));
    const result = await loadAccountClears({ storage: signedIn(), attempted: new Set(), fetchHighest: fetchAccountHighestLevel });
    expect(result).toEqual({ status: 'ok', highest: 7, levels: [1, 2, 3, 4, 5, 6, 7] });
    // The short deadline around the single request is cleared the moment the answer is in: an
    // answered read leaves NO timer behind, so nothing can tick or ask again.
    expect(vi.getTimerCount()).toBe(0);
    // One endpoint, one request for all seven levels, and still one a minute later.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toEqual([`${TEST_API}/v1/players/me/campaign`]);
  });

  it('a read the network never answers holds ONE timer, its deadline, and ends unavailable there', async () => {
    let signal: AbortSignal | undefined;
    const asked = online((_url, init) => new Promise((_resolve, reject) => {
      signal = init.signal;
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    // Its own player: if this ever fails mid-way, no open request is left for another test to join.
    const store = signedIn('player-hung');
    let result: unknown = null;
    const reading = loadAccountClears({ storage: store, attempted: new Set(), fetchHighest: fetchAccountHighestLevel })
      .then((answer) => { result = answer; });
    await vi.advanceTimersByTimeAsync(0);
    // While the request is open there is exactly one timer: the deadline. No heartbeat, no retry.
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(ACCOUNT_CLEARS_DEADLINE_MS - 1);
    expect(result).toBeNull();
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await reading;
    // At the deadline the request is cancelled, the answer is `unavailable`, and nothing is cached.
    expect(signal?.aborted).toBe(true);
    expect(result).toEqual({ status: 'unavailable' });
    expect(readCachedAccountClears(store, 'player-hung')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveLength(1);
  });

  it('reads the account’s furthest verified level, never campaign_clears', () => {
    // `campaignHighestLevel` is ONE indexed max over `campaign:cN-M` receipts. `campaign_clears`
    // only fills for a submitted reward proof, so ordinary wins are absent from it.
    expect(moduleSource).not.toMatch(/campaignClears\(|accountCampaignClears\(|recordCampaignClear/);
    expect(clientSource).toContain("'/v1/players/me/campaign'");
    expect(clientSource).toContain('async accountCampaignHighest');
    expect(postgresSource).toContain('async campaignHighestLevel');
    // The server route answers the highest level, derived from the authenticated player only.
    expect(read('../../server/src/fetch-app.ts')).toContain('campaignHighestLevel(player)');
  });

  it('raises stale campaign progress from the cache before the first menu paint', () => {
    const cachedAt = mainSource.indexOf('cachedAccountClearsForThisDevice(store)');
    const mergeAt = mainSource.indexOf('mergeFurtherAheadProgress(campaignProgress, accountClears)');
    expect(mergeAt).toBeGreaterThan(cachedAt);
    expect(mergeAt).toBeLessThan(mainSource.indexOf("else showScreen('menu')"));
  });

  it('is read synchronously at module scope, before the menu’s first paint', () => {
    const cachedAt = mainSource.indexOf('cachedAccountClearsForThisDevice(store)');
    // Boot's first menu paint (and the async account sync) are far below the module-scope read, so
    // a cache hit is already in `accountClears` when layoutMenu runs.
    const firstMenu = mainSource.indexOf("else showScreen('menu')");
    expect(cachedAt).toBeGreaterThan(0);
    expect(firstMenu).toBeGreaterThan(cachedAt);
    // The menu pass itself stays synchronous: the paint is only a function call on that pass.
    // layoutMenu's own source, cut out by name (it was the slice from `function layoutMenu(` to the
    // `function showScreen(` that directly follows it, which only finds its end at main.ts's top level)
    const body = functionSource('layoutMenu');
    // (`campaignProgress` and `accountClears` are main.ts's live state; code moved to web/src/app/
    // reads them as `app.campaignProgress` / `app.accountClears`)
    expect(body).toMatch(/menuSuggestion\.paint\((?:app\.)?campaignProgress, (?:app\.)?accountClears\)/);
    expect(body).not.toMatch(/\bawait\b|fetch\(/);
  });

  // OWNER CHANGED THE RULE (2026-11-08: "any device should always know what level player is on and it
  // should always be the latest one, so the highest"): it used to ask once and then trust the cache
  // until THIS device cleared a level. Now boot paints the cache and re-asks (fresh), and so does every
  // return to the foreground, at most once a minute.
  it('paints the cached answer first, then re-asks the server; a clear still forgets the cache', () => {
    expect(mainSource).toContain('void syncAccountLevel().then(() => recheckAccountLevel());');
    // A new clear invalidates the cache, so the NEXT open reads once more; this session keeps the
    // device half and makes no extra request.
    expect(mainSource).toContain('forgetAccountClears(store)');
  });
});

describe('every device knows the highest level (owner, 2026-11-08: "on some devices im at level 59 and some other 60")', () => {
  // A device cached the account's answer the first time it asked and only forgot it when THAT device
  // cleared a level, so a clear made on another device never reached it.
  it('a fresh read asks the server even with a cached answer, and the higher answer wins', async () => {
    const store = signedIn();
    writeCachedAccountClears(store, 'player-1', levelsFromHighest(58));
    let asked = 0;
    const result = await loadAccountClears({ storage: store, fetchHighest: async () => { asked++; return 59; }, fresh: true, attempted: new Set() });
    expect(asked).toBe(1);
    expect(result).toMatchObject({ status: 'ok', highest: 59 });
    expect(readCachedAccountClears(store, 'player-1')).toHaveLength(59);
  });
  it('never moves down: a lower server answer keeps the higher cached one', async () => {
    const store = signedIn();
    writeCachedAccountClears(store, 'player-1', levelsFromHighest(60));
    const result = await loadAccountClears({ storage: store, fetchHighest: async () => 59, fresh: true, attempted: new Set() });
    expect(result).toMatchObject({ status: 'ok', highest: 60 });
  });
  it('the page re-checks on start and whenever it comes back to the foreground (throttled)', () => {
    expect(mainSource).toMatch(/visibilitychange[\s\S]{0,120}recheckAccountLevel\(\)/);
    expect(mainSource).toContain("void syncAccountLevel({ fresh: true });");
    expect(mainSource).toMatch(/ACCOUNT_RECHECK_MS/);
  });
});
