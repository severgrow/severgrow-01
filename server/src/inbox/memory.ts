// THE INBOX — in-memory adapter (dev server and tests).
import { ERASED_PLAYER_NAME } from '../accounts/erase-name.js';
import type { MemoryFeedbackStore } from '../feedback/feedback.js';
import type { MemoryWorldEconomyStore } from '../seeds/memory.js';
import type { MemoryStorage } from '../storage/memory.js';
import type { InboxRow, InboxSent, InboxStore } from './types.js';
import type { MatchFact, TileFact } from './words.js';

export class MemoryInboxStore implements InboxStore {
  readonly rows: InboxRow[] = [];
  private readonly reads = new Map<string, number>();
  constructor(private readonly deps: { storage: MemoryStorage; economy?: MemoryWorldEconomyStore | null; feedback?: MemoryFeedbackStore | null }) {}

  private async name(id: string | undefined): Promise<string | null> {
    const name = id ? (await this.deps.storage.playerById(id))?.displayName ?? null : null;
    return name === ERASED_PLAYER_NAME ? null : name;
  }
  async add(row: InboxRow): Promise<boolean> {
    if (this.rows.some((r) => r.dedupeKey === row.dedupeKey)) return false;
    this.rows.push({ ...row });
    return true;
  }
  async messages(playerId: string, since: number, limit: number): Promise<InboxRow[]> {
    return this.rows.filter((r) => (r.playerId === null || r.playerId === playerId) && r.createdAt >= since)
      .sort((a, b) => b.createdAt - a.createdAt).slice(0, limit).map((r) => ({ ...r }));
  }
  async seenAt(playerId: string): Promise<number | null> { return this.reads.get(playerId) ?? null; }
  async see(playerId: string, at: number): Promise<void> { this.reads.set(playerId, Math.max(this.reads.get(playerId) ?? 0, at)); }
  async tiles(playerId: string, since: number, limit: number): Promise<TileFact[]> {
    const out: TileFact[] = [];
    for (const c of (await this.deps.economy?.challengesInvolving(playerId, since) ?? []).slice(0, limit)) {
      const mine = c.defenderId === playerId ? 'defender' : 'challenger';
      out.push({ id: c.id, status: c.status, mine, other: await this.name(mine === 'defender' ? c.challengerId : c.defenderId),
        won: c.winnerId === null ? null : c.winnerId === playerId, staked: c.stakeCellId !== null, matchId: c.matchId,
        createdAt: c.createdAt, expiresAt: c.expiresAt, respondedAt: c.respondedAt, resolvedAt: c.resolvedAt });
    }
    return out;
  }
  async matches(playerId: string, since: number, limit: number): Promise<MatchFact[]> {
    const out: MatchFact[] = [];
    for (const m of await this.deps.storage.matchesOfPlayer(playerId)) {
      if (m.status !== 'finished' || !m.result || m.liveManaged || m.kind === 'territory' || !m.finishedAt || m.finishedAt < since) continue;
      const seats = await this.deps.storage.participantsOf(m.id), me = seats.find((p) => p.playerId === playerId);
      if (!me || me.lastSeenAt >= m.finishedAt) continue;
      out.push({ id: m.id, other: await this.name(seats.find((p) => p.playerId !== playerId)?.playerId), won: m.result.winner === null ? null : m.result.winner === me.seat, reason: m.result.reason, at: m.finishedAt });
    }
    return out.sort((a, b) => b.at - a.at).slice(0, limit);
  }
  async reporter(reportId: string): Promise<string | null> {
    const r = this.deps.feedback?.rows.find((x) => x.id === reportId);
    return r?.kind === 'report' ? r.playerId : null;
  }
  async sent(limit: number): Promise<InboxSent[]> {
    const accounts = this.deps.storage.allPlayers().filter((p) => p.kind === 'account');
    const out: InboxSent[] = [];
    for (const r of [...this.rows].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit)) {
      const to = r.playerId === null ? accounts.filter((p) => (p.upgradedAt ?? p.createdAt) <= r.createdAt).map((p) => p.id) : [r.playerId];
      out.push({ ...r, playerName: r.playerId === null ? null : await this.name(r.playerId), read: to.filter((id) => (this.reads.get(id) ?? -1) >= r.createdAt).length, of: to.length });
    }
    return out;
  }
  async remove(id: string): Promise<InboxRow | null> {
    const at = this.rows.findIndex((r) => r.id === id);
    return at < 0 ? null : this.rows.splice(at, 1)[0]!;
  }
}
