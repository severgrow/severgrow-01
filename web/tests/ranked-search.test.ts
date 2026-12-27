// RANKED — looking for a game, on the page (web/src/ranked/search.ts): when it asks, when it gives up,
// and that a match is entered exactly once however the news arrives.
import { describe, expect, it } from 'vitest';
import { BEAT_MS, QUIET_AFTER_S, createSearch, whyStopped } from '../src/ranked/search.js';
import type { SearchState } from '../src/ranked/search.js';

const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
type Answer = { state: 'waiting'; waitedMs: number } | { state: 'matched'; matchId: string } | Error;

const rig = () => {
  let now = 0, visible = true, asked = 0, stops = 0, stopMatch: string | null = null;
  let answer: () => Answer | Promise<Answer> = () => ({ state: 'waiting', waitedMs: now });
  const timers = new Map<number, { at: number; fn: () => void }>();
  let id = 0;
  const said: SearchState[] = [], entered: string[] = [];
  const search = createSearch({
    api: {
      search: async () => { asked++; const a = await answer(); if (a instanceof Error) throw a; return a; },
      stop: async () => { stops++; return { stopped: true, matchId: stopMatch }; },
    },
    clock: { setTimeout: (fn, ms) => { timers.set(++id, { at: now + ms, fn }); return id; }, clearTimeout: (t) => { timers.delete(t as number); } },
    visible: () => visible, onState: (s) => said.push(s), onMatched: (m) => entered.push(m),
  });
  const pass = async (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]);
      now = next[1].at;
      next[1].fn();
      await flush();
    }
    now = end;
  };
  return { search, pass, said, entered, timers, asked: () => asked, stops: () => stops,
    answers: (f: typeof answer) => { answer = f; }, hide: (h: boolean) => { visible = !h; search.visibility(); }, stopFinds: (m: string) => { stopMatch = m; } };
};
const failed = (code: string, status = 409) => Object.assign(new Error(code), { code, status });

describe('looking for a ranked game', () => {
  it('asks at once, then every three seconds, and counts the seconds', async () => {
    const r = rig();
    r.search.start();
    await flush();
    expect(r.asked()).toBe(1);
    await r.pass(BEAT_MS * 3);
    expect(r.asked()).toBe(4);
    expect(r.search.state()).toEqual({ kind: 'looking', seconds: 9, quiet: false });
  });
  it('says nobody is here after half a minute, and keeps looking', async () => {
    const r = rig();
    r.search.start();
    await r.pass(QUIET_AFTER_S * 1000);
    expect(r.search.state()).toMatchObject({ kind: 'looking', quiet: true });
    r.answers(() => ({ state: 'matched', matchId: 'm1' }));
    await r.pass(BEAT_MS);
    expect(r.entered).toEqual(['m1']);
    expect(r.search.state()).toEqual({ kind: 'idle' });
    expect(r.timers.size).toBe(0);
  });
  it('nothing runs while the page is hidden; back on screen it asks at once', async () => {
    const r = rig();
    r.search.start();
    await flush();
    r.hide(true);
    expect(r.timers.size).toBe(0);
    await r.pass(60_000);
    expect(r.asked()).toBe(1);
    r.hide(false);
    await flush();
    expect(r.asked()).toBe(2);
    expect(r.timers.size).toBe(1);
  });
  it('stop leaves the search; a game made at that very moment is still entered, once', async () => {
    const r = rig();
    r.search.start();
    await flush();
    r.stopFinds('m2');
    await r.search.stop();
    expect(r.stops()).toBe(1);
    expect(r.entered).toEqual(['m2']);
    expect(r.timers.size).toBe(0);
  });
  it('a reply that finds a game after Stop was pressed enters it, and only once', async () => {
    const r = rig();
    let reply: (a: Answer) => void = () => {};
    r.answers(() => new Promise<Answer>((done) => { reply = done; }));
    r.stopFinds('m3');
    r.search.start();
    await flush();
    await r.search.stop();
    reply({ state: 'matched', matchId: 'm3' });
    await flush();
    expect(r.entered).toEqual(['m3']);
  });
  it('when the live listener brings the game first, the search is over and does not enter it again', async () => {
    const r = rig();
    let reply: (a: Answer) => void = () => {};
    r.answers(() => new Promise<Answer>((done) => { reply = done; }));
    r.search.start();
    await flush();
    expect(r.search.taken('m4')).toBe(true);
    reply({ state: 'matched', matchId: 'm4' });
    await flush();
    expect(r.entered).toEqual([]);
    expect(r.timers.size).toBe(0);
    expect(r.stops()).toBe(0);
    expect(r.search.taken('m5')).toBe(false); // an invitation accepted later is somebody else's game
  });
  it('never asks twice at the same time on a slow line', async () => {
    const r = rig();
    r.answers(() => new Promise<Answer>(() => {}));
    r.search.start();
    await r.pass(20_000);
    expect(r.asked()).toBe(1);
  });
  it('a dropped request is tried again; four in a row end the search', async () => {
    const r = rig();
    r.answers(() => new Error('network'));
    r.search.start();
    await r.pass(BEAT_MS * 2);
    expect(r.search.state().kind).toBe('looking');
    await r.pass(BEAT_MS);
    expect(r.search.state()).toEqual({ kind: 'stopped', why: 'offline' });
    expect(r.timers.size).toBe(0);
    r.answers(() => ({ state: 'waiting', waitedMs: 0 }));
    r.search.start();
    await flush();
    expect(r.search.state().kind).toBe('looking');
  });
  it('names why it cannot search', async () => {
    expect(whyStopped(failed('ACCOUNT_NEEDED', 403))).toBe('account');
    expect(whyStopped(failed('BUSY_LIVE'))).toBe('busy');
    expect(whyStopped(failed('TOO_MANY_MATCHES'))).toBe('full');
    expect(whyStopped(failed('NOT_FOUND', 404))).toBe('closed'); // the server from before Ranked
    expect(whyStopped(new Error('network'))).toBeNull();
    const r = rig();
    r.answers(() => failed('TOO_MANY_MATCHES'));
    r.search.start();
    await flush();
    expect(r.search.state()).toEqual({ kind: 'stopped', why: 'full' });
  });
});
