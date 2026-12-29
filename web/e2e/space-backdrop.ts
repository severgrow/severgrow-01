// THE STARS BEHIND THE MENUS ARE DRAWN WHERE THEY SHOW (performance pass, 2026-12-05).
//
// The star backdrop (web/src/player/space-backdrop.ts) used to draw each star layer on one hidden
// graphics canvas and then COPY it into the canvas on screen. Opening PLAY redraws both layers (the
// planet hands the sky back), and so does every 20 s slide while a menu or a game is open. Measured on
// the 4x-slower phone probe: the PLAY tap ran 192 ms of script, 166 ms of it the two screen-sized
// copies. Each layer now draws straight into its own canvas on screen, so nothing is copied.
//
// Checked, on Chromium and on the iPhone engine (space-backdrop-ios):
//   1. Opening PLAY copies no screen-sized picture between canvases.
//   2. Both star layers are painted and cover the screen.
//   3. The stars really SHOW on screen (a screenshot, not a read of the canvas): after PLAY opens,
//      after the backdrop is hidden and shown again without a redraw, and after PLAY is left for the
//      menu and opened again. Measured on the build before the change, at this viewport: 61-99 bright
//      points on Chromium (2x), ~175 on the iPhone engine (3x); the same screenshot with the backdrop
//      hidden has none (the control below).
// Needs a futa05 build (CI's futa05-sphere):  node --import tsx web/e2e/space-backdrop.ts
import assert from 'node:assert/strict';
import { chromium, devices, webkit } from 'playwright-core';
import type { Page } from 'playwright-core';
import { closePreview, servePreview } from './helpers/preview-port.js';
import { playedBefore } from './helpers/played-before.js';

const ENGINE = process.env.PW_ENGINE === 'webkit' ? 'webkit' : 'chromium';
const served = await servePreview(0, { logLevel: 'silent' });
const browser = ENGINE === 'webkit'
  ? await webkit.launch()
  : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });
/** Fewer bright points than this is a blank sky (the stars measured 61+ at 2x, 0 with none). */
const SHOWN_MIN = 30;
const pass = (label: string, note = '') => console.log(`PASS  [${ENGINE}] ${label}${note ? `  (${note})` : ''}`);

/** Counts screen-sized copies from one canvas into another (a canvas source of a million pixels or more). */
const COUNTER = `(() => {
  window.__name = (f) => f;
  window.__copies = 0;
  const big = (s) => (typeof HTMLCanvasElement !== 'undefined' && s instanceof HTMLCanvasElement || typeof OffscreenCanvas !== 'undefined' && s instanceof OffscreenCanvas) && s.width * s.height >= 1e6;
  const real = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (source, ...rest) { if (big(source)) window.__copies++; return real.call(this, source, ...rest); };
})()`;

const context = await browser.newContext(ENGINE === 'webkit'
  ? { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }
  : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
await context.addInitScript(COUNTER);
await playedBefore(context);
const page = await context.newPage();
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.route('**/v1/**', (route) => route.fulfill({ status: 404, json: { ok: false, code: 'NOT_FOUND' } }));

const tap = async (p: Page, selector: string) => {
  const box = await p.locator(selector).first().boundingBox();
  assert(box, `${selector} is on screen`);
  await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
};
const space = (p: Page) => p.evaluate(() => (window as any).__severgrow.space() as { sliding: boolean; redraws: number; visible: boolean } | null);

/** Star pixels in each layer's own picture (read from the canvas, after the copy count is taken). */
const layerStars = (p: Page) => p.evaluate(() => [...document.querySelectorAll<HTMLCanvasElement>('#space-backdrop > canvas')].map((c) => {
  const probe = document.createElement('canvas');
  probe.width = c.width; probe.height = c.height;
  const ctx = probe.getContext('2d')!;
  ctx.drawImage(c, 0, 0);
  const data = ctx.getImageData(0, 0, probe.width, probe.height).data;
  let lit = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]! > 40) lit++;
  const r = c.getBoundingClientRect();
  return { lit, width: c.width, height: c.height, cover: r.left <= 0 && r.top <= 0 && r.right >= innerWidth && r.bottom >= innerHeight };
}));

/** Bright points in a screenshot of the page with every screen hidden: the stars as SHOWN. */
const shownStars = async (p: Page) => {
  await p.evaluate(() => {
    const style = document.createElement('style');
    style.id = 'stars-only';
    style.textContent = 'body > :not(#texture) { visibility: hidden !important; } html, body { background: #000 !important; }';
    document.head.append(style);
  });
  await p.waitForTimeout(150);
  const png = await p.screenshot({ type: 'png' });
  await p.evaluate(() => document.getElementById('stars-only')?.remove());
  const count = await p.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let bright = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! + d[i + 1]! + d[i + 2]! > 240) bright++;
    return bright;
  }, png.toString('base64'));
  return count;
};

try {
  await page.goto(served.url);
  await page.waitForFunction(() => !!(window as any).__severgrow?.ready?.(), undefined, { timeout: 60_000 });
  await page.waitForTimeout(2500);

  // 1. Opening PLAY: the planet hands the sky back and both layers are redrawn, with no copy.
  const before = await space(page);
  await page.evaluate(() => { (window as any).__copies = 0; });
  await tap(page, '#menu-play');
  await page.waitForFunction((n) => { const s = (window as any).__severgrow.space(); return !!s && s.visible && s.redraws > n; }, before?.redraws ?? 0, { timeout: 10_000 });
  await page.waitForTimeout(400);
  const copies = await page.evaluate(() => (window as any).__copies as number);
  assert.equal(copies, 0, `opening PLAY copied ${copies} screen-sized pictures between canvases`);
  pass('opening PLAY copies no screen-sized picture', `redraws ${before?.redraws ?? 0} -> ${(await space(page))?.redraws}`);

  // 2. Both layers painted, each covering the screen.
  const layers = await layerStars(page);
  assert.equal(layers.length, 2, 'two star layers');
  for (const [i, l] of layers.entries()) {
    assert(l.lit > 200, `layer ${i} carries stars (${l.lit} lit pixels)`);
    assert(l.cover, `layer ${i} covers the screen`);
  }
  pass('both star layers are painted and cover the screen', layers.map((l) => `${l.width}x${l.height}: ${l.lit} star px`).join(', '));

  // 3. The stars show on screen: now, after a hide and show with no redraw, and after leaving PLAY.
  const shown = await shownStars(page);
  assert(shown > SHOWN_MIN, `the stars show behind PLAY (${shown} bright pixels)`);
  pass('the stars show behind PLAY', `${shown} bright pixels`);
  // The control: the same screenshot with the backdrop hidden is blank, so the count above is stars.
  await page.evaluate(() => { document.getElementById('space-backdrop')!.style.visibility = 'hidden'; });
  const none = await shownStars(page);
  await page.evaluate(() => { document.getElementById('space-backdrop')!.style.visibility = ''; });
  assert(none < 5, `with the backdrop hidden the screenshot is blank (${none} bright pixels)`);
  pass('control: with the backdrop hidden the screenshot is blank', `${none} bright pixels`);

  const drawn = (await space(page))!.redraws;
  await page.evaluate(async () => {
    const root = document.getElementById('space-backdrop')!;
    root.style.display = 'none';
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    root.style.display = '';
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  assert.equal((await space(page))!.redraws, drawn, 'hiding and showing the backdrop draws nothing');
  const again = await shownStars(page);
  assert(again > SHOWN_MIN, `the stars still show after the backdrop is hidden and shown (${again} bright pixels)`);
  pass('the stars still show after a hide and show with no redraw', `${again} bright pixels`);

  await tap(page, '#play-back');
  await page.waitForTimeout(1500);
  await page.evaluate(() => { (window as any).__copies = 0; });
  const back = await space(page);
  await tap(page, '#menu-play');
  await page.waitForFunction((n) => { const s = (window as any).__severgrow.space(); return !!s && s.visible && s.redraws >= n; }, back?.redraws ?? 0, { timeout: 10_000 });
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => (window as any).__copies as number), 0, 'opening PLAY a second time copies nothing');
  const third = await shownStars(page);
  assert(third > SHOWN_MIN, `the stars show behind PLAY opened a second time (${third} bright pixels)`);
  pass('PLAY opened a second time: no copy, the stars show', `${third} bright pixels`);

  // 4. ONE SKY, ONE GROUND on every screen before a match (2026-12-21): Practice used to lose the
  // stars and sit on a greyer page, and Play online on a third shade of its own.
  const ground = () => page.evaluate(() => {
    const own = [...document.querySelectorAll<HTMLElement>('#menu, #play-menu, #levels, #online-hub')].filter((e) => !e.hidden && e.checkVisibility());
    return { stars: (window as any).__severgrow.space()?.visible === true, page: getComputedStyle(document.getElementById('texture')!).backgroundColor, own: own.map((e) => getComputedStyle(e).backgroundColor) };
  });
  await tap(page, '#menu-new');
  await page.waitForSelector('#levels:not([hidden])');
  await page.waitForTimeout(900);
  assert.deepEqual(await ground(), { stars: true, page: 'rgb(14, 15, 16)', own: ['rgba(0, 0, 0, 0)'] }, 'Practice stands on the same sky as PLAY');
  const practice = await shownStars(page);
  assert(practice > SHOWN_MIN, `the stars show behind Practice (${practice} bright pixels)`);
  pass('Practice keeps the stars and the ground of PLAY', `${practice} bright pixels`);

  // WebKit reports a ResizeObserver notice that is not a page fault (see back-gesture.ts).
  assert.deepEqual(errors.filter((e) => !(ENGINE === 'webkit' && /ResizeObserver loop completed with undelivered notifications/.test(e))), [], 'no page errors');
  pass('no page errors');
} finally {
  await browser.close();
  await closePreview(served.server);
}
process.exit(0);
