// CONTENT STUDIO — the owner lock.
//
// The same check the admin dashboard makes, with the dashboard's own code: find the owner's token
// on this device (his dashboard sign-in, or the game's identity) and ask the server who it is.
// Only a 200 from the admin session route opens the studio. Nothing of the studio is drawn, or
// even downloaded, before that answer.
//
// This file lives beside the page, outside `web/src`, because the game's sources must never reach
// into the dashboard (admin/tests/format.test.ts). The studio is not the game; this is its seam.
//
// A local preview (localhost) opens without the check: the page holds no secret, only a tool, and
// the command-line exporter drives it from a local server with no account.
import { AdminApi, apiBaseUrl, findToken } from '../../admin/src/api.js';

/** New players by link tag in the last 7 days, as the admin page's Today screen shows them. */
export type SourceCounts = { label: string; count: number }[];

export type Owner = { name: string; local: boolean; sources: (() => Promise<SourceCounts | null>) | null };
export type Refused = { refused: 'sign-in' | 'not-owner' | 'offline' | 'no-server'; detail: string };

export const isLocalPreview = (host = location.hostname): boolean => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

/** Where the dashboard lives on this site (the site root's /admin/, also from /test/content/). */
export const dashboardUrl = (): string => new URL('/admin/', location.origin).href;

export const ownerGate = async (): Promise<Owner | Refused> => {
  if (isLocalPreview()) return { name: 'Local preview', local: true, sources: null };
  // The build's own server address only. The dashboard's `?api=` override is deliberately not
  // honoured here: an address in the link must never be able to answer "yes, this is the owner".
  const base = apiBaseUrl();
  if (!base) return { refused: 'no-server', detail: 'This copy was built without a server address, so it cannot check who you are.' };
  const found = findToken();
  if (!found) return { refused: 'sign-in', detail: 'Sign in on the admin page on this device, then open this page again.' };
  const api = new AdminApi(base, found.token);
  const res = await api.session();
  if (res.ok) {
    const sources = async (): Promise<SourceCounts | null> => {
      const today = await api.get<{ sources?: { week?: SourceCounts } }>('/v1/admin/today');
      return today.ok ? today.data.sources?.week ?? [] : null;
    };
    return { name: res.data.admin.displayName ?? res.data.admin.tag, local: false, sources };
  }
  if (res.status === 401 || res.status === 403) return { refused: 'not-owner', detail: 'This page is for the owner. Sign in on the admin page with the owner account, then open this page again.' };
  return { refused: 'offline', detail: 'Could not reach the server to check who you are. Check the connection and reload.' };
};
