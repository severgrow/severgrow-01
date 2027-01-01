// THE FIRST THREE GAMES IN A ROW, as a new player at the live address meets them (owner, 2026-12-27 and 2026-12-31; live since
// 2027-01-01): an empty phone, PLAY goes straight into game 1, nothing but taps on what is lit wins game after game, no
// window ever opens, each card leads to the next. Then the menu has grown: Practice is open, Play online is there and shut,
// the Planet is not there yet. Real taps, no shortcuts, both engines. (first-games.ts looks at each game closely. Until
// 2027-01-01 this played the worded course: 20 sentences in a box, Play online open after game 3.)
//   FUTA_DIST=… node --import tsx web/e2e/short-course.ts        (PW_ENGINE=webkit for the iPhone engine)
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { launchIphoneEngine } from './helpers/iphone-engine.js';
import type { Page } from 'playwright-core';
import { litTarget } from '../src/lessons/lesson-view.js';
import type { Lit } from '../src/lessons/lessons.js';
import { productFixture } from './helpers/product-fixture.js';

const WEBKIT = process.env.PW_ENGINE === 'webkit';
const OUT = 'docs/screens/short-course';
mkdirSync(OUT, { recursive: true });
const fixture = await productFixture({ offlineApiPort: Number(process.env.OFFLINE_API_PORT ?? 65530) });
const browser = WEBKIT ? await launchIphoneEngine() : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });
const [width, height] = (process.env.VIEW ?? '390x844').split('x').map(Number) as [number, number];
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(process.env.DPR ?? 1), hasTouch: true, ...(WEBKIT ? {} : { isMobile: true }) });
const errors: string[] = [];
// (The iPhone engine reports a request to a server that is not there as a page error; there is none here.)
page.on('pageerror', (e) => { if (!/access control checks/.test(String(e))) errors.push(String(e).slice(0, 200)); });
let n = 0;
const check = (ok: boolean, what: string) => { n++; assert.ok(ok, what); console.log(`  ok  ${what}`); };
const shot = (name: string) => page.screenshot({ path: `${OUT}/${WEBKIT ? 'ios-' : ''}${name}.png` });
const shown = (id: string) => page.evaluate((x) => { const e = document.getElementById(x); return !!e && !e.hidden && e.getClientRects().length > 0; }, id);

type Beat = { id: string; line: string; explain?: boolean; lit: Lit } | null;
const look = () => page.evaluate(() => {
  const h = (window as any).__severgrow;
  const s = h.state(); const l = h.lesson();
  return {
    phase: s?.phase as string, actor: s?.actor as number, busy: !!h.busy(), level: l?.level as number, beat: (l?.beat ?? null) as any, stage: !!l?.stage,
    settled: !!l?.handSettled, explainAge: l ? performance.now() - l.explainAt : 0, result: s?.result ?? null, card: h.sel?.()?.card ?? null,
    plate: (() => { const p = document.getElementById('lesson-plate'); return p && !p.hidden ? p.innerText.trim() : ''; })(),
  };
}) as Promise<{ phase: string; actor: number; busy: boolean; level: number; beat: Beat; stage: boolean; settled: boolean; explainAge: number; result: any; card: number | null; plate: string }>;

/** A finger on the middle of the lit thing (a hex by its own box, a card by its visible top). */
let bloomTile = 0;
const tapLit = async (p: Page, lit: Lit): Promise<boolean> => {
  const all = litTarget(lit, ['-2,2', '2,-2']).selectors;
  // A Bloom's tiles are touched one after another.
  const sel = all[lit.t === 'hexes' ? bloomTile++ % all.length : 0];
  if (!sel) return false;
  const box = await p.locator(sel).first().boundingBox();
  if (!box) return false;
  await p.touchscreen.tap(box.x + box.width / 2, box.y + (lit.t === 'card' || lit.t === 'cards' ? Math.min(26, box.height / 2) : box.height / 2));
  return true;
};

/** What a tap plays. Anything else that is lit is only being shown. */
const PLAYS = ['deck', 'discard', 'hex', 'hexes', 'card', 'bloom', 'end'];

const playGame = async (level: number): Promise<{ said: string[]; steps: string[]; taps: number; result: any }> => {
  await page.waitForFunction((l) => (window as any).__severgrow?.lesson?.()?.level === l && (window as any).__severgrow.state()?.phase !== 'GAME_OVER'
    // The game opens on a sentence; the who-starts ceremony (game 3) holds everything until then.
    && (!!(window as any).__severgrow.lesson().beat), level, { timeout: 20_000 });
  const from = await page.evaluate(() => (window as any).__said.length as number), lines = (): Promise<string[]> => page.evaluate((i) => (window as any).__said.slice(i), from);
  const steps: string[] = [];
  let taps = 0; let shots = 0; let quietSince = 0;
  for (const until = Date.now() + 75_000; Date.now() < until;) {
    const s = await look();
    if (s.phase === 'GAME_OVER') return { said: await lines(), steps, taps, result: s.result };
    if (s.stage || !s.settled || s.busy || s.actor !== 0) { await page.waitForTimeout(60); quietSince = 0; continue; }
    assert.equal(s.plate, '', `game ${level}: no window over the game`);
    if (s.beat && PLAYS.includes(s.beat.lit.t)) {
      quietSince = 0; taps++; if (steps.at(-1) !== s.beat.id) steps.push(s.beat.id);
      if (process.env.SHOTS) await shot(`g${level}-${++shots}`);
      await page.waitForTimeout(450);
      await tapLit(page, s.beat.lit);
      await page.waitForTimeout(220);
      continue;
    }
    // Silent: the player's own move. A beginner plays what they were shown; the lesson knows what that is.
    quietSince ||= Date.now();
    if (Date.now() - quietSince < 500) { await page.waitForTimeout(80); continue; }
    const did = await page.evaluate(() => {
      const h = (window as any).__severgrow; const legal = h.legal();
      const a = h.lessonMove() ?? legal.find((x: any) => x.t === 'EndAct') ?? legal[0];
      return h.playFor(a, 0) ? a.t : null;
    });
    if (did) taps++;
    quietSince = 0;
    await page.waitForTimeout(120);
  }
  throw new Error(`game ${level} never finished: ${JSON.stringify(await look())}`);
};
/** The result card. When it does not come, say whether the page went silent (a stopped engine) or kept running without it. */
const waitCard = async () => {
  try {
    await page.waitForFunction(() => !(document.getElementById('gameover') as HTMLElement).hidden, undefined, { timeout: 20_000 });
  } catch (error) {
    const answer = await Promise.race([
      page.evaluate(() => { const h = (window as any).__severgrow; return { phase: h.state()?.phase, busy: h.busy(), visible: document.visibilityState, classes: document.documentElement.className, running: document.getAnimations().filter((a) => a.playState === 'running').length }; }),
      new Promise<string>((done) => setTimeout(() => done('the page no longer answers'), 5_000)),
    ]).catch((e) => String(e));
    throw new Error(`the result card did not come in 20 s: ${JSON.stringify(answer)}`, { cause: error });
  }
  await page.waitForTimeout(1800);
};
const text = (id: string) => page.evaluate((x) => { const e = document.getElementById(x); return e && !e.hidden ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, id);

await page.addInitScript(() => {
  const w = window as unknown as { __said: string[] }; w.__said = [];
  new MutationObserver((list) => { for (const m of list) for (const e of m.addedNodes) if (e instanceof HTMLElement && e.classList.contains('first-words')) w.__said.push(e.textContent ?? ''); }).observe(document, { childList: true, subtree: true });
});
await page.goto(`${fixture.origin}/`);
await page.waitForFunction('window.__severgrow?.ready()');
await page.waitForTimeout(400);
await shot('menu-new');
check(await shown('menu-play'), 'an empty phone: PLAY is there');
check(!(await shown('menu-world')), 'and the Planet is not');
await page.tap('#menu-play');
const one = await playGame(1);
check(!(await shown('play-menu')), 'PLAY went straight into game 1');
check(one.result.winner === 0 && one.result.reason === 'strangle', `game 1: taps on the light surround their home (${one.taps} taps, ${one.said.length} sentences)`);
console.log(one.said.map((l) => `        "${l}"`).join('\n'));
await waitCard(); await shot('card-1');
// One win card for every game (owner, 2027-01-01): the level on the small line, the word alone as the big one.
check(/^level 1$/i.test(await text('go-context')) && /^learned$/i.test(await text('go-title')), `game 1's card: ${await text('go-context')} / ${await text('go-title')}`);
check((await text('go-rematch')).toLowerCase() === 'next level', 'its first key is the next game');
await page.tap('#go-rematch');
const two = await playGame(2);
check(two.result.winner === 0 && two.result.reason === 'deck_exhaustion', `game 2: won on points, ${two.result.scores.join('-')} (${two.taps} taps, ${two.said.length} sentences)`);
console.log(two.said.map((l) => `        "${l}"`).join('\n'));
check(one.steps.some((x) => /bloom/.test(x)) && two.said.some((l) => /gold/i.test(l)) && two.steps.some((x) => /bomb/.test(x)), `they had the player do a Bloom, take gold and throw a Bomb (${[...one.steps, '|', ...two.steps].join(' ')})`);
await waitCard(); await shot('card-2');
await page.tap('#go-rematch');
const three = await playGame(3);
check(three.result.winner === 0, `game 3: a real match, won (${three.said.length} sentences)`);
console.log(three.said.map((l) => `        "${l}"`).join('\n'));
check(new Set([...one.said, ...two.said, ...three.said]).size === one.said.length + two.said.length + three.said.length, 'no line is ever said twice');
await waitCard(); await shot('card-3');
check(/you can play/i.test(await text('go-title')), `game 3's card: ${await text('go-title')}`);
check(/^practice is open\.$/i.test(await text('go-sub')), `and says what opened: ${await text('go-sub')}`);
await page.tap('#go-menu');
await page.waitForTimeout(900);
await shot('menu-after-3');
await page.tap('#menu-play');
await page.waitForTimeout(900);
await shot('play-after-3');
check(await shown('play-menu'), 'PLAY is a menu now');
check(await shown('menu-campaign') && await shown('menu-new') && await shown('menu-online'), 'with the level, Practice and Play online');
const door = (id: string) => page.evaluate((x) => document.getElementById(x)!.getAttribute('aria-disabled') === 'true', id);
check(!(await door('menu-new')) && await door('menu-online'), 'Practice is open, Play online still shut');
await page.tap('#menu-online', { force: true }); await page.waitForTimeout(500);
check(/finish level 10/i.test(await text('menu-online')), 'and its key says what opens it');
check(!(await shown('menu-face-down')) && !(await shown('menu-experimental')), 'and nothing that has not opened yet');
check(!(await shown('play-readout')) && !/planet|face down|ranked/i.test(await text('play-actions')), 'and not a word about anything else that comes later');
await page.reload(); await page.waitForFunction('window.__severgrow?.ready()');
await page.tap('#menu-play'); await page.waitForTimeout(700);
check(await shown('menu-new') && !(await door('menu-new')) && await door('menu-online'), 'and it is all the same after a reload');
assert.deepEqual(errors, [], 'no page errors');
console.log(`short-course ${WEBKIT ? 'webkit' : 'chromium'}: ${n} checks pass`);
await browser.close();
await fixture.close?.();
process.exit(0);
