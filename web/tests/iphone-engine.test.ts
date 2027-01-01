// A browser suite is played a second time for one reason only: the Linux build of the iPhone engine died.
import { describe, expect, it } from 'vitest';
import { gameAgain, playAgain } from '../e2e/helpers/iphone-engine.js';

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
