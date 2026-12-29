// "YOUR MOVE" ALERTS (docs/online/YOUR-MOVE-PUSH.md): the page's half and the service worker's handlers.
// Built behind switches 2026-12-20; nothing is offered until a build carries the owner's public key.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import {
  applicationServerKey, askMomentDue, mountYourMovePush, pushOffered, turnOffYourMoveAlerts, turnOnYourMoveAlerts,
} from '../src/platform/your-move-push';

// RFC 8291's example public key: any valid P-256 point will do.
const KEY = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';

describe('the page offers alerts only when every switch is on', () => {
  const place = { key: KEY, testRoute: true, supported: true, nativeApp: false };
  it('needs the key, /test/, a browser that can push, and not the store app', () => {
    expect(pushOffered(place)).toBe(true);
    expect(pushOffered({ ...place, key: '' })).toBe(false);
    expect(pushOffered({ ...place, key: 'not-a-key' })).toBe(false);
    expect(pushOffered({ ...place, testRoute: false })).toBe(false);
    expect(pushOffered({ ...place, supported: false })).toBe(false);
    expect(pushOffered({ ...place, nativeApp: true })).toBe(false);
  });
  it('reads the base64url public key into a 65-byte point', () => {
    const k = applicationServerKey(KEY)!;
    expect(k).toHaveLength(65);
    expect(k[0]).toBe(4);
    expect(applicationServerKey('AAAA')).toBeNull();
  });
  it('main.ts mounts it behind the key, /test/ and not-the-app; no build carries a key yet', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toContain("env?.VITE_PUSH_VAPID_PUBLIC ?? '',\n  testRoute: onTestRoute(), nativeApp: isAppShell(),");
    const workflows = readFileSync(new URL('../../.github/workflows/futasaku04-preview.yml', import.meta.url), 'utf8');
    expect(workflows).not.toMatch(/VITE_PUSH_VAPID_PUBLIC/);
  });
  it('without a key the mount does nothing at all: no listener, nothing returned', () => {
    const addEventListener = vi.fn();
    const win = { navigator: { serviceWorker: { addEventListener, getRegistration: vi.fn() } }, PushManager: function PushManager() {}, Notification: function Notification() {} };
    const hooks = { key: '', testRoute: true, nativeApp: false, openMatches: vi.fn() };
    expect(mountYourMovePush(hooks, win as never)).toBeNull();
    expect(mountYourMovePush({ ...hooks, key: KEY, testRoute: false }, win as never)).toBeNull();
    expect(addEventListener).not.toHaveBeenCalled();
  });
  it('with every switch on, a tapped alert in an open game opens the online matches', () => {
    let onMessage: ((e: { data: unknown }) => void) | undefined;
    const win = {
      navigator: { serviceWorker: { addEventListener: (_t: string, fn: typeof onMessage) => { onMessage = fn; }, getRegistration: vi.fn() } },
      PushManager: function PushManager() {}, Notification: function Notification() {},
    };
    const openMatches = vi.fn();
    const push = mountYourMovePush({ key: KEY, testRoute: true, nativeApp: false, openMatches }, win as never);
    expect(push).not.toBeNull();
    onMessage!({ data: { type: 'something-else' } });
    expect(openMatches).not.toHaveBeenCalled();
    onMessage!({ data: { type: 'futasaku:your-move', match: 'm-42' } });
    expect(openMatches).toHaveBeenCalledTimes(1);
  });
});

describe('the one ask', () => {
  const m = { offered: true, askedBefore: false, liveDuel: false, permission: 'default' as NotificationPermission };
  it('once, after a move in a match that is not a live duel, never if the browser already answered', () => {
    expect(askMomentDue(m)).toBe(true);
    expect(askMomentDue({ ...m, askedBefore: true })).toBe(false);
    expect(askMomentDue({ ...m, liveDuel: true })).toBe(false);
    expect(askMomentDue({ ...m, permission: 'denied' })).toBe(false);
    expect(askMomentDue({ ...m, permission: 'granted' })).toBe(false);
    expect(askMomentDue({ ...m, offered: false })).toBe(false);
  });
});

describe('turning alerts on and off', () => {
  const subscription = () => {
    const sub = { endpoint: 'https://push.example.net/x', toJSON: () => ({ endpoint: 'https://push.example.net/x', keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: vi.fn(async () => true) };
    return sub;
  };
  const registration = (existing: ReturnType<typeof subscription> | null = null) => {
    const sub = subscription();
    const pushManager = { getSubscription: vi.fn(async () => existing), subscribe: vi.fn(async () => sub) };
    return { reg: { pushManager } as unknown as ServiceWorkerRegistration, pushManager, sub };
  };

  it('asks, subscribes with the game key, and hands the address to the server', async () => {
    const r = registration();
    const server = { subscribe: vi.fn(async () => true), unsubscribe: vi.fn(async () => undefined) };
    const out = await turnOnYourMoveAlerts(KEY, server, { registration: async () => r.reg, ask: async () => 'granted' });
    expect(out).toBe('on');
    expect(r.pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: applicationServerKey(KEY) });
    expect(server.subscribe).toHaveBeenCalledWith(r.sub.toJSON());
  });
  it('a refusal leaves nothing behind; a server failure unsubscribes again', async () => {
    const r = registration();
    const server = { subscribe: vi.fn(async () => false), unsubscribe: vi.fn(async () => undefined) };
    expect(await turnOnYourMoveAlerts(KEY, server, { registration: async () => r.reg, ask: async () => 'denied' })).toBe('blocked');
    expect(r.pushManager.subscribe).not.toHaveBeenCalled();
    expect(await turnOnYourMoveAlerts(KEY, server, { registration: async () => r.reg, ask: async () => 'granted' })).toBe('failed');
    expect(r.sub.unsubscribe).toHaveBeenCalled();
  });
  it('without a key or a worker it does nothing at all', async () => {
    const server = { subscribe: vi.fn(async () => true), unsubscribe: vi.fn(async () => undefined) };
    const ask = vi.fn(async (): Promise<NotificationPermission> => 'granted');
    expect(await turnOnYourMoveAlerts('', server, { registration: async () => undefined, ask })).toBe('unsupported');
    expect(await turnOnYourMoveAlerts(KEY, server, { registration: async () => undefined, ask })).toBe('unsupported');
    expect(ask).not.toHaveBeenCalled();
  });
  it('turning off forgets the address on the server and in the browser', async () => {
    const existing = subscription();
    const r = registration(existing);
    const server = { subscribe: vi.fn(async () => true), unsubscribe: vi.fn(async () => undefined) };
    await turnOffYourMoveAlerts(server, { registration: async () => r.reg });
    expect(server.unsubscribe).toHaveBeenCalledWith('https://push.example.net/x');
    expect(existing.unsubscribe).toHaveBeenCalled();
  });
});

// The service worker's push + notificationclick handlers, run as the worker runs them.
const source = readFileSync(new URL('../public/futa04-sw.js', import.meta.url), 'utf8');
const worker = (clientsList: Array<{ url: string; visibilityState: string; focused: boolean; focus?: () => Promise<unknown>; postMessage?: (m: unknown) => void }>) => {
  const listeners = new Map<string, (e: any) => void>();
  const showNotification = vi.fn(async () => undefined);
  const setAppBadge = vi.fn(async () => undefined);
  const openWindow = vi.fn(async () => null);
  runInNewContext(source, {
    URL, Response, Promise, setTimeout, clearTimeout, fetch: vi.fn(),
    caches: { open: async () => ({ match: async () => undefined, put: async () => undefined }), keys: async () => [] },
    self: {
      registration: { scope: 'https://game.example/test/', showNotification },
      addEventListener: (type: string, fn: any) => listeners.set(type, fn),
      clients: { matchAll: async () => clientsList, openWindow },
      navigator: { setAppBadge },
    },
  });
  const run = async (type: string, event: Record<string, unknown>) => {
    const tasks: Promise<unknown>[] = [];
    listeners.get(type)!({ ...event, waitUntil: (p: Promise<unknown>) => tasks.push(p) });
    await Promise.all(tasks);
    return tasks.length;
  };
  return { run, showNotification, setAppBadge, openWindow };
};
const pushEvent = (data: unknown) => ({ data: { json: () => (typeof data === 'string' ? JSON.parse(data) : data) } });

describe('the service worker shows the alert', () => {
  it('"Your move against <name>." with one tag per match, the app icon and the icon badge', async () => {
    const w = worker([]);
    await w.run('push', pushEvent({ v: 1, kind: 'move', match: 'm-42', opponent: 'Fern-428' }));
    expect(w.showNotification).toHaveBeenCalledWith('FUTASAKU', {
      body: 'Your move against Fern-428.', tag: 'move:m-42', renotify: false,
      icon: 'https://game.example/test/futasaku-icon-192.png', data: { match: 'm-42' },
    });
    expect(w.setAppBadge).toHaveBeenCalledWith(1);
  });
  it('nothing while the player is looking at the game', async () => {
    const w = worker([{ url: 'https://game.example/test/', visibilityState: 'visible', focused: true }]);
    await w.run('push', pushEvent({ v: 1, kind: 'move', match: 'm-42', opponent: 'Fern-428' }));
    expect(w.showNotification).not.toHaveBeenCalled();
  });
  it('ignores anything that is not a your-move message', async () => {
    const w = worker([]);
    expect(await w.run('push', pushEvent({ v: 2, kind: 'move', match: 'm' }))).toBe(0);
    expect(await w.run('push', { data: { json: () => { throw new Error('not json'); } } })).toBe(0);
    expect(await w.run('push', { data: null })).toBe(0);
    expect(w.showNotification).not.toHaveBeenCalled();
  });
});

describe('tapping the alert', () => {
  it('opens the online matches when the game is closed', async () => {
    const w = worker([]);
    const close = vi.fn();
    await w.run('notificationclick', { notification: { data: { match: 'm-42' }, close } });
    expect(close).toHaveBeenCalled();
    expect(w.openWindow).toHaveBeenCalledWith('https://game.example/test/?open=online');
  });
  it('brings an open game forward and tells it which match', async () => {
    const focus = vi.fn(async () => undefined);
    const postMessage = vi.fn();
    const w = worker([{ url: 'https://game.example/test/', visibilityState: 'hidden', focused: false, focus, postMessage }]);
    await w.run('notificationclick', { notification: { data: { match: 'm-42' }, close: vi.fn() } });
    expect(postMessage).toHaveBeenCalledWith({ type: 'futasaku:your-move', match: 'm-42' });
    expect(focus).toHaveBeenCalled();
    expect(w.openWindow).not.toHaveBeenCalled();
  });
});
