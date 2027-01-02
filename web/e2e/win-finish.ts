// WHERE A FINISHED BOARD GOES, IN THE REAL GAME (owner, 2027-01-01: "if it's ending with board transition straight to
// board rather than planet first", and of the planet made for the moment: "I think it was better before. Maybe make it work
// only when player has tiles on the planet and the animation shows his actual tiles"). One way for each finish:
//   the card shows the board  - the board flies into the card, once, and it is the real one; to the menu it folds from there;
//   the card shows the Planet - with land of my own the board folds into my real tile; without any the card just opens;
//   a loss                    - its board flies into the card too;
//   Reduce motion             - nothing flies.
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import { newGame, type State } from '../../src/engine/index.js';
import { productFixture } from './helpers/product-fixture.js';
import { gameAgain, lastWord, launchIphoneEngine } from './helpers/iphone-engine.js';
import { playedBefore } from './helpers/played-before.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { answerOwnedSkins } from './helpers/owned-skins.js';
import { positionSave } from './position.js';
import { WORLD_CELLS } from '../../server/src/world.js';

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
declare global { interface Window { __severgrow: Hook; __flights: string[]; __goPlanet?: () => { ready: boolean; flying: boolean; screenOf(id: string): { x: number; y: number } | null } | null } }

/** A Planet with two strangers on it, and five tiles of mine or none. */
const MINE = ['8,0', '9,0', '10,0', '9,1', '10,-1'];
const world = async (page: Page, land: 'mine' | 'none'): Promise<void> => {
  const claim = (ownerId: string, cellId: string, i: number) => ({ cellId, ownerId, colour: 'hsl(200 34% 49%)', ownerName: ownerId === 'stub' ? 'Me' : 'WillowBirch', ownerTag: ownerId === 'stub' ? '1001' : '1002', ownerLevel: null, claimedAt: i + 1, skin: 'forest' });
  const claims = [...(land === 'mine' ? MINE : []).map((c, i) => claim('stub', c, i)), ...['0,0', '0,1', '-1,1'].map((c, i) => claim('other', c, i))];
  const say = (body: unknown, status = 200) => ({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
  await page.route(/\/v1\/(world|seeds|guests)/, (r) => {
    const url = r.request().url();
    if (r.request().method() === 'OPTIONS') return r.fulfill(say({}));
    if (/challenges/.test(url)) return r.fulfill(say({ ok: true, incoming: [], outgoing: [], serverNow: Date.now() }));
    if (/\/v1\/world(\?|$)/.test(url)) return r.fulfill(say({ ok: true, world: { version: 1, revision: 5, cost: 100, growAnywhere: true, cells: WORLD_CELLS, claims } }));
    if (/wallet/.test(url)) return r.fulfill(say({ ok: true, wallet: { balance: 640, lifetimeEarned: 640, lifetimeSpent: 0, worldInvitationSeen: true } }));
    if (/guests/.test(url)) return r.fulfill(say({ ok: true, token: 'stub-token', player: { id: 'stub', kind: 'guest', displayName: 'StubGuest' }, serverNow: Date.now() }, 201));
    return r.fulfill(say({ ok: false }, 404));
  });
};

const open = async (route: string, save: unknown, o: { still?: boolean; width?: number; height?: number; /** The card shows the Planet, and this much of it is mine. */ land?: 'mine' | 'none' } = {}) => {
  const width = o.width ?? 390, height = o.height ?? 844, phone = width < 700;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, ...(phone ? { hasTouch: true, ...(WEBKIT ? {} : { isMobile: true }) } : {}) });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => { if (!/due to access control checks/.test(String(e))) errors.push(String(e)); });
  await answerOwnedSkins(page, ['forest', 'ash'] as never);
  await playedBefore(page);
  if (o.land) await world(page, o.land);
  await page.addInitScript(({ s, still, rich }) => {
    (window as unknown as Record<string, unknown>).__name = (fn: unknown) => fn;
    for (const x of ['', 'futa05-test:', 'futa05:', 'main2:']) {
      localStorage.setItem(`${x}severgrow.save.v7`, typeof s === 'string' ? s : JSON.stringify(s));
      localStorage.setItem(`${x}severgrow.settings.v1`, JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, vibration: false, reduceMotion: still }));
      localStorage.setItem(`${x}severgrow.install-prompt.v1`, JSON.stringify({ never: true }));
    }
    // every flight of the board, in order, whatever else the page was doing
    window.__flights = [];
    new MutationObserver((list) => {
      for (const m of list) for (const n of m.addedNodes) if (n instanceof HTMLElement) for (const k of ['board-settles', 'home-fold', 'win-scene']) if (n.classList.contains(k)) window.__flights.push(n.classList.contains('on-card') ? 'my-tile' : k);
    }).observe(document, { childList: true, subtree: true });
    if (rich) Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }); // a card without a connection shows the board: this page has one, wherever it runs
    if (rich) for (const x of ['futa05-test:', 'futa05:']) localStorage.setItem(`${x}severgrow.seeds.balance.v1`, '640'); // enough for a tile: the card shows the Planet
  }, { s: save, still: o.still ?? false, rich: !!o.land });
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
const flights = (page: Page) => page.evaluate(() => window.__flights);

const toCard = async (width: number, height: number) => {
  const name = `${width}x${height}`;
  const { context, page, errors } = await open('/', WIN, { width, height });
  await win(page);
  await card(page);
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
  await page.waitForFunction(() => !document.querySelector('.board-settles'), undefined, { timeout: 15_000 });
  const went = await flights(page);
  assert.ok(went.length === 1 && went[0] === 'board-settles', `${name}: one flight, straight into the card: ${went}`);
  ok(`${name}: the board goes straight into the card, and is the real one`);
  // the game's own prompts may stand over the card: PLAY AGAIN is pressed as the game would
  await page.evaluate(() => document.querySelector<HTMLElement>('#go-rematch')!.click());
  await page.waitForFunction(() => document.querySelector<HTMLElement>('#gameover')!.hidden && !('boardSettles' in document.documentElement.dataset), undefined, { timeout: 15_000 });
  ok(`${name}: PLAY AGAIN: the table is back for the next game`);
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
  const seen = await page.evaluate(() => new Promise<{ first: string; twice: number; frames: number; onCard: boolean }>((done) => {
    const out = { first: '', twice: 0, frames: 0, onCard: false }, began = performance.now();
    const shown = document.querySelector<HTMLElement>('canvas.final-land')!;
    out.onCard = shown.getBoundingClientRect().width > 40;
    document.querySelector<HTMLElement>('#go-menu')!.click();
    out.first = document.querySelector('.home-fold') ? 'folding' : 'nothing';
    const look = () => {
      const fold = document.querySelector('.home-fold');
      if (fold) out.frames++;
      if (fold && shown.isConnected && getComputedStyle(shown).visibility !== 'hidden' && shown.getBoundingClientRect().width > 0) out.twice++;
      if (performance.now() - began < 900) requestAnimationFrame(look); else done(out);
    };
    requestAnimationFrame(look); // from the first frame the player can see after the press
  }));
  assert.equal(seen.first, 'folding', `${name}: the fold is there with the press`);
  if (seen.onCard) assert.equal(seen.twice, 0, `${name}: never two boards`);
  await page.waitForFunction(() => !document.querySelector('.home-fold'), undefined, { timeout: 15_000 });
  ok(`${name}: the board folds from where it stood (${seen.frames} frames looked at)`);
  assert.deepEqual(errors, []);
  await context.close();
};
/** MENU pressed while the board is still on its way into the card (2027-01-02: the end of that way showed the card's board
 *  again, beside the folding one): it turns round in the air. One board in every frame, and the fold starts where it was. */
const early = async (width: number, height: number) => {
  const name = `${width}x${height}, to the menu in mid-flight`;
  const { context, page, errors } = await open('/', WIN, { width, height });
  await page.evaluate(() => {
    const w = window as unknown as { __early: unknown };
    w.__early = null;
    new MutationObserver((_, me) => {
      const air = document.querySelector<HTMLElement>('.board-settles > canvas');
      if (!air) return;
      me.disconnect();
      // (held part of the way, and pressed a quarter of a second later: a person's press, the same on a slow computer)
      const go = air.getAnimations()[0]!, out = { frames: 0, two: 0, off: -1, held: false };
      go.currentTime = 240;
      go.pause();
      window.setTimeout(() => {
        const was = air.getBoundingClientRect();
        out.held = air.isConnected;
        document.querySelector<HTMLElement>('#go-menu')!.click();
        const t0 = performance.now(), sheet = document.querySelector<HTMLElement>('.home-fold > canvas')?.getBoundingClientRect();
        // the fold's own canvas holds the board it starts from: the picture in the air lies inside it
        if (sheet) out.off = Math.max(0, sheet.x - was.x - was.width * .2, was.right - was.width * .2 - sheet.right);
        const look = () => {
          const fold = document.querySelector('.home-fold'), shown = document.querySelector<HTMLElement>('canvas.final-land');
          if (fold) out.frames++;
          if (fold && (document.querySelector('.board-settles') || (shown && getComputedStyle(shown).visibility !== 'hidden' && shown.getBoundingClientRect().width > 0))) out.two++;
          if (performance.now() - t0 < 900) requestAnimationFrame(look); else w.__early = out;
        };
        requestAnimationFrame(look);
      }, 250);
    }).observe(document.body, { childList: true });
  });
  await win(page);
  await page.waitForFunction(() => (window as unknown as { __early: unknown }).__early, undefined, { timeout: 40_000 });
  const seen = await page.evaluate(() => (window as unknown as { __early: { frames: number; two: number; off: number; held: boolean } }).__early);
  assert.equal(seen.two, 0, `${name}: never two boards (${seen.two} of ${seen.frames} frames)`);
  if (seen.held) assert.ok(seen.off >= 0 && seen.off < 2, `${name}: it folds from where it was in the air (${seen.off.toFixed(1)} px)`);
  await page.waitForFunction(() => !document.querySelector('.home-fold') && !document.querySelector('.board-settles'), undefined, { timeout: 15_000 });
  ok(`${name}: it turns round in the air, one board (${seen.held ? 'held in the air' : 'it had landed'}, ${seen.frames} frames looked at)`);
  assert.deepEqual(errors, []);
  await context.close();
};
/** The phone is turned while the board is on its way into the card: the card still shows it afterwards. */
const turned = async () => {
  const { context, page, errors } = await open('/', WIN);
  await page.evaluate(() => { // the flight is held until the page has its new shape
    new MutationObserver((_, me) => { const go = document.querySelector('.board-settles > canvas')?.getAnimations()[0]; if (go) { me.disconnect(); go.pause(); } }).observe(document.body, { childList: true });
  });
  await win(page);
  await page.waitForSelector('.board-settles', { state: 'attached', timeout: 40_000 });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => !document.querySelector('.board-settles'), undefined, { timeout: 15_000 });
  await page.waitForTimeout(400);
  const seen = await page.evaluate(() => { const c = document.querySelector<HTMLElement>('canvas.final-land'); return c ? `${getComputedStyle(c).visibility} ${c.getBoundingClientRect().width > 40}` : 'none'; });
  assert.equal(seen, 'visible true', 'turned in mid-flight: the board is on the card');
  ok('turned in mid-flight: the board is on the card');
  assert.deepEqual(errors, []);
  await context.close();
};
/** The card shows the Planet: my own land takes the board in; a player without any sees the card open, and nothing flies. */
const land = async (width: number, height: number, whose: 'mine' | 'none') => {
  const name = `${width}x${height}, ${whose === 'mine' ? 'five tiles of mine' : 'no tile of mine'}`;
  const { context, page, errors } = await open('/', WIN, { width, height, land: whose });
  await page.waitForTimeout(600); // (the menu read the Planet on the way in)
  await win(page);
  await card(page);
  await page.waitForFunction(() => { const p = window.__goPlanet?.(); return !!p?.ready && !p.flying && !document.querySelector('.home-fold'); }, undefined, { timeout: 45_000 }).catch(async (cause: unknown) => {
    const now = await page.evaluate(() => { const p = window.__goPlanet?.(); return { planet: p ? { ready: p.ready, flying: p.flying } : null, fold: !!document.querySelector('.home-fold'), flights: window.__flights, balance: document.querySelector('.go-planet-balance, #go-world-surface')?.textContent?.trim().slice(0, 80) }; });
    throw new Error(`${name}: the Planet never came to rest: ${JSON.stringify(now)}`, { cause });
  });
  assert.deepEqual(await flights(page), whose === 'mine' ? ['my-tile'] : [], `${name}: what flew`);
  if (whose === 'mine') {
    const off = await page.evaluate(() => { const at = window.__goPlanet!()!.screenOf('9,0')!, r = document.querySelector('#go-world-surface')!.getBoundingClientRect(); return Math.hypot(at.x - r.x - r.width / 2, at.y - r.y - r.height / 2); });
    assert.ok(off < 3, `${name}: it landed on my tile (${off.toFixed(1)} px off)`);
    assert.ok(await page.evaluate(() => 'boardSettles' in document.documentElement.dataset), `${name}: the board has left the table`);
  }
  await page.evaluate(() => document.querySelector<HTMLElement>('#go-rematch')!.click());
  await page.waitForFunction(() => document.querySelector<HTMLElement>('#gameover')!.hidden && !('boardSettles' in document.documentElement.dataset), undefined, { timeout: 15_000 });
  ok(`${name}: ${whose === 'mine' ? 'the board folds into my real tile, and the next game has its table' : 'the card opens, nothing flies'}`);
  assert.deepEqual(errors, []);
  await context.close();
};
/** Nobody has to wait for it: PLAY AGAIN while it is in the air takes it away. */
const midAir = async () => {
  const { context, page, errors } = await open('/', WIN, { land: 'mine' });
  await page.waitForTimeout(600);
  await win(page);
  await page.waitForSelector('.home-fold', { state: 'attached', timeout: 40_000 });
  await page.evaluate(() => document.querySelector<HTMLElement>('#go-rematch')!.click());
  await page.waitForFunction(() => !document.querySelector('.home-fold') && document.querySelector<HTMLElement>('#gameover')!.hidden && !('boardSettles' in document.documentElement.dataset), undefined, { timeout: 15_000 });
  ok('PLAY AGAIN while the board is in the air: it goes, and the table is there');
  assert.deepEqual(errors, []);
  await context.close();
};
const other = async (what: string, route: string, save: unknown, still: boolean) => {
  const { context, page, errors } = await open(route, save, { still });
  if (save === WIN) await win(page);
  else for (const t of ['EndAct', 'Discard']) {
    await page.waitForFunction((k) => window.__severgrow.legal().some((a) => a.t === k), t, { timeout: 15_000 });
    await page.evaluate((k) => { const h = window.__severgrow; h.playFor(h.legal().find((a) => a.t === k), 0); }, t);
  }
  await card(page);
  const result = await page.evaluate(() => (window.__severgrow.state() as State).result?.winner);
  assert.equal(result, save === WIN ? 0 : 1, `${what}: the staged result`);
  await page.waitForSelector('canvas.final-land', { state: 'attached', timeout: 15_000 });
  await page.waitForTimeout(900);
  assert.deepEqual(await flights(page), still ? [] : ['board-settles'], `${what}: what flew`);
  ok(`${what}: ${still ? 'nothing flies' : 'its board goes into the card too'}`);
  assert.deepEqual(errors, []);
  await context.close();
};

/** Each win stands alone: when the engine dies under one on Linux, that one is played again, once. */
const again = (one: () => Promise<void>): Promise<void> => gameAgain('win-finish', one);

try {
  await Promise.all([again(() => toCard(390, 844)), again(() => other('a loss', '/', LOSS, false))]);
  await Promise.all([again(() => toCard(1440, 900)), again(() => other('Reduce motion', '/', WIN, true))]);
  await Promise.all([again(() => home(390, 844)), again(() => home(1440, 900))]);
  await Promise.all([again(() => early(390, 844)), again(() => early(1440, 900))]);
  await again(() => turned());
  // (one Planet at a time: two of them drawn by a computer without a graphics card starve each other)
  for (const [w, h, whose] of [[390, 844, 'mine'], [390, 844, 'none'], [844, 390, 'mine'], [1440, 900, 'mine']] as const) await again(() => land(w, h, whose));
  await again(() => midAir());
  console.log(`win-finish (${WEBKIT ? 'WebKit' : 'Chromium'}): PASS`);
} finally {
  await browser.close();
  await f.close();
}
process.exit(0);
