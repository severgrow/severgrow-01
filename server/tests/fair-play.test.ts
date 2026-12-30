// FAIR PLAY AND HALF-DONE WRITES (release review, 2026-12-30). What only a database shows is in
// fair-play-postgres.integration.test.ts.
import { describe, expect, it } from 'vitest';
import { createFetchApp } from '../src/fetch-app.js';
import { MatchService } from '../src/service.js';
import { MemoryWorldEconomyStore } from '../src/seeds/memory.js';
import { WorldEconomyService } from '../src/seeds/service.js';
import type { Storage } from '../src/storage/types.js';
import { WORLD_CELLS, worldNeighbours } from '../src/world.js';
import { makeLiveHarness, serverTestConfig } from './live-harness.js';

const codeOf = async (p: Promise<unknown>): Promise<string> => p.then(() => 'OK', (e: { code?: string }) => String(e.code));

describe('a player can never speak with the server\'s own voice', () => {
  // The server marks the turns it plays for someone away. A player who could use that mark stopped their own
  // clock, took wins on time, and kept their losses out of Ranked.
  it('refuses the ids of the server\'s own turns, and anything that is not a plain id', async () => {
    const h = makeLiveHarness();
    const { a, b, matchId } = await h.pair();
    const me = await h.actorOf(matchId, a, b);
    const v = await h.service.viewPayload(me, matchId);
    const action = v.legalActions.find((x) => x.t === 'Draw')!;
    for (const requestId of ['live-auto-1', 'live-auto-1#0', '%', 'a%', 'x#0', 'a b', "a'b", 'ü', '']) {
      expect(await codeOf(h.service.submitAction(me, matchId, { expectedRevision: v.revision, requestId, action })), requestId).toBe('INVALID_REQUEST');
    }
    // What the page really sends (web/src/online/retries.ts), and the plain ids tools use.
    expect(await codeOf(h.service.submitAction(me, matchId, { expectedRevision: v.revision, requestId: 'req_m1x2_9ab', action }))).toBe('OK');
  });

  it('a guest cannot call themself an account: only signing in makes one', async () => {
    const h = makeLiveHarness();
    const g = await h.guest();
    const handler = createFetchApp({ service: h.service, config: serverTestConfig() });
    const res = await handler(new Request('http://x/v1/players/me/upgrade', {
      method: 'POST', headers: { authorization: `Bearer ${g.token}`, 'content-type': 'application/json' }, body: '{"displayName":"Free account"}',
    }));
    expect(res.status).toBe(404);
    expect((await h.memory.playerById(g.player.id))!.kind).toBe('guest');
  });
});

describe('the server stopping between two writes never leaves two players stuck', () => {
  const failingOnce = (inner: Storage, method: keyof Storage) => {
    let left = 1;
    return new Proxy(inner, {
      get(target, key) {
        const value = Reflect.get(target, key) as unknown;
        if (key === method && left > 0) return async () => { left -= 1; throw new Error('the server stopped here'); };
        return typeof value === 'function' ? (value as (...x: unknown[]) => unknown).bind(target) : value;
      },
    });
  };

  it('a friend\'s seat was taken but the match never started: joining again starts it', async () => {
    const h = makeLiveHarness();
    const a = await h.guest(), b = await h.guest();
    const service = new MatchService({ storage: failingOnce(h.memory, 'activateMatch'), config: serverTestConfig(), now: h.now });
    const made = await service.createMatch(a.player);
    expect(await codeOf(service.joinMatch(b.player, made.match.inviteCode!))).not.toBe('OK');
    expect((await service.joinMatch(b.player, made.match.inviteCode!)).match.status).toBe('active');
  });

  it('and so does the host who only waits: their screen asks for the match, and it starts', async () => {
    for (const ask of ['viewPayload', 'getMatch'] as const) {
      const h = makeLiveHarness();
      const a = await h.guest(), b = await h.guest();
      const service = new MatchService({ storage: failingOnce(h.memory, 'activateMatch'), config: serverTestConfig(), now: h.now });
      const made = await service.createMatch(a.player);
      expect((await service[ask](a.player, made.match.matchId)).status).toBe('waiting'); // alone: nothing to start
      expect(await codeOf(service.joinMatch(b.player, made.match.inviteCode!))).not.toBe('OK');
      expect((await service[ask](a.player, made.match.matchId)).status, ask).toBe('active');
    }
  });

  it('the same for a rematch, whoever presses again', async () => {
    const h = makeLiveHarness();
    const { a, b, matchId } = await h.pair();
    await h.service.resign(a, matchId);
    const service = new MatchService({ storage: failingOnce(h.memory, 'activateMatch'), config: serverTestConfig(), now: h.now });
    await service.rematch(a, matchId);
    expect(await codeOf(service.rematch(b, matchId))).not.toBe('OK');
    expect((await service.rematch(a, matchId)).match.status).toBe('active');
  });
});

describe('one answer makes one game', () => {
  it('accepting the same Planet challenge on two devices at once leaves one duel', async () => {
    const h = makeLiveHarness();
    const store = new MemoryWorldEconomyStore();
    const world = new WorldEconomyService(store, h.memory, h.now);
    const a = (await h.guest()).player, b = (await h.guest()).player;
    const target = WORLD_CELLS.find((c) => worldNeighbours(c.id).length > 0)!.id;
    for (const [cellId, ownerId] of [[target, b.id], [worldNeighbours(target)[0]!, a.id]] as const) {
      store.claims.set(cellId, { cellId, ownerId, ownerName: null, ownerLevel: null, claimedAt: 1 });
    }
    const sent = await world.sendChallenge(a, target, 'two-devices-1');
    if (!sent.ok) throw new Error(sent.code);
    const both = await Promise.all([world.respond(b, sent.challenge.id, true), world.respond(b, sent.challenge.id, true)]);
    expect(both[0].matchId).toBe(both[1].matchId);
    const open = (await h.memory.matchesOfPlayer(a.id)).filter((m) => m.status !== 'finished');
    expect(open.map((m) => m.id)).toEqual([both[0].matchId]);
  });

  it('accepting the same live rematch twice leaves one game', async () => {
    const h = makeLiveHarness();
    const { a, b, matchId } = await h.pair();
    await h.goLive(a, b, matchId);
    await h.service.resign(a, matchId);
    await h.online(a, b);
    const c = await h.live.challenge(a, matchId, 'rematch');
    await Promise.allSettled([h.live.accept(b, c.challenge.id), h.live.accept(b, c.challenge.id)]);
    expect((await h.memory.matchesOfPlayer(a.id)).filter((m) => m.status !== 'finished')).toHaveLength(1);
  });
});
