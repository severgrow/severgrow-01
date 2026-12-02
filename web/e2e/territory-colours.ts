// Existing owner colours still render while the Colour picker is hidden.
// PW_CHROMIUM=/path/to/chromium npx tsx web/e2e/territory-colours.ts
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { DEFAULT_SERVER_CONFIG } from '../../server/src/config.js';
import { chainRouters } from '../../server/src/feedback/feedback.js';
import { createHttpServer } from '../../server/src/http.js';
import { createWorldEconomyRouter } from '../../server/src/seeds/router.js';
import { MemoryWorldEconomyStore } from '../../server/src/seeds/memory.js';
import { WorldEconomyService } from '../../server/src/seeds/service.js';
import { MatchService } from '../../server/src/service.js';
import { MemoryStorage } from '../../server/src/storage/memory.js';
import { createTerritoryChatRouter, memoryTerritoryChatStore } from '../../server/src/chat/territory.js';
import { TILE_COLOURS } from '../../src/tile-colours.js';
import { seedSettings } from './helpers/settings-seed.js';

const CHROME = process.env.PW_CHROMIUM ?? undefined;
const OUT = new URL('../../docs/screens/territory-colours/', import.meta.url).pathname;
let failed = 0;
const check = (name: string, ok: boolean, note = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};

const storage = new MemoryStorage();
const config = { ...DEFAULT_SERVER_CONFIG, corsOrigins: ['*'] };
const store = new MemoryWorldEconomyStore();
const economy = new WorldEconomyService(store, storage);
const service = new MatchService({ storage, config, economy });
const api = createHttpServer({ service, config, live: chainRouters(createTerritoryChatRouter({ store: memoryTerritoryChatStore(storage), service, storage }), createWorldEconomyRouter({ economy, authenticate: (t) => service.authenticate(t) })) });
await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
const apiBase = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;

const guestOf = async () => (await (await fetch(`${apiBase}/v1/guests`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json()) as { token: string; player: { id: string; displayName: string | null; kind: string } };
const fund = (playerId: string, n: number) => store.adminAdjustSeeds({ playerId, delta: n * 100, reason: 'e2e', actorId: 'e2e', requestId: `fund-${playerId}-${n}`, now: Date.now() });
const others = await Promise.all([guestOf(), guestOf()]);
const patches = [['0,0', '1,0', '2,0'], ['-5,3', '-4,3', '-4,4']];
for (const [i, g] of others.entries()) {
  await fund(g.player.id, patches[i]!.length);
  for (const [j, cell] of patches[i]!.entries()) await store.claim(g.player.id, cell, `other-${i}-${j}-req`, Date.now() - (10 - j) * 60_000);
}
const me = await guestOf();
await fund(me.player.id, 3);
await store.claim(me.player.id, '-2,-4', 'colours-owned-1', Date.now());
await store.claim(me.player.id, '-1,-4', 'colours-owned-2', Date.now());
await store.acknowledgeInvitation(me.player.id);
const savedColour = TILE_COLOURS[6]!;
await store.setColourChoice(me.player.id, savedColour.id, Date.now());
const identity = JSON.stringify({ token: me.token, playerId: me.player.id, displayName: me.player.displayName, kind: me.player.kind });

if (process.env.SKIP_BUILD !== '1') await new Promise<void>((resolve, reject) => {
  const child = spawn(process.execPath, ['./node_modules/vite/bin/vite.js', 'build', '--config', 'web/vite.config.ts'], {
    env: { ...process.env, CHANNEL: 'futa04', VITE_DUEL_API_URL: apiBase, VITE_SUPABASE_URL: 'http://127.0.0.1:9', VITE_SUPABASE_ANON_KEY: 'local-e2e-anon-key' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let err = '';
  child.stderr.on('data', (d) => (err += String(d)));
  child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`build failed: ${err}`))));
});
const web = await preview({ configFile: 'web/vite.config.ts', preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
const origin = web.resolvedUrls?.local?.[0]?.replace(/\/$/, '') ?? '';

const browser = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
try {
  mkdirSync(OUT, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const page = await context.newPage();
  await page.addInitScript((raw) => {
    for (const prefix of ['', 'main2:', 'futa04:']) localStorage.setItem(`${prefix}severgrow.duel.identity.v1`, raw);
  }, identity);
  await seedSettings(page, { sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, speed: 'skip', reduceMotion: false, eyeCandy: false });
  await page.goto(origin + '/');
  await page.waitForFunction(() => (window as any).__severgrow?.ready?.() === true, undefined, { timeout: 30_000 });
  await page.click('#menu-world');
  await page.waitForSelector('.world-hex.mine', { timeout: 20_000 });
  await page.waitForTimeout(800);

  // ---- 1. the wire: every claim wears one of the twenty ----
  const world = await (await fetch(`${apiBase}/v1/world`)).json() as { world: { claims: { colour: string; ownerId: string }[] } };
  const palette = TILE_COLOURS.map((colour) => colour.css);
  check('every claim on the map carries a palette colour', world.world.claims.every((claim) => palette.includes(claim.colour)), `${world.world.claims.length} claims`);
  const owned = world.world.claims.filter(claim => claim.ownerId === me.player.id);
  check('an existing saved colour still applies to owned tiles', owned.length === 2 && owned.every(claim => claim.colour === savedColour.css));

  // ---- 1b. the two "less plain" additions are actually painted ----
  const faces = await page.evaluate(() => [...document.querySelectorAll<SVGPathElement>('.world-hex-face')]
    .filter((el) => el.classList.contains('held') || el.classList.contains('mine'))
    // CSSOM serialises url(#id) as url("#id"); normalise before comparing.
    .map((el) => ({
      cell: el.getAttribute('data-cell-id') ?? '',
      fill: el.style.fill.replace(/"/g, ''),
      stroke: el.style.stroke.replace(/"/g, ''),
    })));
  check('every held tile carries the top-left rim highlight', faces.length > 0 && faces.every((f) => f.stroke === 'url(#world-rim)'), `${faces.length} faces`);
  check('every held tile uses a per-cell jitter band gradient', faces.every((f) => /^url\(#world-face-\d+\)$/.test(f.fill)));
  const mineBands = faces.filter((f) => f.cell === '-2,-4' || f.cell === '-1,-4').map((f) => f.fill);
  check('my two tiles are drawn with two different bands of the same colour', mineBands.length === 2 && new Set(mineBands).size === 2, mineBands.join(' '));

  await page.click('#online-world-menu');
  await page.click('#world-key-colour');
  await page.waitForSelector('#world-skin-switch');
  check('the public Skins pane has no colour controls', (await page.locator('#world-colour-sheet, #world-skin-switch button').count()) === 0);
  await page.setViewportSize({ width: 320, height: 568 });
  check('the controls stay unavailable at a narrow viewport', await page.locator('.world-skin-locked').isVisible());
  await page.screenshot({path: `${OUT}/skins-with-existing-colours.png`});
  if (failed) process.exitCode = 1;
} finally {
  await browser.close();
  await web.close();
  await new Promise<void>((resolve) => api.close(() => resolve()));
}
