// CARDS AS REAL OBJECTS, IN THE REAL GAME (owner, 2026-12-22: "They get thickness, bend and foil"): a card
// never turns see-through (my turn, a card picked, the long wait, the opponent's turn); the foil lies on the
// ink, follows a mouse or a finger over the hand and goes back when they leave; Reduce motion moves nothing.
// The motion sensor went on 2027-01-01 (owner: "silly - I'd say remove"): turning the phone does nothing,
// nobody is asked for it, and Settings has no row for it.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { launchIphoneEngine } from './helpers/iphone-engine.js';
import { newGame, type State } from '../../src/engine/index.js';
import { positionSave } from './position.js';
import { productFixture } from './helpers/product-fixture.js';
import { resumeSavedGame } from './helpers/menu-nav.js';

const WEBKIT = process.env.PW_ENGINE === 'webkit';
const ok = (what: string) => console.log(`  ok ${what}`);
const f = await productFixture();
const browser = WEBKIT ? await launchIphoneEngine() : await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const base = newGame(3107) as State;
const save = positionSave({ state: { ...base, phase: 'ACT', actor: 0, turnPlayer: 0, history: [] }, coach: { step: 99, taught: [], known: [], choice: 0, summaryDone: true } });

const open = async (route: string, o: { still?: boolean; width?: number; height?: number; asks?: boolean } = {}) => {
  const width = o.width ?? 390, phone = width < 700;
  const context = await browser.newContext({ viewport: { width, height: o.height ?? 844 }, deviceScaleFactor: 1, ...(o.asks ? { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' } : {}), ...(phone ? { hasTouch: true, ...(WEBKIT ? {} : { isMobile: true }) } : {}) });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => { if (!/due to access control checks/.test(String(e))) errors.push(String(e)); });
  await page.addInitScript(({ save, still, asks }) => {
    (window as unknown as Record<string, unknown>).__name = (fn: unknown) => fn;
    for (const x of ['', 'futa05-test:', 'futa05:']) {
      localStorage.setItem(`${x}severgrow.save.v7`, save);
      localStorage.setItem(`${x}severgrow.settings.v1`, JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, vibration: false, reduceMotion: still }));
    }
    const w = window as unknown as { __asked: number; DeviceOrientationEvent: { requestPermission?: () => Promise<string> } };
    w.__asked = 0;
    w.DeviceOrientationEvent ??= (class extends Event {}) as unknown as typeof w.DeviceOrientationEvent;
    if (asks) w.DeviceOrientationEvent.requestPermission = () => { w.__asked++; return Promise.resolve('granted'); };
    else delete w.DeviceOrientationEvent.requestPermission;
  }, { save, still: o.still ?? false, asks: o.asks ?? false });
  await page.goto(f.origin + route);
  await page.waitForFunction('window.__severgrow?.ready?.()');
  return { context, page, errors };
};
type P = Awaited<ReturnType<typeof open>>['page'];
const play = async (page: P) => { await resumeSavedGame(page); await page.waitForSelector('#hand .card'); await page.waitForFunction('!window.__severgrow.busy()'); await page.waitForTimeout(900); };
const foil = (page: P) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#hand .card-foil')].map((e) => parseFloat(e.style.backgroundPosition)));
const seeThrough = (page: P, ms: number) => page.evaluate((ms) => new Promise<number>((done) => { let least = 1; const end = performance.now() + ms; const look = () => { for (const c of document.querySelectorAll('#hand .card')) least = Math.min(least, +getComputedStyle(c).opacity); if (performance.now() < end) requestAnimationFrame(look); else done(least); }; look(); }), ms);
/** Turn the phone: `n` readings from the sensor, 40 ms apart, and then the frame that draws the last one. */
const turn = (page: P, gamma: number, n = 12) => page.evaluate(({ gamma, n }) => new Promise<void>((done) => { let i = 0; const go = () => { const e = new Event('deviceorientation'); Object.assign(e, { beta: 40, gamma }); window.dispatchEvent(e); if (++i < n) setTimeout(go, 40); else setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => done())), 60); }; go(); }), { gamma, n });

const solid = async (width: number, height: number) => {
  const { context, page, errors } = await open('/', { width, height });
  await play(page);
  const name = `${width}x${height}`;
  assert.equal(await seeThrough(page, 300), 1, `${name}: my turn`);
  await page.locator('#hand .card').nth(2).click({ position: { x: 12, y: 40 } });
  await page.waitForSelector('#hand .card.lifted');
  await page.waitForTimeout(300);
  assert.equal(await seeThrough(page, 200), 1, `${name}: beside a picked card`);
  // the hand opens round it: its two neighbours give way, nobody else moves
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#hand .card')].map((c) => getComputedStyle(c).translate.split(' ')[0])),
    await page.evaluate(() => { const cards = [...document.querySelectorAll('#hand .card')], at = cards.findIndex((c) => c.classList.contains('lifted')); return cards.map((_, i) => (i === at - 1 ? '-5px' : i === at + 1 ? '5px' : '0px')); }), `${name}: the hand parts`);
  await page.locator('#hand .card.lifted').click({ position: { x: 12, y: 40 } });
  await page.waitForFunction(() => [...document.querySelectorAll('#hand .card')].every((c) => /^(none|0px)$/.test(getComputedStyle(c).translate)), undefined, { timeout: 5000 });
  await page.evaluate(() => document.documentElement.classList.add('idle-urgency'));
  assert.equal(await seeThrough(page, 1300), 1, `${name}: the long wait`);
  await page.evaluate(() => { document.documentElement.classList.remove('idle-urgency'); document.documentElement.dataset.step = 'opp'; document.getElementById('hand')!.classList.add('waiting'); });
  await page.waitForTimeout(300);
  assert.equal(await seeThrough(page, 200), 1, `${name}: the opponent's turn`);
  // The opponent's turn is only posed here: any redraw of the hand (hand.ts, `waiting` follows whose turn it
  // really is) puts it back to mine. So the pose is held while the shade is read.
  const shade = await page.evaluate(() => new Promise<string>((done) => {
    const until = performance.now() + 3000;
    const look = () => {
      const hand = document.getElementById('hand')!;
      const posed = hand.classList.contains('waiting');
      const colour = getComputedStyle(hand.querySelector('.card-light')!).backgroundColor;
      if (/0\.52\d*\)$/.test(colour)) return done('in shade');
      if (performance.now() > until) return done(`${colour}, pose ${posed ? 'held' : 'taken away'}`);
      document.documentElement.dataset.step = 'opp'; hand.classList.add('waiting');
      requestAnimationFrame(look);
    };
    look();
  }));
  assert.equal(shade, 'in shade', `${name}: in shade`);
  ok(`${name}: a card is solid at every step, and steps back into shade`);
  assert.deepEqual(errors, []);
  await context.close();
};
/** A pointer over the hand, at this share of its width (null: it leaves). */
const over = (page: P, share: number | null) => page.evaluate((share) => new Promise<void>((done) => {
  const hand = document.getElementById('hand')!, r = hand.getBoundingClientRect();
  const say = (type: string, x: number) => hand.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: r.top + r.height / 2, pointerType: 'mouse' }));
  if (share === null) say('pointerleave', 0);
  else { say('pointerenter', r.left + r.width * share); say('pointermove', r.left + r.width * share); }
  requestAnimationFrame(() => requestAnimationFrame(() => done()));
}), share);
const light = async () => {
  const { context, page, errors } = await open('/');
  await play(page);
  const rest = await foil(page);
  assert.ok(rest.length >= 5 && rest.every((v, i) => i === 0 || v >= rest[i - 1]!) && rest.at(-1)! - rest[0]! > 30, `the light lies across the hand: ${rest}`);
  assert.ok(await page.evaluate(() => { const s = getComputedStyle(document.querySelector('#hand .card-foil')!); return /url\(/.test(s.maskImage || s.getPropertyValue('-webkit-mask-image')); }), 'on the ink only');
  await over(page, .05);
  const moved = await foil(page);
  assert.notDeepEqual(moved, rest, `a pointer carries it: ${rest} -> ${moved}`);
  await page.evaluate(() => { const w = window as unknown as { __writes: number }; w.__writes = 0; new MutationObserver((r) => { w.__writes += r.length; }).observe(document.getElementById('hand')!, { subtree: true, attributes: true, attributeFilter: ['style'] }); });
  await page.waitForTimeout(1000);
  assert.equal(await page.evaluate(() => (window as unknown as { __writes: number }).__writes), 0, 'and rests when the pointer rests');
  await over(page, null);
  assert.deepEqual(await foil(page), rest, 'it goes back when the pointer leaves');
  ok(`the foil follows a pointer (${rest[0]}..${rest.at(-1)} -> ${moved[0]}..${moved.at(-1)}), rests with it and goes back`);
  assert.deepEqual(errors, []);
  await context.close();
};
const noSensor = async () => {
  const { context, page, errors } = await open('/', { asks: true });
  assert.equal(await page.locator('#card-tilt, #card-tilt-row').count(), 0, 'no row in Settings');
  await play(page);
  const rest = await foil(page);
  await turn(page, 0, 3); await turn(page, 14);
  assert.deepEqual([await foil(page), await page.evaluate(() => (window as unknown as { __asked: number }).__asked)], [rest, 0], 'never asked, never read');
  ok('turning an iPhone does nothing, and it is never asked');
  assert.deepEqual(errors, []);
  await context.close();
};
const none = async (what: string, route: string, still: boolean) => {
  const { context, page, errors } = await open(route, { still });
  await play(page);
  const rest = await foil(page);
  await over(page, .05);
  assert.deepEqual(await foil(page), rest);
  ok(`${what}: nothing moves`);
  assert.deepEqual(errors, []);
  await context.close();
};
try {
  await Promise.all([solid(390, 844), light()]);
  await Promise.all([solid(1440, 900), noSensor()]);
  await none('Reduce motion', '/', true);
  console.log(`card-objects (${WEBKIT ? 'WebKit' : 'Chromium'}): PASS`);
} finally {
  await browser.close();
  await f.close();
}
process.exit(0);
