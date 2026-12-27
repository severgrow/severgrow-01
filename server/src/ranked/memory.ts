// RANKED — in-memory adapter (dev server and tests). Every step runs alone, like the Postgres lock.
import { newcomer } from '../../../src/ranked/rating.js';
import type { Rated } from '../../../src/ranked/rating.js';
import { startLive } from '../live/rules.js';
import type { LiveStore } from '../live/types.js';
import type { Storage } from '../storage/types.js';
import { changesFor, choose, counts, dayOf, playedByServer } from './types.js';
import type { RankedResult, RankedStore, SearchInput, SearchStep } from './types.js';

type Search = { since: number; seenAt: number; matchId: string | null };
type Stored = RankedResult & { pair: string; day: string };

export class MemoryRankedStore implements RankedStore {
  private readonly players = new Map<string, Rated>();
  private readonly searches = new Map<string, Search>();
  private readonly ranked = new Set<string>();
  private readonly results = new Map<string, Stored>();
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly base: Storage, private readonly live: LiveStore) {}

  /** Tests: a player who already has a record. */
  seed(playerId: string, rated: Rated): void { this.players.set(playerId, rated); }
  has(playerId: string): boolean { return this.players.has(playerId); }

  private alone<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(fn, fn);
    this.chain = next.catch(() => undefined);
    return next;
  }

  search(input: SearchInput): Promise<SearchStep> {
    return this.alone(async () => {
      const { playerId: me, now } = input;
      const open = async (id: string) => (await this.base.matchesOfPlayer(id)).filter((m) => m.status !== 'finished');
      const mine = this.searches.get(me);
      if (mine?.matchId) {
        const made = await this.base.matchById(mine.matchId);
        if (made?.status === 'active') {
          const other = (await this.base.participantsOf(made.id)).find((p) => p.playerId !== me);
          return { kind: 'matched', matchId: made.id, opponentId: other?.playerId ?? '', fresh: false };
        }
      }
      if ((await this.live.player(me)).liveMatchId) { this.searches.delete(me); return { kind: 'refused', code: 'BUSY_LIVE' }; }
      const myOpen = await open(me);
      if (myOpen.length >= input.maxOpenMatches) { this.searches.delete(me); return { kind: 'refused', code: 'TOO_MANY_MATCHES' }; }
      const since = mine && !mine.matchId && mine.seenAt >= input.presentSince ? mine.since : now;
      this.searches.set(me, { since, seenAt: now, matchId: null });

      const met = new Set<string>();
      for (const m of myOpen) for (const p of await this.base.participantsOf(m.id)) met.add(p.playerId);
      const others: { id: string; since: number; rating: number }[] = [];
      for (const [id, s] of this.searches) {
        if (id === me || s.matchId || s.seenAt < input.presentSince || met.has(id)) continue;
        if ((await this.live.player(id)).liveMatchId) continue;
        others.push({ id, since: s.since, rating: this.rated(id).rating });
      }
      const opponentId = choose(now, { id: me, since, rating: this.rated(me).rating }, others);
      if (!opponentId) return { kind: 'waiting', since };

      const m = input.match;
      const made = await this.base.createMatch(m);
      if (!made.ok) return { kind: 'waiting', since };
      for (const [seat, id] of [[0, opponentId], [1, me]] as const) {
        await this.base.addParticipant({ matchId: m.id, playerId: id, seat, joinedAt: now, lastSeenAt: now });
      }
      this.ranked.add(m.id);
      await this.live.transact(async (tx) => {
        const locked = (await tx.match(m.id))!;
        await tx.saveLive(startLive(locked.live, now, input.liveLimitMs, m.graceExtensionMs));
        await tx.saveClock(m.id, { turnTimeoutMs: m.turnTimeoutMs, turnDeadlineAt: m.turnDeadlineAt });
        for (const p of await tx.players([me, opponentId])) await tx.savePlayer({ ...p, liveMatchId: m.id, presence: 'in_live', presenceAt: now, presenceMatchId: m.id });
      });
      for (const id of [me, opponentId]) this.searches.set(id, { since, seenAt: now, matchId: m.id });
      return { kind: 'matched', matchId: m.id, opponentId, fresh: true };
    });
  }

  stop(playerId: string): Promise<{ stopped: boolean; matchId: string | null }> {
    return this.alone(async () => {
      const s = this.searches.get(playerId);
      if (s?.matchId && (await this.base.matchById(s.matchId))?.status === 'active') return { stopped: false, matchId: s.matchId };
      return { stopped: this.searches.delete(playerId), matchId: null };
    });
  }

  private rated(id: string): Rated { return this.players.get(id) ?? newcomer(); }
  async player(playerId: string): Promise<Rated> { return this.rated(playerId); }
  async finished(playerId: string): Promise<number> { return (await this.base.matchesOfPlayer(playerId)).filter((m) => m.status === 'finished').length; }
  async isRanked(matchId: string): Promise<boolean> { return this.ranked.has(matchId); }

  settle(matchId: string, now: number): Promise<RankedResult | null> {
    return this.alone(async () => {
      const had = this.results.get(matchId);
      if (had) return had;
      const m = this.ranked.has(matchId) ? await this.base.matchById(matchId) : null;
      if (!m || m.status !== 'finished' || !m.result) return null;
      const seats = [...await this.base.participantsOf(matchId)].sort((a, b) => a.seat - b.seat);
      if (seats.length !== 2) return null;
      const ids = [seats[0]!.playerId, seats[1]!.playerId] as const;
      const day = dayOf(m.finishedAt ?? now);
      const pair = [...ids].sort().join(':');
      const winner = m.result.winner;
      const loser = winner === null ? null : ids[winner === 0 ? 1 : 0];
      const loserPlayed = (await this.base.movesOf(matchId, 0)).some((x) => x.playerId === loser && !playedByServer(x.requestId));
      const ratedToday = [...this.results.values()].filter((r) => r.rated && r.pair === pair && r.day === day).length;
      const rated = counts(m.result, loserPlayed, ratedToday);
      const changes = changesFor(winner, [this.rated(ids[0]), this.rated(ids[1])], rated);
      const kept: [RankedResult['changes'][0], RankedResult['changes'][1]] = [null, null];
      for (const seat of [0, 1] as const) {
        if ((await this.base.playerById(ids[seat]))?.kind !== 'account') continue;
        kept[seat] = changes[seat];
        if (rated) this.players.set(ids[seat], changes[seat].after);
      }
      const result: Stored = { matchId, winner, rated, changes: kept, pair, day };
      this.results.set(matchId, result);
      return result;
    });
  }

  async unsettled(playerId: string): Promise<string[]> {
    return (await this.base.matchesOfPlayer(playerId))
      .filter((m) => this.ranked.has(m.id) && m.status === 'finished' && !this.results.has(m.id))
      .sort((a, b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0)).map((m) => m.id);
  }
}
