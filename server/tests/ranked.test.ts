// RANKED on the server (owner, 2026-12-27: "Yes, on test"; docs/game/RANKED.md): the search, the live match it
// makes, and the rating written once when that match ends. Memory stores and a fake clock; the same
// behaviour on real Postgres is ranked-postgres.integration.test.ts.
import { describe, expect, it } from 'vitest';
import { MemoryRankedStore } from '../src/ranked/memory.js';
import { createRankedRouter } from '../src/ranked/router.js';
import { RANKED_PRESENT_MS, RankedService } from '../src/ranked/service.js';
import { RANKED, newcomer } from '../../src/ranked/rating.js';
import type { PlayerRecord } from '../src/storage/types.js';
import { liveTestConfig, makeLiveHarness, serverTestConfig, DAY } from './live-harness.js';

const setup = () => {
  const h = makeLiveHarness();
  const store = new MemoryRankedStore(h.memory, h.liveStore);
  const ranked = new RankedService({ store, storage: h.memory, live: h.live, server: serverTestConfig(), liveConfig: liveTestConfig(), now: h.now, notifier: h.notifier });
  const account = async (): Promise<PlayerRecord & { token: string }> => {
    const g = await h.guest();
    const p = { ...g.player, kind: 'account' as const };
    await h.memory.updatePlayer(p);
    return { ...p, token: g.token };
  };
  /** Two accounts paired into a live ranked match. */
  const paired = async (a?: PlayerRecord, b?: PlayerRecord) => {
    const x = a ?? await account();
    const y = b ?? await account();
    // Both pages beat until the search has opened wide enough for the two of them.
    for (let i = 0; i < 12; i++) {
      await ranked.search(x);
      const found = await ranked.search(y);
      if (found.state === 'matched') return { a: x, b: y, matchId: found.matchId };
      h.advance(3_000);
    }
    throw new Error('not paired');
  };
  return { h, store, ranked, account, paired };
};

describe('the search', () => {
  it('needs an account: a guest is told so and is never searched for', async () => {
    const { h, ranked, account } = setup();
    const { player } = await h.guest();
    await expect(ranked.search(player)).rejects.toMatchObject({ code: 'ACCOUNT_NEEDED', status: 403 });
    expect((await ranked.search(await account())).state).toBe('waiting');
  });

  it('waits when nobody is there, and says for how long', async () => {
    const { h, ranked, account } = setup();
    const a = await account();
    expect(await ranked.search(a)).toMatchObject({ state: 'waiting', waitedMs: 0 });
    h.advance(3_000);
    expect(await ranked.search(a)).toMatchObject({ state: 'waiting', waitedMs: 3_000 });
  });

  it('pairs two people into one live match with the Blitz clock, and tells both', async () => {
    const { h, ranked, paired } = setup();
    const { a, b, matchId } = await paired();
    const m = (await h.memory.matchById(matchId))!;
    expect(m).toMatchObject({ status: 'active', openQueue: false, liveManaged: true });
    expect(m.turnDeadlineAt).toBe(h.now() + liveTestConfig().turnMs + liveTestConfig().entryAllowanceMs);
    expect((await h.memory.participantsOf(matchId)).map((p) => p.playerId).sort()).toEqual([a.id, b.id].sort());
    expect((await h.live.myChallenges(a)).liveMatchId).toBe(matchId);
    expect((await h.live.myChallenges(b)).liveMatchId).toBe(matchId);
    // The one who was waiting hears of it at once, and their next beat says the same.
    expect(h.notifier.published.map((p) => p.topic)).toContain(`player:${a.id}`);
    expect(await ranked.search(a)).toEqual({ state: 'matched', matchId });
    expect(await ranked.search(b)).toEqual({ state: 'matched', matchId });
    expect(await h.memory.matchesOfPlayer(a.id)).toHaveLength(1);
  });

  it('never pairs with someone whose page has gone quiet', async () => {
    const { h, ranked, account } = setup();
    await ranked.search(await account());
    h.advance(RANKED_PRESENT_MS + 1);
    expect((await ranked.search(await account())).state).toBe('waiting');
  });

  it('a search that stopped beating starts its wait again', async () => {
    const { h, ranked, account } = setup();
    const a = await account();
    await ranked.search(a);
    h.advance(60_000);
    expect(await ranked.search(a)).toMatchObject({ state: 'waiting', waitedMs: 0 });
  });

  it('meets the nearest strength first, and a far one only after a wait', async () => {
    const { h, store, ranked, account } = setup();
    const [strong, me] = [await account(), await account()];
    store.seed(strong.id, { rating: 1500, games: 40, rank: 8 });
    await ranked.search(strong);
    expect((await ranked.search(me)).state).toBe('waiting');
    for (let i = 0; i < 9; i++) {
      h.advance(3_000);
      await ranked.search(strong);
      const mine = await ranked.search(me);
      if (mine.state === 'matched') {
        expect(i).toBeGreaterThanOrEqual(7);
        return;
      }
    }
    throw new Error('never met');
  });

  it('Stop leaves the search; if a game was just made, it says so instead', async () => {
    const { ranked, account } = setup();
    const [a, b, c] = [await account(), await account(), await account()];
    await ranked.search(a);
    expect(await ranked.stop(a)).toEqual({ stopped: true, matchId: null });
    expect((await ranked.search(b)).state).toBe('waiting');
    const found = await ranked.search(c);
    if (found.state !== 'matched') throw new Error('not paired');
    expect(await ranked.stop(b)).toEqual({ stopped: false, matchId: found.matchId });
  });

  it('a player already in a live game cannot search, and is not picked', async () => {
    const { h, ranked, account } = setup();
    const [a, b, c] = [await account(), await account(), await account()];
    const created = await h.service.createMatch(a);
    await h.service.joinMatch(b, created.match.inviteCode);
    await ranked.search(b);
    await h.goLive(a, b, created.match.matchId);
    await expect(ranked.search(a)).rejects.toMatchObject({ code: 'BUSY_LIVE' });
    expect((await ranked.search(c)).state).toBe('waiting');
  });

  it('one game per pair: two players who share an open game are not paired', async () => {
    const { h, ranked, account } = setup();
    const [a, b] = [await account(), await account()];
    const created = await h.service.createMatch(a);
    await h.service.joinMatch(b, created.match.inviteCode);
    await ranked.search(a);
    expect((await ranked.search(b)).state).toBe('waiting');
  });

  it('Find Opponent never lands in a ranked search, nor the other way round', async () => {
    const { h, ranked, account } = setup();
    const [a, b] = [await account(), await account()];
    await ranked.search(a);
    expect((await h.service.findOpponent(b)).paired).toBe(false);
    expect((await ranked.search(b)).state).toBe('matched');
  });
});

describe('the result', () => {
  it('leaving is a loss: both records move once, however often it is asked', async () => {
    const { h, store, ranked, paired } = setup();
    const { a, b, matchId } = await paired();
    await h.live.leave(a, matchId);
    const mine = await ranked.match(a, matchId);
    const theirs = await ranked.match(b, matchId);
    expect(mine).toMatchObject({ ranked: true, result: { rated: true, won: false, before: null, after: null, left: 4 } });
    expect(theirs).toMatchObject({ ranked: true, result: { rated: true, won: true, before: null, after: null, left: 4 } });
    await ranked.match(a, matchId);
    await ranked.me(a);
    expect((await store.player(a.id)).games).toBe(1);
    expect((await store.player(b.id)).rating).toBeGreaterThan(RANKED.start);
    expect((await store.player(a.id)).rating).toBeLessThan(RANKED.start);
  });

  it('the number behind the rank never leaves the server', async () => {
    const { h, ranked, paired } = setup();
    const { a, matchId } = await paired();
    await h.live.leave(a, matchId);
    expect(JSON.stringify([await ranked.me(a), await ranked.match(a, matchId)])).not.toMatch(/rating/i);
  });

  it('a game played to the end is rated by its winner', async () => {
    const { h, store, ranked, paired } = setup();
    const { a, b, matchId } = await paired();
    for (let i = 0; i < 400; i++) {
      if ((await h.memory.matchById(matchId))!.status === 'finished') break;
      await h.presence(a, 'in_live');
      await h.presence(b, 'in_live');
      await h.playTurn(await h.actorOf(matchId, a, b), matchId);
    }
    const m = (await h.memory.matchById(matchId))!;
    expect(m.status).toBe('finished');
    await ranked.match(a, matchId);
    const ra = await store.player(a.id);
    const rb = await store.player(b.id);
    expect([ra.games, rb.games]).toEqual([1, 1]);
    const parts = await h.memory.participantsOf(matchId);
    const seatA = parts.find((p) => p.playerId === a.id)!.seat;
    if (m.result!.winner === null) expect(ra.rating).toBe(rb.rating);
    else expect(ra.rating > rb.rating).toBe(m.result!.winner === seatA);
  });

  it('someone who never arrived is not beaten: a game timed out before they moved is not rated', async () => {
    const { h, store, ranked, paired } = setup();
    const { a, b, matchId } = await paired();
    const first = await h.actorOf(matchId, a, b);
    const here = first.id === a.id ? b : a;
    for (let i = 0; i < 60 && (await h.memory.matchById(matchId))!.status !== 'finished'; i++) {
      h.advance(10_000);
      await h.presence(here, 'in_live');
      await h.live.tickMatch(matchId);
      if ((await h.actorOf(matchId, a, b)).id === here.id) await h.playTurn(here, matchId);
    }
    expect((await h.memory.matchById(matchId))!.result).toMatchObject({ reason: 'timeout' });
    expect(await ranked.match(here, matchId)).toMatchObject({ ranked: true, result: { rated: false } });
    expect(await store.player(a.id)).toEqual(newcomer());
    expect(await store.player(b.id)).toEqual(newcomer());
  });

  it('only two rated games a day between the same two; a new day counts again', async () => {
    const { h, store, ranked, account, paired } = setup();
    const [a, b] = [await account(), await account()];
    for (let i = 0; i < 3; i++) {
      const { matchId } = await paired(a, b);
      await h.live.leave(b, matchId);
      expect(await ranked.match(a, matchId)).toMatchObject({ result: { rated: i < 2 } });
    }
    expect((await store.player(a.id)).games).toBe(2);
    h.advance(DAY);
    const { matchId } = await paired(a, b);
    await h.live.leave(b, matchId);
    expect(await ranked.match(a, matchId)).toMatchObject({ result: { rated: true } });
  });

  it('shows a rank after five games, and the way there', async () => {
    const { h, ranked, account, paired } = setup();
    const a = await account();
    expect(await ranked.me(a)).toEqual({ rank: null, games: 0, left: RANKED.placement, online: 0 });
    for (let i = 0; i < 5; i++) {
      const { b, matchId } = await paired(a, await account());
      await h.live.leave(b, matchId);
      await ranked.match(b, matchId); // the loser's page asks: that is enough for both
    }
    const me = await ranked.me(a);
    expect(me).toMatchObject({ games: 5, left: 0, online: 5 });
    expect(me.rank).toBe(4); // five straight wins from the start (rank 3's strength)
  });

  it('a result nobody asked about is counted before the next game', async () => {
    const { h, store, ranked, paired } = setup();
    const { a, b, matchId } = await paired();
    await h.live.leave(b, matchId);
    await ranked.search(a);
    expect((await store.player(a.id)).games).toBe(1);
  });

  it('an erased player gets no new record, and the winner still gets theirs', async () => {
    const { h, store, ranked, paired } = setup();
    const { a, b, matchId } = await paired();
    await h.live.leave(b, matchId);
    await h.memory.updatePlayer({ ...b, kind: 'guest', displayName: 'Deleted' });
    await ranked.match(a, matchId);
    expect((await store.player(a.id)).games).toBe(1);
    expect(store.has(b.id)).toBe(false);
  });

  it('an ordinary game is not ranked, and a stranger learns nothing', async () => {
    const { h, ranked, account, paired } = setup();
    const { a, matchId: ordinary } = await h.pair();
    expect(await ranked.match(a, ordinary)).toEqual({ ranked: false });
    const { matchId } = await paired();
    expect(await ranked.match(await account(), matchId)).toEqual({ ranked: false });
  });

  it('while the game is on, says who you play: their rank, no result', async () => {
    const { store, ranked, account, paired } = setup();
    const [a, b] = [await account(), await account()];
    store.seed(b.id, { rating: 1010, games: 30, rank: 3 });
    const { matchId } = await paired(a, b);
    expect(await ranked.match(a, matchId)).toEqual({ ranked: true, rank: null, theirRank: 3, result: null });
    expect(await ranked.match(b, matchId)).toEqual({ ranked: true, rank: 3, theirRank: null, result: null });
  });
});

describe('the routes', () => {
  const call = async (method: string, path: string, token: string | null, s = setup()) => {
    const router = createRankedRouter({ ranked: s.ranked, authenticate: (t) => s.h.service.authenticate(t), now: s.h.now });
    return router(new Request(`http://x${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {} }), path);
  };

  it('answers its own paths and leaves every other one alone', async () => {
    const s = setup();
    const a = await s.account();
    expect((await call('GET', '/v1/ranked/me', a.token, s))!.body).toMatchObject({ ok: true, rank: null, games: 0, left: 5 });
    expect((await call('POST', '/v1/ranked/search', a.token, s))!.body).toMatchObject({ ok: true, state: 'waiting' });
    expect((await call('POST', '/v1/ranked/stop', a.token, s))!.body).toMatchObject({ ok: true, stopped: true });
    expect(await call('GET', '/v1/players/me', a.token, s)).toBeNull();
    expect(await call('GET', '/v1/ranked/search', a.token, s)).toBeNull();
    await expect(call('GET', '/v1/ranked/me', null, s)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
