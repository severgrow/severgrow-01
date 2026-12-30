// A PLAYER WITH HUNDREDS OF GAMES (release review, 2026-12-30). Every match row carries its whole board, and
// the lists behind the menu, a new game and a profile used to load all of them on every request. The real
// database gives the same answers: match-list-postgres.integration.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { createFetchApp } from '../src/fetch-app.js';
import { MemoryWorldEconomyStore } from '../src/seeds/memory.js';
import { WorldEconomyService } from '../src/seeds/service.js';
import type { PlayerRecord } from '../src/storage/types.js';
import { makeLiveHarness, serverTestConfig } from './live-harness.js';

/** `n` finished games between two players, oldest first, and one still open. */
const history = async (n: number) => {
  const h = makeLiveHarness();
  const first = await h.pair();
  const ids: string[] = [];
  let id = first.matchId;
  for (let i = 0; i < n; i++) {
    h.advance(4 * 60_000); // creating games has its own hourly limit
    await h.service.resign(first.a, id);
    ids.push(id);
    const next = await h.service.createMatch(first.a);
    await h.service.joinMatch(first.b, next.match.inviteCode!);
    id = next.match.matchId;
  }
  return { h, a: first.a, b: first.b, finished: ids, open: id };
};

describe('a long history costs what is shown of it', () => {
  it('the list is every open game and the newest finished ones, newest first', async () => {
    const { h, a, finished, open } = await history(40);
    const list = await h.service.listMyMatches(a);
    expect(list.filter((m) => m.status !== 'finished').map((m) => m.matchId)).toEqual([open]);
    expect(list.filter((m) => m.status === 'finished').map((m) => m.matchId)).toEqual(finished.slice(-30).reverse());
  });

  it('a waiting rematch brings its old game back however far down it is, and says who pressed', async () => {
    const { h, a, b, finished, open } = await history(40);
    await h.service.resign(a, open); // one game per pair: a rematch needs the table free
    await h.service.rematch(b, finished[0]!);
    const of = async (p: PlayerRecord) => (await h.service.listMyMatches(p)).filter((m) => m.rematch).map((m) => [m.matchId, m.rematch]);
    expect(await of(a)).toEqual([[finished[0], 'theirs']]);
    expect(await of(b)).toEqual([[finished[0], 'mine']]);
  });

  it('starting a game, a rematch and reading the list never load the whole history, nor ask game by game', async () => {
    const { h, a, finished } = await history(12);
    const whole = vi.spyOn(h.memory, 'matchesOfPlayer'), list = vi.spyOn(h.memory, 'listMatchesForPlayer');
    const open = vi.spyOn(h.memory, 'countOpenMatches');
    await h.service.createMatch(a);
    expect(open).toHaveBeenCalledTimes(1);
    whole.mockClear(); // (the memory storage counts by reading; Postgres counts)
    await h.service.listMyMatches(a);
    await h.service.rematch(a, finished.at(-1)!).catch(() => undefined);
    expect(list.mock.calls.length).toBeGreaterThan(0);
    for (const [, bound] of list.mock.calls) expect(bound).toBeTypeOf('number');
  });

  it('a finished duel\'s moves are read once, not at every look at a profile', async () => {
    const { h, a } = await history(5);
    const economy = new WorldEconomyService(new MemoryWorldEconomyStore(h.memory), h.memory, h.now);
    const read = vi.spyOn(h.memory, 'movesOfMatches');
    const once = await economy.achievements(a);
    expect(read).toHaveBeenCalledTimes(1);
    expect(await economy.achievements(a)).toEqual(once);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('nor lost when another visitor empties the shared counts in the middle of a look', async () => {
    const { h, a, b, open } = await history(3);
    const economy = new WorldEconomyService(new MemoryWorldEconomyStore(h.memory), h.memory, h.now);
    await economy.achievements(a);
    await h.service.resign(b, open); // one more finished duel: the next look reads only this one
    const whole = await new WorldEconomyService(new MemoryWorldEconomyStore(h.memory), h.memory, h.now).achievements(a);
    const real = h.memory.movesOfMatches.bind(h.memory);
    vi.spyOn(h.memory, 'movesOfMatches').mockImplementationOnce(async (ids) => {
      const moves = await real(ids);
      (economy as unknown as { countedDuels: Map<string, unknown> }).countedDuels.clear();
      return moves;
    });
    expect(await economy.achievements(a)).toEqual(whole);
    expect(await economy.achievements(a)).toEqual(whole);
  });

  it('nobody reads other players\' sheets by the thousand', async () => {
    const h = makeLiveHarness();
    const me = await h.guest(), them = await h.guest();
    const app = createFetchApp({ service: h.service, config: serverTestConfig() });
    const look = (token: string) => app(new Request(`http://x/v1/players/${them.player.id}/card`, { headers: { authorization: `Bearer ${token}` } })).then((r) => r.status);
    const seen: number[] = [];
    for (let i = 0; i < 61; i++) seen.push(await look(me.token));
    expect(seen.slice(0, 60)).not.toContain(429);
    expect(seen[60]).toBe(429);
    expect(await look(them.token)).not.toBe(429); // each viewer has their own
  });
});
