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

const open = async (route: string, size: { width: number; height: number }) => {
  const phone = size.width < 700;
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, ...(phone ? { hasTouch: true, ...(WEBKIT ? {} : { isMobile: true }) } : {}) });
  const page = await context.newPage();
  const errors: string[] = [];
  const asked: string[] = [];
  // The suite has no server: WebKit reports each refused call to the dead address as a page error.
  page.on('pageerror', (e) => { if (!/due to access control checks/.test(String(e))) errors.push(String(e)); });
  page.on('request', (r) => { const m = /\/((?:wall|home|rock|slab)[\w-]*)\.webp/.exec(r.url()); if (m) asked.push(m[1]!); });
  await answerOwnedSkins(page, ['forest', 'ash'] as never);
  await page.addInitScript((s) => {
    (window as unknown as Record<string, unknown>).__name = (fn: unknown) => fn;
    for (const x of ['', 'futa05-test:', 'futa05:', 'main2:']) {
      localStorage.setItem(`${x}severgrow.save.v7`, typeof s === 'string' ? s : JSON.stringify(s));
      localStorage.setItem(`${x}severgrow.settings.v1`, JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, vibration: false, reduceMotion: true }));
    }
  }, save);
  await page.goto(f.origin + route);
  await page.waitForFunction('window.__severgrow?.ready?.()');
  await resumeSavedGame(page);
  await page.waitForFunction('window.__severgrow.state() && !window.__severgrow.busy() && window.__severgrow.state().actor === 0');
  await page.waitForFunction((n) => document.querySelectorAll('#board .l-tiles .fa-tile-base').length >= n - 0, TILES);
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => (a.effect?.getComputedTiming().iterations ?? 1) !== Infinity).map((a) => a.finished.catch(() => undefined))));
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
  console.log('depth-board: all passed');
} finally {
  await browser.close();
  await f.close();
}
