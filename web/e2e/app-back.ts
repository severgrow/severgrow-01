// THE ANDROID BACK BUTTON INSIDE THE APP (owner, 2026-12-15; web/src/platform/app-back.ts).
// The built game is opened as the Android app sees it: a stand-in for Capacitor's `App` plugin hands
// the page the Back button, with `canGoBack` read from the page's real history (the Navigation API,
// the same answer the Android WebView gives). Each case starts in a fresh tab, as an app starts once.
//
//   node --import tsx web/e2e/app-back.ts      (on a futa05 build in web/dist)
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
import { productFixture } from './helpers/product-fixture.js';
import { openMenuEntry } from './helpers/menu-nav.js';
import { playedBefore } from './helpers/played-before.js';

let failed = 0;
const check = (name: string, ok: boolean, note = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};

// A string, not a function: the page has no `__name` helper for tsx-compiled functions.
const ANDROID_APP = `
  window.__appBack = { handler: null, left: 0 };
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    Plugins: { App: {
      addListener: (event, fn) => { if (event === 'backButton') window.__appBack.handler = fn; return { remove() {} }; },
      minimizeApp: async () => { window.__appBack.left += 1; },
    } },
  };
  localStorage.setItem('futa05:severgrow.settings.v1', JSON.stringify({ soundOn: false, soundChosenAt: 4102444800000, reduceMotion: true }));
`;

const fixture = await productFixture({ offlineApiPort: 65530 });
const browser: Browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });

const app = async (): Promise<{ page: Page; errors: string[] }> => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(ANDROID_APP);
  await playedBefore(page);
  await page.goto(fixture.origin + '/');
  await page.waitForFunction('window.__severgrow?.ready()');
  await page.waitForTimeout(700);
  return { page, errors };
};
/** Press Android's Back, the way the App plugin delivers it. */
const back = async (page: Page) => {
  await page.evaluate(`window.__appBack.handler && window.__appBack.handler({ canGoBack: navigation.canGoBack })`);
  await page.waitForTimeout(600);
};
const left = (page: Page) => page.evaluate('window.__appBack.left') as Promise<number>;
const shown = (page: Page, sel: string) => page.locator(sel).isVisible();

try {
  {
    const { page, errors } = await app();
    check('the page listens to the Back button', await page.evaluate('typeof window.__appBack.handler === "function"') as boolean);
    await back(page);
    check('main menu: Back leaves the app (to the background)', (await left(page)) === 1);
    check('main menu: the game is still there when the player comes back', await shown(page, '#menu'));
    check('main menu: no page errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  {
    const { page } = await app();
    await page.click('#menu-settings');
    await page.waitForSelector('#sheet-settings', { state: 'visible' });
    await page.waitForTimeout(500);
    await back(page);
    check('Settings (tapped open): Back closes it', !(await shown(page, '#sheet-settings')));
    check('Settings: the app stays open', (await left(page)) === 0 && (await shown(page, '#menu')));
    await page.close();
  }
  {
    const { page } = await app();
    // A window with no history entry under it (the app reports nothing to go back to): Back still
    // closes it, the way Escape does, instead of leaving.
    await page.evaluate(`document.getElementById('menu-settings').click()`);
    await page.waitForSelector('#sheet-settings', { state: 'visible' });
    await page.waitForTimeout(500);
    await page.evaluate(`window.__appBack.handler({ canGoBack: false })`);
    await page.waitForTimeout(600);
    check('Settings (no history entry under it): Back closes it', !(await shown(page, '#sheet-settings')));
    check('Settings (no entry): the app stays open', (await left(page)) === 0);
    await page.close();
  }
  {
    // Closed by its own key, the window leaves its step in the page's history: Back must not spend a press on it.
    const { page } = await app();
    await page.click('#menu-settings');
    await page.waitForSelector('#sheet-settings', { state: 'visible' });
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#sheet-settings', { state: 'hidden' });
    await page.waitForTimeout(400);
    await back(page);
    check('Settings closed by its key: the next Back leaves the app at once', (await left(page)) === 1);
    await page.close();
  }
  {
    // A lesson left by the match menu.
    const { page } = await app();
    await page.evaluate(`document.getElementById('menu-tutorial').click()`);
    await page.waitForFunction('!document.getElementById("game").hidden && !!window.__severgrow.state()', null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    await page.click('#hud-menu');
    await page.waitForSelector('#gm-main', { state: 'visible' });
    await page.waitForTimeout(500);
    await page.click('#gm-main');
    await page.waitForSelector('#menu', { state: 'visible' });
    await page.waitForTimeout(500);
    await back(page);
    check('a lesson left by its menu: the next Back leaves the app at once', (await left(page)) === 1 && (await shown(page, '#menu')));
    await page.close();
  }
  {
    // Back in a lesson ends the lesson, not the app.
    const { page } = await app();
    await page.evaluate(`document.getElementById('menu-tutorial').click()`);
    await page.waitForFunction('!document.getElementById("game").hidden && !!window.__severgrow.state()', null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    await back(page);
    check('in a lesson: Back ends it, to the main menu', (await left(page)) === 0 && (await shown(page, '#menu')));
    await back(page);
    check('...and the next Back leaves the app', (await left(page)) === 1);
    await page.close();
  }
  {
    const { page } = await app();
    await page.click('#menu-play');
    await page.waitForSelector('#play-menu', { state: 'visible' });
    await page.waitForTimeout(500);
    await back(page);
    check('PLAY menu: Back returns to the main menu', !(await shown(page, '#play-menu')) && (await shown(page, '#menu')));
    check('PLAY menu: the app stays open', (await left(page)) === 0);
    await page.close();
  }
  {
    const { page } = await app();
    await page.click('#menu-play');
    await page.waitForTimeout(400);
    await openMenuEntry(page, 'menu-new');
    await page.waitForSelector('#levels', { state: 'visible' });
    await page.waitForTimeout(500);
    await back(page);
    check('Practice levels: Back leaves the screen', !(await shown(page, '#levels')));
    check('Practice levels: the app stays open', (await left(page)) === 0);
    // ...and from wherever that lands, Back keeps walking out until the main menu, then leaves.
    for (let i = 0; i < 4 && !(await left(page)); i += 1) await back(page);
    check('Practice levels: Back walks out to the main menu, then leaves', (await left(page)) === 1 && (await shown(page, '#menu')));
    await page.close();
  }
  {
    const { page, errors } = await app();
    await page.click('#menu-play');
    await page.waitForTimeout(400);
    await openMenuEntry(page, 'menu-new');
    await page.waitForTimeout(500);
    await page.click('#level-grid [data-difficulty="easy"]');
    await page.waitForFunction('!!window.__severgrow.state() && !window.__severgrow.busy()', null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    await back(page);
    check('in a match: Back opens the in-game menu', await shown(page, '#sheet-menu'));
    check('in a match: the match is still on', (await shown(page, '#game')) && (await left(page)) === 0);
    await back(page);
    check('in a match: Back again closes the in-game menu', !(await shown(page, '#sheet-menu')));
    check('in a match: still in the match', (await shown(page, '#game')) && (await left(page)) === 0);
    check('in a match: no page errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  {
    // PLANET AND BACK AS FAST AS FINGERS GO (2026-12-24): Back within ~120 ms of the press left the main menu up,
    // open and fully transparent, for good (web/tests/interface-motion-interrupted.test.ts). Pressed in the page, so
    // the gap is the page's own whatever this machine's speed.
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(fixture.origin + '/');
    await page.waitForFunction('window.__severgrow?.ready()');
    await page.waitForTimeout(800);
    const seen: string[] = [];
    for (const gap of [0, 40, 80, 120]) {
      seen.push(await page.evaluate(`(async () => { const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
        document.getElementById('menu-world').click(); await wait(${gap}); document.getElementById('online-world-back').click(); await wait(1200);
        const menu = document.getElementById('menu'); return menu.getClientRects().length ? getComputedStyle(menu).opacity : 'hidden'; })()`) as string);
    }
    check('PLANET, then Back at once: the main menu is there to be seen', seen.every((o) => o === '1'), seen.join(' '));
    await page.close();
  }
  {
    // The website never listens: there is no App plugin to hear the button.
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(fixture.origin + '/');
    await page.waitForFunction('window.__severgrow?.ready()');
    check('the website: no Back-button listener at all', await page.evaluate('typeof window.__appBack === "undefined"') as boolean);
    await page.close();
  }
} finally {
  await browser.close();
  await fixture.close?.();
}

console.log(failed ? `${failed} check(s) FAILED` : 'all app Back checks passed');
process.exit(failed ? 1 : 0);
