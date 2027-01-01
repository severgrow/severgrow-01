// WINNING AS A SCENE, IN THE REAL GAME (owner, 2026-12-22: "Your land takes over the whole screen first,
// and the numbers come after"). The same saved match is won:
//   untouched  — my land covers every corner of the screen, then the card comes up over it, and
//                        after that nothing draws; PLAY AGAIN takes it away;
//   one tap    — straight to the card, and the tap presses nothing under it;
//   a loss     — no scene;
//   BACK TO MENU — the land goes at once and the card's own board folds up;
//   Reduce motion — no scene: the finish they always had.
// On /test/ (switches.ts WIN_GLOBE_LIVE) the land goes on to become a small planet in the room above the card.
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import { newGame, type State } from '../../src/engine/index.js';
import { productFixture } from './helpers/product-fixture.js';
import { gameAgain, lastWord, launchIphoneEngine } from './helpers/iphone-engine.js';
import { playedBefore } from './helpers/played-before.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { answerOwnedSkins } from './helpers/owned-skins.js';
import { positionSave } from './position.js';

const WEBKIT = process.env.PW_ENGINE === 'webkit';
const ok = (what: string) => console.log(`  ok ${what}`);
const base = newGame(3107);
const saved = (land: Record<string, { owner: 0 | 1; strength: number }>, over: Partial<State>) => positionSave({
  state: { ...base, board: { ...base.board, ...land }, phase: 'ACT', actor: 0, turnPlayer: 0, history: [], ...over },
  coach: { step: 99, taught: [], known: [], choice: 0, summaryDone: true },
} as unknown as Parameters<typeof positionSave>[0]);
// My last card closes the ring around their home (the staging of moments-film.ts).
const RING = ['-1,1', '0,0', '1,0', '2,0', '2,-1', '3,-2', '3,-3', '2,-3', '1,-2', '0,1', '0,2', '-1,2', '-2,1', '-2,0'];
const WIN = saved(Object.fromEntries(RING.map((k, i) => [k, { owner: 0 as const, strength: 2 + (i % 7) }])), {
  hands: [[{ ...base.hands[0][0]!, id: 1200, suit: 1, rank: 9 } as (typeof base.hands)[0][0]], base.hands[1]],
});
// The draw pile is out and they hold more: my turn ends, theirs ends, and I have lost.
const LOSS = saved(Object.fromEntries(['0,0', '1,-1', '0,-1', '1,-2'].map((k) => [k, { owner: 1 as const, strength: 6 }])), { deck: [] });

const f = await productFixture();
const browser = WEBKIT ? await launchIphoneEngine() : await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
type Hook = { ready(): boolean; busy(): boolean; state(): State; legal(): Array<{ t: string; coord?: { q: number; r: number } }>; playFor(a: unknown, p: number): boolean };
declare global { interface Window { __severgrow: Hook; __scenes: number[]; __cardUp: boolean[]; __frames: number } }

const open = async (route: string, save: unknown, o: { still?: boolean; width?: number; height?: number } = {}) => {
  const width = o.width ?? 390, height = o.height ?? 844, phone = width < 700;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, ...(phone ? { hasTouch: true, ...(WEBKIT ? {} : { isMobile: true }) } : {}) });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => { if (!/due to access control checks/.test(String(e))) errors.push(String(e)); });
  await answerOwnedSkins(page, ['forest', 'ash'] as never);
  await playedBefore(page);
  await page.addInitScript(({ s, still }) => {
    (window as unknown as Record<string, unknown>).__name = (fn: unknown) => fn;
    for (const x of ['', 'futa05-test:', 'futa05:', 'main2:']) {
      localStorage.setItem(`${x}severgrow.save.v7`, typeof s === 'string' ? s : JSON.stringify(s));
      localStorage.setItem(`${x}severgrow.settings.v1`, JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, vibration: false, reduceMotion: still }));
      localStorage.setItem(`${x}severgrow.install-prompt.v1`, JSON.stringify({ never: true }));
    }
    // when a scene came and went, whatever else the page was doing
    window.__scenes = [];
    window.__cardUp = []; // was the card already up at that moment? Read then: asked later, a slow machine answers for the end of the scene
    new MutationObserver((list) => {
      for (const m of list) for (const n of m.addedNodes) if (n instanceof HTMLElement && n.classList.contains('win-scene')) { window.__scenes.push(performance.now()); window.__cardUp.push(!document.querySelector<HTMLElement>('#gameover')!.hidden); }
    }).observe(document, { childList: true, subtree: true });
    // every call that paints a canvas inside a scene
    window.__frames = 0;
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...a) { if ((this.canvas as HTMLCanvasElement).closest?.('.win-scene')) window.__frames++; return clear.apply(this, a); };
  }, { s: save, still: o.still ?? false });
  await page.goto(f.origin + route);
  await page.waitForFunction('window.__severgrow?.ready?.()');
  await resumeSavedGame(page);
  await page.waitForFunction('window.__severgrow.state() && !window.__severgrow.busy() && window.__severgrow.state().actor === 0');
  return { context, page, errors };
};
const win = async (page: Page) => assert.ok(await page.evaluate(() => {
  const h = window.__severgrow, a = h.legal().find((x) => x.t === 'Sprout' && x.coord?.q === 1 && x.coord.r === -1);
  return a ? h.playFor(a, 0) : false;
}), 'the winning move is accepted');
const card = (page: Page) => page.waitForSelector('#gameover:not([hidden])', { timeout: 40_000 })
  .catch(async (cause: unknown) => { throw new Error(`the result card did not come: ${await lastWord(page)}`, { cause }); });
const scenes = (page: Page) => page.evaluate(() => window.__scenes.length);

const untouched = async (width: number, height: number) => {
  const name = `${width}x${height}`;
  const { context, page, errors } = await open('/', WIN, { width, height });
  await win(page);
  await page.waitForSelector('.win-scene', { timeout: 20_000 });
  assert.deepEqual(await page.evaluate(() => window.__cardUp), [false], `${name}: the numbers come after`);
  await card(page);
  const land = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('.win-scene canvas')!, g = c.getContext('2d')!;
    const px = g.getImageData(0, 0, c.width, c.height).data;
    let bare = 0, seen = 0;
    for (let y = 1; y < c.height; y += 7) for (let x = 1; x < c.width; x += 7) { seen++; if (px[(y * c.width + x) * 4 + 3]! < 250) bare++; }
    const box = c.parentElement!.getBoundingClientRect();
    return { bare, seen, box: [box.x, box.y, box.width, box.height], over: Number(getComputedStyle(c.parentElement!).zIndex) < Number(getComputedStyle(document.querySelector('#gameover')!).zIndex) };
  });
  assert.deepEqual(land.box, [0, 0, width, height], `${name}: the scene is the screen`);
  assert.ok(land.over, `${name}: the card is above the land`);
  // the hexes' soft edges may meet at a hair less than solid, never as a hole
  assert.ok(land.bare / land.seen < .002, `${name}: ${land.bare} of ${land.seen} points are bare`);
  ok(`${name}: my land covers the whole screen, then the card (${land.seen} points looked at)`);

  await page.waitForTimeout(400);
  const drawn = await page.evaluate(() => window.__frames);
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(() => window.__frames), drawn, `${name}: the land is still once the card is up`);
  ok(`${name}: nothing draws under the card`);
  // THE FINAL BOARD IS THE BOARD: one still picture of it, in full colour, whole inside its window
  const host = await page.waitForSelector('.go-boardview-board[data-land="here"], .go-result-board[data-land="here"]', { timeout: 15_000 });
  const real = await host.evaluate((e) => {
    const c = e.querySelector<HTMLCanvasElement>('canvas.final-land')!, px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let edge = 0; const colours = new Set<number>();
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x += y && y < c.height - 1 ? c.width - 1 : 1) if (px[(y * c.width + x) * 4 + 3]! > 20) edge++;
    for (let i = 0; i < px.length; i += 4 * 97) if (px[i + 3]! > 250) colours.add((px[i]! >> 4) * 256 + (px[i + 1]! >> 4) * 16 + (px[i + 2]! >> 4));
    return { count: e.querySelectorAll('canvas').length, edge, colours: colours.size, words: !!e.querySelector('svg.go-harvest-svg') };
  });
  assert.deepEqual([real.count, real.edge, real.words], [1, 0, true], `${name}: one picture, cut nowhere, over the diagram's words`);
  assert.ok(real.colours > 120, `${name}: painted land, not flat colour (${real.colours} colours)`);
  ok(`${name}: the final board is the real one`);
  // the game's own prompts may stand over the card: PLAY AGAIN is pressed as the game would
  await page.evaluate(() => document.querySelector<HTMLElement>('#go-rematch')!.click());
  await page.waitForFunction(() => !document.querySelector('.win-scene') && !document.documentElement.classList.contains('win-scene-up'), undefined, { timeout: 15_000 });
  ok(`${name}: it leaves with the card`);
  assert.deepEqual(errors, []);
  await context.close();
};
/** From the card to the menu: the board the player is looking at is the board that folds, from that very place. */
const home = async (width: number, height: number) => {
  const name = `${width}x${height}, to the menu`;
  const { context, page, errors } = await open('/', WIN, { width, height });
  await win(page);
  await card(page);
  await page.waitForSelector('.go-boardview-board[data-land="here"], .go-result-board[data-land="here"]', { state: 'attached', timeout: 15_000 });
  await page.waitForTimeout(900);
  const seen = await page.evaluate(() => new Promise<{ first: string; bright: number; twice: number; frames: number; onCard: boolean }>((done) => {
    const out = { first: '', bright: 0, twice: 0, frames: 0, onCard: false }, began = performance.now();
    const shown = document.querySelector<HTMLElement>('canvas.final-land')!;
    out.onCard = shown.getBoundingClientRect().width > 40;
    document.querySelector<HTMLElement>('#go-menu')!.click();
    out.first = document.querySelector('.home-fold') ? 'folding' : 'nothing';
    const look = () => {
      const land = document.querySelector<HTMLElement>('.win-scene'), fold = document.querySelector('.home-fold');
      if (fold) out.frames++;
      if (land && (Number(getComputedStyle(land.querySelector('canvas')!).opacity) > .51 || Number(getComputedStyle(land).zIndex) > 1)) out.bright++;
      if (fold && shown.isConnected && getComputedStyle(shown).visibility !== 'hidden' && shown.getBoundingClientRect().width > 0) out.twice++;
      if (performance.now() - began < 900) requestAnimationFrame(look); else done(out);
    };
    requestAnimationFrame(look); // from the first frame the player can see after the press
  }));
  assert.equal(seen.first, 'folding', `${name}: the fold is there with the press`);
  assert.equal(seen.bright, 0, `${name}: the land never lights up again, nor lies over what comes next`);
  if (seen.onCard) assert.equal(seen.twice, 0, `${name}: never two boards`);
  await page.waitForFunction(() => !document.querySelector('.win-scene, .home-fold'), undefined, { timeout: 15_000 });
  ok(`${name}: the board folds from where it stood (${seen.frames} frames looked at)`);
  assert.deepEqual(errors, []);
  await context.close();
};
/** What the planet looks like now: lit in its middle, sky beside it, wholly above the card's first word. */
const planet = (page: Page) => page.evaluate(() => {
  const root = document.querySelector<HTMLElement>('.win-scene.has-globe'), c = root?.querySelector('canvas');
  if (!root || !c) return null;
  const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, k = c.width / innerWidth;
  const lit = (x: number, y: number) => { const i = (Math.round(y) * c.width + Math.round(x)) * 4; return px[i + 3]! > 200 && Math.max(px[i]!, px[i + 1]!, px[i + 2]!) > 24; };
  let top = c.height, bottom = 0;
  for (let y = 0; y < c.height; y += 2) { let n = 0; for (let dx = -8; dx <= 8; dx += 2) if (lit(c.width / 2 + dx, y)) n++; if (n > 4) { top = Math.min(top, y); bottom = y; } }
  const mark = document.querySelector('.go-card')!.getBoundingClientRect();
  return { tall: (bottom - top) / k, bottom: bottom / k, card: mark.top, behind: root.classList.contains('is-behind'), seen: Number(getComputedStyle(c).opacity), corner: lit(4, c.height / 2), dim: getComputedStyle(document.querySelector('#gameover')!).backdropFilter };
});
const globe = async (width: number, height: number, tap = false) => {
  const name = `/test ${width}x${height}${tap ? ', one tap' : ''}`;
  const { context, page, errors } = await open('/test/', WIN, { width, height });
  await win(page);
  await page.waitForSelector('.win-scene', { timeout: 20_000 });
  if (tap) await page.touchscreen.tap(60, 640);
  await card(page);
  await page.waitForFunction(() => { const w = window as unknown as { __was?: number; __since?: number }; if (w.__was !== window.__frames) { w.__was = window.__frames; w.__since = performance.now(); } return performance.now() - w.__since! > 900; }, undefined, { timeout: 20_000 });
  const drawn = await page.evaluate(() => window.__frames);
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => window.__frames), drawn, `${name}: the planet hangs still`);
  const seen = (await planet(page))!;
  assert.ok(seen, `${name}: there is a planet`);
  if (seen.card < 120) {
    // a full match's card fills the screen: the planet has gone down into the final board, nothing is left behind it
    assert.ok(seen.behind && seen.seen < .02 && seen.dim === 'none', `${name}: no smudge behind the card ${JSON.stringify(seen)}`);
    await page.waitForSelector('.go-boardview-board[data-land="here"], .go-result-board[data-land="here"]', { state: 'attached', timeout: 15_000 });
  } else {
    assert.ok(!seen.behind && seen.seen === 1 && !seen.corner && seen.dim === 'none', `${name}: clear sky round it ${JSON.stringify(seen)}`);
    assert.ok(seen.tall > 70 && seen.tall < height * .5 && seen.bottom < seen.card + 24, `${name}: a ball above the card ${JSON.stringify(seen)}`);
  }
  await page.evaluate(() => document.querySelector<HTMLElement>('#go-rematch')!.click());
  await page.waitForFunction(() => !document.querySelector('.win-scene') && !/win-(scene|globe)-up/.test(document.documentElement.className), undefined, { timeout: 15_000 });
  ok(`${name}: the land becomes a planet above the card, rests, and leaves with it`);
  assert.deepEqual(errors, []);
  await context.close();
};
const oneTap = async () => {
  const { context, page, errors } = await open('/', WIN);
  await win(page);
  await page.waitForSelector('.win-scene', { timeout: 20_000 });
  const before = await page.evaluate(() => performance.now());
  await page.touchscreen.tap(60, 640); // on the cockpit's keys: they must not hear it
  await card(page);
  const took = await page.evaluate((t) => performance.now() - t, before);
  assert.ok(await page.evaluate(() => document.querySelector('.win-scene')!.classList.contains('is-still')), 'the land is whole behind the card');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.sheet:not([hidden])')].filter((e) => e.getClientRects().length > 0).map((e) => e.id || e.className)), [], 'the tap pressed nothing under the scene');
  ok(`one tap goes straight to the card (${Math.round(took)} ms)`);
  assert.deepEqual(errors, []);
  await context.close();
};
const none = async (what: string, route: string, save: unknown, still: boolean) => {
  const { context, page, errors } = await open(route, save, { still });
  if (save === WIN) await win(page);
  else for (const t of ['EndAct', 'Discard']) {
    await page.waitForFunction((k) => window.__severgrow.legal().some((a) => a.t === k), t, { timeout: 15_000 });
    await page.evaluate((k) => { const h = window.__severgrow; h.playFor(h.legal().find((a) => a.t === k), 0); }, t);
  }
  await card(page);
  const result = await page.evaluate(() => (window.__severgrow.state() as State).result?.winner);
  assert.equal(result, save === WIN ? 0 : 1, `${what}: the staged result`);
  assert.equal(await scenes(page), 0, `${what}: no scene`);
  await page.waitForSelector('canvas.final-land', { state: 'attached', timeout: 15_000 });
  ok(`${what}: the finish it always had`);
  assert.deepEqual(errors, []);
  await context.close();
};

/** Each win stands alone: when the engine dies under one on Linux, that one is played again, once. */
const again = (one: () => Promise<void>): Promise<void> => gameAgain('win-scene', one);

try {
  await Promise.all([again(() => untouched(390, 844)), again(() => oneTap())]);
  await Promise.all([again(() => untouched(1440, 900)), again(() => none('a loss', '/', LOSS, false))]);
  await Promise.all([again(() => home(390, 844)), again(() => home(1440, 900))]);
  await Promise.all([again(() => globe(390, 844)), again(() => globe(390, 844, true))]);
  await Promise.all([again(() => globe(844, 390)), again(() => globe(1440, 900))]);
  await Promise.all([again(() => none('Reduce motion', '/', WIN, true)), again(() => none('Reduce motion on /test', '/test/', WIN, true))]);
  console.log(`win-scene (${WEBKIT ? 'WebKit' : 'Chromium'}): PASS`);
} finally {
  await browser.close();
  await f.close();
}
process.exit(0);
