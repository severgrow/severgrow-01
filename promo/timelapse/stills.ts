// One real still for each shot of the storyboard, with the board's place measured beside it.
//   tsx stills.ts <work> <out> [shot ids...]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { launch, open, readGame, resume, serve } from './old-build.js';
import { measure } from './stage.js';

const [work = '', out = '', ...only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
type Shot = { id: string; build: string; game?: string; h?: number; w?: number; route?: string; query?: string; desktop?: boolean; wait?: number;
  store?: Record<string, string>; before?: (context: any, page: any) => Promise<void>; act?: (page: any, game: any) => Promise<void> };
const hook = (page: any, action: unknown) => page.evaluate((a: unknown) => (window as any).__severgrow.playFor(a, 0), action);
const idle = (page: any) => page.waitForFunction(() => { const g = (window as any).__severgrow; return !!g?.state?.() && !g.busy(); }, undefined, { timeout: 15000 });
const after = (ms: number) => async (page: any, game: any) => { await idle(page); await hook(page, game.play); await page.waitForTimeout(ms); };

export const SHOTS: Shot[] = [
  ...['hook-a', 'hook-b', 'hook-c', 'hook-d'].flatMap((g) => [{ id: `${g}-0`, build: 'now', game: g }, { id: `${g}-1`, build: 'now', game: g, act: after(700) }]),
  ...['win-a', 'win-b', 'win-c'].flatMap((g) => [{ id: `${g}-0`, build: 'now', game: g }, { id: `${g}-1`, build: 'now', game: g, act: after(500) }, { id: `${g}-2`, build: 'now', game: g, act: after(4500) }]),
  ...['d01-mycelium', 'd01-themes', 'd01-onelook', 'd01-soil', 'd02-fire', 'd02-vines', 'd02-lawn', 'd02-draw', 'd02-seed', 'd03-fruit', 'd04-homes', 'd04-turned',
    'd06-futasaku', 'd06-bomb', 'd07-tactile', 'd08-led', 'd08-art', 'd10-homes', 'd11-rules04', 'd36-075', 'd45-forest', 'd76-one', 'now'].map((id) => ({ id, build: id, game: id })),
  { id: 'd05-v3', build: 'd05-v3life', game: 'd05-v3life', query: '?design=v3', wait: 3500 },
  { id: 'd05-v2', build: 'd05-design', game: 'd05-design', query: '?design=1', wait: 3000 },
  { id: 'x-depth', build: 'x-depth', game: 'x-depth', route: '/test/' },
  ...[50, 60, 70].map((n) => ({ id: `x-campaign-${n}`, build: 'x-campaign', game: `x-campaign-${n}` })),
];

// ---- the shots that need more than a saved game ----
/** The real planet, names removed before it was ever saved (planet/real-tiles.json), as it stood on that day. */
const planetOn = (until: string) => {
  const w = JSON.parse(readFileSync(`${work}/planet/real-tiles.json`, 'utf8'));
  const claims = w.claims.filter((c: any) => c.claimedAt <= Date.parse(until)).map((c: any) => ({ ...c, ownerId: c.owner, ownerName: '', ownerTag: '', ownerLevel: null }));
  return { ok: true, world: { version: w.version, revision: 1, cost: w.cost, challengeStake: w.challengeStake, saleReturn: w.saleReturn, growAnywhere: w.growAnywhere, cells: w.cells, claims, disputes: [], rankings: [] } };
};
const withPlanet = (until: string, extra?: (page: any) => Promise<void>) => async (context: any, page: any) => {
  const body = JSON.stringify(planetOn(until));
  await context.route(/127\.0\.0\.1:9\/v1\/world(\?.*)?$/, (r: any) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body }));
  await extra?.(page);
};
const openPlanet = async (page: any) => { await page.locator('#menu-world').click({ timeout: 8000 }); await page.waitForTimeout(3000); };
/** Pull back until the whole globe is in view, with the wheel, as a player does. */
const wholePlanet = async (page: any) => {
  await openPlanet(page);
  await page.mouse.move(215, 430);
  for (let i = 0; i < 14; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(90); }
  await page.waitForTimeout(1500);
};
SHOTS.push(
  { id: 'x-planet', build: 'd35-planet', route: '/test/', before: withPlanet('2026-11-04T01:00Z'), act: wholePlanet },
  { id: 'x-planet-now', build: 'now', route: '/', before: withPlanet('2026-12-31T23:00Z'), act: wholePlanet },
  // iPhone Safari's toolbars make 100vh taller than the window's own height. That is the whole bug, so that is all we set up.
  { id: 'x-egg', build: 'x-egg', route: '/test/', before: withPlanet('2026-11-04T15:20Z', (page) => page.addInitScript(() => { const h = 640; Object.defineProperty(window, 'innerHeight', { get: () => h }); })), act: wholePlanet },
  // a page the browser had kept, asking for files the newer deploy had removed
  { id: 'x-naked-both', build: 'x-naked', before: async (c) => { await c.route(/assets\/.*\.(css|js)$/, (r: any) => r.fulfill({ status: 404, body: '' })); } },
  { id: 'x-naked-css', build: 'x-naked', game: 'x-naked', before: async (c) => { await c.route(/assets\/.*\.css$/, (r: any) => r.fulfill({ status: 404, body: '' })); } },
  ...[150, 300, 450, 600].map((ms) => ({ id: `cut-${ms}`, build: 'now', game: 'hook-a', act: after(ms) })),
  ...[2500, 6500, 8500].map((ms) => ({ id: `won-${ms}`, build: 'now', game: 'win-a', act: after(ms) })),
  { id: 'x-replay', build: 'x-replay', game: 'x-replay-end', act: async (page, game) => {
    await idle(page); await hook(page, game.play);
    await page.waitForFunction(() => { const b = document.getElementById('go-replay'); return !!b && !b.hidden && !!b.offsetParent; }, undefined, { timeout: 20000 });
    await page.evaluate(() => document.getElementById('go-replay')!.click()); await page.waitForTimeout(6000);
  } },
  { id: 'x-daily', build: 'd27-daily', before: async (_c, page) => { await page.clock.setFixedTime(Date.parse('2026-10-29T12:00:00Z')); }, act: async (page) => {
    await page.waitForFunction(() => (window as any).__severgrow?.ready?.() === true, undefined, { timeout: 15000 });
    await page.evaluate(() => document.getElementById('menu-play')!.click()); await page.waitForTimeout(500);
    await page.evaluate(() => document.getElementById('menu-daily')!.click()); await page.waitForTimeout(1500);
    await page.evaluate(() => (document.querySelector('#daily-actions button') as HTMLButtonElement)?.click()); await page.waitForTimeout(1800);
  } },
);

// the exact commits whose messages are shown on screen
SHOTS.push({ id: 'd01-severgrow', build: 'd01-severgrow', game: 'd01-severgrow', h: 1300 },
  // wait for the big DRAW word to leave the board
  ...['d06-name', 'd06-fruitbomb'].map((id) => ({ id, build: id, game: id, act: async (page: any) => { await page.locator('#deck').click(); await page.waitForTimeout(3000); await page.locator(id === 'd06-name' ? '#hand button >> nth=1' : '#hand button >> nth=-1').click(); await page.waitForTimeout(1500); } })),
  { id: 'd45-086', build: 'd45-086', game: 'd45-086', wait: 6500 },
  { id: 'x-v3last', build: 'x-v3last', game: 'x-v3last', query: '?skin-preview=v3', wait: 3500 },
  { id: 'wide-d01-mycelium', build: 'd01-mycelium', game: 'd01-mycelium', desktop: true, h: 960 },
  ...['d04-tree', 'd04-turn', 'd15-campaign', 'd27-daily', 'd34-globe', 'd35-planet', 'd38-desk', 'd45-skin', 'd55-kingdom', 'd83-depth'].map((id) => ({ id, build: id, game: id })),
  // the day a line of cards could be drawn on the board with a finger: a real finger drag, held half way
  { id: 'x-lines', build: 'd02-draw', game: 'x-lines', act: async (page) => {
    await page.getByRole('button', { name: 'Grow a line of 4' }).click(); await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Got it' }).click().catch(() => {}); await page.waitForTimeout(700);
    const at = (key: string) => page.evaluate((k: string) => { const r = document.querySelector(`#board .hex-cell[data-key="${k}"]`)!.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, key);
    const [from, to] = [await at('-3,3'), await at('0,3')];
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * i / 12, y: from.y + (to.y - from.y) * i / 12 }] }); await page.waitForTimeout(40); }
    await page.waitForTimeout(500);
    fits['x-lines-drag'] = await measure(page); await page.screenshot({ path: `${out}/x-lines-drag.png` });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(900);
  } },
  ...['d04-tree', 'd08-led', 'd45-forest'].map((id) => ({ id: `wide-${id}`, build: id, game: id, desktop: true })),
  { id: 'wide-now', build: 'now', game: 'now', desktop: true, wait: 5000, before: withPlanet('2026-12-31T23:00Z') },
  { id: 'wide-cut', build: 'now', game: 'hook-a', desktop: true, wait: 5000, before: withPlanet('2026-12-31T23:00Z'), act: after(450) },
);

const browser = await launch();
const fits: Record<string, unknown> = {};
const one = async (s: Shot) => {
  const site = await serve(`${work}/builds/${s.build}`);
  const game = s.game ? readGame(`${work}/games/${s.game}.json`) : null;
  const { context, page, errors } = await open(browser, site.port, {
    ...(s.before ? { before: s.before } : {}),
    width: s.w ?? (s.desktop ? 1280 : 430), height: s.h ?? (s.desktop ? 720 : 860), scale: 2.5, touch: !s.desktop, save: game, store: { ...(game?.store ?? {}), ...(s.store ?? {}) },
    ...(s.route ? { route: s.route } : {}), ...(s.query ? { query: s.query } : {}),
  });
  try {
    if (game) await resume(page);
    await page.waitForTimeout(s.wait ?? 2200);
    if (s.act) await s.act(page, game);
    const fit = await measure(page);
    await page.screenshot({ path: `${out}/${s.id}.png` });
    fits[s.id] = fit;
    console.log(s.id, fit ? `y${fit.y.toFixed(0)} hex${fit.hex.toFixed(1)} n${fit.n}` : 'no board', errors[0] ?? '');
  } catch (e) { console.log('FAIL', s.id, String(e).slice(0, 220)); }
  await context.close(); site.close();
};
const queue = SHOTS.filter((s) => !only.length || only.some((o) => s.id.startsWith(o)));
await Promise.all([1, 2, 3, 4].map(async () => { for (let s; (s = queue.shift());) await one(s); }));
await browser.close();
let old = {}; try { old = JSON.parse(readFileSync(`${out}/fits.json`, 'utf8')); } catch { /* first run */ }
writeFileSync(`${out}/fits.json`, JSON.stringify({ ...old, ...fits }, null, 1));
