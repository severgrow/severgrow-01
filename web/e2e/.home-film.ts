// ONE UNBROKEN CAMERA, IN THE REAL GAME (owner, 2026-12-22: "You fly from the Planet down into your tile,
// and it becomes the match board. When you win, you rise back up"):
//   - PLAY keeps the globe, still: not one frame while the player chooses;
//   - a match opens: my home rides down on my land onto the board's home hex, at the board's size, flat side up,
//     never leaving it by a pixel; the board has one size from the first frame; then the globe is gone;
//   - a touch lands it sooner and is not lost;
//   - leaving the match, the board folds into my home, which rides the globe back up; the menu's keys work at once;
//   - the shuffle of a practice match waits until the board is down, and never comes after the player has left;
//   - Reduce motion: the board arrives as it always has.
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { WORLD_VERSION, seenWorld } from '../../server/src/world.js';
import { productFixture } from './helpers/product-fixture.js';

/** DESCENT.giveUpMs in web/src/descent/mount.ts (that file brings its styles, so it cannot be read here; web/tests/descent.test.ts holds the two together). */
const GIVE_UP_MS = 3200;

const WEBKIT = process.env.PW_ENGINE === 'webkit';
const ok = (what: string) => console.log(`  ok ${what}`);
const f = await productFixture();
const browser = WEBKIT ? await webkit.launch() : await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const me = '11111111-1111-4111-8111-111111111111';
const claims = ['0,0', '1,0', '0,1', '-1,0'].map((cellId) => ({ cellId, ownerId: me, ownerName: 'Cedar', ownerLevel: 1, ownerTag: '', colour: '#87b17e', claimedAt: 1, skin: 'forest' }));
const world = { version: WORLD_VERSION, revision: 1, cost: 100, challengeStake: 0, cells: seenWorld(claims.map((c) => c.cellId)), claims };

type Ride = { x: number; y: number; k: number; light: number; landX: number; landY: number; land: number; view: number };
type Snap = { frames: number; tilePx: number; flying: boolean; screenOf: (id: string) => { x: number; y: number } | null; centreTilt: number | null; mode: string };
declare global { interface Window { __lost: number } }

const open = async (route: string, o: { still?: boolean; width?: number; height?: number } = {}) => {
  const width = o.width ?? 390, height = o.height ?? 844, phone = width < 700;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, recordVideo: { dir: process.env.VID!, size: { width, height } }, ...(phone ? { hasTouch: true, ...(WEBKIT ? {} : { isMobile: true }) } : {}) });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => { if (!/due to access control checks/.test(String(e))) errors.push(String(e)); });
  await page.route(/\/v1\/world(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, world }) }));
  await page.addInitScript(({ me, world, still }) => {
    (window as unknown as Record<string, unknown>).__name = (fn: unknown) => fn;
    for (const x of ['', 'futa05-test:', 'futa05:']) {
      localStorage.setItem(`${x}severgrow.settings.v1`, JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, vibration: false, reduceMotion: still }));
      localStorage.setItem(`${x}severgrow.duel.identity.v1`, JSON.stringify({ token: 'mock', playerId: me, displayName: 'Cedar', kind: 'account' }));
      localStorage.setItem(`${x}futasaku.world.last.v1`, JSON.stringify(world));
    }
    // graphics given back to the system
    window.__lost = 0;
    const get = WebGLRenderingContext.prototype.getExtension as (this: WebGLRenderingContext, name: string) => { loseContext?: () => void } | null;
    (WebGLRenderingContext.prototype as unknown as { getExtension: typeof get }).getExtension = function (name) {
      const ext = get.call(this, name), lose = ext?.loseContext;
      if (name === 'WEBGL_lose_context' && ext && lose) ext.loseContext = () => { window.__lost++; lose.call(ext); };
      return ext;
    };
  }, { me, world, still: o.still ?? false });
  await page.goto(f.origin + route);
  await page.waitForFunction('window.__severgrow?.ready?.()');
  await page.waitForFunction(() => document.querySelector<HTMLElement>('.planet-canvas')?.dataset.planetReady === 'true', undefined, { timeout: 30_000 });
  return { context, page, errors };
};
const snap = (page: Page) => page.evaluate(() => { const s = (window.__severgrow as unknown as { planet: () => Snap | null }).planet(); return s ? { frames: s.frames, tilePx: s.tilePx, flying: s.flying, home: s.screenOf('0,0'), tilt: s.centreTilt } : null; });
const start = async (page: Page) => { await page.click('#menu-play'); await page.waitForSelector('#menu-campaign:visible'); };


const t0 = Date.now(); const { context, page } = await open('/test/', { width: 390, height: 844 });
await start(page); await page.waitForTimeout(900); console.log('DOWN', (Date.now() - t0) / 1000); await page.click('#menu-campaign');
await page.waitForFunction(() => document.getElementById('game')!.dataset.arrival === 'landed' && !document.querySelector('.descent'), undefined, { timeout: 40000, polling: 100 });
await page.waitForTimeout(3500);
await page.click('#hud-menu'); await page.waitForTimeout(900); const at = (Date.now() - t0) / 1000; if (process.env.STAY) await page.waitForTimeout(100); await page.click('#gm-main');
await page.waitForTimeout(6000); const v = page.video()!; await page.close(); await context.close(); console.log('AT', at, await v.path()); await browser.close(); await f.close();