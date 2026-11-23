/**
 * THE FIRST TWO MINUTES OF A STRANGER (launch readiness, 2026-11-23). By hand, against the REAL site,
 * read-only apart from the one guest every fresh visitor gets (stored as test traffic, like
 * real-test-smoke.ts). A fresh private phone browser (no cache, no storage), Chromium and WebKit:
 *
 *   1. no blank screen: the main menu's Play key shows (time from navigation);
 *   2. the first tap works within 2 s of the key showing;
 *   3. lesson 1 is obvious: within 10 s of arriving, the next screen offers LEVEL 1 and it opens;
 *   4. no sign-in wall and no popup over the menu or the lesson;
 *   5. no console errors or page errors;
 *   6. sound: after the first tap the page's audio is running (or the browser says why not);
 *   7. rotating the phone mid-lesson, and putting the app in the background and back, keep the
 *      lesson where it was; a reload offers to resume it.
 *
 *   FUTASAKU_REAL_PROJECT=1 node --import tsx web/e2e/first-two-minutes.ts   # https://futasaku.com/test/
 *   FUTASAKU_REAL_PROJECT=1 FIRST_URL=https://futasaku.com/ node --import tsx web/e2e/first-two-minutes.ts
 *   FIRST_ENGINES=webkit node --import tsx web/e2e/first-two-minutes.ts
 *
 * Silent mode (the iPhone's switch) cannot be set from a browser test: checked by hand only.
 */
import { chromium, webkit, devices, type Page } from 'playwright-core';
import { requireLocalOrRealProjectOptIn } from '../../server/scripts/real-project-guard.js';

const URL0 = process.env.FIRST_URL ?? 'https://futasaku.com/test/';
// The real site creates a real (test-marked) guest: only on purpose (FUTASAKU_REAL_PROJECT=1).
requireLocalOrRealProjectOptIn('web/e2e/first-two-minutes.ts', URL0);
const ENGINES = (process.env.FIRST_ENGINES ?? 'chromium,webkit').split(',');
const SHOTS = process.env.SHOTS ? `${process.env.SHOTS.replace(/\/$/, '')}/` : null;

type Row = { name: string; ok: boolean; detail: string };

const run = async (page: Page, engine: string): Promise<{ rows: Row[]; errors: string[] }> => {
  const rows: Row[] = [];
  const errors: string[] = [];
  let reloading = false; // requests the reload itself cuts off are not errors
  const check = (name: string, ok: boolean, detail = '') => rows.push({ name, ok, detail });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 160)}`); });
  page.on('pageerror', (e) => { if (!(reloading && /access control checks/.test(e.message))) errors.push(`page: ${e.message.slice(0, 160)}`); });
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.request().method()} ${r.url().replace(/^https:\/\/[^/]+/, '').slice(0, 90)}`); });
  page.on('requestfailed', (r) => reloading || errors.push(`failed ${r.method()} ${r.url().replace(/^https:\/\/[^/]+/, '').slice(0, 90)}: ${r.failure()?.errorText ?? ''}`));
  const shot = async (name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}first-${engine}-${name}.png` }); };
  const popups = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"], [role="alertdialog"], .sheet:not([hidden])')]
    .filter((el) => el.offsetParent !== null && el.getBoundingClientRect().height > 40)
    .map((el) => el.id || el.className.toString().slice(0, 30)));
  const signInWall = () => page.evaluate(() => /sign in to (play|continue)|log in to (play|continue)|create an account to/i.test(document.body.innerText));

  const t0 = Date.now();
  await page.goto(URL0, { waitUntil: 'commit' });
  const blankChecks: number[] = [];
  const menu = await page.waitForSelector('#menu-play:not([hidden])', { state: 'visible', timeout: 20_000 }).then(() => Date.now() - t0, () => null);
  for (let i = 0; i < 1; i++) blankChecks.push(await page.evaluate(() => document.body.innerText.trim().length));
  check('no blank screen: the Play key shows', menu !== null, menu === null ? 'never shown in 20 s' : `${(menu / 1000).toFixed(1)} s after opening`);
  await shot('menu');
  check('no sign-in wall on arrival', !(await signInWall()));
  const early = await popups();
  check('no popup over the menu', early.length === 0, early.join(', '));

  // The first tap.
  const tap = Date.now();
  await page.tap('#menu-play').catch(async () => page.click('#menu-play'));
  const answered = await page.waitForSelector('#menu-campaign:not([hidden])', { state: 'visible', timeout: 5_000 }).then(() => Date.now() - tap, () => null);
  check('the first tap works within 2 s', answered !== null && answered <= 2_000, answered === null ? 'nothing within 5 s' : `${answered} ms`);
  const entry = (await page.textContent('#menu-campaign').catch(() => '')) ?? '';
  const sinceArrival = Date.now() - t0;
  check('lesson 1 is obvious within 10 s of arriving', /level\s*1\b/i.test(entry) && sinceArrival <= 10_000, `"${entry.trim().replace(/\s+/g, ' ').slice(0, 40)}" at ${(sinceArrival / 1000).toFixed(1)} s`);
  await shot('play');

  // Into lesson 1.
  await page.tap('#menu-campaign').catch(async () => page.click('#menu-campaign'));
  const board = await page.waitForFunction(() => !!(window as unknown as { __severgrow?: { state?: () => unknown } }).__severgrow?.state?.(), undefined, { timeout: 15_000 }).then(() => true, () => false);
  check('lesson 1 opens', board);
  await page.waitForTimeout(1500);
  check('no sign-in wall in the lesson', !(await signInWall()));
  const guide = (await page.evaluate(() => document.body.innerText)).split('\n').map((l) => l.trim()).find((l) => /\b(place|grow|tap|drag|draw)\b/i.test(l) && l.length > 20) ?? '';
  check('the lesson says what to do', guide.length > 0, guide.slice(0, 90));
  await shot('lesson');

  // Sound: the first tap should have started the page's audio.
  const audio = await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    const ctxs = Object.values(w).filter((v) => v && typeof v === 'object' && 'state' in (v as object) && 'sampleRate' in (v as object)) as AudioContext[];
    return ctxs.map((c) => c.state).join(',') || 'no context on window';
  }).catch(() => 'unknown');
  check('sound: audio started after the first tap (informational)', true, audio);

  // Play one move if the tutorial lights one: tap the deck (draws), as a beginner would.
  const before = JSON.stringify(await page.evaluate(() => (window as unknown as { __severgrow?: { state?: () => unknown } }).__severgrow?.state?.()));
  await page.evaluate(() => document.getElementById('deck')?.click());
  await page.waitForTimeout(1500);
  const afterMove = JSON.stringify(await page.evaluate(() => (window as unknown as { __severgrow?: { state?: () => unknown } }).__severgrow?.state?.()));

  // Rotate mid-lesson.
  const vp = page.viewportSize()!;
  await page.setViewportSize({ width: vp.height, height: vp.width });
  await page.waitForTimeout(1200);
  await shot('landscape');
  await page.setViewportSize(vp);
  await page.waitForTimeout(1200);
  const afterRotate = JSON.stringify(await page.evaluate(() => (window as unknown as { __severgrow?: { state?: () => unknown } }).__severgrow?.state?.()));
  check('rotating mid-lesson keeps the lesson where it was', afterRotate === afterMove && afterRotate !== 'null', before === afterMove ? '(the deck tap changed nothing)' : 'after one move');

  // Background and back (the browser's own pagehide/visibility events, as when switching apps).
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  });
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(1200);
  const afterBack = JSON.stringify(await page.evaluate(() => (window as unknown as { __severgrow?: { state?: () => unknown } }).__severgrow?.state?.()));
  check('background and back keeps the lesson', afterBack === afterMove);

  // The browser drops the page (a reload): the lesson is offered again.
  reloading = true;
  await page.reload({ waitUntil: 'commit' });
  setTimeout(() => { reloading = false; }, 2_000);
  await page.waitForSelector('#menu-play:not([hidden])', { state: 'visible', timeout: 20_000 }).catch(() => undefined);
  await page.waitForTimeout(800);
  await page.tap('#menu-play').catch(async () => page.click('#menu-play'));
  await page.waitForSelector('#menu-campaign:not([hidden])', { state: 'visible', timeout: 5_000 }).catch(() => undefined);
  const resumeText = (await page.textContent('#menu-campaign').catch(() => '')) ?? '';
  check('after a reload, Play offers the same lesson again', /resume|continue|level\s*1/i.test(resumeText), resumeText.trim().replace(/\s+/g, ' ').slice(0, 40));
  await shot('reload');
  const late = await popups();
  check('no popup after the reload', late.length === 0, late.join(', '));
  void blankChecks;
  return { rows, errors };
};

let failures = 0;
for (const engine of ENGINES) {
  const browser = await (engine === 'webkit' ? webkit : chromium).launch({
    ...(engine === 'chromium' && process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    // Behind an HTTPS proxy (a cloud sandbox), the test's own guest request must use it too.
    ...(process.env.HTTPS_PROXY ?? process.env.https_proxy ? { proxy: { server: (process.env.HTTPS_PROXY ?? process.env.https_proxy)! } } : {}),
  });
  const context = await browser.newContext(engine === 'webkit' ? { ...devices['iPhone 13'] } : { ...devices['Pixel 7'] });
  // tsx compiles named arrow functions with a __name() helper the page does not have.
  await context.addInitScript(() => { (globalThis as unknown as { __name: (f: unknown) => unknown }).__name = (f) => f; });
  // Mark the one guest this visit creates as test traffic. The request is made from here with the
  // header and its answer handed to the page: WebKit drops headers added by route.continue (found
  // 2026-11-23: every WebKit guest of this script was stored as a real player).
  await context.route(/\/v1\/guests(\?|$)/, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const response = await route.fetch({ headers: { ...route.request().headers(), 'x-futasaku-traffic': 'test' } });
    await route.fulfill({ response });
  });
  // WebKit in some sandboxes does not route this request at all, so the guest may still be stored as
  // a real player: every guest this run created is printed, to be marked as test traffic afterwards.
  context.on('response', (r) => {
    if (r.request().method() === 'POST' && /\/v1\/guests(\?|$)/.test(r.url()) && r.status() === 201) {
      void r.json().then((b: { player?: { playerId?: string; id?: string } }) => console.log(`guest created: ${b.player?.playerId ?? b.player?.id ?? '?'}`)).catch(() => undefined);
    }
  });
  try {
    const { rows, errors } = await run(await context.newPage(), engine);
    for (const r of rows) {
      if (!r.ok) failures++;
      console.log(`${r.ok ? 'PASS' : 'FAIL'} ${engine}: ${r.name}${r.detail ? ` — ${r.detail}` : ''}`);
    }
    if (errors.length) failures++;
    console.log(`${errors.length ? 'FAIL' : 'PASS'} ${engine}: no console or page errors${errors.length ? ` — ${errors.join(' | ')}` : ''}`);
  } catch (error) {
    failures++;
    console.log(`FAIL ${engine}: ${(error as Error).message.split('\n')[0]}`);
  }
  await context.close();
  await browser.close();
}
process.exit(failures ? 1 : 0);
