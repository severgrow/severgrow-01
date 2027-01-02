// THE DUEL'S SEEDS LINE COMES FROM THE SERVER (owner report, 2026-10-24).
//
// The online result card showed nothing when a duel paid, so a real 15-Seed win was silent and only
// turned up later in the wallet — very plausibly what made the owner report "seeds pending or shit
// like that". The card cannot compute the number itself (a daily cap pays 0, and a resign or a
// timeout pays only the winner, and only after real play), so `settleOnline` now REPORTS each seat's award and the finished
// view carries it on that seat's own payload.
//
// These tests pin the things that make that report trustworthy. Every one of them plays or finishes a
// REAL match through the service — none of them edits a stored record to fake a game over, because
// the guard being tested (`state.phase === 'GAME_OVER'`) is exactly what a fake would skip.
import { describe, expect, it } from 'vitest';
import { GreedyBot } from '../../src/bots/GreedyBot.js';
import { viewFor } from '../../src/engine/index.js';
import { DEFAULT_SERVER_CONFIG } from '../src/config.js';
import type { ServerConfig } from '../src/config.js';
import { MatchService } from '../src/service.js';
import { MemoryStorage } from '../src/storage/memory.js';
import { MemoryWorldEconomyStore } from '../src/seeds/memory.js';
import { WorldEconomyService } from '../src/seeds/service.js';
import { LAUNCH_BONUS_MULTIPLIER, SEED_ECONOMY } from '../src/seeds/config.js';
import type { PlayerRecord } from '../src/storage/types.js';

const config = (): ServerConfig => ({
  ...DEFAULT_SERVER_CONFIG,
  turnTimeoutMs: 10_000,
  waitingExpireMs: 3_600_000,
  rateLimits: {
    ...DEFAULT_SERVER_CONFIG.rateLimits,
    guestPerIpPerHour: 10_000,
    joinPerPlayerPerHour: 10_000,
    joinPerIpPerHour: 10_000,
    createPerPlayerPerHour: 10_000,
    createPerIpPerHour: 10_000,
  },
});

const harness = () => {
  const storage = new MemoryStorage();
  const store = new MemoryWorldEconomyStore();
  const clock = { now: 1_000_000 };
  const economy = new WorldEconomyService(store, storage, () => clock.now);
  const service = new MatchService({ storage, config: config(), now: () => clock.now, economy });
  return { storage, store, economy, service, clock, wallet: (id: string) => store.wallet(id) };
};

const guest = async (service: MatchService, name: string) => {
  const created = await service.createGuest(name);
  return service.authenticate(created.token);
};

/** Two guests in one ACTIVE duel. */
const duel = async (h: ReturnType<typeof harness>, openQueue = false) => {
  const a = await guest(h.service, 'A');
  const b = await guest(h.service, 'B');
  const created = await h.service.createMatch(a);
  if (openQueue) {
    // `openQueue` is what picks the queue rate over the friend rate; it is a record flag, not a
    // different kind of match, so the duel plays identically.
    const record = await h.storage.matchById(created.match.matchId);
    await h.storage.createMatch({ ...record!, openQueue: true });
  }
  await h.service.joinMatch(b, created.match.inviteCode);
  return { a, b, matchId: created.match.matchId };
};

/** Plays the match out for real, both seats, until the engine says GAME_OVER. */
const playToEnd = async (h: ReturnType<typeof harness>, matchId: string, a: PlayerRecord, b: PlayerRecord) => {
  for (let i = 0; i < 500; i += 1) {
    const record = await h.storage.matchById(matchId);
    if (!record || record.status === 'finished') return record;
    const actor = record.state.actor;
    const action = GreedyBot.chooseAction(viewFor(record.state, actor));
    await h.service.submitAction(actor === 0 ? a : b, matchId, {
      expectedRevision: record.revision,
      requestId: `move-${i}`,
      action,
    });
  }
  throw new Error('the duel did not finish within 500 moves');
};

/** Plays real moves, both seats, until the engine's turn counter reaches `turnNumber`. Returns null
 *  when this deal's game ends sooner: every match gets a random deal, and a few end early. */
const playUntilTurn = async (h: ReturnType<typeof harness>, matchId: string, a: PlayerRecord, b: PlayerRecord, turnNumber: number) => {
  for (let i = 0; i < 500; i += 1) {
    const record = await h.storage.matchById(matchId);
    if (!record || record.status === 'finished') return null;
    if (record.state.turnNumber >= turnNumber) return record;
    const actor = record.state.actor;
    await h.service.submitAction(actor === 0 ? a : b, matchId, {
      expectedRevision: record.revision,
      requestId: `early-${i}`,
      action: GreedyBot.chooseAction(viewFor(record.state, actor)),
    });
  }
  throw new Error('the duel did not reach that turn within 500 moves');
};

/** A fresh ACTIVE duel whose real play has reached `turnNumber`. A deal whose game ends before that
 *  turn is set aside (it would test nothing) and another duel is dealt, up to 20 times. */
const duelAtTurn = async (h: ReturnType<typeof harness>, turnNumber: number) => {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const d = await duel(h);
    if (await playUntilTurn(h, d.matchId, d.a, d.b, turnNumber)) return d;
  }
  throw new Error('twenty deals in a row finished before the turn asked for');
};

/** A duel played out that somebody WON. A random deal may end level (both are then paid the draw, 6 and 6: full
 *  check of 2027-01-02): that deal is set aside and another is dealt, up to 20 times. */
const wonDuel = async () => {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const h = harness(), d = await duel(h), finished = await playToEnd(h, d.matchId, d.a, d.b);
    if (typeof finished?.result?.winner === 'number') return { h, ...d, finished };
  }
  throw new Error('twenty deals in a row ended level');
};

describe('a finished duel reports what each seat was paid', () => {
  it('the winner gets +15 and the loser +4, on their OWN payloads', async () => {
    const { h, a, b, matchId, finished } = await wonDuel();
    expect(finished?.status).toBe('finished');
    expect(finished?.state.phase).toBe('GAME_OVER');

    const winnerView = await h.service.viewPayload(a, matchId);
    const loserView = await h.service.viewPayload(b, matchId);
    // Both seats are told their own figure, and the figures are the economy's own numbers rather
    // than a second table written into the payload.
    const seen = [winnerView.seeds?.awarded, loserView.seeds?.awarded].sort((x, y) => (y ?? 0) - (x ?? 0));
    expect(seen).toEqual([
      SEED_ECONOMY.online.friend.win * LAUNCH_BONUS_MULTIPLIER,
      SEED_ECONOMY.online.friend.loss * LAUNCH_BONUS_MULTIPLIER,
    ]);
    expect(winnerView.seeds?.reason).toBeNull();
    expect(loserView.seeds?.reason).toBeNull();
  });

  it('the reported amount is the RECEIPT\'s own number, not a second table in the payload', async () => {
    const h = harness();
    const { a, b, matchId } = await duel(h);
    await playToEnd(h, matchId, a, b);
    // Capture the receipts the settle wrote, then read the view.
    const receipts = [...h.store.receipts.entries()]
      .filter(([key]) => key.includes(matchId))
      .map(([, receipt]) => receipt);
    expect(receipts.length).toBe(2);

    for (const player of [a, b]) {
      const view = await h.service.viewPayload(player, matchId);
      const own = receipts.find((r) => r.input.playerId === player.id)!;
      expect(view.seeds).toEqual({ awarded: own.awarded, reason: own.reason });
      // And the ledger agrees with both: two sources, one number.
      const ledger = h.store.ledger.filter((entry) => entry.playerId === player.id && entry.sourceKey === `duel:${matchId}`);
      expect(ledger.reduce((sum, entry) => sum + entry.delta, 0)).toBe(view.seeds!.awarded);
    }
  });

  it('viewing the finished match again neither pays twice nor changes the report', async () => {
    const h = harness();
    const { a, b, matchId } = await duel(h);
    await playToEnd(h, matchId, a, b);

    const first = await h.service.viewPayload(a, matchId);
    const afterFirst = (await h.wallet(a.id)).balance;
    const second = await h.service.viewPayload(a, matchId);
    const third = await h.service.viewPayload(a, matchId);

    expect(first.seeds).toEqual(second.seeds);
    expect(second.seeds).toEqual(third.seeds);
    expect((await h.wallet(a.id)).balance).toBe(afterFirst);
  });

  // OWNER RULE CHANGE (2026-12-01): "pay the winner when the opponent quits". Before this a
  // resignation or a timeout paid NOBODY, so a losing player could quit to take the winner's Seeds
  // away. Now the winner of a duel that was really played is paid the normal win; the player who
  // quit or ran out of time is paid nothing. The old test here pinned "a resignation reports
  // NOTHING" and was rewritten for the new rule.
  it('a resignation after real play pays the WINNER the normal win and the quitter nothing', async () => {
    const h = harness();
    const { a, b, matchId } = await duelAtTurn(h, SEED_ECONOMY.forfeitPaysFromTurn);
    await h.service.resign(b, matchId);

    const winnerView = await h.service.viewPayload(a, matchId);
    const quitterView = await h.service.viewPayload(b, matchId);
    expect(winnerView.result?.reason).toBe('resigned');
    expect(winnerView.seeds).toEqual({ awarded: SEED_ECONOMY.online.friend.win * LAUNCH_BONUS_MULTIPLIER, reason: null });
    expect(quitterView.seeds).toBeUndefined();
    expect((await h.wallet(a.id)).balance).toBe(SEED_ECONOMY.online.friend.win * LAUNCH_BONUS_MULTIPLIER);
    expect((await h.wallet(b.id)).balance).toBe(0);

    // Viewing it again pays nothing more.
    await h.service.viewPayload(a, matchId);
    expect((await h.wallet(a.id)).balance).toBe(SEED_ECONOMY.online.friend.win * LAUNCH_BONUS_MULTIPLIER);
  });

  it('a resignation BEFORE the duel was really played still pays nobody (no instant-quit farming)', async () => {
    const h = harness();
    const { a, b, matchId } = await duelAtTurn(h, SEED_ECONOMY.forfeitPaysFromTurn - 1);
    await h.service.resign(b, matchId);

    const winnerView = await h.service.viewPayload(a, matchId);
    expect(winnerView.status).toBe('finished');
    expect(winnerView.result?.reason).toBe('resigned');
    expect(winnerView.seeds).toBeUndefined();
    expect((await h.wallet(a.id)).balance).toBe(0);
    expect((await h.wallet(b.id)).balance).toBe(0);
  });

  it('running out of time after real play pays the WINNER and not the player who left', async () => {
    const h = harness();
    const { a, b, matchId } = await duelAtTurn(h, SEED_ECONOMY.forfeitPaysFromTurn);
    // Nobody moves again: the clock runs past every deadline and grace period.
    let view = await h.service.viewPayload(a, matchId);
    for (let i = 0; i < 10 && view.status !== 'finished'; i += 1) {
      h.clock.now += 30 * 24 * 3_600_000;
      view = await h.service.viewPayload(a, matchId);
    }
    expect(view.status).toBe('finished');
    expect(view.result?.reason).toBe('timeout');
    const record = await h.storage.matchById(matchId);
    const [winner, loser] = record!.result!.winner === 0 ? [a, b] : [b, a];
    const win = SEED_ECONOMY.online.friend.win * LAUNCH_BONUS_MULTIPLIER;
    expect((await h.service.viewPayload(winner, matchId)).seeds).toEqual({ awarded: win, reason: null });
    expect((await h.service.viewPayload(loser, matchId)).seeds).toBeUndefined();
    expect((await h.wallet(winner.id)).balance).toBe(win);
    expect((await h.wallet(loser.id)).balance).toBe(0);
  });

  it('an UNFINISHED match carries no award at all', async () => {
    const h = harness();
    const { a, matchId } = await duel(h);
    const view = await h.service.viewPayload(a, matchId);
    expect(view.status).toBe('active');
    expect(view.seeds).toBeUndefined();
  });
});
