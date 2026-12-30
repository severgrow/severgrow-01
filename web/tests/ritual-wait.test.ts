import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RITUAL_GRACE_MS, movementsEnd } from '../src/player/ritual-wait.js';

const sleep = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });
const movement = (endTime: number, finished: Promise<unknown>) =>
  ({ finished, effect: { getComputedTiming: () => ({ endTime }) } }) as unknown as Animation;
const over = (wait: Promise<void>) => { const seen = { yet: false }; void wait.then(() => { seen.yet = true; }); return seen; };

describe('the opening ritual never holds a match up', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('goes on when every movement has ended, one that was cut short included', async () => {
    const seen = over(movementsEnd([movement(300, sleep(300)), null, movement(200, sleep(200).then(() => { throw new Error('cut'); }))], sleep));
    await vi.advanceTimersByTimeAsync(299);
    expect(seen.yet).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen.yet).toBe(true);
  });

  it('goes on shortly after the longest movement should have ended, when the browser never says so', async () => {
    const seen = over(movementsEnd([movement(120, sleep(120)), movement(500, new Promise(() => undefined))], sleep));
    await vi.advanceTimersByTimeAsync(500 + RITUAL_GRACE_MS - 1);
    expect(seen.yet).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen.yet).toBe(true);
  });

  it('waits for nothing when nothing moves', async () => {
    const seen = over(movementsEnd([null], sleep));
    await vi.advanceTimersByTimeAsync(0);
    expect(seen.yet).toBe(true);
  });
});
