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
