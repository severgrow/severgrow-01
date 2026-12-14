/**
 * THE PLANET'S GROUND IS WORKED OUT WHILE THE PAGE WAITS FOR THE GAME (first-visit pass, 2026-12-14).
 *
 * On a slow connection a worker lays out the planet's 5,762 tiles while the game's main script is
 * still downloading, and the globe takes its answer when it mounts; on a fast one nothing is
 * started and the globe is built as it always was (web/src/sphere/sphere-warm.ts; the numbers are
 * in docs/PERFORMANCE-RELIABILITY-2026-11.md). On the built page, with a real browser (Chromium,
 * and WebKit as `sphere-warm-ios`):
 *
 *   1. slow connection: the worker's ground is the one the globe is drawn from;
 *   2. the starter is part of the document, never one more file to download, and the page names
 *      its build by the same single module script as before;
 *   3. the worker is ended once it has answered: nothing is left running on the menu;
 *   4. fast connection (the game's script is already in): no worker is ever started;
 *   5. a browser that will not start a worker: the globe is drawn exactly as before, with no error;
 *   6. if the globe mounts before the worker answers, likewise, and the late answer is let go.
 *
 * Needs the live game's build (the starter exists on that channel only), as CI's sphere build:
 *   CHANNEL=futa05 VITE_FIND_OPPONENT=1 VITE_DUEL_API_URL=http://127.0.0.1:65530/functions/v1/duel \
 *   VITE_SUPABASE_URL=http://127.0.0.1:65530 VITE_SUPABASE_ANON_KEY=local npm run web:build
 *
 * Nothing here is left to the machine's speed: "slow" and "fast" are made by holding one file at
 * the door until the page is in the state under test.
 */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page, type Route } from 'playwright-core';
import { servePreview } from './helpers/preview-port.js';

const ios = process.env.PW_ENGINE === 'webkit';
const served = await servePreview(4311, { logLevel: 'silent' });
const browser = await (ios ? webkit.launch() : chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }));
let checks = 0;
const check = (name: string, ok: unknown, detail = '') => { assert(ok, `${name}${detail ? ` (${detail})` : ''}`); checks++; console.log(`PASS  ${name}`); };

const MAIN = /\/assets\/main-[\w-]+\.js$/;
const SHEET = /\/assets\/style-[\w-]+\.css$/;
type Slot = { answer: unknown; unwanted: boolean } | undefined;

const open = async (routes: (page: Page) => Promise<void>, init?: () => void) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, ...(ios ? {} : { isMobile: true }), serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors: string[] = [];
  const asked: string[] = [];
  let workers = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('worker', () => { workers++; });
  page.on('request', (request) => { asked.push(request.url()); });
  await page.addInitScript(() => {
    (window as any).__name = (f: unknown) => f;
    for (const key of ['futa05:severgrow.settings.v1', 'futa05-test:severgrow.settings.v1']) localStorage.setItem(key, JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false }));
  });
  if (init) await page.addInitScript(init);
  // No server in this suite: every call to it is refused at once, as on a phone with no signal.
  await page.route('http://127.0.0.1:65530/**', (route) => route.abort());
  await routes(page);
  await page.goto(served.url);
  await page.waitForFunction(() => !!(window as any).__severgrow?.ready?.(), undefined, { timeout: 90_000 });
  const painted = await page.waitForFunction(() => document.documentElement.dataset.planetPainted === 'true', undefined, { timeout: 30_000 }).then(() => true, () => false);
  const warmed = () => page.evaluate(() => performance.getEntriesByName('futasaku:sphere-warmed').length);
  const slot = () => page.evaluate(() => { const s = (window as any).__futasakuGround; return s ? { answer: s.answer ? 'held' : null, unwanted: !!s.unwanted } : undefined; }) as Promise<Slot>;
  const usual = () => page.evaluate(() => !!(window as any).__severgrow?.planet?.()?.ready);
  return { context, page, errors, painted, warmed, slot, usual, asked, workersStarted: () => workers };
};
/** Hold a file at the door until the page says so (or 30 s: then the checks below fail, plainly). */
const holdUntil = (page: Page, state: () => boolean) => async (route: Route) => {
  await page.waitForFunction(state, undefined, { timeout: 30_000, polling: 25 }).catch(() => undefined);
  await route.continue();
};

try {
  // 1-3. A SLOW CONNECTION: the game's main script is still on its way when the starter looks, so
  // the worker starts, and it has answered long before the game is ready (on a slow phone the
  // script takes 2.6 s and the worker 0.2 s). Here the script is held until the answer is in.
  {
    const { context, page, errors, painted, warmed, slot, usual, asked, workersStarted } = await open((p) =>
      p.route(MAIN, holdUntil(p, () => !!(window as any).__futasakuGround?.answer)));
    check('slow connection: the globe paints', painted);
    check('slow connection: from the ground the worker worked out', (await warmed()) === 1, `${await warmed()} notes`);
    check('slow connection: by one worker', workersStarted() === 1, `${workersStarted()}`);
    check('slow connection: the answer was handed over and the place closed', JSON.stringify(await slot()) === JSON.stringify({ answer: null, unwanted: true }), JSON.stringify(await slot()));
    const scripts = await page.evaluate(() => {
      const main = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? '';
      return {
        modules: [...document.querySelectorAll('script[type="module"][src]')].map((s) => (s as HTMLScriptElement).src.split('/').pop()),
        starters: [...document.querySelectorAll('script:not([src])')].filter((s) => (s.textContent ?? '').includes('__futasakuGround')).length,
        listed: performance.getEntriesByName(main).length,
      };
    });
    check('the page still names its build by one module script', scripts.modules.length === 1 && /^main-/.test(scripts.modules[0] ?? ''), JSON.stringify(scripts.modules));
    check('the starter is part of the document, once', scripts.starters === 1, `${scripts.starters}`);
    const files = asked.filter((url) => /sphere-warm|sphere\.worker|warm-entry/.test(url));
    check('and is never one more file to download', files.length === 0, files.join(', '));
    check('the browser lists the game\'s script, once it is in, by the name the starter asks for', scripts.listed > 0, `${scripts.listed}`);
    await page.waitForTimeout(600);
    check('the worker is ended once it has answered', page.workers().length === 0, page.workers().map((w) => w.url().slice(0, 40)).join(', '));
    check('slow connection: the planet is the usual one', await usual());
    check('slow connection: no page errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  // 4. A FAST CONNECTION (or a return visit): the game's main script is in before the starter
  // looks. The starter stands at the end of the document, behind the page's stylesheet, and a
  // browser runs no script there until that stylesheet is in; so the stylesheet is held until the
  // browser lists the game's script as arrived.
  {
    const { context, page, errors, painted, warmed, slot, usual, workersStarted } = await open((p) =>
      p.route(SHEET, holdUntil(p, () => {
        const main = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
        return !!main && performance.getEntriesByName(main).length > 0;
      })));
    check('fast connection: the globe paints', painted);
    // The starter's one look comes 0.4 s after it ran: give it that, and more, before judging.
    await page.waitForTimeout(1500);
    check('fast connection: no worker was ever started', workersStarted() === 0 && page.workers().length === 0, `${workersStarted()}`);
    check('fast connection: nothing was left for the globe', (await slot()) === undefined, JSON.stringify(await slot()));
    check('fast connection: built on the page, as before', (await warmed()) === 0);
    check('fast connection: the planet is the usual one', await usual());
    check('fast connection: no page errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  // 5. A BROWSER THAT WILL NOT START A WORKER (a locked-down phone, an odd in-app browser). The
  // game's script is held until the starter has tried, so the try is certain to have happened.
  {
    const { context, page, errors, painted, warmed, slot, usual, workersStarted } = await open(
      (p) => p.route(MAIN, holdUntil(p, () => (window as any).__workerTries > 0)),
      () => {
        (window as any).__workerTries = 0;
        (window as any).Worker = function () { (window as any).__workerTries++; throw new Error('this browser starts no workers'); };
      });
    check('no worker to be had: the starter tried', (await page.evaluate(() => (window as any).__workerTries as number)) > 0);
    check('no worker to be had: the globe paints all the same', painted);
    check('no worker to be had: built on the page, as before', (await warmed()) === 0 && workersStarted() === 0 && (await slot()) === undefined, JSON.stringify(await slot()));
    check('no worker to be had: the planet is the usual one', await usual());
    check('no worker to be had: no page errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  // 6. THE GLOBE MOUNTS BEFORE THE WORKER ANSWERS. The worker starts (the main script is held until
  // it has), but its answer is kept back by the test until the globe has painted from a ground of
  // its own; then it is let through, late.
  {
    const { context, page, errors, painted, warmed, slot, usual, workersStarted } = await open(
      (p) => p.route(MAIN, holdUntil(p, () => !!(window as any).__futasakuGround)),
      () => {
        const Real = Worker;
        const held: (() => void)[] = [];
        (window as any).__lateAnswers = { count: () => held.length, release: () => { for (const run of held.splice(0)) run(); } };
        const own = Object.getOwnPropertyDescriptor(Real.prototype, 'onmessage')!;
        (window as any).Worker = function (url: string | URL, options?: WorkerOptions) {
          const worker = new Real(url, options);
          Object.defineProperty(worker, 'onmessage', {
            configurable: true,
            get: () => own.get!.call(worker),
            set: (handler: ((event: MessageEvent) => unknown) | null) => own.set!.call(worker, handler && ((event: MessageEvent) => { held.push(() => handler.call(worker, event)); })),
          });
          return worker;
        };
      });
    check('globe first: it paints without waiting for the worker', painted);
    check('globe first: a worker had started', workersStarted() === 1, `${workersStarted()}`);
    check('globe first: built on the page, as before', (await warmed()) === 0);
    check('globe first: the place is closed', JSON.stringify(await slot()) === JSON.stringify({ answer: null, unwanted: true }), JSON.stringify(await slot()));
    await page.waitForFunction(() => (window as any).__lateAnswers.count() === 1, undefined, { timeout: 30_000 });
    await page.evaluate(() => (window as any).__lateAnswers.release());
    await page.waitForTimeout(600);
    check('globe first: the late answer is not taken', (await warmed()) === 0 && JSON.stringify(await slot()) === JSON.stringify({ answer: null, unwanted: true }), JSON.stringify(await slot()));
    check('globe first: the worker is ended all the same', page.workers().length === 0);
    check('globe first: the planet is still the usual one', await usual());
    check('globe first: no page errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  console.log(`${checks} sphere-warm checks passed (${ios ? 'webkit' : 'chromium'})`);
} finally {
  await browser.close();
  await served.server.close?.();
}
process.exit(0);
