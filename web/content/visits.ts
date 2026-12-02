// CONTENT STUDIO — the one optional thing the admin page can add: visits per clip.
//
// The studio is open to everyone (owner, 2026-12-02: "make it everyone can access it, no admin
// needed"). Nothing here decides who may open the page, and nothing here runs when it opens. If the
// device already holds an admin sign-in, the Planner offers one button, "Fill in visits from the
// admin page", and only pressing it asks the server. Without a sign-in the button is not there and
// the visits are typed in by hand.
//
// This file lives beside the page, outside `web/src`, because the game's sources must never reach
// into the dashboard (admin/tests/format.test.ts). The studio is not the game; this is its seam.
import { AdminApi, apiBaseUrl, findToken } from '../../admin/src/api.js';

/** New players by link tag in the last 7 days, as the admin page's Today screen shows them. */
export type SourceCounts = { label: string; count: number }[];

/**
 * A way to read the week's visits, or null when this device has no admin sign-in (or the build has
 * no server address). Calling this asks the server nothing; calling what it returns does.
 */
export const adminVisits = (): (() => Promise<SourceCounts | null>) | null => {
  // The build's own server address only: an address in the link is never honoured here.
  const base = apiBaseUrl();
  const found = findToken();
  if (!base || !found) return null;
  return async (): Promise<SourceCounts | null> => {
    try {
      const today = await new AdminApi(base, found.token).get<{ sources?: { week?: SourceCounts } }>('/v1/admin/today');
      return today.ok ? today.data.sources?.week ?? [] : null;
    } catch {
      return null;
    }
  };
};
