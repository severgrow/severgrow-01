// The Smart Cockpit changes the control surface; check its current responsive behavior
// before the engine-facing critical flows instead of the retired board-control geometry.
import './futa04-smart-cockpit.js';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { servePreview } from './helpers/preview-port.js';
import { apply, legalActions, viewFor } from '../../src/engine/index.js';
import { skipPlan } from '../src/logic/emptyturn.js';
import type { State } from '../../src/engine/index.js';
import { assertDistChannel } from './helpers/dist-channel.js';
// Run the focused sort/pile regression after the board-turn suite. Both suites now take a FREE
// port (helpers/preview-port.ts), so they can run concurrently in different worktrees too.
await import('./futa04-sort-layout.js');
await import('./foundation-restart.js');
// The page is served on a FREE port (helpers/preview-port.ts) so this suite can run in two
// worktrees at once without fighting over a hardcoded number.
const served = process.env.FUTA04_URL ? null : await servePreview(4192, { build: { outDir: process.env.FUTA04_DIST ?? 'dist' }, logLevel: 'silent' });
const BASE = process.env.FUTA04_URL ?? served!.url;
const server = served?.server ?? null;
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'], ...(process.env.FUTA04_URL && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}) });
let checks = 0;
const check = (value: unknown, name: string) => { assert(value, name); checks++; };
const state = (p: Page) => p.evaluate(() => (window as any).__severgrow.state() as State);
const idle = async (p: Page) => {
  await p.waitForFunction(() => { const h = (window as any).__severgrow; return h && !h.busy() && h.state()?.actor === 0; }, undefined, { timeout: 30000 });
  const s = await state(p), view = viewFor(s, 0);
  const autoSkip = await p.evaluate(() => (window as any).__severgrow.settings().autoSkip as boolean);
  // The owner's essentials-only policy fixes autoSkip ON, ignoring the old saved false value.
  // busy() can clear one render before that automatic EndAct: wait for the actual settled state.
  if (s.phase === 'ACT' && skipPlan(legalActions(view), view.hand.length, autoSkip).kind === 'auto') {
    await p.waitForFunction(() => { const h = (window as any).__severgrow; return !h.busy() && h.state()?.actor === 0 && h.state()?.phase !== 'ACT'; }, undefined, { timeout: 30000 });
  }
};
// Fanned cards intentionally overlap, but never past a card's own midpoint (0.86): the centre of a
// card must be that card's own surface. This used to search for any exposed piece because the
// enlarged cards' overlap could put the next card over the centre; clicking the centre now asserts
// the invariant on every viewport this suite walks instead of working around it.
const clickVisibleCard = async (p: Page, id: number) => {
  const point = await p.locator(`#hand [data-card="${id}"]`).evaluate(el => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y)?.closest('#hand .card') as HTMLElement | null;
    return { x, y, hit: hit === el ? null : (hit?.dataset.card ?? 'nothing'), visible: r.width > 0 && r.height > 0 };
  });
  assert.equal(point.hit, null, `Card ${id} owns its centre (it is ${point.hit})`);
  assert(point.visible, `Card ${id} is on screen`);
  await p.mouse.click(point.x, point.y);
};
mkdirSync('/tmp/main2-shots', { recursive: true });
try {
for (const [w, h] of [[360,640],[390,664],[390,844],[430,932],[768,1024],[1280,800],[1440,900],[1600,980],[1920,1080]]) {
  const phone = w! <= 600;
  const page = await browser.newPage({ viewport: { width: w!, height: h! }, hasTouch: phone, isMobile: phone, ignoreHTTPSErrors: Boolean(process.env.FUTA04_URL) });
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    (window as any).__name = (f: unknown) => f;
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('severgrow.save.v7', 'MAIN-SENTINEL');
    localStorage.setItem('test:severgrow.save.v7', 'TEST-SENTINEL');
    localStorage.setItem('main2:severgrow.settings.v1', JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, speed: 'fast', reduceMotion: true, autoSkip: false, confirmPolicy: 'always' }));
  });
  await page.goto(BASE+'?seed=219682080&lab=1&design=1&tools=1');
  await assertDistChannel(page);   // loud if the served dist was built for another channel
  await idle(page); await page.waitForTimeout(600);
  check(await page.locator('#board g.hex-cell').count() === 37, `${w}: Classic geometry`);
  check(await page.locator('#menu-lab,#menu-design,#sheet-lab,.design-v2-board').count() === 0, `${w}: tools cannot open`);
  check(await page.evaluate(() => document.documentElement.classList.contains('test-typography-v2')), `${w}: typography`);
  check(await page.evaluate(() => document.documentElement.dataset.guide === 'full'), `${w}: Full guidance`);
  check(await page.evaluate(p => Boolean(document.documentElement.dataset.thumb) === p, phone), `${w}: phone policy`);
  check(await page.locator('#tool-weak,#tool-targets').count() === 0, `${w}: weak buttons removed`);
  let before = await state(page);
  await page.click('#deck'); await idle(page);
  let grown = await state(page);
  check(grown.phase === 'ACT', `${w}: actual draw enters Grow`);
  check(JSON.stringify(grown) === JSON.stringify(apply(before, { t:'Draw', from:'deck' })), `${w}: draw matches engine`);
  const action = legalActions(viewFor(grown,0)).find(a=>a.t==='Sprout');
  assert(action?.t === 'Sprout');
  await clickVisibleCard(page, action.card);
  const growSurface = await page.locator(`#hand [data-card="${action.card}"]`).evaluate(el => {
    const s = getComputedStyle(el); return { border:s.borderTopColor, outline:s.outlineStyle, glow:s.boxShadow };
  });
  check(growSurface.border === 'rgba(0, 0, 0, 0)' && growSurface.outline === 'none' && !growSurface.glow.includes('0px 0px 0px 1px'),
    `${w}: selected Grow card has edge light without an added contour`);
  const key = `${action.coord.q},${action.coord.r}`;
  const target = page.locator(`#board g.hex-cell[data-key="${key}"]`);
  // `path.hex` is the rule cell itself. The cell group carries no picture — the painted ground and
  // the tile art live in groups of their own (so the cell's own box is hex-sized) — and the artwork
  // deliberately overhangs its hex from those other layers.
  const face = target.locator('path.hex');
  const box = await face.boundingBox(); assert(box);
  await page.screenshot({ path: `/tmp/main2-shots/${w}x${h}-grow.png` });
  const hit = await page.evaluate(([x,y]) => document.elementFromPoint(x!,y!)?.closest('g.hex-cell')?.getAttribute('data-key'), [box.x+box.width/2,box.y+box.height/2]);
  if (hit !== key) console.log(await page.evaluate(([x,y]) => ({hit: document.elementFromPoint(x!,y!)?.outerHTML.slice(0,200),vb: document.querySelector('#board')?.getAttribute('viewBox'),wrap: document.querySelector('#board-wrap')?.getBoundingClientRect().toJSON(),under:getComputedStyle(document.querySelector('#board-wrap')!).getPropertyValue('--cam-under')}), [box.x+box.width/2,box.y+box.height/2]));
  check(hit === key, `${w}: seed219682080 legal target receives hit (${hit})`);
  const legalKeys = legalActions(viewFor(grown,0)).flatMap(a => a.t==='Sprout' && a.card===action.card ? [`${a.coord.q},${a.coord.r}`] : []);
  const obscured = await page.evaluate(keys => {
    const tip=document.querySelector('#first-tip'); if(!tip || (tip as HTMLElement).hidden) return [];
    const r=tip.getBoundingClientRect();
    const overlaps=(el:Element)=>{const b=el.getBoundingClientRect();return b.width && r.left<b.right && r.right>b.left && r.top<b.bottom && r.bottom>b.top;};
    return [...keys.filter(k=>{const el=document.querySelector(`#board .hex-cell[data-key="${k}"] path.hex`);return el&&overlaps(el);}), ...[...document.querySelectorAll('#board .landmark')].filter(overlaps).map(e=>'home:'+e.getAttribute('data-key'))];
  },legalKeys);
  check(obscured.length===0,`${w}: tip leaves all playable hexes and both homes clear (${obscured})`);
  await face.click();
  await idle(page);
  let expectedGrow = apply(grown, action);
  const expectedView = viewFor(expectedGrow, 0);
  if (skipPlan(legalActions(expectedView), expectedView.hand.length, true).kind === 'auto') expectedGrow = apply(expectedGrow, {t:'EndAct'});
  check(JSON.stringify(await state(page)) === JSON.stringify(expectedGrow), `${w}: first valid target tap places exact action, including the automatic step`);
  await face.click(); await idle(page);
  check(JSON.stringify(await state(page)) === JSON.stringify(expectedGrow), `${w}: repeated target tap cannot duplicate the action`);
  check(await page.locator('#board .mark-line,#board .mark-ink').count() === 0, `${w}: artwork communicates ownership without shapes`);
  await page.click('#tool-undo'); await idle(page);
  check(JSON.stringify(await state(page)) === JSON.stringify(grown), `${w}: Undo restores exact state`);
  // Esc clears a pick; with nothing picked it opens the match menu (Final-20 keyboard play,
  // owner-approved 2026-12-16), and Esc again closes it.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  if (await page.locator('#sheet-menu').isVisible()) {
    await page.keyboard.press('Escape');
    await page.locator('#sheet-menu').waitFor({ state: 'hidden' });
  }
  await page.locator('#smart-context').click();
  if (await page.locator('#smart-selector').isVisible()) await page.locator('#smart-selector button[data-action^="skip:"]').first().click();
  await idle(page);
  check((await state(page)).phase === 'DISCARD', `${w}: end Grow enters Throw`);
  before = await state(page);
  const discard = legalActions(viewFor(before,0)).find(a=>a.t==='Discard'); assert(discard?.t==='Discard');
  const throwCard = page.locator(`#hand [data-card="${discard.card}"]`);
  await clickVisibleCard(page, discard.card);
  const throwCards = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#hand .card, #discard .pile-top.card')].map(el => {
    const r = el.getBoundingClientRect();
    return { name: el.closest('#discard') ? 'discard' : `hand ${el.dataset.card}`, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  }));
  check(throwCards.every(r => r.left >= -0.5 && r.right <= w! + 0.5 && r.top >= -0.5 && r.bottom <= h! + 0.5),
    `${w}: every hand card and the enlarged Throw card remains fully on screen (${JSON.stringify(throwCards)})`);
  check(JSON.stringify(await state(page)) === JSON.stringify(before), `${w}: selecting Throw leaves engine state unchanged`);
  check(await throwCard.evaluate(el => el.classList.contains('futa04-throw-picked') && getComputedStyle(el).filter === 'grayscale(1)'), `${w}: Throw selection is enlarged and colorless`);
  check(await throwCard.evaluate(el => {
    const s = getComputedStyle(el); return s.borderTopColor === 'rgba(0, 0, 0, 0)' && s.outlineStyle === 'none' && !s.boxShadow.includes('0px 0px 0px 1px');
  }), `${w}: selected Throw card has red edge light without an added contour`);
  await clickVisibleCard(page, discard.card);
  await page.waitForTimeout(100);
  check(JSON.stringify(await state(page)) === JSON.stringify(before), `${w}: the second card tap deselects and never throws`);
  check((await page.locator('#hand .futa04-throw-picked').count()) === 0, `${w}: nothing stays picked after the second tap`);
  await clickVisibleCard(page, discard.card);
  await page.locator('#discard').click();
  await page.waitForTimeout(100);
  check((await state(page)).history!.some(e => e.t === 'Discard' && e.card === discard.card), `${w}: actual pile throw`);
  await idle(page);
  const saved = await state(page);
  await page.evaluate(() => history.replaceState(null, '', location.pathname));
  await page.reload(); await page.waitForTimeout(500);
  // Owner decision (2026-10-19): the product main menu has NO Continue. This suite uses the
  // saved match only as a fixture for the post-resume checks, so it invokes the hidden legacy
  // control directly — it is not asserting that a player can reach it. Boot first, so the click
  // cannot land before main.ts binds the control.
  await page.waitForFunction(() => (window as any).__severgrow?.ready?.() === true, undefined, { timeout: 20000 });
  await page.evaluate(() => (document.getElementById('menu-continue') as HTMLButtonElement | null)?.click());
  await idle(page);
  check(JSON.stringify(await state(page)) === JSON.stringify(saved), `${w}: resume after turn`);
  await page.click('#hud-menu');
  check(await page.locator('#gm-turn').textContent(), `${w}: Pause retains turn info`);
  check(await page.locator('#gm-score-you').textContent() !== null, `${w}: Pause retains scores`);
  await page.screenshot({ path: `/tmp/main2-shots/${w}x${h}-pause.png` });
  const sentinels = await page.evaluate(() => [localStorage.getItem('severgrow.save.v7'),localStorage.getItem('test:severgrow.save.v7')]);
  // getItem is prefixed after boot; inspect actual keys through enumeration.
  const raw = await page.evaluate(() => ({ ...localStorage }));
  check(raw['severgrow.save.v7'] === 'MAIN-SENTINEL' && raw['test:severgrow.save.v7'] === 'TEST-SENTINEL', `${w}: saves preserved`);
  void sentinels;
  check(errors.length === 0, `${w}: console ${errors.join(' | ')}`);
  console.log(`${w}x${h}: critical flow passed`);
  await page.close();
}
console.log(`${checks} candidate checks passed`);
} finally { await browser.close(); server?.httpServer.close(); }
