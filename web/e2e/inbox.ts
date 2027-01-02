// THE INBOX on the main menu (owner, 2027-01-01; docs/online/INBOX.md), on a phone, the smallest phone, a phone on its side and a
// computer: only for signed-in players, lit when something is new, one window, plain text, and never asking without a reason.
// The server is a stand-in: what it says is checked in server/tests/inbox*.test.ts.
//
//   FUTA_DIST=<a futa05 build> [PW_ENGINE=webkit] node --import tsx web/e2e/inbox.ts
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';
import type { Page } from 'playwright-core';
import { productFixture } from './helpers/product-fixture.js';
import { playedBefore } from './helpers/played-before.js';

const WK = process.env.PW_ENGINE === 'webkit';
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const fixture = await productFixture({ offlineApiPort: Number(process.env.OFFLINE_API_PORT ?? 65530) });
const browser = await (WK ? webkit.launch() : chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] }));
let failed = 0;
const check = (ok: unknown, name: string, note = ''): void => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};
const ME = '11111111-1111-4111-8111-111111111111', MIN = 60_000, H = 60 * MIN, D = 24 * H;

type Server = { inbox: boolean; asked: number; seen: number; down: boolean };
const messages = (now: number, unread: boolean) => [
  ['tile:1:pending', 'tile', 20 * MIN, 'Moss wants your tile', 'Answer on the Planet within 46 hours, or the tile is theirs.', 'planet'],
  ['n:1', 'note', 3 * H, 'A new version is out', 'Every game starts on an empty board now.\n\nTell us what you think: Settings, Report a problem.', null],
  ['n:2', 'note', 2 * D, '<b>Bold</b> & a_very_long_word_that_never_ends_because_somebody_typed_it_so', '<img src=x onerror="window.__bad=1">', null],
  ['welcome', 'welcome', 40 * D, 'Welcome, Fern', 'News about your games and your land comes here.', null],
].map(([id, kind, ago, title, body, open]) => ({ id, kind, at: now - (ago as number), title, body, open, unread }));

const visit = async (size: { width: number; height: number }, kind: 'account' | 'guest', server: Server) => {
  const phone = Math.min(size.width, size.height) < 500;
  const context = await browser.newContext({ viewport: size, hasTouch: phone, ...(WK || !phone ? {} : { isMobile: true }), deviceScaleFactor: SHOTS ? 2 : 1 });
  await playedBefore(context);
  await context.addInitScript(({ kind, ME }) => {
    (window as unknown as { __name: (f: unknown) => unknown }).__name = (f) => f;
    for (const prefix of ['futa05:', 'futa05-test:', '']) {
      localStorage.setItem(`${prefix}severgrow.settings.v1`, JSON.stringify({ soundOn: false, soundChosenAt: 4102444800000, music: false }));
      localStorage.setItem(`${prefix}severgrow.unlocks.v1`, 'all');
      localStorage.setItem(`${prefix}severgrow.install-prompt.v1`, JSON.stringify({ never: true }));
      localStorage.setItem(`${prefix}severgrow.duel.identity.v1`, JSON.stringify({ token: 'inbox-proof', playerId: ME, displayName: 'Fern', kind }));
    }
  }, { kind, ME });
  const page = await context.newPage(), errors: string[] = [];
  // (WebKit calls each request the stand-in server turns away a page error.)
  page.on('pageerror', (e) => { if (!/due to access control checks/.test(e.message)) errors.push(e.message); });
  const json = (body: unknown, status = 200) => ({ status, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/v1/health', (r) => r.fulfill(json({ ok: true, features: server.inbox ? ['inbox'] : [] })));
  await page.route(/\/v1\/inbox(\/seen)?$/, async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST' } });
    if (server.down) return r.abort('failed');
    const now = Date.now();
    if (r.request().url().endsWith('/seen')) { server.seen = (r.request().postDataJSON() as { at: number }).at; return r.fulfill(json({ ok: true, serverNow: now })); }
    server.asked++;
    const list = messages(now, !server.seen);
    return r.fulfill(json({ ok: true, messages: list, unread: server.seen ? 0 : list.length, serverNow: now }));
  });
  const open = async () => {
    await page.goto(fixture.origin + '/');
    await page.waitForFunction(() => (window as any).__severgrow?.ready?.() === true, undefined, { timeout: 60_000 });
  };
  await open();
  return { page, context, errors, open };
};

const key = '#menu-inbox', win = '#inbox-window';
const shown = (page: Page, ms = 20_000) => page.waitForSelector(`${key}:not([hidden])`, { timeout: ms }).then(() => true, () => false);

for (const [width, height] of [[390, 844], [320, 568], [844, 390], [1440, 900]] as const) {
  const at = `${width}x${height}`, server: Server = { inbox: true, asked: 0, seen: 0, down: false };
  const { page, context, errors, open } = await visit({ width, height }, 'account', server);
  check(await shown(page), `${at}: signed in, the key is on the menu`);
  await page.waitForTimeout(900);
  const look = await page.evaluate((key) => {
    const me = document.querySelector<HTMLElement>(key)!, r = me.getBoundingClientRect();
    const over = [...document.querySelectorAll<HTMLElement>('#menu button, #menu a, #menu .wordmark, #menu img')].filter((e) => {
      const b = e.getBoundingClientRect();
      return e !== me && !me.contains(e) && b.width > 0 && getComputedStyle(e).visibility !== 'hidden' && b.left < r.right - 1 && b.right > r.left + 1 && b.top < r.bottom - 1 && b.bottom > r.top + 1;
    }).map((e) => e.id || e.className);
    return { w: r.width, h: r.height, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, over, lit: me.classList.contains('is-new'), label: me.getAttribute('aria-label') };
  }, key);
  check(look.w >= 44 && look.h >= 44 && look.inside, `${at}: a full-size key, all on the screen`, `${look.w} by ${look.h}`);
  check(!look.over.length, `${at}: it lies over nothing`, look.over.join(', '));
  check(look.lit && look.label === 'Inbox, 4 new', `${at}: lit, and its name says how many are new`, String(look.label));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/inbox-menu-${at}.png` });

  await page.click(key);
  await page.waitForSelector(`${win} .ib-note`);
  await page.waitForTimeout(600);
  const seen = await page.evaluate((win) => {
    const w = document.querySelector<HTMLElement>(win)!, all = [...w.querySelectorAll<HTMLElement>('.ib-note')];
    return {
      titles: [...w.querySelectorAll('.ib-title')].map((e) => e.textContent), times: [...w.querySelectorAll('.ib-when')].map((e) => e.textContent?.trim()),
      keys: all.filter((e) => e.tagName === 'BUTTON').length, markup: w.querySelectorAll('.ib-note b, .ib-note img').length, bad: !!(window as any).__bad,
      wide: all.filter((e) => e.scrollWidth > e.clientWidth + 1).length + Number(document.documentElement.scrollWidth > innerWidth + 1),
    };
  }, win);
  check(seen.titles.length === 4 && seen.titles[0] === 'Moss wants your tile', `${at}: the newest message is first`, seen.titles[0] ?? '');
  check(seen.times[0] === '20 min' && seen.times[1] === '3 hours' && seen.times[2] === '2 days' && /^\d+ [A-Z][a-z]+$/.test(seen.times[3] ?? ''), `${at}: each says how long ago in as few words`, seen.times.join(' | '));
  check(!seen.markup && !seen.bad, `${at}: a message is only ever text`);
  check(seen.keys === 1, `${at}: only news that leads somewhere is a key`, `${seen.keys}`);
  check(seen.wide === 0, `${at}: nothing is wider than the window, a word without end included`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/inbox-${at}.png` });
  await page.waitForFunction((key) => document.querySelector(key)?.getAttribute('aria-label') === 'Inbox', key, { timeout: 5000 }).catch(() => undefined);
  check(server.seen > 0 && await page.evaluate((key) => !document.querySelector(key)!.classList.contains('is-new'), key), `${at}: opened is read: the server is told and the lamp goes out`);

  await page.keyboard.press('Escape');
  check(await page.waitForSelector(win, { state: 'detached', timeout: 3000 }).then(() => true, () => false), `${at}: Escape closes it`);
  if (width === 390) {
    await page.click(key);
    await page.waitForSelector(win);
    await page.goBack().catch(() => undefined);
    check(await page.waitForSelector(win, { state: 'detached', timeout: 3000 }).then(() => true, () => false) && page.url().startsWith(fixture.origin), `${at}: the phone's Back closes it and stays in the game`);
    const before = server.asked;
    await page.waitForTimeout(5000);
    check(server.asked === before && before <= 2, `${at}: it does not ask again by itself`, `${server.asked} requests in all`);
    // The next visit, with the server out of reach: the key is there at once, as it was left.
    server.down = true;
    await open();
    await page.waitForSelector('#menu', { state: 'visible' }); // (the curtain is up)
    check(await page.locator(key).isVisible(), `${at}: on the next visit it is there at once, without an answer`);
    await page.click(key);
    await page.waitForSelector(win);
    check(await page.waitForFunction((win) => !!document.querySelector(`${win} button:not([aria-label="Close"])`), win, { timeout: 15_000 }).then(() => true, () => false), `${at}: out of reach, the window says so and can try again`, (await page.locator(win).innerText()).replace(/\s+/g, ' '));
    server.down = false;
  }
  check(!errors.length, `${at}: no page errors`, errors.join(' | '));
  await context.close();
}

{
  const server: Server = { inbox: true, asked: 0, seen: 0, down: false };
  const { page, context } = await visit({ width: 390, height: 844 }, 'guest', server);
  await page.waitForTimeout(4000);
  check(!(await page.locator(key).isVisible()) && server.asked === 0, 'a guest has no inbox, and none is asked for');
  await context.close();
}
{
  const server: Server = { inbox: false, asked: 0, seen: 0, down: false };
  const { page, context } = await visit({ width: 390, height: 844 }, 'account', server);
  await page.waitForTimeout(4000);
  check(!(await page.locator(key).isVisible()) && server.asked === 0, 'a server without an inbox: no key, and it is never asked');
  await context.close();
}

await browser.close();
await fixture.close?.();
console.log(failed ? `\n${failed} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
