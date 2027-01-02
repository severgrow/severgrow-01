// THE INBOX — shapes and rules (docs/online/INBOX.md). Signed-in players only.
import type { InboxKind, MatchFact, TileFact } from './words.js';

const DAY = 86_400_000;
/** News older than this is gone from the inbox (and its stored rows are cleared as new ones are sent). */
export const INBOX_DAYS = 60;
export const INBOX_KEEP_MS = INBOX_DAYS * DAY;
/** At most this many messages are shown. */
export const INBOX_MAX = 40;
export const INBOX_TITLE_MAX = 80;
export const INBOX_BODY_MAX = 1000;

/** `playerId` null: to everyone with an account. */
export type InboxRow = { id: string; playerId: string | null; kind: InboxKind; title: string; body: string; dedupeKey: string; sentBy: string | null; createdAt: number };
/** One sent message on the admin page: `read` of `of` players have opened their inbox since. */
export type InboxSent = InboxRow & { playerName: string | null; read: number; of: number };

export interface InboxStore {
  /** False: this key was sent before, and nothing is sent twice. */
  add(row: InboxRow): Promise<boolean>;
  /** To this player, or to everyone, since a moment; newest first. */
  messages(playerId: string, since: number, limit: number): Promise<InboxRow[]>;
  seenAt(playerId: string): Promise<number | null>;
  /** Only ever moves forward. */
  see(playerId: string, at: number): Promise<void>;
  /** The challenges for tiles this player is part of, since a moment. */
  tiles(playerId: string, since: number, limit: number): Promise<TileFact[]>;
  /** Matches that ended since a moment and that this player has not opened since. */
  matches(playerId: string, since: number, limit: number): Promise<MatchFact[]>;
  /** Who wrote a problem report; null: nobody signed in, or a crash the page sent by itself. */
  reporter(reportId: string): Promise<string | null>;
  sent(limit: number): Promise<InboxSent[]>;
  /** Takes a message back. Null: there is none. */
  remove(id: string): Promise<InboxRow | null>;
}

/** Postgres "undefined table": the server arrived before migration 0040. */
export const inboxPending = (error: unknown): boolean => (error as { code?: unknown } | null)?.code === '42P01';
