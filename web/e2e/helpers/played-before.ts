import type { BrowserContext, Page } from 'playwright-core';

/** Where each address keeps its own storage (web/src/channel.ts). */
const PREFIXES = ['futa05:', 'futa05-test:', 'main2:'];

/**
 * A device that had played before modes opened gradually (web/src/menu/unlocks.ts): it keeps every mode.
 * A suite about something else starts from here; the new player's own path is short-course.ts.
 */
export const playedBefore = (at: Page | BrowserContext): Promise<unknown> =>
  at.addInitScript((keys) => { try { for (const key of keys) localStorage.setItem(key, 'all'); } catch { /* no storage: everything is open anyway */ } }, PREFIXES.map((p) => `${p}severgrow.unlocks.v1`));
