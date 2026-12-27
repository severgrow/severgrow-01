// RANKED — the HTTP routes. Thin: authenticate, then RankedService. Null for any path it does not own.
import type { LiveRouter } from '../live/router.js';
import type { PlayerRecord } from '../storage/types.js';
import type { RankedService } from './service.js';

const bearer = (h: string | null): string | null => (h && /^bearer /i.test(h) ? h.slice(7).trim() : null);
const MATCH = /^\/v1\/ranked\/matches\/([0-9a-fA-F-]{36})$/;

export const createRankedRouter = (deps: {
  ranked: RankedService;
  authenticate: (token: string | null) => Promise<PlayerRecord>;
  now: () => number;
}): LiveRouter => async (req, path) => {
  if (!path.startsWith('/v1/ranked/')) return null;
  const who = () => deps.authenticate(bearer(req.headers.get('authorization')));
  const ok = (body: object) => ({ status: 200, body: { ok: true, ...body, serverNow: deps.now() } });
  const route = `${req.method} ${path}`;
  if (route === 'POST /v1/ranked/search') return ok(await deps.ranked.search(await who()));
  if (route === 'POST /v1/ranked/stop') return ok(await deps.ranked.stop(await who()));
  if (route === 'GET /v1/ranked/me') return ok(await deps.ranked.me(await who()));
  const match = req.method === 'GET' ? MATCH.exec(path) : null;
  return match ? ok(await deps.ranked.match(await who(), match[1]!)) : null;
};
