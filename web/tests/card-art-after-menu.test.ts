// THE HAND'S PICTURES WAIT FOR THE MENU, EVEN ONCE THE CARD STYLING IS MOUNTED (performance pass,
// 2026-12-06).
//
// The cold-start pass (docs/history/PERF-COLDSTART.md, change A1) moved the six card faces (~560 kB) to
// after `severor-ready`: the menu never shows them. But `mountCards()`, which boot runs while the menu
// is still being composed, started them again at once. MEASURED on a first visit (Slow 4G, 4x CPU):
// the faces downloaded from 3.8 s to 7.4 s, alongside the game parts the menu's reveal waits for, and
// the menu showed at ~8 s. Mounting the card styling must not ask for a picture; the app's ready
// signal does (and a match still awaits them before it deals: app/start-game.ts).
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it('mounting the card styling asks for no picture; the ready signal does', async () => {
  const requested: string[] = [];
  vi.stubGlobal('Image', class { decoding = ''; set src(url: string) { requested.push(url); } decode() { return Promise.resolve(); } });
  const listeners: Record<string, (() => void)[]> = {};
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: () => void) => { (listeners[type] ??= []).push(fn); },
    requestIdleCallback: (fn: () => void) => { fn(); return 1; },
    setTimeout: () => 0,
  });
  const body = { nodeType: 1, closest: () => null, hasAttributes: () => false, matches: () => false };
  vi.stubGlobal('document', {
    getElementById: () => null,
    documentElement: { classList: { add: () => undefined } },
    createElement: () => ({}),
    head: { append: () => undefined },
    body,
    createTreeWalker: () => ({ nextNode: () => null }),
  });
  vi.stubGlobal('Node', { ELEMENT_NODE: 1, TEXT_NODE: 3 });
  vi.stubGlobal('NodeFilter', { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_REJECT: 2, FILTER_ACCEPT: 1 });
  vi.stubGlobal('MutationObserver', class { observe() { /* nothing to watch here */ } });

  const cards = await import('../src/player/cards.js');
  expect(requested, 'loading the module asks for nothing').toEqual([]);
  cards.mountCards();
  expect(requested, 'mounting the styling asks for nothing').toEqual([]);
  for (const fn of listeners['severor-ready'] ?? []) fn();
  expect(requested).toEqual([...cards.CARD_ART_URLS]);
  // The faces' classes land in a task of their own (next test): let it run while this page exists.
  await cards.preloadCardArt();
});

it('no module of the app imports the card styling directly (it stays out of the first download)', async () => {
  // player/cards.ts carries the cards' stylesheet and four inlined suit inks (~39 kB compressed). A
  // static import from anything in the app's entry put it in every first visit's download before the
  // menu could start (the starter ritual did, for `preloadCardArt`: now ./card-art-load.ts). The app
  // reaches it with `import()` only; the clip studio is its own page and may import it.
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const root = new URL('../src/', import.meta.url).pathname;
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) { if (name !== 'clip') walk(path); continue; }
      if (!name.endsWith('.ts')) continue;
      const source = readFileSync(path, 'utf8');
      if (/^import (?!type\b)[^;]*from '(?:\.\/|\.\.\/player\/)cards\.js'/m.test(source)) offenders.push(path.slice(root.length));
    }
  };
  walk(root);
  expect(offenders).toEqual([]);
});

it("the faces' classes land in a task of their own, and a match waits until they have", async () => {
  // Once the faces loaded after the menu, the classes they switch on (a whole-page restyle) were added
  // in the decode's continuation, which WebKit can run inside a rendering step while resize observers
  // are delivered: the hand and the HUD resized where the browser could not report it, a page error
  // ("ResizeObserver loop completed with undelivered notifications", art-lab-ios, 2026-12-06).
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  try {
    const added: string[] = [];
    vi.stubGlobal('Image', class { decoding = ''; src = ''; decode() { return Promise.resolve(); } });
    vi.stubGlobal('window', { addEventListener: () => undefined, setTimeout: () => 0 });
    vi.stubGlobal('document', { documentElement: { classList: { add: (...names: string[]) => { added.push(...names); } } } });
    const { preloadCardArt } = await import('../src/player/card-art-load.js');
    let settled = false;
    void preloadCardArt().then(() => { settled = true; });
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(added, 'nothing is restyled in the decode continuation').toEqual([]);
    expect(settled, 'a match does not deal before the faces are on').toBe(false);
    vi.runAllTimers();
    for (let i = 0; i < 3; i++) await Promise.resolve();
    expect(added).toContain('futa04-card-art-ready');
    expect(settled).toBe(true);
  } finally { vi.useRealTimers(); }
});
