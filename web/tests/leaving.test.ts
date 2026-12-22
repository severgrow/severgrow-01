import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { leavingOnPurpose } from '../src/logic/stale-build.js';
import { LEAVE_AGAIN_MS, LEAVE_GIVE_UP_MS, leaveFor } from '../src/accounts/leaving.js';

const page = () => Object.assign(new EventTarget(), {
  setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms) as unknown as number,
  clearTimeout: (id: number) => clearTimeout(id),
}) as unknown as Window;

describe('the trip to Google', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('is tried once more when the page is still here, then the key comes back', () => {
    const go = vi.fn(), stayed = vi.fn();
    leaveFor(go, stayed, page());
    expect(go).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(LEAVE_AGAIN_MS);
    expect(go).toHaveBeenCalledTimes(2);
    expect(stayed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(LEAVE_GIVE_UP_MS);
    expect(go).toHaveBeenCalledTimes(2);
    expect(stayed.mock.calls).toEqual([['failed']]);
  });
  it('is announced for as long as it lasts, so no rescue reloads the page over it', () => {
    const attrs = new Set<string>(), heard = vi.fn();
    const root = { setAttribute: (n: string) => attrs.add(n), removeAttribute: (n: string) => attrs.delete(n), hasAttribute: (n: string) => attrs.has(n) };
    const doc = { documentElement: root } as unknown as Document, win = Object.assign(page(), { document: doc });
    win.addEventListener('futasaku:leaving', heard);
    expect(leavingOnPurpose(doc)).toBe(false);
    leaveFor(() => { expect(leavingOnPurpose(doc)).toBe(true); }, vi.fn(), win);
    expect(heard).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(LEAVE_GIVE_UP_MS - 1);
    expect(leavingOnPurpose(doc)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(leavingOnPurpose(doc)).toBe(false);
  });
  it('is never repeated once the page has left, and Back brings a live key', () => {
    const go = vi.fn(), stayed = vi.fn(), win = page();
    leaveFor(go, stayed, win);
    win.dispatchEvent(new Event('pagehide'));
    vi.advanceTimersByTime(60_000);
    expect(go).toHaveBeenCalledTimes(1);
    expect(stayed).not.toHaveBeenCalled();
    win.dispatchEvent(new Event('pageshow'));
    win.dispatchEvent(new Event('pageshow'));
    vi.advanceTimersByTime(60_000);
    expect(go).toHaveBeenCalledTimes(1);
    expect(stayed.mock.calls).toEqual([['back']]);
  });
});
