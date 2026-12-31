// A browser suite is played a second time for one reason only: the Linux build of the iPhone engine died.
import { describe, expect, it } from 'vitest';
import { playAgain } from '../e2e/helpers/iphone-engine.js';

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
