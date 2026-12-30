// Phase 7.5 — Find opponent never leaves a player stuck, in a real browser against the real API.
//
// Builds a local futa05 app (VITE_FIND_OPPONENT=1) against an in-memory MatchService, then drives
// two independent browser contexts:
//   * A parks (nobody waiting) and sits on an honest "Finding an opponent" screen;
//   * three equal actions are available immediately; Back cancels the authoritative queue;
//   * B taps Find opponent: it joins A's parked search and BOTH open the live duel;
//   * A chooses "Practice match" while searching: the offline game runs, "Looking for opponent"
//     sits on the board, and the search keeps going; when B arrives, A gets the dismissible
//     "Opponent found" prompt and "Play now" opens the duel. The offline game is never lost.
//
//   npx tsx web/e2e/online-find-opponent-states.ts
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { BrowserContext, Page } from 'playwright-core';
import { createHttpServer } from '../../server/src/http.js';
import { MatchService } from '../../server/src/service.js';
import { MemoryStorage } from '../../server/src/storage/memory.js';
import { DEFAULT_SERVER_CONFIG } from '../../server/src/config.js';
import { preview } from 'vite';
import { openMenuEntry } from './helpers/menu-nav.js';
import { buildPage } from './helpers/build-page.js';
import { playedBefore } from './helpers/played-before.js';
import { expandYourMatches } from './helpers/lobby-matches.js';

const API_PORT = 4301;
const PREVIEW_PORT = 4208;
const OUT = (process.env.WAITING_SHOTS_DIR ?? new URL('../../docs/screens/online/', import.meta.url).pathname).replace(/\/?$/, '/');
const CHROME =
  process.env.PW_CHROMIUM ??
  '/Users/patryk/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';

mkdirSync(OUT, { recursive: true });
const apiBase = `http://127.0.0.1:${API_PORT}`;

let failed = 0;
const check = (name: string, ok: boolean, note = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};

console.log(`building futa05 for ${apiBase} …`);
// The product window is 5 seconds; the walk shortens it so it never waits the real 5 s.
await buildPage({ CHANNEL: 'futa05', VITE_FIND_OPPONENT: '1', VITE_DUEL_API_URL: apiBase, VITE_PARKED_OFFER_MS: '1200' });

const apiConfig = { ...DEFAULT_SERVER_CONFIG, corsOrigins: ['*'] };
const storage = new MemoryStorage();
const service = new MatchService({ storage, config: apiConfig });
const apiServer = createHttpServer({ service, config: apiConfig });
await new Promise<void>((resolve) => apiServer.listen(API_PORT, '127.0.0.1', resolve));

const previewServer = await preview({
  configFile: 'web/vite.config.ts',
  preview: { host: '127.0.0.1', port: PREVIEW_PORT, strictPort: true },
  logLevel: 'silent',
});
const baseUrl = `http://127.0.0.1:${PREVIEW_PORT}/`;
for (let i = 0; i < 40; i++) {
  try {
    const res = await fetch(baseUrl);
    if (res.ok || res.status === 404) break;
  } catch {
    await new Promise((r) => setTimeout(r, 100));
  }
}

const visible = (page: Page, id: string) =>
  page.evaluate((sel) => {
    const el = document.getElementById(sel) as HTMLElement | null;
    return !!el && !el.hidden;
  }, id);

/**
 * Taps Find opponent. The outcome is one of two honest states: parked (`#online-waiting`) or
 * matched immediately (`#game`) when somebody was already waiting — so wait for either.
 */
const openFind = async (page: Page) => {
  await openMenuEntry(page, 'menu-online', { timeout: 40_000 });
  await page.waitForSelector('#online-hub:not([hidden])', { timeout: 15_000 });
  await page.click('#online-find');
  await page.waitForFunction(
    () => {
      const w = document.getElementById('online-waiting') as HTMLElement | null;
      const g = document.getElementById('game') as HTMLElement | null;
      return (!!w && !w.hidden) || (!!g && !g.hidden);
    },
    { timeout: 15_000 },
  );
};

const browser = await chromium.launch({ executablePath: CHROME });
const contexts: BrowserContext[] = [];
const newPage = async (viewport: { width: number; height: number }) => {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  contexts.push(ctx);
  await playedBefore(ctx);
  const page = await ctx.newPage();
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  return page;
};

try {
  // External cancellation must not strand an empty waiting screen. Back must remove the queue.
  const cancelled = await newPage({ width: 390, height: 844 });
  await openFind(cancelled);
  const identity = await cancelled.evaluate(() => JSON.parse(localStorage.getItem('severgrow.duel.identity.v1')!));
  check('Find creates a server queue entry', !!await storage.openQueueMatchOfPlayer(identity.playerId));
  await cancelled.locator('#online-waiting-back').click();
  await cancelled.waitForSelector('#online-hub:not([hidden])');
  // Back shows the hub at once and cancels behind it (owner, 2026-11-17: Back never waits on the network), so the server
  // is given a moment to hear it.
  const heard = Date.now() + 5_000;
  while (Date.now() < heard && await storage.openQueueMatchOfPlayer(identity.playerId)) await new Promise((r) => setTimeout(r, 50));
  check('Back removes the server queue entry', !await storage.openQueueMatchOfPlayer(identity.playerId));
  // BACK NEVER WAITS ON THE NETWORK (owner, 2026-11-17: "the back button doesn't do anything - it
  // should cancel the search and take you back to the play online submenu"). On the real server a cancel
  // can take seconds (or fail and be retried); the screen must not. The cancel answer is held for 3 s:
  // the hub is up at once, the queue entry is still removed, and the search is not resumed.
  await cancelled.locator('#online-find').click();
  await cancelled.waitForSelector('#online-waiting:not([hidden])');
  let releaseCancel!: () => void;
  const held = new Promise<void>((r) => { releaseCancel = r; });
  let failOnce = true;
  await cancelled.route('**/v1/matchmaking/cancel', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.continue();
    // the first cancel fails outright (a dropped request): Back must still leave, and retry
    if (failOnce) { failOnce = false; return route.abort('failed'); }
    await held;
    await route.continue();
  });
  const tapped = Date.now();
  await cancelled.locator('#online-waiting-back').click();
  await cancelled.waitForSelector('#online-hub:not([hidden])', { timeout: 5000 });
  const backMs = Date.now() - tapped;
  check(`Back leaves the search screen at once, whatever the network does (${backMs} ms)`, backMs < 600);
  check('the hub does not say a search is still running', !/search/i.test(await cancelled.locator('#online-hub-notice').textContent() ?? ''));
  releaseCancel();
  await cancelled.waitForFunction(async () => true);
  for (let i = 0; i < 40 && await storage.openQueueMatchOfPlayer(identity.playerId); i++) await new Promise((r) => setTimeout(r, 250));
  check('the slow, once-failed cancel still removes the queue entry', !await storage.openQueueMatchOfPlayer(identity.playerId));
  check('the hub stays: the search is not resumed', await visible(cancelled, 'online-hub') && !await visible(cancelled, 'online-waiting'));
  await cancelled.unroute('**/v1/matchmaking/cancel');
  await cancelled.locator('#online-find').click();
  await cancelled.waitForSelector('#online-waiting:not([hidden])');
  await service.cancelSearch(await service.authenticate(identity.token));
  await cancelled.waitForSelector('#online-hub:not([hidden])', { timeout: 10000 });
  check('external cancellation returns to the hub', await visible(cancelled, 'online-hub'));
  await cancelled.context().close();
  // ---- A parks and sees an honest searching screen -------------------------------------------
  const vp = { width: 390, height: 844 };
  const a = await newPage(vp);
  await openFind(a);
  // Stay well INSIDE the walk's 1.2 s parked window: waiting the whole window made this check race
  // the very offer it asserts is absent.
  await a.waitForTimeout(400);
  const searchingTitle = await a.textContent('#online-waiting-title');
  check('parks on a searching screen', (await visible(a, 'online-waiting')) === true);
  check('searching title is honest', (searchingTitle ?? '').includes('Finding an opponent'), searchingTitle ?? '');
  // OWNER'S RULE (2026-11-08, restored 2026-11-11 after a 2026-11-09 pass dropped it): the offer
  // waits PARKED_OFFER_MS (5 s; this walk's build shortens it) — the search gets a fair chance first.
  check('no offer before the parked window', (await visible(a, 'online-search-options')) === false);
  check('Back is the only search cancel control', !(await visible(a, 'online-cancel-match')));
  await a.screenshot({ path: `${OUT}find-opponent-searching-390x844.png` });

  // The parked offer appears after the parked window (build-shortened in this walk).
  await a.waitForTimeout(2_500);
  check('parked title is honest', (await a.textContent('#online-waiting-title'))?.includes('Finding an opponent') === true);
  check('three clear offers appear when parked', (await visible(a, 'online-search-options')) === true);
  const offers = await a.evaluate(() =>
    ['online-search-computer', 'online-search-level', 'online-search-invite'].map((id) => document.getElementById(id)?.textContent ?? ''),
  );
  check('offer labels are punchy and exact', offers.join('|') === 'Practice match|Level 1|Invite a friend', offers.join('|'));
  await a.screenshot({ path: `${OUT}find-opponent-parked-390x844.png` });

  check('no redundant keep-searching control', await a.locator('#online-search-keep').count() === 0);
  for (const [width, height] of [[360,844],[390,844],[844,390],[768,1024],[1280,800]]) {
    await a.setViewportSize({ width: width!, height: height! });
    const sizes = await a.locator('#online-search-options button').evaluateAll(els => els.map(el => {
      const r=el.getBoundingClientRect();return {width:r.width,height:r.height};
    }));
    check(`three standard equal actions at ${width}x${height}`, sizes.length===3 && sizes.every(r=>r.height>=44&&Math.abs(r.width-sizes[0]!.width)<1&&Math.abs(r.height-sizes[0]!.height)<1));
    check(`no horizontal overflow at ${width}x${height}`, await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    for (const id of ['online-search-computer','online-search-level','online-search-invite']) {
      await a.locator('#'+id).scrollIntoViewIfNeeded();
      check(`${id} is reachable at ${width}x${height}`,await a.locator('#'+id).isVisible());
    }
    await a.screenshot({path:`${OUT}waiting-${width}x${height}.png`});
  }
  await a.setViewportSize(vp);


  // ---- B joins the parked search: both open the live duel -------------------------------------
  const b = await newPage(vp);
  await openFind(b);
  await b.waitForSelector('#game:not([hidden])', { timeout: 15_000 });
  check('the second searcher opens the duel', (await visible(b, 'game')) === true);
  await a.waitForSelector('#game:not([hidden])', { timeout: 15_000 });
  check('the parked searcher is pulled into the duel too', (await visible(a, 'game')) === true);
  check('the duel HUD is present for both', (await visible(a, 'duel-hud')) && (await visible(b, 'duel-hud')));

  // ---- a reload, then Find again: a new opponent, and the running duel stays in Your matches ----
  // A fresh Find looks for somebody new (2026-11-13); only a page that is still searching is handed
  // the game its own search became. So: one active duel, still shared by both, and one open search.
  await a.reload({ waitUntil: 'domcontentloaded' });
  await openFind(a);
  await a.waitForSelector('#online-waiting:not([hidden])', { timeout: 15_000 });
  const openGames = async (page: Page) => {
    const id = await page.evaluate(() => JSON.parse(localStorage.getItem('severgrow.duel.identity.v1')!).playerId as string);
    return (await storage.matchesOfPlayer(id)).filter((m) => m.status !== 'finished');
  };
  const aOpen = await openGames(a);
  const bOpen = await openGames(b);
  const running = aOpen.filter((m) => m.status === 'active');
  check('a fresh Find searches once and keeps the running duel', running.length === 1 && aOpen.length === 2, aOpen.map((m) => m.status).join(','));
  check('both devices are still in that same duel', bOpen.length === 1 && bOpen[0]!.id === running[0]?.id, bOpen.map((m) => m.status).join(','));
  await a.click('#online-waiting-back');
  await a.waitForSelector('#online-hub:not([hidden])', { timeout: 15_000 });
  await expandYourMatches(a);
  await a.waitForSelector(`#online-matches li[data-match-id="${running[0]!.id}"]`, { timeout: 15_000 });
  check('Your matches still offers it', true);

  // ---- A plays the computer while searching; B arrives -> "Opponent found" --------------------
  const c = await newPage(vp);
  await openFind(c);
  await c.waitForTimeout(2_500);
  await c.click('#online-search-computer');
  await c.waitForSelector('#game:not([hidden])', { timeout: 15_000 });
  check('practice match opens the offline game', (await visible(c, 'game')) === true);
  // The practice match is the local game, never an online duel: the duel HUD is absent, and the
  // offer the player tapped said "Practice match" (asserted exactly above).
  check('the practice match is the local game, not an online duel', (await visible(c, 'duel-hud')) === false);
  const looking = await c.evaluate(() => {
    const el = document.getElementById('online-search-looking');
    if (!el || el.hidden) return '';
    const style = getComputedStyle(el);
    const inHud = !!el.closest('#game .hud');
    const words = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    return `${el.getAttribute('role')}|${inHud ? 'hud' : 'no'}|${style.position}|${style.pointerEvents}|${words}`;
  });
  check(
    'looking line is a fixed status between the menu and the logo',
    looking === 'status|hud|fixed|none|Looking for opponent',
    looking,
  );

  const d = await newPage(vp);
  await openFind(d);
  await c.waitForSelector('#online-matched:not([hidden])', { timeout: 15_000 });
  check('matched while playing shows the prompt', (await visible(c, 'online-matched')) === true);
  check('prompt is gentle and clear', (await c.textContent('#online-matched-title')) === 'Opponent found');
  await c.screenshot({ path: `${OUT}find-opponent-matched-390x844.png` });
  await c.click('#online-matched-now');
  await c.waitForSelector('#game:not([hidden])', { timeout: 15_000 });
  check('play now opens the duel', (await visible(c, 'duel-hud')) === true);
  check('the offline game is still resumable (Continue exists)', (await c.evaluate(() => !!document.getElementById('menu-continue'))) === true);
} finally {
  for (const ctx of contexts) await ctx.close().catch(() => undefined);
  await browser.close();
  await previewServer.close();
  await new Promise<void>((resolve) => apiServer.close(() => resolve()));
}

if (failed) {
  console.error(`\n${failed} find-opponent check(s) failed`);
  process.exit(1);
}
console.log('\nFind-opponent states passed.');
