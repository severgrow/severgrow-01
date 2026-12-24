import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { shouldReloadForStaleBuild, STALE_RELOAD_KEY, STALE_RELOAD_WINDOW_MS } from '../src/logic/stale-build.js';

const store = () => { const data = new Map<string, string>(); return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } }; };

describe('a page left open across a deploy recovers by reloading once', () => {
  it('the first failed lazy load reloads, and records when', () => {
    const s = store();
    expect(shouldReloadForStaleBuild(s, 1_000_000)).toBe(true);
    expect(s.data.get(STALE_RELOAD_KEY)).toBe('1000000');
  });
  it('a second failure right after that reload does not loop', () => {
    const s = store();
    shouldReloadForStaleBuild(s, 1_000_000);
    expect(shouldReloadForStaleBuild(s, 1_000_000 + STALE_RELOAD_WINDOW_MS - 1)).toBe(false);
  });
  it('a later deploy may reload again', () => {
    const s = store();
    shouldReloadForStaleBuild(s, 1_000_000);
    expect(shouldReloadForStaleBuild(s, 1_000_000 + STALE_RELOAD_WINDOW_MS + 1)).toBe(true);
  });
  it('blocked or missing storage never reloads (it could loop)', () => {
    expect(shouldReloadForStaleBuild({ getItem: () => { throw Error('blocked'); }, setItem: () => undefined }, 1)).toBe(false);
    expect(shouldReloadForStaleBuild(null, 1)).toBe(false);
  });
});

it('the module recovery reloads through the fresh address too (the worker answers it from the network)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/logic/stale-build.ts', import.meta.url), 'utf8');
  expect(src).toContain("searchParams.set('_fresh'");
  expect(src).not.toMatch(/location\.reload\(\)/);
});

// LEAVING IS NOT A FAILURE (desktop pass, 2026-12-16). WebKit cancels a page's loads the moment the
// player navigates away and reports each cancelled lazy part as a failed load, BEFORE the page is
// hidden. The recovery then took the navigation over: measured on WebKit (`desktop-input-ios`, a
// probe of eight menu -> match navigations), 2 of 8 ended on `?_fresh=` instead of where the player
// went, so Safari's Back could land on the game again. A failed load now waits a short grace and
// reloads only if the page is still here; a page left meanwhile and brought back from the
// back-forward cache recovers then.
describe('a failed load while the page is being left does not take the navigation over', () => {
  const fakeWindow = () => {
    const listeners = new Map<string, Set<(e: Event) => void>>();
    const timers = new Map<number, () => void>();
    let id = 0;
    return {
      listeners, timers,
      addEventListener: (type: string, fn: (e: Event) => void) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type)!.add(fn); },
      removeEventListener: (type: string, fn: (e: Event) => void) => { listeners.get(type)?.delete(fn); },
      setTimeout: (fn: () => void) => { timers.set(++id, fn); return id; },
      clearTimeout: (n: number) => { timers.delete(n); },
      fire: (type: string, init: Record<string, unknown> = {}) => { for (const fn of [...(listeners.get(type) ?? [])]) fn(Object.assign(new Event(type), init)); },
      tick: () => { const all = [...timers.entries()]; timers.clear(); for (const [, fn] of all) fn(); },
    };
  };

  it('reloads after the grace when the page stays, once, and leaves no listener behind', async () => {
    const { reloadUnlessLeaving } = await import('../src/logic/stale-build.js');
    const w = fakeWindow(); let reloads = 0;
    reloadUnlessLeaving(w as unknown as Window, () => { reloads++; });
    expect(reloads).toBe(0); // not at once: the grace comes first
    w.tick();
    expect(reloads).toBe(1);
    w.fire('pageshow', { persisted: true });
    expect(reloads).toBe(1);
    expect([...w.listeners.values()].every((s) => s.size === 0)).toBe(true);
  });

  it('a page hidden during the grace (the player left) does not reload', async () => {
    const { reloadUnlessLeaving } = await import('../src/logic/stale-build.js');
    const w = fakeWindow(); let reloads = 0;
    reloadUnlessLeaving(w as unknown as Window, () => { reloads++; });
    w.fire('pagehide', { persisted: false });
    w.tick();
    expect(reloads).toBe(0);
  });

  it('nor does a load that failed just before the trip to Google started', async () => {
    const { reloadUnlessLeaving } = await import('../src/logic/stale-build.js');
    const w = fakeWindow(); let reloads = 0;
    reloadUnlessLeaving(w as unknown as Window, () => { reloads++; });
    w.fire('futasaku:leaving');
    w.tick();
    expect(reloads).toBe(0);
  });

  it('a left page brought back from the back-forward cache recovers then, once', async () => {
    const { reloadUnlessLeaving } = await import('../src/logic/stale-build.js');
    const w = fakeWindow(); let reloads = 0;
    reloadUnlessLeaving(w as unknown as Window, () => { reloads++; });
    w.fire('pagehide', { persisted: true });
    w.fire('pageshow', { persisted: true });
    expect(reloads).toBe(1);
    w.tick(); w.fire('pageshow', { persisted: true });
    expect(reloads).toBe(1);
  });

  it('the lazy-part recovery goes through it, and so does the startup recovery in index.html', async () => {
    const { readFileSync } = await import('node:fs');
    const { LEAVE_GRACE_MS } = await import('../src/logic/stale-build.js');
    expect(LEAVE_GRACE_MS).toBeGreaterThanOrEqual(300);
    expect(LEAVE_GRACE_MS).toBeLessThanOrEqual(1000);
    const src = readFileSync(new URL('../src/logic/stale-build.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/reloadUnlessLeaving\(win, \(\) => win\.location\.replace\(next\.href\)\)/);
    expect(src).not.toMatch(/^\s*win\.location\.replace\(next\.href\);/m);
    // The inline startup recovery (it runs before any module) keeps the same rule in ES5.
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const recover = html.slice(html.indexOf('function recover()'), html.indexOf("window.addEventListener('error'"));
    expect(recover).toMatch(/addEventListener\('pagehide', function \(\) \{ left = true; \}\)/);
    expect(recover).toMatch(/hasAttribute\('data-leaving'\)\) return;/);
    expect(recover).toMatch(/addEventListener\('futasaku:leaving', function \(\) \{ left = true; \}\)/);
    expect(recover).toMatch(/addEventListener\('pageshow', function \(e\) \{ if \(left && e\.persisted\) location\.replace\(r\.href\); \}\)/);
    expect(recover).toMatch(new RegExp(`setTimeout\\(function \\(\\) \\{ if \\(!left\\) location\\.replace\\(r\\.href\\); \\}, ${LEAVE_GRACE_MS}\\)`));
    expect(recover).not.toMatch(/^\s*location\.replace\(r\.href\);/m);
  });
});

// A PLANE IS NOT A NEW BUILD (owner, 2026-12-24: "when offline - end of game screens are broken", "music
// cuts off after a match"). Every finish card fetches the replay's code. Offline, and never fetched before,
// that failed, and this rescue reloaded the page 0.6 s into the result.
describe('a part that does not arrive reloads the page only when the site really runs another build', () => {
  const page = (o: { onLine?: boolean } = {}) => {
    const listeners = new Map<string, Set<(e: Event) => void>>(); const kept = new Map<string, string>(); const went: string[] = [];
    const timers: (() => void)[] = [];
    const win = {
      navigator: { onLine: o.onLine ?? true },
      document: { documentElement: { hasAttribute: () => false } },
      sessionStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } },
      location: { href: 'https://game.example/test/', replace: (to: string) => { went.push(to); } },
      addEventListener: (t: string, fn: (e: Event) => void) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(fn); },
      removeEventListener: (t: string, fn: (e: Event) => void) => { listeners.get(t)?.delete(fn); },
      setTimeout: (fn: () => void) => timers.push(fn), clearTimeout: () => undefined,
    };
    const fire = (t: string) => { const e = new Event(t, { cancelable: true }); for (const fn of [...(listeners.get(t) ?? [])]) fn(e); return e; };
    const settle = async () => { await new Promise((r) => setImmediate(r)); for (const fn of timers.splice(0)) fn(); };
    return { win: win as unknown as Window, went, kept, fire, settle };
  };
  it('no connection: the page stays, and the failed part is told to its own caller', async () => {
    const { installStaleBuildReload } = await import('../src/logic/stale-build.js');
    const p = page({ onLine: false }); let asked = 0;
    installStaleBuildReload({ newerBuild: async () => { asked++; return true; }, holds: () => false }, p.win);
    expect(p.fire('vite:preloadError').defaultPrevented).toBe(false); await p.settle();
    expect(p.went).toEqual([]); expect(asked).toBe(0);
  });
  it('a connection that leads nowhere, or the same build: the page stays and may still recover later', async () => {
    const { installStaleBuildReload } = await import('../src/logic/stale-build.js');
    for (const newerBuild of [async () => false, async () => { throw new TypeError('nothing answers'); }]) {
      const p = page(); installStaleBuildReload({ newerBuild, holds: () => false }, p.win);
      p.fire('vite:preloadError'); await p.settle();
      expect(p.went).toEqual([]); expect(p.kept.size).toBe(0);
    }
  });
  it('a new build: one reload through the fresh address', async () => {
    const { installStaleBuildReload } = await import('../src/logic/stale-build.js');
    const p = page(); installStaleBuildReload({ newerBuild: async () => true, holds: () => false }, p.win);
    p.fire('vite:preloadError'); p.fire('vite:preloadError'); await p.settle();
    expect(p.went).toHaveLength(1); expect(p.went[0]).toContain('_fresh=');
  });
  it('a finished match is never taken away: the reload waits for the menu', async () => {
    const { installStaleBuildReload } = await import('../src/logic/stale-build.js');
    const p = page(); installStaleBuildReload({ newerBuild: async () => true, holds: () => true }, p.win);
    p.fire('vite:preloadError'); await p.settle(); expect(p.went).toEqual([]);
    p.fire('futasaku:menu'); await p.settle(); expect(p.went).toHaveLength(1);
  });
});

it('the startup rescue in the page itself ends when the game runs: from then on the module judges', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const code = html.slice(html.indexOf("(function () {\n        // Use native operations"), html.indexOf('// THE PRODUCT MENU IS PAINTED BEFORE')) + '})();';
  const run = (ready: boolean): string[] => {
    const on = new Map<string, ((e?: unknown) => void)[]>(), went: string[] = [], kept = new Map<string, string>();
    class Storage { getItem(k: string) { return kept.get(k) ?? null; } setItem(k: string, v: string) { kept.set(k, v); } removeItem(k: string) { kept.delete(k); } }
    const location = { href: 'https://game.example/test/', pathname: '/test/', hostname: 'game.example', replace: (to: string) => went.push(to) };
    runInNewContext(code, { URL, Storage, sessionStorage: new Storage(), location, history: { replaceState: () => undefined }, setTimeout: (fn: () => void) => fn(),
      document: { documentElement: { hasAttribute: () => false } }, window: { addEventListener: (t: string, fn: () => void) => on.set(t, [...(on.get(t) ?? []), fn]) } });
    const fire = (t: string) => { for (const fn of on.get(t) ?? []) fn(); };
    if (ready) fire('severor-ready');
    fire('vite:preloadError');
    return went;
  };
  expect(run(false)).toHaveLength(1);
  expect(run(true)).toEqual([]);
});
