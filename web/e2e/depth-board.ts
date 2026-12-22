// THE BOARD WITH DEPTH, IN THE REAL GAME (owner, 2026-12-22). One saved mid-match position is opened at
// the live address and on /test/ and the two boards are compared:
//   live   — no thickness, no sculpted picture, nothing even asked for;
//   /test/ — every tile has its thickness, rocks and homes are the sculpted ones, one gold frame per
//            bonus hex (an empty hex's lies under the land beside it), and EVERY TOP IS EXACTLY WHERE
//            THE FLAT BOARD HAS IT, so a tap lands where it always did.
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { newGame } from '../../src/engine/index.js';
import { productFixture } from './helpers/product-fixture.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { answerOwnedSkins } from './helpers/owned-skins.js';
import { positionSave } from './position.js';

const WEBKIT = process.env.PW_ENGINE === 'webkit';
const ok = (what: string) => console.log(`  ok ${what}`);
const base = newGame(3107);
const MINE: Record<string, number> = { '0,1': 4, '1,1': 4, '-1,2': 3, '1,0': 6, '-1,1': 3, '2,0': 6, '0,0': 6 };
const THEIRS: Record<string, number> = { '0,-1': 5, '-1,-1': 5, '1,-2': 2, '-1,0': 7, '-2,0': 7, '-2,-1': 4, '1,-1': 3 };
const board = { ...base.board };
for (const [set, owner] of [[MINE, 0], [THEIRS, 1]] as const) for (const [k, strength] of Object.entries(set)) {
  const [q, r] = k.split(',').map(Number) as [number, number];
  board[`${-r || 0},${q + r}`] = { owner, strength } as (typeof board)[string];
}
const save = positionSave({
  state: { ...base, board, phase: 'ACT', actor: 0, turnPlayer: 0, history: [], hands: base.hands },
  coach: { step: 99, taught: [], known: [], choice: 0, summaryDone: true },
} as unknown as Parameters<typeof positionSave>[0]);
const TILES = Object.keys(MINE).length + Object.keys(THEIRS).length;

const f = await productFixture();
const browser = WEBKIT ? await webkit.launch() : await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

type Read = {
  bases: Record<string, number[]>; walls: number; homes: string[]; rocks: string[]; slab: number;
  frames: Array<{ key: string; occupied: boolean; ground: boolean }>; groundUnderTiles: boolean; occupiedOverTiles: boolean;
  bonus: number;
};
const read = (page: Page): Promise<Read> => page.evaluate(() => {
  const all = <T extends Element>(q: string) => [...document.querySelectorAll<T>(q)];
  const svg = document.querySelector('#board')!;
  const src = (i: Element) => (i.getAttribute('href') ?? '').split('/').pop()!;
  const before = (a: Element | null, b: Element | null) => !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const tiles = svg.querySelector('.l-tiles');
  const bases: Record<string, number[]> = {};
  for (const g of all<SVGGElement>('#board .l-tiles [data-key]')) {
    const b = g.querySelector('.fa-tile-base')?.getBoundingClientRect();
    if (b) bases[g.dataset.key!] = [b.x, b.y, b.width, b.height];
  }
  return {
    bases,
    walls: all('#board .l-tiles .fa-wall').length,
    homes: all('#board .fa-home-art image').map(src),
    rocks: all('#board .default-rock-art').map(src),
    slab: all('#board .fa-slab').length,
    frames: all<SVGGElement>('#board .gold-frame').map((g) => ({
      key: g.dataset.key!, occupied: g.classList.contains('occupied'), ground: !!g.closest('.l-rich-ground'),
    })),
    groundUnderTiles: before(svg.querySelector('.l-rich-ground'), tiles),
    occupiedOverTiles: before(tiles, svg.querySelector('.l-rich-frames:not(.l-rich-ground)')),
    bonus: (window as unknown as { __severgrow: { state(): { terrain: Record<string, string> } } }).__severgrow.state()
      ? Object.values((window as unknown as { __severgrow: { state(): { terrain: Record<string, string> } } }).__severgrow.state().terrain).filter((t) => t === 'rich').length : 0,
  };
});

const open = async (route: string, size: { width: number; height: number }, still = true) => {
  const phone = size.width < 700;
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, ...(phone ? { hasTouch: true, ...(WEBKIT ? {} : { isMobile: true }) } : {}) });
  const page = await context.newPage();
  const errors: string[] = [];
  const asked: string[] = [];
  // The suite has no server: WebKit reports each refused call to the dead address as a page error.
  page.on('pageerror', (e) => { if (!/due to access control checks/.test(String(e))) errors.push(String(e)); });
  page.on('request', (r) => { const m = /\/((?:wall|home|rock|slab)[\w-]*)\.webp/.exec(r.url()); if (m) asked.push(m[1]!); });
  await answerOwnedSkins(page, ['forest', 'ash'] as never);
  await page.addInitScript(({ s, still }) => {
    (window as unknown as Record<string, unknown>).__name = (fn: unknown) => fn;
    for (const x of ['', 'futa05-test:', 'futa05:', 'main2:']) {
      localStorage.setItem(`${x}severgrow.save.v7`, typeof s === 'string' ? s : JSON.stringify(s));
      localStorage.setItem(`${x}severgrow.settings.v1`, JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, vibration: false, reduceMotion: still }));
    }
  }, { s: save, still });
  await page.goto(f.origin + route);
  await page.waitForFunction('window.__severgrow?.ready?.()');
  await resumeSavedGame(page);
  await page.waitForFunction('window.__severgrow.state() && !window.__severgrow.busy() && window.__severgrow.state().actor === 0');
  await page.waitForFunction((n) => document.querySelectorAll('#board .l-tiles .fa-tile-base').length >= n - 0, TILES);
  // (with motion on some animations are parked on purpose and never finish: that check waits by the clock)
  if (still) await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => (a.effect?.getComputedTiming().iterations ?? 1) !== Infinity).map((a) => a.finished.catch(() => undefined))));
  return { context, page, errors, asked };
};

try {
  for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    const name = `${size.width}x${size.height}`;
    const [live, test] = await Promise.all([open('/', size), open('/test/', size)]);
    const [flat, deep] = await Promise.all([read(live.page), read(test.page)]);

    assert.equal(flat.walls + flat.slab, 0, `${name}: the live board must stay flat`);
    assert.ok(![...flat.homes, ...flat.rocks].some((u) => /^wall-|^slab/.test(u)));
    assert.ok(!live.asked.some((u) => /^wall-|^slab/.test(u)), `${name}: the live page asked for ${live.asked.join()}`);
    ok(`${name}: the live address draws the flat board and asks for no sculpted picture`);

    assert.equal(deep.walls, TILES + 2, `${name}: every tile and both homes are thick`);
    assert.equal(deep.homes.length, 2);
    assert.equal(deep.rocks.length, flat.rocks.length);
    assert.ok(deep.rocks.length > 0 && deep.rocks.every((u) => /^rock-/.test(u)), deep.rocks.join());
    assert.ok(deep.homes.every((u, i) => u !== flat.homes[i]), 'the homes are the sculpted ones');
    assert.ok(deep.slab > 5, `${name}: the board has its own near edge`);
    ok(`${name}: ${deep.walls} thick tiles, ${deep.rocks.length} sculpted rocks, two standing homes, one slab`);

    for (const [key, box] of Object.entries(flat.bases)) {
      const now = deep.bases[key];
      assert.ok(now, `${name}: ${key} has no face`);
      box.forEach((v, i) => assert.ok(Math.abs(v - now[i]!) < .5, `${name}: the top of ${key} moved: ${box} -> ${now}`));
    }
    ok(`${name}: every top is exactly where the flat board has it`);

    assert.equal(new Set(deep.frames.map((g) => g.key)).size, deep.frames.length, 'one frame per bonus hex');
    assert.equal(deep.frames.length, flat.frames.length);
    assert.ok(deep.frames.some((g) => g.occupied) && deep.frames.some((g) => !g.occupied));
    for (const g of deep.frames) assert.equal(g.ground, !g.occupied, `${name}: frame ${g.key}`);
    assert.ok(deep.groundUnderTiles && deep.occupiedOverTiles);
    ok(`${name}: one gold frame per bonus hex, an empty one under the land beside it`);

    // The strip where a thick tile hangs over the empty hex below it still belongs to that empty hex:
    // a Grow aimed there lands on it.
    const card = (await test.page.locator('#hand .card').nth(1).boundingBox())!;
    await test.page.mouse.click(card.x + 18, card.y + 40);
    await test.page.waitForFunction(() => document.querySelectorAll('#board .target').length > 0);
    const aim = await test.page.evaluate(() => {
      const state = (window as unknown as { __severgrow: { state(): { board: Record<string, unknown> } } }).__severgrow.state();
      const wall = [...document.querySelectorAll('#board .l-tiles .fa-tile-base')].map((e) => e.getBoundingClientRect());
      for (const t of document.querySelectorAll<SVGElement>('#board .target')) {
        const key = t.dataset.key!;
        if (state.board[key]) continue;
        const b = t.getBoundingClientRect();
        const above = wall.find((w) => Math.abs(w.x + w.width / 2 - b.x - b.width / 2) < 3 && Math.abs(w.bottom - b.top) < 6);
        if (above) return { key, x: b.x + b.width / 2, y: b.y + b.height * .1 };
      }
      return null;
    });
    assert.ok(aim, `${name}: no open hex right below a tile`);
    await test.page.mouse.click(aim.x, aim.y);
    await test.page.waitForFunction((k) => !!(window as unknown as { __severgrow: { state(): { board: Record<string, unknown> } } }).__severgrow.state().board[k], aim.key, { timeout: 8000 });
    ok(`${name}: a Grow aimed at the strip under a thick tile lands on ${aim.key}`);
    assert.deepEqual([...live.errors, ...test.errors], []);
    await Promise.all([live.context.close(), test.context.close()]);
  }
  // THE HOMES HAVE A CHARACTER (homes/, owner 2026-12-22): each holds a pose that says how its side is
  // doing, starts when its land is hit, and is then perfectly still. The live address knows none of it.
  {
    const size = { width: 390, height: 844 };
    const [live, test] = await Promise.all([open('/', size), open('/test/', size, false)]);
    const feel = (page: Page) => page.evaluate(() => [...document.querySelectorAll<SVGGElement>('#board .landmark')].map((g) => ({
      spirit: g.dataset.spirit ?? '', pose: g.querySelector<SVGGElement>('.hm-pose')?.style.transform ?? '',
      moving: g.getAnimations({ subtree: true }).filter((a) => (a.effect as KeyframeEffect).target?.matches('.hm-pose, .hm-beat, .hm-puff, .skin-feel')).length,
    })));
    assert.ok((await feel(live.page)).every((h) => !h.spirit && !h.pose), 'the live homes have no pose');
    await test.page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('#board .landmark')].every((g) => g.dataset.spirit));
    await test.page.waitForTimeout(2600);
    const rest = await feel(test.page);
    assert.equal(rest.length, 2);
    for (const h of rest) { assert.ok(['proud', 'calm', 'low'].includes(h.spirit)); assert.match(h.pose, /^skewX\(.*scale\(/); assert.equal(h.moving, 0, 'a home at rest is still'); }
    ok(`the homes hold their pose and are still: ${rest.map((h) => `${h.spirit} ${h.pose}`).join(' | ')}`);
    // My turn passes; the opponent's plays out. Whatever the homes do about it, they come to rest again.
    await test.page.evaluate(() => { (window as unknown as { __beats: number }).__beats = 0;
      const real = Element.prototype.animate;
      Element.prototype.animate = function (...a: Parameters<typeof real>) { if (this.matches('.hm-beat')) (window as unknown as { __beats: number }).__beats++; return real.apply(this, a); };
    });
    for (let turn = 0; turn < 4 && await test.page.evaluate('window.__beats') === 0; turn++) {
      await test.page.waitForFunction('!window.__severgrow.busy() && window.__severgrow.state().actor === 0', undefined, { timeout: 30_000 });
      for (const t of ['Draw', 'EndAct', 'Discard']) {
        await test.page.evaluate((k) => { const h = (window as unknown as { __severgrow: { legal(): Array<{ t: string }>; playFor(a: unknown, p: number): void } }).__severgrow; const a = h.legal().find((x) => x.t === k); if (a) h.playFor(a, 0); }, t);
        await test.page.waitForTimeout(350);
      }
      await test.page.waitForFunction('!window.__severgrow.busy()', undefined, { timeout: 30_000 });
      await test.page.waitForTimeout(400);
    }
    const beats = await test.page.evaluate('window.__beats') as number;
    assert.ok(beats > 0, 'no home reacted in four turns');
    // The opponent's turn is over only when it is mine again: between two of its moves the board is not
    // busy, and its next move may rightly make a home react once more.
    await test.page.waitForFunction(() => { const h = (window as unknown as { __severgrow: { busy(): boolean; state(): { actor: number; phase: string } } }).__severgrow; return !h.busy() && (h.state().actor === 0 || h.state().phase === 'GAME_OVER'); }, undefined, { timeout: 30_000 });
    // Timed on the page's own clock (a slow machine starts a reaction late), with a limit; and still
    // at rest a moment later, so a pause between two reactions is not mistaken for the end.
    const settling = await test.page.evaluate(async () => {
      const moving = () => [...document.querySelectorAll('#board .landmark')].flatMap((g) => g.getAnimations({ subtree: true }))
        .filter((a) => (a.effect as KeyframeEffect).target?.matches('.hm-pose, .hm-beat, .hm-puff, .skin-feel'))
        .map((a) => `${(a.effect as KeyframeEffect).target!.getAttribute('class')} ${Math.round(Number(a.currentTime))}/${a.effect!.getComputedTiming().endTime} ${a.playState}`);
      const from = performance.now(); let stillSince = -1;
      for (;;) {
        await new Promise((r) => setTimeout(r, 50));
        const now = performance.now(), left = moving();
        if (left.length) stillSince = -1; else if (stillSince < 0) stillSince = now;
        if (stillSince >= 0 && now - stillSince >= 700) return { ms: Math.round(stillSince - from), left: [] as string[] };
        if (now - from > 6000) return { ms: -1, left };
      }
    });
    assert.deepEqual(settling.left, [], `the homes came to rest; still moving: ${settling.left.join(' | ')}`);
    assert.equal(await test.page.evaluate(() => document.querySelectorAll('.hm-puff, .landmark .skin-feel').length), 0, 'nothing they let go of stays');
    ok(`a home reacted (${beats}) and came to rest in ${settling.ms} ms, leaving nothing behind`);
    assert.deepEqual([...live.errors, ...test.errors], []);
    await Promise.all([live.context.close(), test.context.close()]);
  }
  console.log('depth-board: all passed');
} finally {
  await browser.close();
  await f.close();
}
