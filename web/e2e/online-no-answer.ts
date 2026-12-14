// NO ONLINE KEY IS EVER SILENT, AND NONE SPEAKS IN STATUS CODES (2026-12-14).
//
// A brand-new player with the game server failing (every request answered 503; the fixture's
// offline API) presses each way into an online game. Each press must leave a plain sentence ON THE
// SCREEN THE PLAYER IS LOOKING AT, and never a status code or an error's own text.
//
// Found by doing exactly this: "Join with a code" (and a friend's invite link, which lands a new
// player on the same screen) showed nothing at all. The game makes sure of an identity before any
// online action and said its failure on the hub's line, which is not on screen there.
//
// Needs a futa05 build (CI's futa05-sphere):
//   node --import tsx web/e2e/online-no-answer.ts
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { productFixture } from './helpers/product-fixture.js';
import { openMenuEntry } from './helpers/menu-nav.js';

const fixture = await productFixture({ offlineApiPort: 65530 });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });

/** The words on show in the notice line of the screen that is open, once they have settled. */
const spoken = async (page: Page, screen: string, line: string): Promise<string> => {
  await page.waitForSelector(`${screen}:not([hidden])`, { timeout: 15_000 });
  await page.waitForFunction((id) => {
    const el = document.getElementById(id);
    const text = (el?.textContent ?? '').trim();
    // "Connecting" with its dots is the wait, not the answer.
    return !!el && el.checkVisibility() && text.length > 0 && !/^Connecting/.test(text);
  }, line, { timeout: 30_000 }).catch(() => undefined);
  return page.evaluate((id) => { const el = document.getElementById(id); return el && el.checkVisibility() ? (el.textContent ?? '').trim() : ''; }, line);
};
const plain = (words: string, where: string): void => {
  assert(words.length > 0, `${where}: the key was silent (nothing on the screen says what happened)`);
  assert(!/\b[1-5]\d\d\b|status|Request failed|HTTP|fetch|undefined|null|\[object/i.test(words), `${where}: a player was shown "${words}"`);
  assert(/[.!]$/.test(words), `${where}: "${words}" is not a sentence`);
};

const fresh = async (hash = '') => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(`${fixture.origin}/${hash}`);
  await page.waitForFunction(() => !!(window as unknown as { __severgrow?: { ready?: () => boolean } }).__severgrow?.ready?.(), undefined, { timeout: 60_000 });
  return { context, page };
};
const hub = async (page: Page) => {
  await openMenuEntry(page, 'menu-online', { timeout: 40_000 });
  await page.waitForSelector('#online-hub:not([hidden])', { timeout: 25_000 });
};

try {
  // ---- opening Play online
  {
    const { context, page } = await fresh();
    await hub(page);
    const words = await spoken(page, '#online-hub', 'online-hub-notice');
    plain(words, 'Play online');
    console.log(`PASS  Play online says: "${words}"`);
    // ---- the two keys on the hub
    for (const [name, key] of [['Create a duel', '#online-create'], ['Find opponent', '#online-find']] as const) {
      if (!(await page.locator(key).isVisible())) { console.log(`SKIP  ${name}: the key is not on this build's hub`); continue; }
      await page.locator(key).click();
      await page.waitForTimeout(1500);
      const said = await spoken(page, '#online-hub', 'online-hub-notice');
      plain(said, name);
      console.log(`PASS  ${name} says: "${said}"`);
    }
    await context.close();
  }
  // ---- Join with a code, typed
  {
    const { context, page } = await fresh();
    await hub(page);
    await page.locator('#online-join-open').click();
    await page.waitForSelector('#online-join:not([hidden])', { timeout: 10_000 });
    await page.fill('#online-join-code', 'ABCD12');
    await page.locator('#online-join-submit').click();
    const words = await spoken(page, '#online-join', 'online-join-notice');
    plain(words, 'Join with a code');
    console.log(`PASS  Join with a code says, on its own screen: "${words}"`);
    await context.close();
  }
  // ---- a friend's invite link: a new player lands straight on the join screen
  {
    const { context, page } = await fresh('#/join/ABCD12');
    await page.waitForSelector('#online-join:not([hidden])', { timeout: 30_000 });
    await page.locator('#online-join-submit').click();
    const words = await spoken(page, '#online-join', 'online-join-notice');
    plain(words, 'an invite link');
    console.log(`PASS  an invite link's Join says, on its own screen: "${words}"`);
    await context.close();
  }
} finally {
  await browser.close();
  await fixture.close();
}
console.log('PASS  no online key is silent with the server failing');
process.exit(0);
