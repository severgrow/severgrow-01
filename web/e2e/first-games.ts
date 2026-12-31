// THE FIRST THREE GAMES WITHOUT WORDS (/test only; owner, 2026-12-31: "10 year old kid from any country should understand
// first 3 levels with no text ... for player not to be able to play something else"). Each game is played on an empty
// phone by somebody who touches what is in colour. Before every right touch they touch something wrong, which must
// change nothing. Then:
//   no sentence is ever on the screen, every game is won, each small surprise comes once and leaves;
//   the menu's keys that are not open yet are there, dimmed, and a tap names the level to finish.
//     FUTA_DIST=… node --import tsx web/e2e/first-games.ts        (PW_ENGINE=webkit for the iPhone engine)
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { CAMPAIGN_LEVELS } from '../../src/campaign/levels.js';
import { litTarget } from '../src/lessons/lesson-view.js';
import type { Lit } from '../src/lessons/lessons.js';
import { productFixture } from './helpers/product-fixture.js';

const WEBKIT = process.env.PW_ENGINE === 'webkit';
const f = await productFixture({ offlineApiPort: Number(process.env.OFFLINE_API_PORT ?? 65530) });
const browser = WEBKIT ? await webkit.launch() : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });
const ok = (what: string) => console.log(`  ok ${what}`);

/** A phone on which the levels before `level` are done and nothing else has happened. */
const open = async (level: number, size: { width: number; height: number }): Promise<{ page: Page; errors: string[]; done: () => Promise<void> }> => {
  const context = await browser.newContext({ viewport: size, hasTouch: true, ...(WEBKIT ? {} : { isMobile: true }) });
  const page = await context.newPage(), errors: string[] = [];
  page.on('pageerror', (e) => { if (!/access control checks/.test(String(e))) errors.push(String(e).slice(0, 200)); });
  await page.addInitScript(({ g, ids }) => {
    (window as any).__name = (x: unknown) => x;
    (window as any).__seen = [];
    if (g > 1) for (const x of ['futa05:', 'futa05-test:']) if (!localStorage.getItem(`${x}severgrow.campaign.progress.v3`)) {
      localStorage.setItem(`${x}severgrow.unlocks.v1`, 'new');
      localStorage.setItem(`${x}severgrow.campaign.progress.v3`, JSON.stringify({ version: 1, unlocked: g, completed: ids, best: {} }));
    }
    new MutationObserver((list) => { for (const m of list) for (const e of m.addedNodes) if (e instanceof HTMLElement && e.classList.contains('surprise')) (window as any).__seen.push(e.className.split('surprise-')[1]); }).observe(document, { childList: true, subtree: true });
  }, { g: level, ids: CAMPAIGN_LEVELS.slice(0, level - 1).map((l) => l.id) });
  await page.goto(`${f.origin}/test/`);
  await page.waitForFunction('window.__severgrow?.ready?.()');
  await page.waitForTimeout(400);
  return { page, errors, done: () => context.close() };
};

type Now = { id: string; lit: Lit | null; busy: boolean; over: boolean; mine: boolean; moves: number; words: string; winner: number | null };
const look = (page: Page): Promise<Now> => page.evaluate(() => {
  const h = (window as any).__severgrow, s = h.state(), l = h.lesson();
  const plate = document.getElementById('lesson-plate');
  return { id: l?.beat?.id ?? '', lit: l?.beat?.lit ?? null, busy: !!h.busy(), over: !!s?.result, mine: s?.actor === 0, moves: s?.history?.length ?? 0, winner: s?.result?.winner ?? null, words: plate && !plate.hidden && plate.getClientRects().length ? plate.innerText.trim() : '' };
});
const spot = (page: Page, selector: string) => page.evaluate((q) => {
  const el = document.querySelector(q), box = (el?.matches('.hex-cell') ? el.querySelector(':scope > path.hex') ?? el : el)?.getBoundingClientRect();
  if (!box?.width) return null;
  const card = q.includes('.card');
  return { x: box.x + (card ? Math.min(14, box.width / 2) : box.width / 2), y: box.y + (card ? Math.min(30, box.height / 2) : box.height / 2) };
}, selector);

const play = async (level: number, surprises: string[], size = { width: 390, height: 844 }) => {
  const name = `game ${level} at ${size.width}`, { page, errors, done } = await open(level, size);
  await page.tap('#menu-play');
  if (level > 1) { await page.waitForTimeout(600); await page.tap('#menu-campaign'); }
  const until = Date.now() + 150_000;
  let step = '', turn = 0, wrong = 0, words = '', s: Now;
  for (;;) {
    assert.ok(Date.now() < until, `${name}: stuck at "${step}"`);
    s = await look(page).catch(() => ({ id: '', lit: null, busy: true, over: false, mine: false, moves: 0, words: '', winner: null }));
    if (s.over) break;
    if (s.words) words = s.words;
    if (s.busy || !s.mine || !s.lit || s.lit.t === 'none') { await page.waitForTimeout(120); continue; }
    const right = litTarget(s.lit, ['-2,2', '2,-2']).selectors;
    if (s.id !== step) {
      step = s.id; turn = 0;
      // something in grey: a card, a pile, a tile, whichever is not the one
      const grey = ['.card[data-card]', '#discard', '#deck', '.hex-cell[data-key="2,0"]', '.hex-cell[data-key="-2,0"]'].filter((q) => !right.includes(q));
      const at = await spot(page, grey[wrong % grey.length]!), clear = at && await page.evaluate(({ x, y, r }) => { const hit = document.elementFromPoint(x, y); return !r.some((q) => hit?.closest(q)); }, { ...at, r: right });
      if (at && clear) {
        await page.touchscreen.tap(at.x, at.y);
        await page.waitForTimeout(90);
        const after = await look(page);
        assert.deepEqual([after.moves, after.id], [s.moves, s.id], `${name}: a wrong tap at "${step}" played something`);
        wrong++;
      }
    }
    const at = await spot(page, right[turn++ % Math.max(1, right.length)] ?? '#nothing');
    if (at) await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(170);
  }
  assert.equal(s.winner, 0, `${name}: won`);
  assert.equal(words, '', `${name}: a sentence was on the screen`);
  assert.ok(wrong >= 5, `${name}: only ${wrong} wrong taps were tried`);
  assert.deepEqual(await page.evaluate(() => (window as any).__seen), surprises, `${name}: the small surprises`);
  await page.waitForSelector('#gameover:not([hidden])', { timeout: 30_000 });
  await page.waitForFunction(() => !document.querySelector('.surprise'), undefined, { timeout: 15_000 });
  assert.deepEqual(errors, []);
  ok(`${name}: won by touching what is lit; ${wrong} wrong taps played nothing; no sentence; ${surprises.join(' and ')} came and went`);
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

try {
  await Promise.all([play(1, ['sky']), play(3, ['sky'])]);
  await Promise.all([play(2, ['slip', 'hum']), play(1, ['sky'], { width: 320, height: 568 }), shut()]);
  console.log(`first-games (${WEBKIT ? 'WebKit' : 'Chromium'}): PASS`);
} finally {
  await browser.close();
  await f.close();
}
process.exit(0);
