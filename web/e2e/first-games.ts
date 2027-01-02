// THE FIRST THREE GAMES (live since 2027-01-01; owner, 2026-12-31: "for player not to be able to play something else", "use the lights
// turned off style", "show text but in a pop up way over the screen", "track where the hand is showing to click in each
// stage"). Each game is played on an empty phone by somebody who touches exactly where the hand's fingertip presses.
// Before every right touch they touch something wrong, which must change nothing (and asks for the words of the step). Then:
//   the fingertip is always on the lit thing; the lights are down on my step and up on theirs;
//   the words pop up once each, never over the board, the header or a dot character, and never take a tap;
//   no window is ever on the screen, every game is won, each small surprise comes once and leaves;
//   the menu's keys that are not open yet are there, dimmed, and a tap names the level to finish.
// SIZE=844x390 plays all three at one size.
//     FUTA_DIST=… node --import tsx web/e2e/first-games.ts        (PW_ENGINE=webkit for the iPhone engine)
import { gameAgain, lastWord, launchIphoneEngine } from './helpers/iphone-engine.js';
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import { CAMPAIGN_LEVELS } from '../../src/campaign/levels.js';
import { litTarget } from '../src/lessons/lesson-view.js';
import type { Lit } from '../src/lessons/lessons.js';
import { TIP } from '../src/first-games/dots.js';
import { stagedWords } from '../src/first-games/words.js';
import { productFixture } from './helpers/product-fixture.js';

const WEBKIT = process.env.PW_ENGINE === 'webkit';
const f = await productFixture({ offlineApiPort: Number(process.env.OFFLINE_API_PORT ?? 65530) });
const browser = WEBKIT ? await launchIphoneEngine() : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });
const ok = (what: string) => console.log(`  ok ${what}`);

/** A phone on which the levels before `level` are done and nothing else has happened. */
const open = async (level: number, size: { width: number; height: number }): Promise<{ page: Page; errors: string[]; done: () => Promise<void> }> => {
  const context = await browser.newContext({ viewport: size, hasTouch: true, ...(WEBKIT ? {} : { isMobile: true }) });
  const page = await context.newPage(), errors: string[] = [];
  page.on('pageerror', (e) => { if (!/access control checks/.test(String(e))) errors.push(String(e).slice(0, 200)); });
  await page.addInitScript(({ g, ids }) => {
    (window as any).__name = (x: unknown) => x;
    (window as any).__seen = [];
    (window as any).__said = [];
    (window as any).__over = [];
    if (g > 1) for (const x of ['futa05:', 'futa05-test:']) if (!localStorage.getItem(`${x}severgrow.campaign.progress.v3`)) {
      localStorage.setItem(`${x}severgrow.unlocks.v1`, 'new');
      localStorage.setItem(`${x}severgrow.campaign.progress.v3`, JSON.stringify({ version: 1, unlocked: g, completed: ids, best: {} }));
    }
    // a line of words has settled: is anything under it or beside it that it touches?
    // (a board still flying into its place takes the line along: what counts is where both come to rest)
    const check = (el: HTMLElement, last = false) => {
      const n = (window as any).__over.length;
      const a = el.getBoundingClientRect(); if (!a.width || !el.isConnected) return;
      const hit = (b: DOMRect | undefined, by: number) => !!b?.width && a.left < b.right - by && a.right > b.left + by && a.top < b.bottom - by && a.bottom > b.top + by;
      for (const q of ['#hud-menu', '#hud-brand', '#corner-account span', '#deck', '#discard', '#smart-led', '#smart-bloom-button', '#hand .card', '#board .hex-cell > path.hex', '[data-char] svg'])
        if (!q.startsWith('#board') || innerHeight >= 700) for (const e of document.querySelectorAll(q)) if (hit(e.getBoundingClientRect(), 5) && Number(getComputedStyle(e.closest<HTMLElement>('[data-char]') ?? e).opacity) > .05) { (window as any).__over.push(`"${el.textContent}" ${Math.round(a.top)}-${Math.round(a.bottom)} over ${q} .${e.getAttribute("class")} at ${Math.round(e.getBoundingClientRect().top)} (hand ${getComputedStyle(document.querySelector("#hand")!).translate}, ${document.documentElement.dataset.step})`); break; }
      // on a small phone a line may lie over empty ground (say.ts), never on a tile, a home, or the place a move goes to
      if (innerHeight < 700) {
        const s = (window as any).__severgrow.state(), owned = Object.keys(s?.board ?? {}).filter((k) => s.board[k]).map((k) => `#board .hex-cell[data-key="${k}"] > path.hex`);
        for (const q of [...owned, '#board .lm-tree', '#board .lm-volcano']) for (const e of document.querySelectorAll(q)) if (hit(e.getBoundingClientRect(), 3)) (window as any).__over.push(`"${el.textContent}" over ${q}`);
      }
      if (a.left < 4 || a.right > innerWidth - 4) (window as any).__over.push(`"${el.textContent}" off the screen`);
      if (getComputedStyle(el).pointerEvents !== 'none') (window as any).__over.push(`"${el.textContent}" takes taps`);
      if (!last && (window as any).__over.length > n) { (window as any).__over.length = n; rest(el); }
    };
    // the last word: once the board and the line have both stood still for half a second (a slow machine lands later)
    // Each look is taken just after a frame has been drawn: a starved WebKit page tells where the hand stood at its LAST frame, for half a
    // second and more after its step down is over (2 Jan: the words were in their place, the hand "had not moved").
    const drawn = (then: () => void) => requestAnimationFrame(() => requestAnimationFrame(then));
    const rest = (el: HTMLElement, was = '', looks = 12): void => {
      const board = document.querySelector('#board .hex-cell > path.hex')?.getBoundingClientRect(), now = `${board?.x} ${board?.y} ${el.getBoundingClientRect().y} ${getComputedStyle(document.querySelector('#hand')!).translate}`;
      if (now === was || !looks) check(el, true); else setTimeout(() => drawn(() => rest(el, now, looks - 1)), 550);
    };
    new MutationObserver((list) => { for (const m of list) for (const e of m.addedNodes) if (e instanceof HTMLElement) {
      if (e.classList.contains('surprise')) (window as any).__seen.push(e.className.split('surprise-')[1]);
      if (e.classList.contains('first-words')) { (window as any).__said.push(e.dataset.words); setTimeout(check, 700, e); }
    } }).observe(document, { childList: true, subtree: true });
  }, { g: level, ids: CAMPAIGN_LEVELS.slice(0, level - 1).map((l) => l.id) });
  await page.goto(`${f.origin}/test/`);
  await page.waitForFunction('window.__severgrow?.ready?.()');
  await page.waitForTimeout(400);
  return { page, errors, done: () => context.close() };
};

type Now = { id: string; lit: Lit | null; busy: boolean; over: boolean; mine: boolean; moves: number; words: string; winner: number | null; light: string };
const look = (page: Page): Promise<Now> => page.evaluate(() => {
  const h = (window as any).__severgrow, s = h.state(), l = h.lesson();
  const plate = document.getElementById('lesson-plate');
  return { id: l?.beat?.id ?? '', lit: l?.beat?.lit ?? null, busy: !!h.busy(), over: !!s?.result, mine: s?.actor === 0, moves: s?.history?.length ?? 0, winner: s?.result?.winner ?? null, light: document.documentElement.dataset.first ?? '', words: plate && !plate.hidden && plate.getClientRects().length ? plate.innerText.trim() : '' };
});
const spot = (page: Page, selector: string) => page.evaluate((q) => {
  const el = document.querySelector(q), box = (el?.matches('.hex-cell') ? el.querySelector(':scope > path.hex') ?? el : el)?.getBoundingClientRect();
  if (!box?.width) return null;
  const card = q.includes('.card');
  return { x: box.x + (card ? Math.min(14, box.width / 2) : box.width / 2), y: box.y + (card ? Math.min(30, box.height / 2) : box.height / 2) };
}, selector);

/** Where the hand presses, from its own animation: one point, or one for each tile. Null while no hand is out. */
const fingertip = (page: Page) => page.evaluate((tip) => {
  const hand = document.querySelector<HTMLElement>('.first-hand'), show = document.getElementById('first-show');
  if (!hand || !show || show.hidden) return null;
  const read = (t: string) => { const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(t); return m ? { x: Number(m[1]) + tip.x, y: Number(m[2]) + tip.y } : null; };
  const run = hand.getAnimations()[0]?.effect as KeyframeEffect | undefined;
  // (the press is where the hand is pushed down smallest: its full size goes with the card's, first-games/plan.ts handSize)
  const size = (t: string) => Number(/scale\(([\d.]+)\)/.exec(t)?.[1] ?? 1), frames = (run?.getKeyframes() ?? []).map((k) => String(k.transform)), down = Math.min(...frames.map(size));
  const at = show.classList.contains('is-still') ? [read(hand.style.transform)] : frames.filter((k) => size(k) === down).map(read);
  return at?.length ? at.filter((p) => !!p) as { x: number; y: number }[] : null;
}, { ...TIP });

const WORDS: Record<number, string[]> = {
  1: ['aim', 'grow', 'toss', 'bloom'], 2: ['gold', 'take', 'fell', 'points', 'bomb', 'extra'], 3: ['rock', 'strong', 'pile', 'row', 'blast', 'finish'],
};
const play = async (level: number, surprises: string[], size = { width: 390, height: 844 }) => {
  const name = `game ${level} at ${size.width}`, { page, errors, done } = await open(level, size);
  await page.tap('#menu-play');
  if (level > 1) { await page.waitForTimeout(600); await page.tap('#menu-campaign'); }
  const until = Date.now() + 150_000;
  let step = '', shown = 0, wrong = 0, words = '', theirs = false, settling = false, s: Now;
  for (;;) {
    assert.ok(Date.now() < until, `${name}: stuck at "${step}"`);
    s = await look(page).catch(() => ({ id: '', lit: null, busy: true, over: false, mine: false, moves: 0, words: '', winner: null, light: '' }));
    if (s.over) break;
    if (s.words) words = s.words;
    if (s.light === 'theirs') theirs = true;
    if (s.busy || !s.mine || !s.lit || s.lit.t === 'none') { await page.waitForTimeout(120); continue; }
    const right = litTarget(s.lit, ['-2,2', '2,-2']).selectors;
    const key = `${s.moves}|${s.id}`;
    if (key !== step) {
      step = key; shown = 0;
      // (the card already held may be put back: that plays nothing, and the step starts again)
      // something in the dark: a card, a pile, a tile, whichever is not the one
      const dark = ['.card[data-card]', '#discard', '#deck', '.hex-cell[data-key="2,0"]', '.hex-cell[data-key="-2,0"]'].filter((q) => !right.includes(q));
      const touched = dark[wrong % dark.length]!, at = await spot(page, touched), clear = at && await page.evaluate(({ x, y, r }) => { const hit = document.elementFromPoint(x, y); const card = hit?.closest<HTMLElement>('.card[data-card]'); return !r.some((q) => hit?.closest(q)) && !(card && Number(card.dataset.card) === (window as any).__severgrow.sel?.()?.card); }, { ...at, r: right });
      if (at && clear) {
        await page.touchscreen.tap(at.x, at.y);
        await page.waitForTimeout(90);
        const after = await look(page);
        assert.deepEqual([after.moves, after.id], [s.moves, s.id], `${name}: a wrong tap on ${touched} at "${step}" played something`);
        wrong++;
      }
    }
    // (a step left to the player shows no hand until it is asked for: the wrong tap above has asked)
    const tips = await fingertip(page);
    if (!tips) { await page.waitForTimeout(90); continue; }
    const carried = (s.lit.t === 'card' && tips.length > 1) ? tips.slice(0, 1) : tips;
    if (!shown++) {
      const off = await page.evaluate(({ at, r }) => at.filter((p) => { const hit = document.elementFromPoint(p.x, p.y); return !r.some((q) => hit?.closest(q)); }), { at: carried, r: right });
      // (a table still finding its place: the hand follows it within half a second)
      if (off.length && (settling = !settling)) { shown--; await page.waitForTimeout(550); continue; }
      settling = false;
      assert.deepEqual(off, [], `${name}: at "${s.id}" the fingertip is not on the lit thing (${right})`);
      assert.equal((await look(page)).light, 'mine', `${name}: at "${s.id}" the lights are down`);
    }
    // Played at a reader's pace: whoever waits for a line sees every one of them, once.
    const line = stagedWords(level, await page.evaluate(() => (window as any).__severgrow.state()), s.id, true)?.id;
    if (line) await page.waitForFunction((id) => (window as any).__said.includes(id), line, { timeout: 6000 }).catch(() => assert.fail(`${name}: "${line}" never came at "${s.id}"`));
    for (const p of carried) { await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(130); }
    assert.ok(shown < 12, `${name}: touching where the hand points does nothing at "${s.id}"`);
    await page.waitForTimeout(170);
  }
  assert.equal(s.winner, 0, `${name}: won`);
  assert.equal(words, '', `${name}: a window was on the screen`);
  assert.ok(theirs, `${name}: the lights came up on their turn`);
  assert.deepEqual(await page.evaluate(() => (window as any).__said), WORDS[level], `${name}: the words, once each`);
  assert.deepEqual(await page.evaluate(() => (window as any).__over), [], `${name}: words touch something`);
  assert.ok(wrong >= 5, `${name}: only ${wrong} wrong taps were tried`);
  assert.deepEqual(await page.evaluate(() => (window as any).__seen), surprises, `${name}: the small surprises`);
  await page.waitForSelector('#gameover:not([hidden])', { timeout: 30_000 }).catch(async (cause) => {
    // say whether the page died, went silent, or runs on without its card
    throw new Error(`${name}: the result card did not come: ${await lastWord(page)}`, { cause });
  });
  await page.waitForFunction(() => !document.querySelector('.surprise'), undefined, { timeout: 15_000 });
  assert.deepEqual(errors, []);
  ok(`${name}: won by touching where the hand points; ${wrong} wrong taps played nothing; ${WORDS[level]!.length} lines; ${surprises.join(' and ')} came and went`);
  await done();
};

/** After level 5 the Planet is on the menu with the one light, until it is opened (owner, 2026-12-31: early, "without being too noisy"). */
const planet = async () => {
  const { page, errors, done } = await open(6, { width: 390, height: 844 });
  const lit = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#menu .suggest')].filter((e) => e.getClientRects().length).map((e) => e.id));
  await page.waitForSelector('#menu-world:not([hidden])');
  assert.deepEqual(await lit(), ['menu-world'], 'one light, on the Planet');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menu-level-5.png` });
  await page.tap('#menu-world');
  await page.waitForSelector('#online-world:not([hidden]), #online-world-back', { timeout: 10_000 });
  await page.waitForTimeout(1500);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/planet-level-5.png` });
  await page.tap('#online-world-back');
  await page.waitForFunction(() => document.getElementById('menu-play')!.classList.contains('suggest'), undefined, { timeout: 10_000 });
  assert.deepEqual(await lit(), ['menu-play'], 'opened once: the light is back on PLAY');
  assert.deepEqual(errors, []);
  ok('the Planet appears after level 5 with the one light, and gives it back to PLAY once it is opened');
  await done();
};

/** The PLAY menu after level 1: both later keys are there, shut, and say what opens them. */
const shut = async () => {
  const { page, errors, done } = await open(2, { width: 390, height: 844 });
  await page.tap('#menu-play');
  await page.waitForTimeout(700);
  for (const [id, level] of [['#menu-new', 3], ['#menu-online', 10]] as const) {
    const before = await page.locator(id).evaluate((e) => ({ shut: e.getAttribute('aria-disabled'), dim: Number(getComputedStyle(e).opacity) }));
    assert.equal(before.shut, 'true', `${id} is shut`);
    assert.ok(before.dim < .7, `${id} looks unavailable (${before.dim})`);
    await page.tap(id, { force: true });
    await page.waitForFunction(({ q, n }) => document.querySelector(q)!.textContent!.toLowerCase().includes(`finish level ${n}`), { q: id, n: level }, { timeout: 3000 });
  }
  assert.equal(await page.evaluate(() => !!(window as any).__severgrow.state() && !document.getElementById('game')!.hidden), false, 'nothing opened');
  assert.deepEqual(errors, []);
  ok('Practice and Play online are dimmed; a tap says which level to finish');
  await done();
};

/** THE LIGHT STAYS ON THE CARD (owner's picture, 2026-12-31): a mouse lifts the lit card and leaves it again. */
const mouse = async () => {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1000 } }), page = await context.newPage();
  await page.addInitScript(() => { (window as any).__name = (x: unknown) => x; });
  await page.goto(`${f.origin}/test/`);
  await page.waitForFunction('window.__severgrow?.ready?.()');
  await page.click('#menu-play');
  const step = (phase: string) => page.waitForFunction((x) => { const h = (window as any).__severgrow, s = h.state?.(); return s?.actor === 0 && s.phase === x && !h.busy() && document.documentElement.dataset.first === 'mine'; }, phase, { timeout: 30_000 });
  await step('DRAW'); await page.waitForTimeout(500); await page.click('#deck');
  await step('ACT'); await page.waitForTimeout(700);
  /** How far the hole in the dark is from the card it is for. */
  const off = () => page.evaluate(() => {
    const id = (window as any).__severgrow.lesson().beat.lit.id, card = document.querySelector(`#hand .card[data-card="${id}"]`)!.getBoundingClientRect();
    const holes = [...document.querySelectorAll<SVGPathElement>('#first-cut path')].filter((e) => e.getAttribute('fill') === '#000').map((e) => e.getBBox());
    return Math.min(...holes.map((b) => Math.hypot(b.x + b.width / 2 - card.x - card.width / 2, b.y + b.height / 2 - card.y - card.height / 2)));
  });
  /** The light gets there and stays: under `px` twice, a quarter of a second apart. A slow machine has six seconds for it. */
  const near = async (px: number): Promise<{ ok: boolean; at: number }> => {
    let at = await off(), good = 0;
    for (const until = Date.now() + 6000; Date.now() < until;) {
      good = at < px ? good + 1 : 0;
      if (good === 2) return { ok: true, at };
      await page.waitForTimeout(250); at = await off();
    }
    return { ok: false, at };
  };
  const first = await near(3);
  assert.ok(first.ok, `the light is on the card (${first.at})`);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#hud-desk, #desk-window')].filter((e) => (e as HTMLElement).getClientRects().length).length), 0, 'no Planet window in a match before the Planet has opened');
  const at = await page.evaluate(() => { const id = (window as any).__severgrow.lesson().beat.lit.id, b = document.querySelector(`#hand .card[data-card="${id}"]`)!.getBoundingClientRect(); return { x: b.x + 30, y: b.bottom - 12 }; });
  for (let i = 0; i < 3; i++) {
    await page.mouse.move(at.x, at.y, { steps: 3 }); await page.waitForTimeout(900);
    const up = await near(6); assert.ok(up.ok, `lifted: the light went with the card (${up.at})`);
    await page.mouse.move(at.x, at.y - 480, { steps: 2 }); await page.waitForTimeout(1200);
    const back = await near(6); assert.ok(back.ok, `left: the light came back with it (${back.at})`);
  }
  ok('a mouse lifts the lit card and leaves it: the light goes with it, there and back');
  await context.close();
};

const game: typeof play = (...a) => gameAgain(`first-games, game ${a[0]}`, () => play(...a));

try {
  const [w, h] = (process.env.SIZE ?? '').split('x').map(Number);
  if (w && h) await Promise.all([game(1, ['sky'], { width: w, height: h }), game(2, ['hum', 'slip'], { width: w, height: h }), game(3, ['slip'], { width: w, height: h })]);
  else {
    await Promise.all([game(1, ['sky']), game(3, ['slip'])]);
    await Promise.all([game(2, ['hum', 'slip']), game(1, ['sky'], { width: 320, height: 568 }), shut(), planet()]);
    // (the small phones: every line of the other two games)
    await Promise.all([game(2, ['hum', 'slip'], { width: 375, height: 667 }), game(3, ['slip'], { width: 375, height: 667 })]);
    await mouse();
  }
  console.log(`first-games (${WEBKIT ? 'WebKit' : 'Chromium'}): PASS`);
} finally {
  await browser.close();
  await f.close();
}
process.exit(0);
