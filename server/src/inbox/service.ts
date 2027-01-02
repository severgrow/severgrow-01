// THE INBOX — what a player sees, and how the server tells them something.
import { ApiError } from '../errors.js';
import { newId } from '../ids.js';
import type { PlayerRecord } from '../storage/types.js';
import { INBOX_KEEP_MS, INBOX_MAX } from './types.js';
import type { InboxStore } from './types.js';
import { matchItem, tileItem, welcomeItem } from './words.js';
import type { InboxItem, InboxKind } from './words.js';

export type InboxView = { messages: (InboxItem & { unread: boolean })[]; unread: number; seenAt: number | null };

export class InboxService {
  constructor(private readonly store: InboxStore, private readonly now: () => number, private readonly log: (line: string) => void = () => undefined) {}

  async view(player: PlayerRecord): Promise<InboxView> {
    this.account(player);
    const now = this.now(), since = now - INBOX_KEEP_MS, joined = player.upgradedAt ?? player.createdAt;
    // One after the other: the transaction pooler hangs on parallel reads (admin/postgres.ts, `sequential`).
    const stored = await this.store.messages(player.id, since, INBOX_MAX);
    const tiles = await this.store.tiles(player.id, since, INBOX_MAX);
    const matches = await this.store.matches(player.id, since, INBOX_MAX);
    const seenAt = await this.store.seenAt(player.id);
    const items: InboxItem[] = [
      // (what was sent to everyone before this player came was not for them)
      ...stored.filter((m) => m.playerId !== null || m.createdAt >= joined)
        .map((m): InboxItem => ({ id: m.id, kind: m.kind, at: m.createdAt, title: m.title, body: m.body, open: null })),
      ...tiles.map((f) => tileItem(f, now)).filter((x) => x !== null),
      ...matches.map(matchItem).filter((x) => x !== null),
    ].filter((x) => x.at >= since).sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)).slice(0, INBOX_MAX - 1);
    items.push(welcomeItem(player.displayName, Math.min(joined, items.at(-1)?.at ?? joined)));
    const messages = items.map((x) => ({ ...x, unread: x.at > (seenAt ?? -1) }));
    return { messages, unread: messages.filter((x) => x.unread).length, seenAt };
  }

  /** Everything up to `at` has been looked at. Never the future: what comes next must still be new. */
  async see(player: PlayerRecord, at: unknown): Promise<void> {
    this.account(player);
    const now = this.now(), to = typeof at === 'number' && Number.isFinite(at) ? Math.floor(at) : now;
    await this.store.see(player.id, Math.max(0, Math.min(to, now)));
  }

  /** Tells one player something that happened. Once per key, and never a reason for what happened to fail. */
  async tell(playerId: string, key: string, kind: InboxKind, words: { title: string; body: string }): Promise<void> {
    try {
      await this.store.add({ id: newId(), playerId, kind, title: words.title, body: words.body, dedupeKey: key, sentBy: null, createdAt: this.now() });
    } catch (error) {
      this.log(`INBOX_TELL_FAILED ${kind} ${error instanceof Error ? error.message.slice(0, 120) : 'error'}`);
    }
  }

  private account(player: PlayerRecord): void {
    if (player.kind !== 'account') throw new ApiError('ACCOUNT_NEEDED', 'Sign in to have an inbox.');
  }
}
