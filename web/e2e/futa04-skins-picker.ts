// Browser proof for the Skins pane on /test/ and the public root.
// FUTA_DIST=/tmp/picker-dist npx tsx web/e2e/futa04-skins-picker.ts
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { CDPSession, Page } from 'playwright-core';
import { productFixture } from './helpers/product-fixture.js';
import { answerOwnedSkins } from './helpers/owned-skins.js';
import { WORLD_VERSION, seenWorld } from '../../server/src/world.js';
import { CAMPAIGN_LEVELS } from '../../src/campaign/levels.js';

const OUT = process.env.PICKER_SHOTS ?? '/tmp/picker-final';
mkdirSync(OUT, { recursive: true });

const me = '11111111-1111-4111-8111-111111111111';
const claim = (cellId: string, skin: 'forest' | 'ash' | 'water' | 'toxic' | 'cap' | 'dune' | 'sakura' | 'void') => ({
  cellId, ownerId: me, ownerName: 'Cedar', ownerLevel: 3, ownerTag: '',
  colour: '#c0247e', claimedAt: 1, skin,
});
const world = {
  version: WORLD_VERSION, revision: 1, cost: 100, challengeStake: 0,
  // Owner, 2026-12-03: the new sets wear the planet too (the 4 x 2 /test atlas, plain tiles).
  cells: seenWorld(['0,0', '1,0', '0,1', '1,-1']),
  claims: [claim('0,0', 'forest'), claim('1,0', 'water'), claim('0,1', 'sakura'), claim('1,-1', 'void')],
};
const EVERY_CLEAR = CAMPAIGN_LEVELS.map((level) => level.id);
const fixture = await productFixture({ offlineApiPort: 65530 });
const browser = await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

/** The seeds, written under every prefix the built channel might read. `addInitScript` runs BEFORE
 *  the bundle patches `Storage.prototype`, so these are raw keys: the futa04 product reads `main2:`,
 *  the 0.5 line's /test/ reads `futa05-test:`, and a preview host reads `futa04:`. Writing all three
 *  makes the same proof run against either build without knowing which one `dist` holds. */
const PREFIXES = ['main2:', 'futa05:', 'futa05-test:', 'futa04:'];
const seed = (page: Page, entries: Record<string, string>) =>
  page.addInitScript(({ entries, prefixes }) => {
    for (const prefix of prefixes) for (const [key, value] of Object.entries(entries)) localStorage.setItem(prefix + key, value);
  }, { entries, prefixes: PREFIXES });

const init = async (page: import('playwright-core').Page) => {
  // ...and owns the sets the shop sells (owner, 2026-12-03): this proof is about the picker itself.
  await answerOwnedSkins(page);
  await seed(page, {
    'severgrow.settings.v1': JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, reduceMotion: false }),
    'severgrow.unlocks.v1': 'all', // a device that had played before: every mode is on its menu
    'severgrow.duel.identity.v1': JSON.stringify({
      token: 'picker-token', playerId: '11111111-1111-4111-8111-111111111111', displayName: 'Cedar', kind: 'account',
    }),
    'futasaku.world.last.v1': JSON.stringify(world),
    // Match sets are earned in the campaign (owner, 2026-12-03: the campaign's own pairs; Void at
    // level 100). This proof is about the picker itself, so the account has cleared every level;
    // the locks are pinned in web/tests/skin-locks.test.ts.
    'severgrow.campaign.progress.v3': JSON.stringify({ unlocked: 100, completed: EVERY_CLEAR, best: {} }),
  });
};

/** Open the Planet and its SKINS pane, without any real API. */
const openSkins = async (page: Page, route = '/test/') => {
  await page.goto(fixture.origin + route, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as any).__severgrow?.ready?.() === true, undefined, { timeout: 60_000 });
  await page.locator('#menu-world').waitFor({ state: 'visible', timeout: 60_000 });
  await page.evaluate(() => (document.getElementById('menu-world') as HTMLElement).click());
  await page.waitForFunction(() => {
    const el = document.getElementById('online-world-menu');
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
  }, undefined, { timeout: 60_000 });
  // UNDER HEAVY MACHINE LOAD the key row's own entrance can keep Playwright's stability check
  // waiting; the product's handlers are what matters, so tap the two chrome keys in the page and
  // wait for the row to be OPEN (the same state territory-colours.ts uses).
  await page.evaluate(() => (document.getElementById('online-world-menu') as HTMLElement).click());
  await page.waitForFunction(() => document.getElementById('online-world-keys')?.classList.contains('open') === true, undefined, { timeout: 60_000 });
  await page.evaluate(() => (document.getElementById('world-key-colour') as HTMLElement).click());
  await page.waitForFunction(() => document.querySelector<HTMLElement>('#online-world-panel')?.dataset.pane === 'colour', undefined, { timeout: 60_000 });
  await page.locator('#world-skin-switch').waitFor({ state: 'visible', timeout: 60_000 });
};

const errors: string[] = [];
/**
 * Screenshots through CDP: `Page.captureScreenshot` grabs the viewport without Playwright's
 * "wait for the element to be stable" gate. On a busy machine the living map keeps the panel's
 * composited layer moving, so the ordinary screenshot path can wait forever even though the UI is
 * settled and readable. This is a test harness detail, not a change to the product.
 */
const sessions = new WeakMap<Page, Promise<CDPSession>>();
const shot = async (page: Page, path: string) => {
  let session = sessions.get(page);
  if (!session) {
    session = page.context().newCDPSession(page);
    sessions.set(page, session);
  }
  const cdp = await session;
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  writeFileSync(path, Buffer.from(data, 'base64'));
};
try {
  // ---- PHONE -----------------------------------------------------------------------------------
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  phone.on('pageerror', (e) => errors.push(`phone: ${e.message}`));
  await init(phone);
  await openSkins(phone);

  assert.equal(await phone.locator('#world-panel-title').textContent(), 'Skins', 'the window is SKINS');
  assert.equal(await phone.locator('#world-key-colour').getAttribute('aria-label'), 'Skins', 'the key is SKINS');
  const planetTiles = phone.locator('#world-skin-switch [data-group="planet"] .world-skin-tile');
  const gameTiles = phone.locator('#world-skin-switch [data-group="game"] .world-skin-tile');
  assert.equal(await planetTiles.count(), 8, 'all planet skins');
  assert.equal(await gameTiles.count(), 8, 'all match skins');
  for (const id of ['cap', 'dune', 'sakura', 'void']) {
    assert.equal(await planetTiles.locator(`xpath=self::*[@data-value="${id}"]`).count(), 1);
    assert.equal(await gameTiles.locator(`xpath=self::*[@data-value="${id}"]`).count(), 1);
  }
  for (const id of ['kingdom', 'dungeon', 'console', 'voxel', 'brushed', 'carrara', 'nero', 'hypnosis']) {
    assert.equal(await phone.locator(`#world-skin-switch [data-value="${id}"]`).count(), 0, `${id} is removed`);
  }
  // Owner names (2026-12-03): Garden, Volcano, Ocean, Toxic.
  assert.equal(await planetTiles.locator('xpath=self::*[@data-value="forest"]').getAttribute('aria-label').then((l) => /Garden/.test(l ?? '')), true, 'forest is called Garden');
  assert.equal(await phone.locator('#world-colour-sheet, #world-skin-switch [data-value="colour"]').count(), 0);
  for (const locator of [planetTiles.first(), gameTiles.first()]) {
    const box = await locator.boundingBox();
    assert.ok(box && box.height >= 44 && box.width >= 44, `a tile is a 44px+ target (${JSON.stringify(box)})`);
  }
  await shot(phone, `${OUT}/01-phone-skins.png`);
  // Sakura: one tap sets the land and the tiles; the /test globe reads the eight-set atlas. The server
  // takes the save (as the real one does after migration 0036); this fixture's API is otherwise offline.
  await phone.route('**/v1/world/skin**', (route) => route.request().method() === 'POST'
    ? route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, skin: (route.request().postDataJSON() as { skin: string }).skin }) })
    : route.continue());
  await phone.locator('#world-skin-switch [data-group="planet"] .world-skin-tile[data-value="sakura"]').click();
  assert.equal(await phone.locator('#world-skin-switch [data-group="planet"] .world-skin-value').textContent(), 'Land: Sakura');
  assert.ok(await phone.evaluate(() => performance.getEntriesByType('resource').some((e) => /planet-all-8/.test(e.name))), 'the /test globe loads the eight-set atlas');
  await shot(phone, `${OUT}/01b-phone-sakura.png`);
  await phone.locator('#world-skin-switch [data-group="planet"] .world-skin-tile[data-value="forest"]').click();

  await phone.locator('#world-skin-switch [data-group="game"] .world-skin-tile[data-value="dune"]').click();
  assert.equal(await phone.locator('#world-skin-switch [data-group="game"] .world-skin-value').textContent(), 'Tiles: Dune');

  // A real PLANET skin is one tap for both.
  await phone.locator('#world-skin-switch [data-group="planet"] .world-skin-tile[data-value="void"]').click();
  assert.equal(await phone.locator('#world-skin-switch [data-group="planet"] .world-skin-value').textContent(), 'Land: Void');
  assert.equal(await phone.locator('#world-skin-switch [data-group="game"] .world-skin-value').textContent(), 'Tiles: Void', 'one tap, both appearances');
  await shot(phone, `${OUT}/04-phone-two-states.png`);

  await phone.keyboard.press('Escape');
  await phone.locator('#online-world-panel').waitFor({ state: 'hidden' });
  await phone.close();

  // ---- DESKTOP ---------------------------------------------------------------------------------
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  desktop.on('pageerror', (e) => errors.push(`desktop: ${e.message}`));
  await init(desktop);
  await openSkins(desktop);
  await shot(desktop, `${OUT}/05-desktop-skins.png`);
  await desktop.close();

  // Guests on /test/ see an account prompt.
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  guest.on('pageerror', (e) => errors.push(`guest: ${e.message}`));
  await seed(guest, {
    'severgrow.unlocks.v1': 'all',
    'severgrow.settings.v1': JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, reduceMotion: false }),
    'futasaku.world.last.v1': JSON.stringify(world),
  });
  await openSkins(guest);
  const guestNote = guest.locator('#world-skin-switch .world-skin-locked');
  assert.equal(await guestNote.textContent(), 'Sign in to choose a skin.');
  assert.equal(await guest.locator('#world-skin-switch .world-skin-tile:visible').count(), 0);
  await shot(guest, `${OUT}/09-phone-guest.png`);
  await guest.close();

  const live = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  live.on('pageerror', (e) => errors.push(`live: ${e.message}`));
  await init(live);
  await openSkins(live, '/');
  // OWNER CHANGED THE RULE (2026-12-08, the 0.9 release): skins are live. The live address shows the
  // same picker as /test/. Until then this pinned "Skins are unavailable in this build." and no keys.
  assert.equal(await live.locator('#world-skin-switch .world-skin-locked').isVisible(), false, 'an account on live gets no prompt');
  assert.equal(await live.locator('#world-skin-switch [data-group="planet"] .world-skin-tile:visible').count(), 8, 'eight sets for the planet on live');
  assert.equal(await live.locator('#world-skin-switch [data-group="game"] .world-skin-tile:visible').count(), 8, 'eight sets for a match on live');
  assert.equal(await live.locator('#world-colour-sheet').count(), 0, 'no colour palette: skins only');
  await live.locator('#world-skin-switch [data-group="planet"] .world-skin-tile[data-value="void"]').click();
  assert.equal(await live.locator('#world-skin-switch [data-group="planet"] .world-skin-value').textContent(), 'Land: Void');
  await shot(live, `${OUT}/10-phone-live.png`);
  await live.close();

  assert.deepEqual(errors, [], errors.join('\n'));
  console.log('PASS Skins pane: phone and desktop options on /test/, guest gate, and the same picker on the live address');
} finally {
  await browser.close();
  await fixture.close();
}
