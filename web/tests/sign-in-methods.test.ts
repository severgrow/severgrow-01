// NO ANSWER IS NOT "NO". A phone opened for the first time with no connection painted SIGN IN, then took
// it away for the whole visit and the menu's keys jumped (seen on the Android emulator, 2026-12-31): a
// question nobody answered was read as "sign-in is switched off". Worse, that "off" was remembered.
import { describe, expect, it } from 'vitest';
import { askMethods, nextTry } from '../src/accounts/methods.js';
import { EMAIL_ON_KEY, GOOGLE_ON_KEY } from '../src/accounts/menu-key.js';
import { makeEl } from './helpers/fake-dom.js';

type Reply = { ok: boolean; status: number; json: Record<string, unknown> };
const ok = (json: Record<string, unknown>): Promise<Reply> => Promise.resolve({ ok: true, status: 200, json });
const no = (status: number): Promise<Reply> => Promise.resolve({ ok: false, status, json: {} });
const dead = (): Promise<Reply> => { const p = Promise.reject(new TypeError('Failed to fetch')); p.catch(() => undefined); return p; };
const store = (entries: Record<string, string> = {}) => {
  const m = new Map(Object.entries(entries));
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v), remove: (k: string) => void m.delete(k) };
};
const both = { external: { google: true, email: true } };

describe('which ways in are open', () => {
  it('answers from the two services, and remembers it', async () => {
    const kv = store();
    expect(await askMethods(ok(both), ok({ email: true }), kv)).toEqual({ google: true, email: true, answered: true });
    expect(kv.get(EMAIL_ON_KEY)).toBe('1');
    expect(kv.get(GOOGLE_ON_KEY)).toBe('1');
  });

  it('switched off is an answer: nothing to wait for, and it is remembered', async () => {
    const kv = store();
    expect(await askMethods(ok({ external: { google: false, email: false } }), ok({ email: false }), kv)).toEqual({ google: false, email: false, answered: true });
    expect(kv.get(EMAIL_ON_KEY)).toBe('0');
    // A server without the route at all says no as well.
    expect(await askMethods(ok({ external: { google: false, email: true } }), no(404), store())).toMatchObject({ email: false, answered: true });
  });

  it('no connection, a busy server or a Wi-Fi login page is no answer, and nothing is remembered', async () => {
    for (const [a, b] of [[dead(), dead()], [no(503), no(503)], [ok(both), dead()], [dead(), ok({ email: true })], [no(429), no(500)]] as const) {
      const kv = store();
      const got = await askMethods(a, b, kv);
      expect(got.email).toBe(false);
      expect(kv.get(EMAIL_ON_KEY)).toBeNull();
      expect(got.answered).toBe(false);
    }
  });

  it('with no answer the device goes by what it was told last time', async () => {
    const kv = store({ [EMAIL_ON_KEY]: '1', [GOOGLE_ON_KEY]: '1' });
    expect(await askMethods(dead(), dead(), kv)).toMatchObject({ google: true, email: true });
    expect(kv.get(EMAIL_ON_KEY)).toBe('1');
  });
});

describe('when to ask again', () => {
  const page = () => {
    const key = makeEl('button'), win = makeEl('window'), doc = makeEl('document') as ReturnType<typeof makeEl> & { visibilityState: string };
    doc.visibilityState = 'visible';
    return { key, win, doc, on: { key: key as never, win: win as never, doc: doc as never } };
  };
  it('the connection coming back, the page shown again, or the key pressed; whichever is first, once', async () => {
    for (const [what, poke] of [['online', 'win'], ['shown', 'doc'], ['press', 'key']] as const) {
      const p = page();
      const wait = nextTry(p.on);
      if (poke === 'win') p.win.fire('online');
      if (poke === 'doc') p.doc.fire('visibilitychange');
      if (poke === 'key') p.key.fire('click');
      expect(await wait).toBe(what);
    }
  });
  it('hiding the page is no reason to ask', async () => {
    const p = page();
    p.doc.visibilityState = 'hidden';
    let done = false;
    void nextTry(p.on).then(() => { done = true; });
    p.doc.fire('visibilitychange');
    await new Promise((r) => setTimeout(r, 0));
    expect(done).toBe(false);
  });
});
