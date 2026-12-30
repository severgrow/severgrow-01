// THE PHONE'S BACK CLOSES THE OPEN SHEET (owner, 2026-12-04), in a real browser against the built
// futa05 page (an unreachable local server; nothing online is needed):
//   1. Settings from the menu: Back closes it and the game stays; the next Back leaves the game.
//   2. A sheet closed by its own key (or Escape) leaves no extra step: the next Back leaves at once.
//   3. In a match: Back closes the pause sheet; from the pause sheet's Settings, Back returns to the
//      pause sheet, then closes it; the match is still on.
//   4. The privacy policy opened from futasaku.com/#privacy (by itself, at load): once the player
//      has touched it, Back closes it, the #privacy goes, and it does not open again.
//   5. In a lesson: Back closes the pause sheet and the lesson goes on; the next Back ends the lesson
//      as before (and stays in the game).
//   6. The module never moves history by itself (release gate, 2026-12-04): a page load that starts
//      just as a sheet closes by its own key is never cancelled, and a reload with a sheet open loads
//      the page once (it used to step back to drop its guard, which did both).
//   7. The page refreshed while it is still starting: the next one opens (2026-12-30: on the iPhone's
//      engine it froze for good, about one time in five; web/build/no-paused-module.ts).
//
// It serves web/dist as built (CI hands it the futa05-sphere build). To build one first:
//   FUTA_BUILD=1 node --import tsx web/e2e/back-gesture.ts      (back-gesture-ios.ts for the iPhone engine)
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { chromium, webkit } from 'playwright-core';
import type { Page } from 'playwright-core';
import { openMenuEntry } from './helpers/menu-nav.js';
import { playedBefore } from './helpers/played-before.js';
import { buildPage } from './helpers/build-page.js';

const DIST = process.env.FUTA_DIST ?? 'web/dist';
const SUPA = 'http://127.0.0.1:9';
const ENGINE = process.env.PW_ENGINE === 'webkit' ? 'webkit' : 'chromium';

if (process.env.FUTA_BUILD === '1') await buildPage({ CHANNEL: 'futa05', VITE_ACCOUNTS: 'on', VITE_SUPABASE_URL: SUPA, VITE_SUPABASE_ANON_KEY: 'local', VITE_DUEL_API_URL: `${SUPA}/functions/v1/duel` });

const types: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
};
const server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? '/').split('?')[0]!);
  let file = join(DIST, path || 'index.html');
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
// A page of our own before the game, so "Back leaves the game" lands somewhere we can see.
const before = `${origin}/before-the-game.html`;

const browser = ENGINE === 'webkit'
  ? await webkit.launch()
  : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });

let failed = 0;
let passed = 0;
const check = (name: string, ok: boolean, note = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shown = (page: Page, sel: string): Promise<boolean> =>
  page.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); return !!el && !el.closest('[hidden]') && el.getClientRects().length > 0; })()`) as Promise<boolean>;
const inGame = (page: Page) => page.url().startsWith(origin) && !page.url().includes('before-the-game');
/** The phone's Back: a history step, then the sheet's 100ms exit and the module's 350ms look. */
const back = async (page: Page) => {
  await page.goBack({ waitUntil: 'commit', timeout: 5000 }).catch(() => null);
  await wait(600);
};
const until = async (fn: () => Promise<boolean>, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn().catch(() => false)) return true; await wait(80); }
  return false;
};

/** ONE Back has left the game. A sheet closed by its own key leaves a step that Back skips by itself,
    so leaving is two moves of the history, and a busy machine can be between them after `back`'s wait
    (once in five runs beside a build, 2026-12-22). No second press is made: only time is given. */
const left = (page: Page) => until(async () => page.url().includes('before-the-game'), 5000);

// A SOUND CUT OFF BY LEAVING THE PAGE IS NOT THE PAGE'S ERROR (2026-12-06). When a page is left while
// it downloads, WebKit cancels the page's own requests and reports each as "Fetch API cannot load
// <url> due to access control checks." on the channel Playwright reads page errors from. The game
// catches those (a missing take is a quiet moment). Measured on a bare page with no game code that
// downloads in a loop and is navigated away: 12 to 24 such lines per navigation, and as many when the
// page aborts its downloads at pagehide (WebKit cancels them before pagehide). Step 6 leaves pages on
// purpose while the first tap's sounds download (CI, back-gesture-ios, fc1d76a0 and 8de42298), so
// exactly that line, for the page's own sound folder and on WebKit only, is not counted. Anything
// else, a thrown error in the sound code included, still is.
// (2026-12-14: the same line for the page's own SERVER, CI 77b65180. The menu asks its server for the
// world as it opens; step 6 leaves the menu six times while it opens. Every request to that address is
// answered by this suite itself, with the headers a browser wants (`fresh`, below), so the only way
// this line can name it is a request cut off by leaving. Seen once in CI; the same code passed here.)
// (2026-12-20: the same line for the page's own `index.html`. The menu reads it once as it opens to
// learn whether a newer build is deployed (`logic/fresh-shell.ts`, which treats a failed read as "no
// news"); it is served by this suite from the page's own address, so access control cannot refuse it.
// Seen once here in 37 checks, in step 6, the step that leaves the menu while it opens.)
const cutByLeaving = (message: string) => ENGINE === 'webkit' &&
  /^(?:\w*Error: )?Fetch API cannot load http:\s?\/\/?127\.0\.0\.1:(?:\d+\/(?:audio\/fx\/[\w-]+\.mp3|index\.html)|(?:9|65530)\/[\w./-]*) due to access control checks\.$/.test(message);

const fresh = async (path = '/') => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  await playedBefore(context);
  // The online build points at a closed local port; WebKit reports each refused request as a page
  // error. Answer them as an unavailable server instead, so "no page errors" still means something.
  await context.route(/^http:\/\/127\.0\.0\.1:(9|65530)\//, (route) => route.fulfill({
    status: 503, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json', body: '{}',
  }));
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => { if (!cutByLeaving(String(e))) errors.push(String(e)); });
  await page.route('**/before-the-game.html', (route) => route.fulfill({ contentType: 'text/html', body: '<title>before</title><p>before</p>' }));
  await page.goto(before);
  await page.goto(`${origin}${path}`);
  await page.waitForSelector('#menu:not([hidden])', { timeout: 30_000 }).catch(() => undefined);
  await wait(800);
  return { page, errors, close: () => context.close() };
};

try {
  // ---- 1 + 2: Settings from the menu ----
  {
    const { page, errors, close } = await fresh();
    await page.click('#menu-settings');
    check('menu: Settings opens', await until(() => shown(page, '#sheet-settings')));
    await wait(500);
    await back(page);
    check('menu: Back closes Settings', await until(async () => !(await shown(page, '#sheet-settings')), 3000));
    check('menu: …and the game stays (the menu is on show)', inGame(page) && (await shown(page, '#menu')), page.url());
    await back(page);
    check('menu: the next Back leaves the game', await left(page), page.url());

    await page.goForward({ waitUntil: 'load' }).catch(() => null);
    await page.waitForSelector('#menu:not([hidden])', { timeout: 30_000 }).catch(() => undefined);
    await wait(800);
    await page.click('#menu-settings');
    await until(() => shown(page, '#sheet-settings'));
    await wait(400);
    await page.click('#sheet-settings [data-close]');
    await wait(600);
    check('own key: Settings closes by its Close', !(await shown(page, '#sheet-settings')));
    await back(page);
    check('own key: the next Back leaves at once (no extra step)', await left(page), page.url());

    await page.goForward({ waitUntil: 'load' }).catch(() => null);
    await page.waitForSelector('#menu:not([hidden])', { timeout: 30_000 }).catch(() => undefined);
    await wait(800);
    await page.click('#menu-settings');
    await until(() => shown(page, '#sheet-settings'));
    await wait(400);
    await page.keyboard.press('Escape');
    await wait(600);
    check('Escape: still closes Settings', !(await shown(page, '#sheet-settings')));
    await back(page);
    check('Escape: the next Back leaves at once', await left(page), page.url());
    check('menu: no page errors', errors.length === 0, errors.join(' | '));
    await close();
  }

  // ---- 3: in a match ----
  {
    const { page, errors, close } = await fresh();
    await openMenuEntry(page, 'menu-new');
    await page.click('#level-grid [data-difficulty="easy"]');
    // The draw for who starts plays first; the pause key is there once it is done.
    const started = await until(async () => (await shown(page, '#hud-menu')) && !(await shown(page, '#starter-lottery')), 30_000);
    check('match: a practice match starts', started);
    await wait(1500);
    await page.click('#hud-menu');
    check('match: the pause sheet opens', await until(() => shown(page, '#sheet-menu')));
    await wait(400);
    await back(page);
    check('match: Back closes the pause sheet', await until(async () => !(await shown(page, '#sheet-menu')), 3000));
    check('match: …and the match is still on', inGame(page) && (await shown(page, '#hud-menu')), page.url());

    await page.click('#hud-menu');
    await until(() => shown(page, '#sheet-menu'));
    await wait(400);
    await page.click('#gm-settings');
    check('match: Settings opens from the pause sheet', await until(() => shown(page, '#sheet-settings')));
    await wait(400);
    await back(page);
    check('match: Back closes Settings and returns to the pause sheet', !(await shown(page, '#sheet-settings')) && (await shown(page, '#sheet-menu')));
    await back(page);
    check('match: the next Back closes the pause sheet', !(await shown(page, '#sheet-menu')) && (await shown(page, '#hud-menu')));
    check('match: still in the game', inGame(page), page.url());
    await back(page);
    check('match: with nothing open, Back leaves', await left(page), page.url());
    check('match: no page errors', errors.length === 0, errors.join(' | '));
    await close();
  }

  // ---- 4: the privacy policy at #privacy ----
  {
    const { page, errors, close } = await fresh('/#privacy');
    check('#privacy: the policy opens', await until(() => shown(page, '#acct-privacy')));
    await wait(500);
    // It opened by itself: the Back step waits for the player's first touch (see the module).
    await page.click('#acct-privacy h3');
    await wait(500);
    await back(page);
    check('#privacy: Back closes the policy', await until(async () => !(await shown(page, '#acct-privacy')), 3000));
    await wait(500);
    check('#privacy: it does not open again', !(await shown(page, '#acct-privacy')));
    check('#privacy: the address loses #privacy', inGame(page) && !page.url().includes('#privacy'), page.url());
    await back(page);
    check('#privacy: the next Back leaves', await left(page), page.url());
    check('#privacy: no page errors', errors.length === 0, errors.join(' | '));
    await close();
  }

  // ---- 5: in a lesson ----
  {
    const { page, errors, close } = await fresh('/?tutorial=1&chapter=0');
    const lesson = () => page.evaluate(`!!window.__severgrow?.tutorial?.()`) as Promise<boolean>;
    check('lesson: a lesson starts', await until(lesson, 20_000));
    await wait(1200);
    await page.click('#hud-menu').catch(() => undefined);
    const paused = await until(() => shown(page, '#sheet-menu'), 3000);
    check('lesson: the pause sheet opens', paused);
    if (paused) {
      await wait(400);
      await back(page);
      check('lesson: Back closes the pause sheet', await until(async () => !(await shown(page, '#sheet-menu')), 3000));
      check('lesson: …and the lesson goes on', await lesson());
    }
    await back(page);
    check('lesson: the next Back ends the lesson, as before', !(await lesson()));
    check('lesson: …and stays in the game', inGame(page), page.url());
    // WebKit reports "ResizeObserver loop completed with undelivered notifications" when a lesson
    // ends by Back. It did so before this change too (measured 2026-12-04 on the previous build, 3 of
    // 3 runs), it changes nothing on screen, and it is not this suite's subject: only it is ignored.
    const lessonErrors = errors.filter((e) => !(ENGINE === 'webkit' && /ResizeObserver loop completed with undelivered notifications/.test(e)));
    check('lesson: no page errors', lessonErrors.length === 0, lessonErrors.join(' | '));
    await close();
  }
  // ---- 6: no history move of its own ----
  {
    const { page, errors, close } = await fresh();
    // Count every history step the page takes by itself (none, with no Back pressed).
    const countMoves = `(() => { const h = History.prototype; for (const k of ['back', 'go', 'forward']) {
      const f = h[k]; h[k] = function (...a) { window.__historyMoves = (window.__historyMoves || 0) + 1; return f.apply(this, a); }; } })()`;
    await page.addInitScript(countMoves);
    await page.evaluate(countMoves);
    const moves = () => page.evaluate('window.__historyMoves || 0') as Promise<number>;
    await page.click('#menu-settings');
    await until(() => shown(page, '#sheet-settings'));
    await wait(400);
    await page.click('#sheet-settings [data-close]');
    await wait(900);
    check('own key: closing Settings moves no history by itself', (await moves()) === 0, `${await moves()} moves`);
    let cancelled = 0;
    for (let i = 0; i < 6; i++) {
      await page.click('#menu-settings');
      await until(() => shown(page, '#sheet-settings'));
      await wait(400); // the guard is in place
      await page.click('#sheet-settings [data-close]');
      // Another page at once (a link out, or the next page of a test), inside the module's 350ms look.
      if (i % 2) await wait(120);
      try { await page.goto(`${origin}/?next=${i}`); } catch (e) { if (/ERR_ABORTED|interrupted|cancel/i.test(String(e))) cancelled++; else throw e; }
      await page.waitForSelector('#menu:not([hidden])', { timeout: 30_000 }).catch(() => undefined);
      await wait(600);
    }
    check('own key, then another page at once: the load is never cancelled (6 of 6)', cancelled === 0, `${cancelled} cancelled`);

    await page.click('#menu-settings');
    await until(() => shown(page, '#sheet-settings'));
    await wait(400);
    let loads = 0;
    page.on('load', () => { loads++; });
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#menu:not([hidden])', { timeout: 30_000 }).catch(() => undefined);
    await wait(1500);
    check('a reload with Settings open moves no history by itself', (await moves()) === 0, `${await moves()} moves`);
    check('a reload with Settings open loads the page once', loads === 1, `${loads} loads`);
    check('…and the game is on show', inGame(page) && (await shown(page, '#menu')), page.url());
    check('no history move: no page errors', errors.length === 0, errors.join(' | '));
    await close();
  }

  // ---- 7. a refresh in the middle of the start ----
  {
    let opened = 0; const rounds = 24, why: string[] = [];
    for (let tab = 0; tab < 4; tab++) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await playedBefore(context);
      const page = await context.newPage();
      const ready = () => page.waitForFunction('!!window.__severgrow?.ready?.()', undefined, { timeout: 15_000 });
      try {
        await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' }); await ready();
        for (let i = 0; i < rounds / 4; i++) {
          // A load cut short by the next one is reported as an error now and then; what counts is that the game opens.
          await page.reload({ waitUntil: 'domcontentloaded', timeout: 15_000 }).catch(() => undefined);
          await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded', timeout: 15_000 }).catch(() => undefined); await ready();
          opened++;
        }
      } catch (e) { why.push(`${page.url()}: ${String(e).split('\n')[0]}`); /* this tab opens nothing more */ }
      await Promise.race([context.close(), wait(5_000)]);
    }
    check('refreshed twice in a row, the page opens every time', opened === rounds, `${opened} of ${rounds}${why.length ? `; ${why.join(' | ')}` : ''}`);
  }
} finally {
  await Promise.race([browser.close(), wait(5_000)]);
  server.close();
}

console.log(`\n${failed ? `${failed} FAILED` : 'ALL PASS'} — ${passed} back-gesture checks (${ENGINE})`);
process.exit(failed ? 1 : 0);
