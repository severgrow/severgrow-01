// THE BOARD'S PICTURES WAIT FOR THE MENU (2026-11-16 release pass).
//
// The 0.86 board (Forest & Ash, the painted ground, gold frames) asks for ~1 MB of pictures. They were
// requested the moment the board module loaded, i.e. while the menu was still assembling, in
// parallel with the menu's own files. Measured at a 9 Mbps / 85 ms phone link, 4x CPU: time to menu
// 3.4 s on the live build, 3.85 s on 0.86. The card faces already wait for the app's
// `severor-ready` (player/cards.ts, warmCardArtWhenReady); the board's pictures now start on that
// event too (not at the next idle moment: a board drawn at once then met pictures still on their
// way), and anything that needs them sooner (a game or replay being drawn) starts them at once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = () => void;
let requested: string[] = [];
let idle: Listener[] = [];
let timers: Listener[] = [];
let listeners: Record<string, Listener[]> = {};
let decodes: (() => void)[] = [];

class FakeImage {
  decoding = 'auto';
  addEventListener() { /* errors are not exercised here */ }
  set src(url: string) { requested.push(url); }
  decode() { return new Promise<void>((resolve) => decodes.push(resolve)); }
}

const fakeWindow = {
  addEventListener: (type: string, fn: Listener) => { (listeners[type] ??= []).push(fn); },
  requestIdleCallback: (fn: Listener) => { idle.push(fn); return idle.length; },
  setTimeout: (fn: Listener) => { timers.push(fn); return timers.length; },
};

const load = async () => {
  vi.resetModules();
  return import('../src/ui/defaultArtBoard.js');
};
const fire = (type: string) => { for (const fn of listeners[type] ?? []) fn(); };
const settledFlag = (p: Promise<unknown>) => { const s = { done: false }; void p.then(() => { s.done = true; }); return s; };
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  requested = []; idle = []; timers = []; listeners = {}; decodes = [];
  vi.stubGlobal('Image', FakeImage);
  vi.stubGlobal('window', fakeWindow);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('the board pictures are not on the menu\'s path', () => {
  it('loading the board module asks for no picture', async () => {
    await load();
    expect(requested).toEqual([]);
  });

  it('they start the moment the app reports ready (the menu\'s own files are in)', async () => {
    const mod = await load();
    expect(requested, 'nothing before ready').toEqual([]);
    fire('severor-ready');
    expect(requested).toContain(mod.BOARD_GROUND);
    expect(requested.length).toBeGreaterThan(10);
  });

  // THE FIRST STONE APPEARED WITHOUT ITS PICTURE (performance pass, 2026-12-05). The strength stones
  // are one 515 KB atlas that nothing asked for ahead of time: on a slow 4G link (9 Mbps / 85 ms) the
  // first stone of a game was on the board 0.58-0.62 s before its picture arrived. It is part of what
  // the first board draws, so it comes with the rest.
  it('the strength stones come with the board\'s other pictures', async () => {
    const mod = await load();
    const { SEED_STONE_ATLAS } = await import('../src/ui/seedstone.js');
    fire('severor-ready');
    expect(requested).toContain(SEED_STONE_ATLAS);
    expect(mod.BOARD_GROUND).toBeTruthy();
  });

  it('a safety timer starts them when the app never reports ready', async () => {
    await load();
    expect(timers.length).toBeGreaterThan(0);
    for (const fn of timers) fn();
    expect(requested.length).toBeGreaterThan(10);
  });

  it('a board being drawn starts them at once, and only once', async () => {
    const mod = await load();
    mod.preloadBoardArt();
    const first = requested.length;
    expect(first).toBeGreaterThan(10);
    mod.preloadBoardArt();
    fire('severor-ready');
    for (const fn of timers) fn();
    expect(requested.length, 'no second request for any picture').toBe(first);
    expect(new Set(requested).size).toBe(requested.length);
  });

  it('boardArtReady still means decoded: it waits for the pictures, not for the module', async () => {
    const mod = await load();
    const ready = settledFlag(mod.boardArtReady);
    await tick();
    expect(ready.done, 'nothing has been asked for yet').toBe(false);
    mod.preloadBoardArt();
    await tick();
    expect(ready.done, 'asked for, not decoded').toBe(false);
    for (const resolve of decodes) resolve();
    await tick(); await tick();
    expect(ready.done).toBe(true);
  });
});
