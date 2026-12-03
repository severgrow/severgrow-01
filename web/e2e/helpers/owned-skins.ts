// The account's owned sets, answered in the page (GET /v1/world/skins/owned). Owner, 2026-12-03:
// Sakura, Toxic and Cap are sold and Dune, Ocean and Void earned, so a proof about the picker or the
// planet itself plays an account that owns them all (the locks are pinned in web/tests/skin-locks.test.ts).
import type { Page } from 'playwright-core';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': '*' };
export const EVERY_SET = ['forest', 'ash', 'water', 'toxic', 'cap', 'dune', 'sakura', 'void'] as const;

export const answerOwnedSkins = (page: Page, owned: readonly string[] = EVERY_SET): Promise<void> =>
  page.route('**/v1/world/skins/owned', (route) => route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ ok: true, owned, enforced: false }) }));
