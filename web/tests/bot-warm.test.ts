// THE BOT IS READY BEFORE ITS FIRST TURN (performance pass, 2026-12-05). The bot thinks in a Web
// Worker that was only created on its first move, so that move also paid for downloading and starting
// the worker (52 KB). A match now warms it while the opening ritual plays: one worker, made once, and
// the first question reuses it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let made = 0;
let posted: unknown[] = [];
let last: FakeWorker | null = null;
class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { made++; last = this; }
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

describe('asking the worker for coach advice (logic/advice-memo.ts)', () => {
  it('goes to the same worker and resolves with its answer', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const bot = await import('../src/ui/botClient.js');
    bot.warmBot();
    const input = { view: {} as never, step: 1, enabled: true, taught: [], known: [] };
    const answer = bot.askAdvice(input, 0);
    expect(made).toBe(1);
    expect(posted).toEqual([{ id: 1, advice: { input, choice: 0 } }]);
    const advice = { suggested: 'Draw from the deck.' };
    last!.onmessage!({ data: { id: 1, advice } } as MessageEvent);
    await expect(answer).resolves.toEqual(advice);
  });

  it('a worker that fails answers undefined, so the page works it out', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const bot = await import('../src/ui/botClient.js');
    const answer = bot.askAdvice({ view: {} as never, step: 1, enabled: true, taught: [], known: [] }, 0);
    last!.onerror!();
    await expect(answer).resolves.toBeUndefined();
  });

  it('answers undefined where workers are missing, so the page works it out', async () => {
    vi.stubGlobal('Worker', undefined);
    const bot = await import('../src/ui/botClient.js');
    await expect(bot.askAdvice({ view: {} as never, step: 1, enabled: true, taught: [], known: [] }, 0)).resolves.toBeUndefined();
  });
});
