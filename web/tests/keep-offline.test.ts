// THE WHOLE GAME STAYS ON THE PHONE (owner, 2026-12-24, on a plane). The build's list, the worker that
// fetches what is missing, and the page that asks for it. web/e2e/offline-finish.ts plays it in a browser.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { offlineList } from '../build/offline-list.js';
import { keepGameOffline } from '../src/platform/keep-offline.js';

const source = readFileSync(new URL('../public/futa04-sw.js', import.meta.url), 'utf8');
const SITE = 'https://game.example/';

/** The real worker over a site and a cache that behave like the browser's. */
const phone = (site: Record<string, string>) => {
  const listeners = new Map<string, (e: any) => void>(), store = new Map<string, Response>(), asked: string[] = [];
  const at = (k: any) => new URL(typeof k === 'string' ? k : k.url, SITE).href;
  const bare = (u: string) => u.split('?')[0]!;
  const cache = {
    match: async (k: any, o?: { ignoreSearch?: boolean }) => (store.get(at(k)) ?? (o?.ignoreSearch ? [...store].find(([u]) => bare(u) === bare(at(k)))?.[1] : undefined))?.clone(),
    put: async (k: any, r: Response) => { store.set(at(k), r.clone()); },
    delete: async (k: any) => store.delete(at(k)),
    keys: async () => [...store.keys()].map((url) => ({ url })),
    addAll: async (list: string[]) => { for (const f of list) { const r = await fetcher(f); if (!r.ok) throw new TypeError(f); store.set(at(f), r); } },
  };
  const net = { mode: 'on' as 'on' | 'off' | 'dead' };
  const timers: (() => void)[] = [];
  const fetcher = async (input: any) => {
    const file = at(input).slice(SITE.length).split('?')[0]! || 'index.html';
    if (net.mode === 'off') throw new TypeError('offline');
    if (net.mode === 'dead') return new Promise<Response>(() => undefined);
    asked.push(file);
    return file in site ? new Response(site[file]) : new Response('', { status: 404 });
  };
  runInNewContext(source, { URL, Response, Promise, fetch: fetcher, setTimeout: (fn: () => void) => timers.push(fn), clearTimeout: () => undefined,
    caches: { open: async () => cache, keys: async () => [] },
    self: { registration: { scope: SITE }, skipWaiting: () => undefined, addEventListener: (t: string, fn: any) => listeners.set(t, fn), clients: undefined } });
  const event = async (type: string, init: object) => {
    const waits: Promise<unknown>[] = []; let answer: Promise<Response> | undefined;
    listeners.get(type)!({ ...init, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => { answer = p; } });
    return { answer, done: () => Promise.all(waits) };
  };
  return {
    site, asked, net, timers, has: (f: string) => store.has(SITE + f), read: async (f: string) => (await cache.match(f))?.text(),
    install: async () => { await (await event('install', {})).done(); },
    keep: async () => { await (await event('message', { data: { type: 'futa-keep' } })).done(); },
    open: async () => { const n = await event('fetch', { request: { url: SITE, method: 'GET', mode: 'navigate' } }); const text = await (await n.answer!).text(); await n.done().catch(() => undefined); return text; },
    get: (f: string) => event('fetch', { request: { url: SITE + f, method: 'GET', mode: 'no-cors' } }).then((n) => n.answer!),
  };
};
const build = (n: number, extra: Record<string, string> = {}) => {
  const files: Record<string, string> = { [`assets/main-${n}.js`]: 'main', [`assets/replay-${n}.js`]: 'replay', 'assets/tree.webp': 'tree', 'audio/fx/win.mp3': `win${n}`, ...extra };
  return { ...files, 'index.html': `<script type="module" src="./assets/main-${n}.js"></script>`,
    'offline.json': JSON.stringify({ entry: `assets/main-${n}.js`, files: Object.fromEntries(Object.keys(files).map((f) => [f, f.startsWith('assets/') ? 0 : files[f]])) }) };
};

describe('the worker keeps the whole game', () => {
  it('fetches what is missing, once, and answers it with no connection', async () => {
    const p = phone(build(1));
    await p.keep();
    expect(await p.read('assets/replay-1.js')).toBe('replay');
    p.asked.length = 0; await p.keep();
    expect(p.asked).toEqual(['offline.json']);
    p.net.mode = 'off';
    expect(await (await p.get('assets/replay-1.js')).text()).toBe('replay');
    expect(await (await p.get('audio/fx/win.mp3')).text()).toBe('win1');
  });
  it('a new build costs only what changed; the build before it stays, older ones go', async () => {
    const p = phone(build(1)); await p.keep();
    const deploy = (n: number) => { for (const k of Object.keys(p.site)) delete p.site[k]; Object.assign(p.site, build(n)); p.asked.length = 0; };
    deploy(2); await p.keep();
    expect(p.asked.sort()).toEqual(['assets/main-2.js', 'assets/replay-2.js', 'audio/fx/win.mp3', 'offline.json']);
    expect(p.has('assets/main-1.js')).toBe(true); expect(await p.read('audio/fx/win.mp3')).toBe('win2');
    deploy(3); await p.keep();
    expect(p.has('assets/main-1.js')).toBe(false); expect(p.has('assets/main-2.js')).toBe(true); expect(p.has('assets/tree.webp')).toBe(true);
  });
  it('cut off half way: what came is kept, and the next visit goes on', async () => {
    const p = phone(build(1)); delete p.site['assets/replay-1.js']; await p.keep();
    expect(p.has('assets/main-1.js')).toBe(true); expect(p.has('offline.json')).toBe(false);
    p.site['assets/replay-1.js'] = 'replay'; await p.keep();
    expect(p.has('assets/replay-1.js')).toBe(true); expect(p.has('offline.json')).toBe(true);
  });
  it('a site without a list (an older build) changes nothing', async () => {
    const p = phone({}); await p.keep(); expect(p.has('offline.json')).toBe(false);
  });
});

describe('a saved page can always run', () => {
  it('a new page is saved together with the files it names', async () => {
    const p = phone(build(1)); await p.open();
    expect(p.has('index.html')).toBe(true); expect(p.has('assets/main-1.js')).toBe(true);
  });
  it('and not at all when one of them does not arrive: the old page and its files stay', async () => {
    const p = phone(build(1)); await p.open();
    Object.assign(p.site, build(2)); delete p.site['assets/main-2.js'];
    await p.open(); p.net.mode = 'off';
    expect(await p.open()).toContain('main-1.js');
  });
});

describe('a new worker moves in over an old build', () => {
  const icons = { 'manifest.webmanifest': '{}', 'futasaku-icon-192.png': 'i', 'futasaku-icon-512.png': 'i' };
  it('brings the new page together with the files it names', async () => {
    const p = phone(build(1, icons)); await p.install(); await p.open();
    Object.assign(p.site, build(2, icons)); await p.install(); p.net.mode = 'off';
    expect(await p.open()).toContain('main-2.js'); expect(p.has('assets/main-2.js')).toBe(true);
  });
  it('the connection drops half way (a train, a plane): the old page still opens, with its own files', async () => {
    const p = phone(build(1, icons)); await p.open();
    Object.assign(p.site, build(2, icons)); delete p.site['assets/main-2.js'];
    await p.install(); p.net.mode = 'off';
    expect(await p.open()).toContain('main-1.js');
    expect(await (await p.get('assets/main-1.js')).text()).toBe('main');
  });
});

it('a connection that leads nowhere: the saved sound answers after a moment, instead of never', async () => {
  const p = phone(build(1)); await p.keep(); p.net.mode = 'dead';
  const wait = p.get('audio/fx/win.mp3'); let came = false; void wait.then(() => { came = true; });
  await new Promise((r) => setImmediate(r)); expect(came).toBe(false);
  for (const fn of p.timers.splice(0)) fn();
  expect(await (await wait).text()).toBe('win1');
});

it('the build lists everything its page can reach, and none of the tools', () => {
  const dir = mkdtempSync(join(tmpdir(), 'offline-'));
  for (const d of ['assets', 'audio/fx', 'audio/sfx', 'hardware', 'clip']) mkdirSync(join(dir, d), { recursive: true });
  const put = (f: string, t = f) => writeFileSync(join(dir, f), t);
  put('index.html', '<link rel="stylesheet" href="./assets/style-a.css"><script type="module" src="./assets/main-a.js"></script>');
  put('assets/style-a.css', '.x{background:url(./moss-a.webp)}'); put('assets/main-a.js', 'import("./replay-a.js");new Worker("assets/bot-a.js")');
  put('assets/replay-a.js', 'const a="stone-a.webp"'); for (const f of ['moss-a.webp', 'stone-a.webp', 'bot-a.js', 'clip-a.js']) put(`assets/${f}`, '');
  put('audio/fx/win.mp3'); put('audio/sfx/old.mp3'); put('hardware/frame.webp'); put('clip/index.html');
  const list = offlineList(dir);
  expect(list.entry).toBe('assets/main-a.js');
  expect(Object.keys(list.files).sort()).toEqual(['assets/bot-a.js', 'assets/main-a.js', 'assets/moss-a.webp', 'assets/replay-a.js', 'assets/stone-a.webp', 'assets/style-a.css', 'audio/fx/win.mp3', 'hardware/frame.webp']);
  expect(list.files['assets/main-a.js']).toBe(0); expect(list.files['audio/fx/win.mp3']).toMatch(/^[0-9a-f]{10}$/);
  expect(Object.keys(list.files)[0]).toMatch(/\.(js|css)$/); // code first
});

describe('the page asks its worker', () => {
  const page = (nav: { onLine?: boolean; saveData?: boolean }) => {
    const posted: unknown[] = [], timers: { fn: () => void; ms: number }[] = [], on = new Map<string, () => void>();
    const controller = { postMessage: (m: unknown) => posted.push(m) };
    const navigator = { onLine: nav.onLine ?? true, connection: { saveData: nav.saveData }, serviceWorker: { controller, ready: Promise.resolve({ active: controller }) } };
    keepGameOffline({ navigator, setTimeout: (fn: () => void, ms: number) => timers.push({ fn, ms }), addEventListener: (t: string, fn: () => void) => on.set(t, fn) } as unknown as Window);
    return { posted, timers, on, navigator, flush: () => new Promise((r) => setImmediate(r)) };
  };
  it('a while after it opened, once', async () => {
    const p = page({}); expect(p.posted).toEqual([]); expect(p.timers[0]!.ms).toBeGreaterThanOrEqual(5000);
    p.timers[0]!.fn(); await p.flush(); expect(p.posted).toEqual([{ type: 'futa-keep' }]);
  });
  it('never for a player who saves data; offline it waits for the connection', async () => {
    const saver = page({ saveData: true }); saver.timers[0]!.fn(); await saver.flush(); expect(saver.posted).toEqual([]);
    const away = page({ onLine: false }); away.timers[0]!.fn(); await away.flush(); expect(away.posted).toEqual([]);
    away.navigator.onLine = true; away.on.get('online')!(); await away.flush(); expect(away.posted).toHaveLength(1);
  });
  it('and a browser without workers is left alone', () => {
    const setTimeout = vi.fn(); keepGameOffline({ navigator: {}, setTimeout } as unknown as Window); expect(setTimeout).not.toHaveBeenCalled();
  });
});

it('offline, a picture asked for with a stamp answers from the plain copy; one never saved still fails', async () => {
  const p = phone({ ...build(1), 'futasaku-icon-192.png': 'icon' });
  await p.get('futasaku-icon-192.png'); p.net.mode = 'off';
  expect(await (await p.get('futasaku-icon-192.png?v=8914a5dd8f')).text()).toBe('icon');
  await expect(p.get('assets/never-saved.js')).rejects.toThrow('offline');
});
