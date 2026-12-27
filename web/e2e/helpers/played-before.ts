import type { BrowserContext, Page } from 'playwright-core';

/**
 * A device that had played before modes opened gradually (web/src/menu/unlocks.ts): on /test it keeps
 * every mode. A suite about something else starts from here; the new player's own path is short-course.ts.
 */
export const playedBefore = (at: Page | BrowserContext, prefix = 'futa05-test:'): Promise<unknown> =>
  at.addInitScript((key) => { try { localStorage.setItem(key, 'all'); } catch { /* no storage: everything is open anyway */ } }, `${prefix}severgrow.unlocks.v1`);
