// THE INBOX — the HTTP routes. Thin: authenticate, then InboxService. Null for any path it does not own.
import { ApiError } from '../errors.js';
import type { LiveRouter } from '../live/router.js';
import { createMemoryLimiter } from '../memory-limit.js';
import type { PlayerRecord } from '../storage/types.js';
import type { InboxService } from './service.js';
import { inboxPending } from './types.js';

const bearer = (h: string | null): string | null => (h && /^bearer /i.test(h) ? h.slice(7).trim() : null);

export const createInboxRouter = (deps: {
  inbox: InboxService;
  authenticate: (token: string | null) => Promise<PlayerRecord>;
  now: () => number;
}): LiveRouter => {
  const limit = createMemoryLimiter({ max: 40, windowMs: 60_000, now: deps.now });
  return async (req, path) => {
    const route = `${req.method} ${path}`;
    if (route !== 'GET /v1/inbox' && route !== 'POST /v1/inbox/seen') return null;
    const player = await deps.authenticate(bearer(req.headers.get('authorization')));
    if (!limit.hit(player.id)) throw new ApiError('RATE_LIMITED', 'Please wait a moment.');
    try {
      if (req.method === 'GET') return { status: 200, body: { ok: true, ...await deps.inbox.view(player), serverNow: deps.now() } };
      const body = await req.json().catch(() => null) as { at?: unknown } | null;
      await deps.inbox.see(player, body?.at);
      return { status: 200, body: { ok: true, serverNow: deps.now() } };
    } catch (error) {
      if (inboxPending(error)) throw new ApiError('NOT_FOUND', 'Not available yet.');
      throw error;
    }
  };
};
