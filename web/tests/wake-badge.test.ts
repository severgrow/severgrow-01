// "Final 20" items 5 and 6 (2026-12-16): the screen stays awake while a Blitz clock runs (practice
// Blitz and live duels share that clock), and the app icon shows how many matches wait on you.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { BLITZ_CLOCK_EVENT } from '../src/logic/blitz-clock-event';
import { mountWakeLock } from '../src/platform/wake-lock';
import { createTurnBadge } from '../src/platform/app-badge';

const flush = () => new Promise((r) => setTimeout(r, 0));

const fakeLock = () => {
  const held: EventTarget[] = [];
  let requests = 0;
  const wakeLock = {
    request: vi.fn(async () => {
      requests++;
      const s = new EventTarget() as EventTarget & { release: () => Promise<void>; released: boolean };
      s.released = false;
      s.release = async () => { s.released = true; held.splice(held.indexOf(s), 1); s.dispatchEvent(new Event('release')); };
      held.push(s);
      return s;
    }),
  };
  return { nav: { wakeLock } as unknown as Navigator, held, requests: () => requests };
};

const fakeDoc = () => {
  const doc = new EventTarget() as EventTarget & { hidden: boolean };
  doc.hidden = false;
  return doc as unknown as Document & { hidden: boolean };
};

const clock = (win: EventTarget, on: boolean) => win.dispatchEvent(new CustomEvent(BLITZ_CLOCK_EVENT, { detail: { on, side: on ? 'mine' : null } }));

describe('screen wake lock', () => {
  it('holds the screen while the Blitz clock is on, lets go when it is off', async () => {
    const { nav, held } = fakeLock();
    const doc = fakeDoc();
    const win = new EventTarget() as unknown as Window;
    const w = mountWakeLock({ nav, doc, win })!;
    expect(held.length).toBe(0);
    clock(win, true); await flush();
    expect(held.length).toBe(1);
    expect(w.held()).toBe(true);
    clock(win, true); await flush();
    expect(held.length).toBe(1); // one lock, never a pile of them
    clock(win, false); await flush();
    expect(held.length).toBe(0);
    expect(w.held()).toBe(false);
  });

  it('asks again when the page comes back (the browser drops the lock when hidden)', async () => {
    const { nav, held, requests } = fakeLock();
    const doc = fakeDoc();
    const win = new EventTarget() as unknown as Window;
    mountWakeLock({ nav, doc, win });
    clock(win, true); await flush();
    // the browser releases it on hide
    doc.hidden = true;
    await (held[0] as unknown as { release: () => Promise<void> }).release();
    doc.dispatchEvent(new Event('visibilitychange')); await flush();
    expect(held.length).toBe(0);
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange')); await flush();
    expect(held.length).toBe(1);
    expect(requests()).toBe(2);
    // after the match, coming back asks for nothing
    clock(win, false); await flush();
    doc.dispatchEvent(new Event('visibilitychange')); await flush();
    expect(held.length).toBe(0);
  });

  it('never asks while hidden, and a clock that stops mid-request leaves nothing held', async () => {
    const { nav, held } = fakeLock();
    const doc = fakeDoc();
    const win = new EventTarget() as unknown as Window;
    mountWakeLock({ nav, doc, win });
    doc.hidden = true;
    clock(win, true); await flush();
    expect(held.length).toBe(0);
    doc.hidden = false;
    clock(win, true);
    clock(win, false); await flush(); await flush();
    expect(held.length).toBe(0);
  });

  it('is a no-op where the browser has no wake lock', () => {
    expect(mountWakeLock({ nav: {} as Navigator, doc: fakeDoc(), win: new EventTarget() as unknown as Window })).toBeNull();
  });

  it('a refused request is quiet', async () => {
    const nav = { wakeLock: { request: vi.fn(async () => { throw new Error('NotAllowedError'); }) } } as unknown as Navigator;
    const win = new EventTarget() as unknown as Window;
    const w = mountWakeLock({ nav, doc: fakeDoc(), win })!;
    clock(win, true); await flush();
    expect(w.held()).toBe(false);
  });
});

describe('app icon badge', () => {
  it('shows the count of matches waiting on you, clears at zero, and skips repeats', async () => {
    const set = vi.fn(async () => {});
    const clear = vi.fn(async () => {});
    const badge = createTurnBadge({ setAppBadge: set, clearAppBadge: clear } as unknown as Navigator);
    badge(2); badge(2); badge(3); badge(0); badge(0);
    await flush();
    expect(set.mock.calls).toEqual([[2], [3]]);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('is a no-op without the Badging API and never throws', async () => {
    expect(() => createTurnBadge({} as Navigator)(4)).not.toThrow();
    const badge = createTurnBadge({ setAppBadge: async () => { throw new Error('denied'); }, clearAppBadge: async () => {} } as unknown as Navigator);
    expect(() => badge(1)).not.toThrow();
    await flush();
  });

  it('the lobby paints the badge where it paints the title count, and main wires the wake lock', () => {
    const lobby = readFileSync(new URL('../src/online/lobby-ui.ts', import.meta.url), 'utf8');
    expect(lobby).toMatch(/turnBadge\(yourTurnCount\(matches\)\)/);
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toContain('mountWakeLock(');
  });
});
