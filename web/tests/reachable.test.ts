import { describe, expect, it, vi } from 'vitest';
import { canReach } from '../src/accounts/reachable.js';

const answers = (status: number) => vi.fn(async () => new Response('', { status })) as unknown as typeof fetch;

describe('a sign-in asks before it believes "offline"', () => {
  it('sends nothing extra when the browser says online', async () => {
    const ask = answers(200);
    expect(await canReach('/v1/health', true, ask)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });
  it('goes on when the server answers, whatever the browser says', async () => {
    expect(await canReach('/v1/health', false, answers(200))).toBe(true);
    expect(await canReach('/v1/health', false, answers(503))).toBe(true);
  });
  it('is offline when the request fails or there is no server to ask', async () => {
    expect(await canReach('/v1/health', false, vi.fn(async () => { throw new TypeError('no route'); }) as unknown as typeof fetch)).toBe(false);
    expect(await canReach(null, false, answers(200))).toBe(false);
  });
  it('does not wait for ever', async () => {
    const silent = ((_: string, init: RequestInit) => new Promise((_ok, no) => init.signal!.addEventListener('abort', () => no(new Error('aborted'))))) as unknown as typeof fetch;
    expect(await canReach('/v1/health', false, silent, 5)).toBe(false);
  });
});
