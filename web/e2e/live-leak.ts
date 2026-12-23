// NOTHING EXPERIMENTAL ON LIVE, AND THE SKINS ON BOTH ADDRESSES.
//
// Live (futasaku.com/) and /test/ are the SAME build at two addresses, so a promote moves code, not a
// switch: the route is the only gate (web/src/test-route.ts). This proves it on the built product:
//   * the live address has no Experimental key, even with ?experimental (owner, 2026-11-23:
//     experimental modes stay on /test, and 2026-12-08: "NOT the experiments");
//   * OWNER CHANGED THE RULE (2026-12-08, the 0.9 release: "promote /test (including skins ...)"):
//     SKINS ARE LIVE. A signed-in player whose stored choice names two of the earned sets (Dune and
//     Void) gets the same skinned board on the live address as on /test/. Until that day this suite
//     pinned the opposite: no skinned tile on live.
// Fails CI if an experiment leaks or the skins go missing.
// Run: CHANNEL=futa04 npm run web:build && node --import tsx web/e2e/live-leak.ts
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { servePreview, closePreview } from './helpers/preview-port.js';
import { positionSave } from './position.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { allCoords, coordKey, newGame } from '../../src/engine/index.js';
import type { Player, State, Tile } from '../../src/engine/index.js';
import { CAMPAIGN_LEVELS } from '../../src/campaign/levels.js';

// Match sets are earned in the campaign (owner, 2026-12-03). Both addresses must paint both stored
// sets, so this account has cleared every level.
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
      // Dune: a set the campaign gives (level 30), so it paints from local storage alone (owner,
      // 2026-12-03: Sakura, Toxic and Cap are sold, so they need the account's answer).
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
  for (const query of ['', '?experimental', '?experimental=poker', '?pactseed=7']) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${served.url}${query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!(window as unknown as { __severgrow?: { ready?: () => boolean } }).__severgrow?.ready?.(), undefined, { timeout: 60_000 });
    await page.waitForTimeout(1200);
    check((await page.locator('#menu-experimental, #experimental [data-mode]').count()) === 0, `live${query ? ` ${query}` : ''}: no Experimental key or mode`);
    // PACT stays on /test/ until the owner says otherwise (PACT_LIVE in web/src/test-route.ts).
    check((await page.locator('#menu-pact, #pact-window, .pact-face').count()) === 0, `live${query ? ` ${query}` : ''}: no PACT key or plates`);
    await page.close();
  }

  const live = await openWithSkins('');
  check(live.skinned >= 30, 'live: a stored skin choice paints the skinned board (skins are live)', `${live.skinned} skinned of ${live.pictures} pictures`);
  check((await live.page.locator('#menu-experimental, #experimental [data-mode]').count()) === 0, 'live: still no Experimental key for a signed-in player in a match');
  check((await live.page.locator('#menu-pact, #pact-window, .pact-face').count()) === 0, 'live: no PACT key or plates for a player past lesson 10, in a match');
  await live.page.close();

  const test = await openWithSkins('test/');
  check(test.skinned >= 30, '/test/: the same storage paints the same skins', `${test.skinned} skinned`);
  check(Math.abs(test.skinned - live.skinned) <= 2, 'live and /test/ paint the same number of skinned tiles', `${live.skinned} and ${test.skinned}`);
  await test.page.close();

  console.log(`${checks} live-leak checks passed`);
} finally {
  await browser.close();
  await closePreview(served.server);
}
