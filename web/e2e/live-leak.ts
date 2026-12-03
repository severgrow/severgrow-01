// NOTHING /TEST-ONLY ON LIVE (owner, 2026-11-23: experimental modes and the skins stay on /test, "so
// this and skins don't get promoted at all - we're building only for the live version").
//
// Live (futasaku.com/) and /test/ are the SAME build at two addresses, so a promote moves code, not a
// switch: the route is the only gate (web/src/test-route.ts). This proves it on the built product:
//   * the live address has no Experimental key, even with ?experimental;
//   * a signed-in player whose stored choice names two of the newer skins (Sakura and Void, owner
//     2026-12-03) gets the product board on live: no picture of theirs, only Garden/Volcano ones;
//   * the same storage on /test/ DOES paint the skins, so the live check can see a leak if one ships.
// Fails CI if any of it leaks. Run: CHANNEL=futa04 npm run web:build && node --import tsx web/e2e/live-leak.ts
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { servePreview, closePreview } from './helpers/preview-port.js';
import { positionSave } from './position.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { allCoords, coordKey, newGame } from '../../src/engine/index.js';
import type { Player, State, Tile } from '../../src/engine/index.js';
import { CAMPAIGN_LEVELS } from '../../src/campaign/levels.js';

// Match sets are earned in the campaign on /test (owner, 2026-12-03). The /test control below must
// paint both stored sets, so this account has cleared every level; live ignores the progress.
const EVERY_CLEAR = CAMPAIGN_LEVELS.map((level) => level.id);

const served = await servePreview(0, { logLevel: 'silent' });
const browser = await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox'],
});
let checks = 0;
const check = (ok: unknown, name: string, note = '') => {
  assert(ok, `${name}${note ? ` (${note})` : ''}`);
  checks++;
  console.log(`PASS  ${name}${note ? `  (${note})` : ''}`);
};

/** A full board, so every family would paint many tiles if it leaked. */
const fullBoard = (): State => {
  const base = newGame(4242);
  const board: Record<string, Tile | null> = { ...base.board };
  for (const c of allCoords(3)) {
    const key = coordKey(c);
    if (board[key]?.root) continue;
    board[key] = { owner: (c.q < 0 ? 0 : 1) as Player, strength: 1 };
  }
  return { ...base, phase: 'ACT', actor: 0, turnPlayer: 0, board };
};

const openWithSkins = async (path: string): Promise<{ page: Page; skinned: number; pictures: number }> => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.addInitScript(([save, clears]) => {
    (window as unknown as { __name: unknown }).__name = (f: unknown) => f;
    for (const p of ['main2:', 'futa04:']) {
      localStorage.setItem(`${p}severgrow.save.v7`, save);
      localStorage.setItem(`${p}severgrow.settings.v1`, JSON.stringify({ coach: false, sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, reduceMotion: true, speed: 'skip' }));
      localStorage.setItem(`${p}severgrow.duel.identity.v1`, JSON.stringify({ token: 'e2e', playerId: '11111111-1111-4111-8111-111111111111', displayName: 'Cedar', kind: 'account' }));
      // Dune: a set the campaign gives (level 30), so the /test control paints it from local storage
      // alone (owner, 2026-12-03: Sakura, Toxic and Cap are sold, so they need the account's answer).
      localStorage.setItem(`${p}severgrow.board-skin.v1`, JSON.stringify({ mine: 'dune', theirs: 'void', mineGame: 'dune', theirsGame: 'void', background: 'slate' }));
      localStorage.setItem(`${p}severgrow.campaign.progress.v3`, JSON.stringify({ unlocked: 100, completed: clears, best: {} }));
    }
  }, [positionSave({ state: fullBoard() }), EVERY_CLEAR] as const);
  await page.goto(`${served.url}${path}`, { waitUntil: 'domcontentloaded' });
  await resumeSavedGame(page);
  await page.waitForFunction(() => document.querySelectorAll('#board .hex-cell').length >= 30, undefined, { timeout: 60_000 });
  await page.waitForTimeout(600);
  const counts = await page.evaluate(() => ({
    // A picture of one of the four newer sets (you wear Dune; the computer opponent its rival, Void), by its built file name (sakura-01-<hash>.webp, home-void-<hash>.webp).
    skinned: [...document.querySelectorAll('#board image.default-art-sprite')]
      .filter((n) => /(^|\/)(home-)?(cap|dune|sakura|void)(-0\d)?-[^/]*\.webp/.test(n.getAttribute('href') ?? n.getAttribute('xlink:href') ?? '')).length,
    pictures: document.querySelectorAll('#board .l-tiles image.default-art-sprite').length,
  }));
  return { page, ...counts };
};

try {
  for (const query of ['', '?experimental', '?experimental=poker']) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${served.url}${query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!(window as unknown as { __severgrow?: { ready?: () => boolean } }).__severgrow?.ready?.(), undefined, { timeout: 60_000 });
    await page.waitForTimeout(1200);
    check((await page.locator('#menu-experimental, #experimental [data-mode]').count()) === 0, `live${query ? ` ${query}` : ''}: no Experimental key or mode`);
    await page.close();
  }

  const live = await openWithSkins('');
  check(live.skinned === 0, 'live: a stored skin choice paints no skinned tile', `${live.skinned} skinned`);
  check(live.pictures >= 30, 'live: every tile is the product Garden/Volcano picture', `${live.pictures} pictures`);
  await live.page.close();

  const test = await openWithSkins('test/');
  check(test.skinned >= 30, '/test/: the same storage does paint the skins (the live check can see a leak)', `${test.skinned} skinned`);
  await test.page.close();

  console.log(`${checks} live-leak checks passed`);
} finally {
  await browser.close();
  await closePreview(served.server);
}
