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
import { chromium, type Page } from 'playwright-core';
import { launchIphoneEngine } from './helpers/iphone-engine.js';
import { WORLD_VERSION, seenWorld } from '../../server/src/world.js';
import { productFixture } from './helpers/product-fixture.js';

/** DESCENT.giveUpMs in web/src/descent/mount.ts (that file brings its styles, so it cannot be read here; web/tests/descent.test.ts holds the two together). */
const GIVE_UP_MS = 3200;

const WEBKIT = process.env.PW_ENGINE === 'webkit';
const ok = (what: string) => console.log(`  ok ${what}`);
const f = await productFixture();
const browser = WEBKIT ? await launchIphoneEngine() : await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const me = '11111111-1111-4111-8111-111111111111';
const claims = ['0,0', '1,0', '0,1', '-1,0'].map((cellId) => ({ cellId, ownerId: me, ownerName: 'Cedar', ownerLevel: 1, ownerTag: '', colour: '#87b17e', claimedAt: 1, skin: 'forest' }));
const world = { version: WORLD_VERSION, revision: 1, cost: 100, challengeStake: 0, cells: seenWorld(claims.map((c) => c.cellId)), claims };

type Ride = { x: number; y: number; k: number; /** its height's own scale: the ground it lies on leans away */ ky: number; light: number; landX: number; landY: number; land: number; view: number };
type Snap = { frames: number; tilePx: number; flying: boolean; screenOf: (id: string) => { x: number; y: number } | null; centreTilt: number | null; mode: string };
declare global { interface Window { __lost: number } }

const open = async (route: string, o: { still?: boolean; width?: number; height?: number } = {}) => {
  const width = o.width ?? 390, height = o.height ?? 844, phone = width < 700;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, ...(phone ? { hasTouch: true, ...(WEBKIT ? {} : { isMobile: true }) } : {}) });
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

const descent = async (width: number, height: number) => {
  const name = `${width}x${height}`;
  const { context, page, errors } = await open('/', { width, height });
  await start(page);
  await page.waitForTimeout(1100);
  const kept = await snap(page);
  assert.ok(kept, `${name}: PLAY keeps the globe`);
  await page.waitForTimeout(700);
  assert.equal((await snap(page))!.frames, kept.frames, `${name}: and it draws nothing while it waits`);
  ok(`${name}: the globe waits behind PLAY without a frame`);

  await page.evaluate(() => { // the flight's last frame, read in the page: the globe is let go of right after it
    const read = () => (window.__severgrow as unknown as { planet: () => Snap | null }).planet();
    (window as unknown as { __land: unknown }).__land = null;
    const hex = () => { const b = [...document.querySelectorAll('#board .hex-cell')].map((c) => c.querySelector('.hex')!.getBoundingClientRect()).sort((x, y) => y.y - x.y)[0]!; return { x: b.x + b.width / 2, y: b.y + b.height / 2, h: b.height }; };
    (window as unknown as { __most: number }).__most = 0;
    // Noted in the page: on a slow machine the whole flight can be over before a second trip here asks about it.
    const v = window as unknown as { __deaf: string; __dark: string | null };
    const air = ((window as unknown as { __air: { from: number; ms: number } }).__air = { from: 0, ms: 0 });
    new MutationObserver(() => { const d = document.querySelector('.descent'); if (d && !air.from) air.from = performance.now(); if (d?.classList.contains('is-landed') && !air.ms) air.ms = performance.now() - air.from; }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    new MutationObserver(() => { const d = document.querySelector('.descent'); if (d && !v.__deaf) v.__deaf = getComputedStyle(d).pointerEvents; }).observe(document.body, { subtree: true, childList: true });
    window.addEventListener('futasaku:cockpit-moved', () => { if (document.getElementById('game')!.dataset.arrival === 'landed') v.__dark ??= getComputedStyle(document.getElementById('board-wrap')!).opacity; });
    // It is never in the page without a place: seen as it is put there, not a frame later.
    new MutationObserver((all) => { for (const m of all) for (const n of m.addedNodes) if ((n as Element).classList?.contains('descent-home')) (window as unknown as { __put: string[] }).__put.push((n as HTMLElement).style.transform); }).observe(document.getElementById('board-wrap')!.parentElement!, { childList: true });
    (window as unknown as { __put: string[] }).__put = [];
    // The home that rides down, against my land and the board, in every frame of the flight.
    const rides = ((window as unknown as { __ride: Ride[] }).__ride = []) as Ride[];
    const riding = () => {
      const tile = document.querySelector<HTMLElement>('.descent-home'), s = read(), at = s?.screenOf('0,0');
      if (!tile || !s || !at) return;
      const [x, y, k, ky = k] = tile.style.transform.match(/-?[\d.]+/g)!.map(Number) as [number, number, number, number?];
      rides.push({ x, y, k, ky, light: Number(tile.style.opacity), landX: at.x, landY: at.y, land: s.tilePx, view: (document.getElementById('board') as unknown as SVGSVGElement).viewBox.baseVal.width });
    };
    // Every placement as it is made (the globe has just drawn the same ground): a look once a frame misses some on a slow machine.
    new MutationObserver((all) => { if (all.some((m) => (m.target as Element).classList.contains('descent-home') || [...m.addedNodes].some((n) => (n as Element).classList?.contains('descent-home')))) riding(); }).observe(document.getElementById('board-wrap')!.parentElement!, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    const tick = () => { const w = window as unknown as { __most: number }; w.__most = Math.max(w.__most, document.querySelectorAll('.planet-canvas').length); requestAnimationFrame(tick); };
    // Read the moment the page says it has landed (this runs right after the globe has drawn that frame). Read once
    // a frame instead, a slow machine let go of the globe before the next look, and an earlier frame was measured.
    new MutationObserver(() => {
      const w = window as unknown as { __land: unknown }, s = read();
      if (!w.__land && s && document.querySelector('.descent.is-landed')) { setTimeout(() => { const l = read(); if (l) (w as unknown as { __after: number }).__after = l.frames - s.frames; }, 250); w.__land = { home: s.screenOf('0,0'), tile: s.tilePx, tilt: s.centreTilt, flying: s.flying, hex: hex() }; }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
    tick();
  });
  await page.click('#menu-campaign');
  await page.waitForFunction(() => document.getElementById('game')!.dataset.arrival === 'landed' && !document.querySelector('.descent'), undefined, { timeout: 22_000, polling: 100 });
  const seen = await page.evaluate(() => { const w = window as unknown as { __deaf: string; __dark: string | null; __after?: number }; return { deaf: w.__deaf, lit: w.__dark, after: w.__after ?? 0 }; });
  assert.equal(seen.deaf, 'none', `${name}: the globe hears no tap`);
  assert.equal(seen.lit, '1', `${name}: the board is fully lit before anything else is built`);
  assert.equal(seen.after, 0, `${name}: once landed the globe draws nothing more`);
  const land = await page.evaluate(() => (window as unknown as { __land: { home: { x: number; y: number }; tile: number; tilt: number; flying: boolean; hex: { x: number; y: number; h: number } } }).__land);
  const hex = land.hex;
  assert.ok(Math.hypot(land.home.x - hex.x, land.home.y - hex.y) < 3, `${name}: my land lies on the home hex: ${JSON.stringify(land.home)} ${JSON.stringify(hex)}`);
  assert.ok(Math.abs(land.tile / hex.h - 1) < .03, `${name}: at the board's size: ${land.tile} ${hex.h}`);
  assert.ok(Math.abs(land.tilt) < .02, `${name}: flat side up: ${land.tilt}`);
  ok(`${name}: my land lands on the board's home hex (${Math.hypot(land.home.x - hex.x, land.home.y - hex.y).toFixed(1)} px off, ${land.tile.toFixed(1)} px on ${hex.h.toFixed(1)})`);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('board-wrap')!).opacity === '1', undefined, { timeout: 5_000 });
  assert.equal(await page.evaluate(() => document.querySelectorAll(':is(.descent, #online-world-grid) .planet-canvas').length), 0, `${name}: the globe has gone`);
  if (!WEBKIT) assert.ok(await page.evaluate(() => window.__lost >= 1), `${name}: and gave its graphics back`);
  assert.equal(await page.evaluate(() => (window as unknown as { __most: number }).__most), 1, `${name}: never two globes at once`);
  const { rides, view } = await page.evaluate(() => ({ rides: (window as unknown as { __ride: Ride[] }).__ride, view: (document.getElementById('board') as unknown as SVGSVGElement).viewBox.baseVal.width }));
  // A machine that ran out of time is landed in one step (descent/mount.ts `giveUpMs`): one placement is all there is.
  const air = await page.evaluate(() => (window as unknown as { __air: { ms: number } }).__air.ms), gaveUp = air >= GIVE_UP_MS;
  assert.ok(rides.length >= (gaveUp ? 1 : 2), `${name}: my home rides down with the camera (${rides.length} frames in ${Math.round(air)} ms)`);
  if (gaveUp) console.log(`  -- ${name}: this machine ran out of time (${Math.round(air)} ms); landed in one step after ${rides.length} placements`);
  const put = await page.evaluate(() => (window as unknown as { __put: string[] }).__put);
  assert.ok(put.length >= 1 && put.every((x) => Number(/translate\((-?[\d.]+)px/.exec(x)?.[1]) > 40), `${name}: it joins the page on my land, not in a corner: ${put.join(' | ')}`);
  const end = rides.at(-1)!; // where its hex lies in its picture, told by the frame in which it is nearest
  const cx = (end.landX - end.x) / end.k, cy = (end.landY - end.y) / end.ky;
  const off = Math.max(...rides.map((o) => Math.hypot(o.x + cx * o.k - o.landX, o.y + cy * o.ky - o.landY)));
  assert.ok(off < 1.5, `${name}: it never leaves my land: ${off.toFixed(2)} px`);
  assert.ok(rides.every((o, i) => i === 0 || (o.light >= rides[i - 1]!.light - .001 && o.k >= rides[i - 1]!.k - .001)), `${name}: it only ever comes nearer, and never goes dim`);
  assert.ok(rides.every((o) => o.view === view), `${name}: the board has one size from the first frame: ${[...new Set(rides.map((o) => o.view))]} -> ${view}`);
  assert.equal(await page.evaluate(() => document.querySelectorAll('.descent-home').length), 0, `${name}: then the board's own home is there alone`);
  // THERE IS ONE TILE (owner, 2026-12-31): far away it is the globe's own; the match's is laid over it, at its size, once the ground lies flat.
  const laid = rides.filter((o) => o.light > .02);
  assert.ok(laid.every((o) => o.ky / o.k > .93 && Math.abs(o.k / end.k - o.land / end.land) < .02), `${name}: the match's tile is never larger than its land, nor upright on ground that leans`);
  ok(`${name}: my home rides down on my land (${off.toFixed(2)} px off at most in ${rides.length} frames)`);
  if (width >= 1200) await page.waitForSelector('#hud-desk:visible', { timeout: 5_000 });
  ok(`${name}: then only the board is left`);

  // Back to the menu: the globe rises from that hex.
  await page.evaluate(() => { (window as unknown as { __rise: number[] }).__rise = []; const tick = () => { const s = (window.__severgrow as unknown as { planet: () => Snap | null }).planet(); if (s && s.frames > 0) (window as unknown as { __rise: number[] }).__rise.push(s.tilePx); requestAnimationFrame(tick); }; tick();
    const w = window as unknown as { __fold: { keys: string | null; at: string | null; most: number; far: number; over: number } };
    w.__fold = { keys: null, at: null, most: 0, far: 0, over: 0 };
    // Noted the moment the fold is there, not at the next frame: on a slow machine that one is already half way through.
    new MutationObserver(() => {
      if (w.__fold.at !== null || !document.querySelector('.home-fold')) return;
      w.__fold.at = document.documentElement.dataset.homeFold ?? '';
      (w as unknown as { __name1: string }).__name1 = getComputedStyle(document.getElementById('logo')!).opacity;
    }).observe(document.body, { childList: true });
    let first: { x: number; y: number } | null = null;
    const fold = () => {
      const layer = document.querySelector('.home-fold');
      if (layer) {
        w.__fold.most = Math.max(w.__fold.most, document.querySelectorAll('.home-fold').length);
        const key = document.getElementById('menu-play')!, b = key.getBoundingClientRect(), top = b.width ? document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) : null;
        w.__fold.keys ??= top && key.contains(top) && getComputedStyle(key).opacity === '1' ? 'live' : `under ${top?.className ?? top?.id}`;
        const s = (window.__severgrow as unknown as { planet: () => Snap | null }).planet(), at = s && s.frames > 0 ? s.screenOf('0,0') : null;
        const tile = layer.querySelector<HTMLElement>('.descent-home');
        if (at && tile && (w as unknown as { __rise: number[] }).__rise[0]! * .9 > s!.tilePx) w.__fold.over = Math.max(w.__fold.over, Number(tile.style.opacity));
        if (at) { first ??= at; w.__fold.far = Math.max(w.__fold.far, Math.hypot(at.x - first.x, at.y - first.y)); }
      }
      requestAnimationFrame(fold);
    };
    fold(); });
  await page.click('#hud-menu');
  await page.click('#gm-main');
  await page.waitForFunction(() => !document.getElementById('menu')!.hidden, undefined, { timeout: 8_000 });
  await page.waitForFunction(() => { const s = (window.__severgrow as unknown as { planet: () => Snap | null }).planet(); return !!s && s.frames > 0 && !s.flying; }, undefined, { timeout: 20_000 });
  const rise = await page.evaluate(() => (window as unknown as { __rise: number[] }).__rise);
  assert.ok(rise[0]! > hex.h * .5 && rise.at(-1)! < hex.h / 5, `${name}: from the board's size out to the whole globe: ${rise[0]} -> ${rise.at(-1)}`);
  assert.ok(rise.every((v, i) => i === 0 || v <= rise[i - 1]! + .5), `${name}: outwards all the way`);
  ok(`${name}: leaving the match, it rises from the same place (${rise[0]!.toFixed(0)} px -> ${rise.at(-1)!.toFixed(0)} px)`);
  await page.waitForSelector('.home-fold', { state: 'detached', timeout: 2_000 }); // (its last beat: the tile goes out over my home on the globe)
  const fold = await page.evaluate(() => ({ ...(window as unknown as { __fold: { keys: string | null; at: string | null; most: number; far: number; over: number } }).__fold, left: document.querySelectorAll('.home-fold').length, root: document.documentElement.dataset.homeFold ?? null }));
  assert.equal(fold.at, 'folding', `${name}: the board folds first, the ground comes after`);
  assert.equal(await page.evaluate(() => (window as unknown as { __name1: string }).__name1), '0', `${name}: the name is not drawn over the board`);
  assert.equal(fold.keys, 'live', `${name}: the menu's keys are there from the first frame`);
  assert.equal(fold.over, 0, `${name}: once the camera leaves there is one tile, the globe's own`);
  assert.ok(fold.far < height * .03, `${name}: my land stays where the board became it: ${fold.far.toFixed(1)} px`);
  assert.deepEqual([fold.most, fold.left, fold.root], [1, 0, null], `${name}: one fold, and nothing of it is left`);
  ok(`${name}: the board folds into my home, which stays on its spot (${fold.far.toFixed(1)} px) with every key live`);
  assert.deepEqual(errors, []);
  await context.close();
};
const practice = async (page: Page) => { await page.click('#menu-play'); await page.click('#menu-new'); await page.click('#level-grid [data-difficulty="easy"]'); };
/** A practice match opens with its shuffle: after the board is down, and not at all once the player has gone. */
const shuffle = async () => {
  const { context, page, errors } = await open('/');
  await page.evaluate(() => {
    const w = window as unknown as { __shuffle: string[] };
    w.__shuffle = [];
    new MutationObserver(() => { const on = document.querySelector('.starter-ritual:not([hidden])'); if (on && !w.__shuffle.length) w.__shuffle.push(document.querySelector('.descent-home') || Number(getComputedStyle(document.getElementById('board-wrap')!).opacity) < 1 ? `over a flight ${getComputedStyle(document.getElementById('board-wrap')!).opacity}` : 'on the board'); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden', 'data-phase'] });
  });
  await practice(page);
  const seen = await (await page.waitForFunction(() => (window as unknown as { __shuffle: string[] }).__shuffle[0], undefined, { timeout: 15_000 })).jsonValue();
  assert.notEqual(seen, 'over a flight 0', 'the shuffle waits for the board');
  assert.ok(seen === 'on the board' || seen!.startsWith('over a flight 1'), `the shuffle comes when the board is there: ${seen}`);
  ok('a practice match shuffles once the board is down');
  assert.deepEqual(errors, []);
  await context.close();
  const away = await open('/');
  await practice(away.page);
  await away.page.waitForSelector('.descent', { state: 'attached', timeout: 10_000 });
  await away.page.evaluate(() => { document.getElementById('hud-menu')!.click(); document.getElementById('gm-main')!.click(); });
  await away.page.waitForSelector('#menu:not([hidden])', { timeout: 8_000 });
  await away.page.waitForTimeout(1500);
  assert.equal(await away.page.locator('.starter-ritual:not([hidden])').count(), 0, 'no shuffle over the menu');
  assert.equal(await away.page.locator('.descent, .descent-home').count(), 0, 'and nothing of the flight');
  ok('leaving in mid-flight leaves nothing behind');
  assert.deepEqual(away.errors, []);
  await away.context.close();
};
const touched = async () => {
  const { context, page, errors } = await open('/');
  await start(page);
  await page.click('#menu-campaign');
  await page.waitForSelector('.descent, #game[data-arrival]', { state: 'attached', timeout: 10_000 });
  await page.touchscreen.tap(195, 120);
  const t = Date.now();
  await page.waitForSelector('.descent.is-landed, #game:is([data-arrival="near"], [data-arrival="landed"])', { state: 'attached', timeout: 8_000 });
  ok(`a touch lands it sooner (${Date.now() - t} ms after it)`);
  assert.deepEqual(errors, []);
  await context.close();
};
/** The browser stops offering frames in mid-flight (a very slow computer): the globe still ends on the tile. */
const starved = async () => {
  const { context, page, errors } = await open('/', { width: 1440, height: 900 });
  await start(page);
  await page.evaluate(() => {
    const w = window as unknown as { __starve: boolean; __end: unknown }, real = window.requestAnimationFrame.bind(window), held: FrameRequestCallback[] = [];
    window.requestAnimationFrame = (cb) => (w.__starve ? held.push(cb) : real(cb));
    new MutationObserver(() => {
      const layer = document.querySelector('.descent');
      if (layer && !w.__end) w.__starve = true;
      if (!layer?.classList.contains('is-landed') || w.__end) return;
      const s = (window.__severgrow as unknown as { planet: () => Snap | null }).planet()!;
      const b = [...document.querySelectorAll('#board .hex-cell')].map((c) => c.querySelector('.hex')!.getBoundingClientRect()).sort((x, y) => y.y - x.y)[0]!;
      w.__end = { off: Math.hypot(s.screenOf('0,0')!.x - b.x - b.width / 2, s.screenOf('0,0')!.y - b.y - b.height / 2), size: s.tilePx / b.height };
      w.__starve = false;
      for (const cb of held.splice(0)) real(cb);
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  });
  await page.click('#menu-campaign');
  const end = await (await page.waitForFunction(() => (window as unknown as { __end?: { off: number; size: number } }).__end, undefined, { timeout: 20_000 })).jsonValue();
  assert.ok(end!.off < 3 && Math.abs(end!.size - 1) < .03, `without frames, the globe still ends on the tile: ${JSON.stringify(end)}`);
  ok(`without a single frame, the globe still ends on the tile (${end!.off.toFixed(1)} px off)`);
  assert.deepEqual(errors, []);
  await context.close();
};
/** The first lesson points at a home that is still on its way down: its light waits for it. */
const lesson = async () => {
  const { context, page, errors } = await open('/', { width: 1440, height: 900 });
  await page.evaluate(() => {
    const seen = ((window as unknown as { __light: { air: number; looks: number } }).__light = { air: 0, looks: 0 });
    const look = () => {
      const game = document.getElementById('game')!, light = document.getElementById('tutorial-focus');
      if (light && ['flying', 'near'].includes(game.dataset.arrival ?? '') && light.querySelector('.focus-glow')) { seen.looks++; seen.air = Math.max(seen.air, Number(getComputedStyle(light).opacity)); }
      requestAnimationFrame(look);
    };
    look();
    document.getElementById('menu-tutorial')!.click();
  });
  await page.waitForFunction(() => document.getElementById('game')!.dataset.arrival === 'landed', undefined, { timeout: 22_000 });
  // Lit once the hand has settled and the sentence is up: on a slow machine that is seconds after the landing, and the
  // fade's first frame can be seconds after that. (27 and 29 Dec, GitHub: 33 ms, then 0 ms into its fade when three
  // seconds had passed.) So its three seconds are read on the fade's own clock.
  await page.waitForFunction(() => document.getElementById('tutorial-focus')?.dataset.on === '1', undefined, { timeout: 20_000 });
  await page.waitForFunction(() => {
    const light = document.getElementById('tutorial-focus')!;
    if (light.getAnimations().some((a) => Number(a.currentTime) > 3_000)) throw new Error('three seconds of fade, and still not lit');
    return getComputedStyle(light).opacity === '1';
  }, undefined, { timeout: 25_000 }).catch(async (e: Error) => {
    throw new Error(`${e.message} ${await page.evaluate(() => { const l = document.getElementById('tutorial-focus')!, g = document.getElementById('game')!; return JSON.stringify({ light: { ...l.dataset }, opacity: getComputedStyle(l).opacity, arrival: g.dataset.arrival ?? null, page: document.documentElement.className, moving: l.getAnimations().map((a) => `${a.playState} ${String(a.currentTime)}`) }); })}`);
  });
  const seen = await page.evaluate(() => (window as unknown as { __light: { air: number; looks: number } }).__light);
  assert.ok(seen.looks > 0 && seen.air === 0, `the lesson lights nothing while the board is in the air: ${JSON.stringify(seen)}`);
  ok(`the first lesson lights my home once it is there (dark in ${seen.looks} frames of the flight)`);
  assert.deepEqual(errors, []);
  await context.close();
};
const none = async (what: string, route: string, still: boolean) => {
  const { context, page, errors } = await open(route, { still });
  await page.evaluate(() => { (window as unknown as { __seen: number }).__seen = 0; new MutationObserver(() => { if (document.querySelector('.descent')) (window as unknown as { __seen: number }).__seen++; }).observe(document.body, { childList: true }); });
  await start(page);
  await page.waitForTimeout(900);
  await page.click('#menu-campaign');
  await page.waitForSelector('#board .hex-cell', { state: 'attached' });
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => (window as unknown as { __seen: number }).__seen), 0, `${what}: no flight`);
  assert.equal(await page.evaluate(() => document.querySelectorAll(':is(.descent, #online-world-grid) .planet-canvas').length), 0, `${what}: no globe behind the match`);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('board-wrap')!).opacity === '1', undefined, { timeout: 3_000 }); // its own fade over
  ok(`${what}: the board arrives as it always has`);
  assert.deepEqual(errors, []);
  await context.close();
};
try {
  await Promise.all([descent(390, 844), touched()]);
  await descent(1440, 900);
  await Promise.all([starved(), shuffle()]);
  await lesson();
  await Promise.all([none('Reduce motion', '/', true)]);
  console.log(`descent (${WEBKIT ? 'WebKit' : 'Chromium'}): PASS`);
} finally {
  await browser.close();
  await f.close();
}
process.exit(0);
