// THE INBOX ON /admin (owner, 2027-01-01: "make sure in /admin I can send messages to all or individual players").
// Called by the admin router AFTER it has authorised the caller (admin/router.ts: one router, one rule).
//   GET    /v1/admin/inbox        what was sent, and how many have read it
//   POST   /v1/admin/inbox        {to: 'everyone' | playerId, title, body, requestId}
//   POST   /v1/admin/inbox/:id/remove   takes one back (not DELETE: the page's server allows GET, POST and PATCH)
import { ApiError } from '../errors.js';
import { newId } from '../ids.js';
import type { AdminOutcome } from '../admin/router.js';
import { INBOX_BODY_MAX, INBOX_TITLE_MAX, inboxPending } from './types.js';
import type { InboxStore } from './types.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Plain text: control characters and runs of empty lines go, line breaks stay. */
const plain = (v: unknown, max: number): string => (typeof v === 'string' ? v : '')
  .replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max + 1);

export type InboxAdminContext = {
  store: InboxStore | null | undefined; actorId: string; now: number;
  /** The player behind an id, or null. */
  player: (id: string) => Promise<{ id: string; kind: string } | null>;
  audit: (action: string, targetId: string, detail: Record<string, unknown>) => Promise<void>;
};

export async function inboxAdmin(req: Request, path: string, c: InboxAdminContext): Promise<AdminOutcome | null> {
  const one = /^\/v1\/admin\/inbox\/([^/]+)\/remove$/.exec(path);
  if (path !== '/v1/admin/inbox' && !one) return null;
  if (!c.store) throw new ApiError('NOT_FOUND', 'The inbox is not available on this server.');
  try {
    if (one && req.method === 'POST') {
      const id = decodeURIComponent(one[1]!);
      if (!UUID.test(id)) throw new ApiError('INVALID_REQUEST', 'That is not a message id.');
      const gone = await c.store.remove(id.toLowerCase());
      if (!gone) throw new ApiError('NOT_FOUND', 'That message does not exist.');
      await c.audit('inbox.remove', gone.playerId ?? 'everyone', { messageId: gone.id, title: gone.title });
      return { status: 200, body: { ok: true, id: gone.id, serverNow: c.now } };
    }
    if (one) return null;
    if (req.method === 'GET') return { status: 200, body: { ok: true, messages: await c.store.sent(100), limits: { title: INBOX_TITLE_MAX, body: INBOX_BODY_MAX }, serverNow: c.now } };
    if (req.method !== 'POST') return null;
    const body = (await req.json().catch(() => null) ?? {}) as Record<string, unknown>;
    const title = plain(body.title, INBOX_TITLE_MAX).replace(/\n/g, ' '), words = plain(body.body, INBOX_BODY_MAX);
    if (!title) throw new ApiError('INVALID_REQUEST', 'Write a title.');
    if (title.length > INBOX_TITLE_MAX) throw new ApiError('INVALID_REQUEST', `The title can be ${INBOX_TITLE_MAX} characters at most.`);
    if (words.length > INBOX_BODY_MAX) throw new ApiError('INVALID_REQUEST', `The message can be ${INBOX_BODY_MAX} characters at most.`);
    const requestId = typeof body.requestId === 'string' ? body.requestId : '';
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(requestId)) throw new ApiError('INVALID_REQUEST', 'A request id is required.');
    let playerId: string | null = null;
    if (body.to !== 'everyone') {
      if (typeof body.to !== 'string' || !UUID.test(body.to)) throw new ApiError('INVALID_REQUEST', 'Choose a player, or everyone.');
      const found = await c.player(body.to.toLowerCase());
      if (!found) throw new ApiError('NOT_FOUND', 'That player does not exist.');
      if (found.kind !== 'account') throw new ApiError('INVALID_REQUEST', 'That player has no account, so there is no inbox to send to.');
      playerId = found.id;
    }
    const id = newId();
    const fresh = await c.store.add({ id, playerId, kind: 'note', title, body: words, dedupeKey: `admin:${requestId}`, sentBy: c.actorId, createdAt: c.now });
    if (fresh) await c.audit('inbox.send', playerId ?? 'everyone', { messageId: id, title, length: words.length });
    return { status: 200, body: { ok: true, replayed: !fresh, serverNow: c.now } };
  } catch (error) {
    if (inboxPending(error)) throw new ApiError('ADMIN_MIGRATION_PENDING', 'The inbox is not enabled yet: migration 0040 is missing on this database.');
    throw error;
  }
}
