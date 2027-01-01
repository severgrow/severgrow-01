// THE SHORT COURSE, as a new player meets it (owner, 2026-12-27; live since 2026-12-29): an empty phone, PLAY goes straight
// into game 1, and nothing but taps on what is lit wins games 1 and 2. Game 3 is a real match. Then the menu
// has grown: Practice and Play online are there, the Planet is not yet. Real taps, no shortcuts, both engines.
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

const playGame = async (level: number): Promise<{ said: string[]; taps: number; result: any }> => {
  await page.waitForFunction((l) => (window as any).__severgrow?.lesson?.()?.level === l && (window as any).__severgrow.state()?.phase !== 'GAME_OVER'
    // The game opens on a sentence; the who-starts ceremony (game 3) holds everything until then.
    && (!!(window as any).__severgrow.lesson().beat), level, { timeout: 20_000 });
  const said: string[] = [];
  let taps = 0; let shots = 0; let quietSince = 0;
  for (const until = Date.now() + 75_000; Date.now() < until;) {
    const s = await look();
    if (s.phase === 'GAME_OVER') return { said, taps, result: s.result };
    if (s.stage || !s.settled || s.busy || s.actor !== 0) { await page.waitForTimeout(60); quietSince = 0; continue; }
    if (s.beat?.explain) {
      if (!said.includes(s.beat.line)) {
        said.push(s.beat.line);
        await page.waitForTimeout(450);
        if (process.env.SHOTS) await shot(`g${level}-${++shots}`);
        assert.ok((await look()).plate.startsWith(s.beat.line), `the box says what the lesson says (${s.beat.id})`);
        continue;
      }
      // Something to play is lit: the tap that reads it plays it. Otherwise the sentence is read first.
      if (s.explainAge < 3100 && !PLAYS.includes(s.beat.lit.t)) { await page.waitForTimeout(100); continue; }
    }
    if (s.beat && PLAYS.includes(s.beat.lit.t)) {
      quietSince = 0; taps++;
      await tapLit(page, s.beat.lit);
      await page.waitForTimeout(220);
      continue;
    }
    if (s.beat?.explain) { taps++; await page.touchscreen.tap(width / 2, height * 0.3); await page.waitForTimeout(200); continue; }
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
check(two.said.some((l) => /make a Bloom/.test(l)) && two.said.some((l) => /A Bomb clears/.test(l)) && two.said.some((l) => /Gold/.test(l)), 'it taught gold, the Bloom and the Bomb');
await waitCard(); await shot('card-2');
await page.tap('#go-rematch');
const three = await playGame(3);
check(three.result.winner === 0, `game 3: a real match, won (${three.said.length} sentences)`);
check(/^You are ready now/.test(three.said[0] ?? ''), 'it opens with the send-off');
console.log(three.said.map((l) => `        "${l}"`).join('\n'));
check(!three.said.some((l) => /make a Bloom|A Bomb clears/.test(l)), 'nothing already done is explained again');
await waitCard(); await shot('card-3');
check(/you can play/i.test(await text('go-title')), `game 3's card: ${await text('go-title')}`);
check(/^practice and play online are open\.$/i.test(await text('go-sub')), `and says what opened: ${await text('go-sub')}`);
await page.tap('#go-menu');
await page.waitForTimeout(900);
await shot('menu-after-3');
await page.tap('#menu-play');
await page.waitForTimeout(900);
await shot('play-after-3');
check(await shown('play-menu'), 'PLAY is a menu now');
check(await shown('menu-campaign') && await shown('menu-new') && await shown('menu-online'), 'with the level, Practice and Play online');
check(!(await shown('menu-face-down')) && !(await shown('menu-experimental')), 'and nothing that has not opened yet');
check(!(await shown('play-readout')) && !/planet|face down|ranked|opens/i.test(await text('play-actions')), 'and not a word about what comes later');
await page.reload(); await page.waitForFunction('window.__severgrow?.ready()');
await page.tap('#menu-play'); await page.waitForTimeout(700);
check(await shown('menu-online'), 'and it is all still there after a reload');
assert.deepEqual(errors, [], 'no page errors');
console.log(`short-course ${WEBKIT ? 'webkit' : 'chromium'}: ${n} checks pass`);
await browser.close();
await fixture.close?.();
process.exit(0);
