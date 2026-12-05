// THE BOT IS READY BEFORE ITS FIRST TURN (performance pass, 2026-12-05). The bot thinks in a Web
// Worker that was only created on its first move, so that move also paid for downloading and starting
// the worker (52 KB). A match now warms it while the opening ritual plays: one worker, made once, and
// the first question reuses it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let made = 0;
let posted: unknown[] = [];
class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { made++; }
  postMessage(data: unknown) { posted.push(data); }
  terminate() { /* not exercised */ }
}

beforeEach(() => { made = 0; posted = []; vi.resetModules(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('warming the bot', () => {
  it('makes the worker once, and the first move reuses it', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const bot = await import('../src/ui/botClient.js');
    bot.warmBot();
    bot.warmBot();
    expect(made).toBe(1);
    expect(posted).toEqual([]); // warming asks nothing
    void bot.askBot({} as never, 1 as never, 7);
    expect(made).toBe(1);
    expect(posted).toHaveLength(1);
  });

  it('is harmless where workers are missing', async () => {
    vi.stubGlobal('Worker', undefined);
    const bot = await import('../src/ui/botClient.js');
    expect(() => bot.warmBot()).not.toThrow();
  });
});
