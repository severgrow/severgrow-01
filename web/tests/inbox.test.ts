// THE INBOX ON THE MENU (owner, 2027-01-01): "a simple icon ... only for logged in players". What the key shows, and when it asks.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SKIN_NAMES } from '../../server/src/inbox/words.js';
import { INBOX_COPY } from '../../src/strings.js';
import { ASK_MS, INBOX_KEY, mountInbox, readInboxCount } from '../src/inbox/index.js';
import type { InboxWire } from '../src/inbox/api.js';
import { SKIN_NAMES as PAGE_NAMES } from '../src/ui/skin-ids.js';

const IDENTITY = 'severgrow.duel.identity.v1';
const identity = (playerId: string, kind: 'guest' | 'account') => JSON.stringify({ token: `t-${playerId}`, playerId, displayName: 'Fern', kind });

class El {
  hidden = false; id = ''; type = ''; title = ''; innerHTML = ''; disabled = false; children: El[] = []; attrs: Record<string, string> = {}; on: Record<string, () => void> = {}; names = new Set<string>();
  classList = { toggle: (n: string, on: boolean) => { if (on) this.names.add(n); else this.names.delete(n); } };
  append(...c: El[]) { this.children.push(...c); }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(t: string, f: () => void) { this.on[t] = f; }
}
describe('the key', () => {
  let kv: Map<string, string>, menu: El, login: El, looks: (() => void)[], seenListener: () => void, calls: number, features: string[], answer: () => Promise<InboxWire>, clock: number, visible: string, online: boolean;
  beforeEach(() => {
    kv = new Map(); menu = new El(); login = new El(); looks = []; seenListener = () => undefined; calls = 0; features = ['inbox']; clock = 1_000_000; visible = 'visible'; online = true;
    answer = async () => ({ messages: [], unread: 2, seenAt: null, serverNow: clock });
    vi.stubGlobal('document', { getElementById: (id: string) => (id === 'menu' ? menu : id === 'menu-login' ? login : null), createElement: () => new El(), addEventListener: (_: string, f: () => void) => { seenListener = f; }, get visibilityState() { return visible; } });
    vi.stubGlobal('navigator', { get onLine() { return online; } });
    vi.stubGlobal('MutationObserver', class { constructor(f: () => void) { looks.push(f); } observe() {} });
  });
  afterEach(() => vi.unstubAllGlobals());
  const storage = () => ({ get: (k: string) => kv.get(k) ?? null, set: (k: string, v: string) => { kv.set(k, v); }, remove: (k: string) => { kv.delete(k); } });
  const mount = () => mountInbox({ storage: storage(), now: () => clock, features: async () => features, api: async () => ({ view: async () => { calls++; return answer(); }, seen: async () => undefined }) });
  const key = () => menu.children[0]!, settle = () => new Promise((r) => setTimeout(r, 0));

  it('a guest, or nobody, never sees it and asks nothing', async () => {
    for (const who of [null, identity('g', 'guest')]) {
      if (who) kv.set(IDENTITY, who);
      mount().online(() => undefined);
      await settle();
      expect(menu.children.at(-1)!.hidden).toBe(true);
    }
    expect(calls).toBe(0);
  });
  it('a signed-in player has it once the server has answered, and at once on the next visit', async () => {
    kv.set(IDENTITY, identity('a', 'account'));
    const inbox = mount();
    expect(key().hidden).toBe(true);
    inbox.online(() => undefined);
    await settle();
    expect(key()).toMatchObject({ hidden: false, title: 'Inbox, 2 new' });
    expect(key().names.has('is-new')).toBe(true);
    expect(kv.get(INBOX_KEY)).toBe('a:2');
    menu.children = [];
    mount();
    expect(key().hidden).toBe(false); // (before anything is asked)
  });
  it('asks again only when the menu is looked at, and not more than once in three minutes', async () => {
    kv.set(IDENTITY, identity('a', 'account'));
    mount().online(() => undefined);
    await settle();
    for (const look of looks) look();
    seenListener();
    await settle();
    expect(calls).toBe(1);
    clock += ASK_MS;
    menu.hidden = true; looks[0]!(); await settle(); expect(calls).toBe(1); // (a match is on screen)
    menu.hidden = false; visible = 'hidden'; seenListener(); await settle(); expect(calls).toBe(1);
    visible = 'visible'; online = false; seenListener(); await settle(); expect(calls).toBe(1);
    online = true; looks[0]!(); await settle(); expect(calls).toBe(2);
  });
  it('signing out takes it away; somebody else signing in is asked for anew', async () => {
    kv.set(IDENTITY, identity('a', 'account'));
    mount().online(() => undefined);
    await settle();
    kv.delete(IDENTITY); looks[0]!();
    expect(key().hidden).toBe(true);
    kv.set(IDENTITY, identity('b', 'account')); answer = async () => ({ messages: [], unread: 0, seenAt: 1, serverNow: clock });
    looks[0]!(); await settle();
    expect(calls).toBe(2);
    expect(key()).toMatchObject({ hidden: false, title: 'Inbox' });
    expect(key().names.has('is-new')).toBe(false);
  });
  it('an answer that comes after signing out belongs to nobody', async () => {
    kv.set(IDENTITY, identity('a', 'account'));
    answer = async () => { kv.delete(IDENTITY); return { messages: [], unread: 5, seenAt: null, serverNow: clock }; };
    mount().online(() => undefined);
    await settle();
    expect(key().hidden).toBe(true);
    expect(kv.has(INBOX_KEY)).toBe(false);
  });
  it('a server without an inbox is asked once what it can do, and never for an inbox', async () => {
    kv.set(IDENTITY, identity('a', 'account')); features = ['ranked'];
    mount().online(() => undefined);
    await settle();
    expect(calls).toBe(0);
    expect(key().hidden).toBe(true);
  });
  it('no connection: what was known stays', async () => {
    kv.set(IDENTITY, identity('a', 'account')); kv.set(INBOX_KEY, 'a:1');
    answer = async () => { throw new Error('offline'); };
    mount().online(() => undefined);
    await settle();
    expect(key()).toMatchObject({ hidden: false, title: 'Inbox, 1 new' });
  });
});

describe('the words', () => {
  it('how long ago', () => {
    const M = 60_000, H = 60 * M, D = 24 * H, when = (ms: number) => INBOX_COPY.when(ms, '12 Dec');
    expect([0, 5 * M, H, 5 * H, D, 6 * D, 7 * D].map(when)).toEqual(['Now', '5 min', '1 hour', '5 hours', '1 day', '6 days', '12 Dec']);
  });
  it('a broken note on this device is nobody\'s', () => {
    expect(readInboxCount({ get: () => 'a:x' }, 'a')).toBe(0);
    expect(readInboxCount({ get: () => null }, 'a')).toBeNull();
    expect(readInboxCount({ get: () => { throw new Error('blocked'); } }, 'a')).toBeNull();
  });
  it('the server calls a skin what the page calls it', () => {
    for (const [id, name] of Object.entries(SKIN_NAMES)) expect(PAGE_NAMES[id as keyof typeof PAGE_NAMES]).toBe(name);
  });
});
