// A browser suite is played a second time for one reason only: the Linux build of the iPhone engine died.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gameAgain, lastWord, launchIphoneEngine, plainCanvases, playAgain } from '../e2e/helpers/iphone-engine.js';

describe('playing an iPhone-engine suite again', () => {
  it('once, on Linux, when the engine\'s own process died', () => {
    expect(playAgain(1, 'page.evaluate: Target crashed', 'linux', 1)).toBe(true);
    expect(playAgain(1, 'page.waitForFunction: Page crashed', 'linux', 1)).toBe(true);
    expect(playAgain(1, "NOTE 63.2 s the engine's page process died", 'linux', 1)).toBe(true);
    expect(playAgain(1, 'page.goto: WebKit encountered an internal error', 'linux', 1)).toBe(true);
  });
  it('never for a failed check, a page error, a silence, a second death, or on a Mac', () => {
    expect(playAgain(1, 'AssertionError: the final board', 'linux', 1)).toBe(false);
    expect(playAgain(1, 'the page no longer answers', 'linux', 1)).toBe(false);
    expect(playAgain(1, 'page.waitForFunction: Target page, context or browser has been closed', 'linux', 1)).toBe(false);
    expect(playAgain(1, 'Target crashed', 'linux', 2)).toBe(false);
    expect(playAgain(1, 'Target crashed', 'darwin', 1)).toBe(false);
    expect(playAgain(0, 'Target crashed', 'linux', 1)).toBe(false);
  });
});

describe('one game of a suite that plays many wins', () => {
  const dies = (times: number, word = 'the result card did not come: Error: page.evaluate: Target crashed') => { let n = 0; return { game: async () => { if (n++ < times) throw new Error(word); }, plays: () => n }; };
  it('is played again once when the engine died, on Linux only, and never for anything else', async () => {
    const one = dies(1), two = dies(2), mac = dies(1), wrong = dies(1, 'the words, once each');
    await gameAgain('g', one.game, 'linux');
    expect(one.plays()).toBe(2);
    await expect(gameAgain('g', two.game, 'linux')).rejects.toThrow('Target crashed');
    expect(two.plays()).toBe(2);
    await expect(gameAgain('g', mac.game, 'darwin')).rejects.toThrow('Target crashed');
    await expect(gameAgain('g', wrong.game, 'linux')).rejects.toThrow('the words, once each');
    expect([mac.plays(), wrong.plays()]).toEqual([1, 1]);
  });
});

describe('a page that is gone', () => {
  const gone = (connected: boolean) => ({ evaluate: async () => { throw new Error('Target page, context or browser has been closed'); }, context: () => ({ browser: () => ({ isConnected: () => connected }) }) }) as never;
  it('was taken by the engine when the browser still runs, and by the suite when it does not', async () => {
    expect(playAgain(1, await lastWord(gone(true)), 'linux', 1)).toBe(true);
    expect(playAgain(1, await lastWord(gone(false)), 'linux', 1)).toBe(false);
  });
});

describe('canvases in plain memory, for the Linux build of the engine only', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('a 2D canvas asks for it and keeps its other wishes; the globe\'s WebGL is left alone', () => {
    const asked: unknown[][] = [];
    class Canvas { getContext(...a: unknown[]) { asked.push(a); return 'ctx'; } }
    vi.stubGlobal('window', { HTMLCanvasElement: Canvas, OffscreenCanvas: undefined });
    plainCanvases();
    const c = new Canvas();
    expect(c.getContext('2d', { alpha: false })).toBe('ctx');
    c.getContext('webgl', { antialias: true });
    expect(asked).toEqual([['2d', { alpha: false, willReadFrequently: true }], ['webgl', { antialias: true }]]);
  });
  it('every page of the browser gets it on Linux, none on a Mac', async () => {
    for (const [platform, times] of [['linux', 2], ['darwin', 0]] as const) {
      const addInitScript = vi.fn(async () => undefined), page = { on: () => undefined };
      const context = { addInitScript, newPage: async () => page, close: async () => undefined };
      const browser = await launchIphoneEngine(platform, async () => ({ newContext: async () => context, newPage: async () => page }) as never);
      await browser.newContext(); await browser.newPage();
      expect(addInitScript, platform).toHaveBeenCalledTimes(times);
    }
  });
});
