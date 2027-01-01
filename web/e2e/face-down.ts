/**
 * FACE DOWN against the computer (owner, 2026-12-25: "Yeah build it nicely so it's close to what it'd be in game
 * finally"; docs/game/FACE-DOWN.md), on /test/, the way a player meets it, in both engines (`face-down-ios`):
 *  1. The key stands after the three ways to play. The first press shows the rules: four lines, all on the glass at
 *     every size, keys of 44px; Escape closes them and the focus goes back; the second press starts after "Play".
 *  2. What the page holds never has one of their face-down numbers in it, at any moment of a played match.
 *  3. A won fight, a lost one, and a Bloom with both: afterwards the board is exactly what the rules say (worked out in
 *     Node), the display says who beat whom, a lost card lies on the Throw pile, no piece of the fight is left behind,
 *     and it cannot be taken back.
 *     A Bloom a lost fight stops: the cards behind it are still in the hand, on the screen too, and give a small lift.
 *  4. A reload, then the key: the same match, not a new one, and no rules window again. The menu's "How to play" opens the short rules.
 *  5. The end: every number turns up, the result says what kind of match it was, no Practice streak moved, Try again is
 *     another match of the same kind, and an ordinary Practice match afterwards is ordinary.
 *  6. With Reduce motion nothing in a fight moves.
 *  7. No page errors.
 *   FUTA_DIST=<futa05 build> [PW_ENGINE=webkit] [ONLY=fights] [SHOTS=dir] node --import tsx web/e2e/face-down.ts
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { launchIphoneEngine } from './helpers/iphone-engine.js';
import { legalActions, type Action, type State } from '../../src/engine/index.js';
import { chooseFace } from '../../src/bots/facedown.js';
import { applyFace, shownTo, viewFace, type FaceState } from '../../src/facedown/index.js';
import { fightLine } from '../src/face-down/words.js';
import { findMove, nearTheEnd, saveOf } from './helpers/face-down-positions.js';
import { productFixture } from './helpers/product-fixture.js';
import { playedBefore } from './helpers/played-before.js';

const WEBKIT = process.env.PW_ENGINE === 'webkit', SHOTS = process.env.SHOTS, ONLY = process.env.ONLY?.split(','), AT = 'futa05-test:';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, note = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note && !ok ? `  (${note})` : ''}`); };
const f = await productFixture();
const browser = WEBKIT ? await launchIphoneEngine() : await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors: string[] = [];

type Visit = { w?: number; h?: number; save?: string; read?: boolean; reduce?: boolean; seed?: number };
const began = Date.now(), since = () => `${((Date.now() - began) / 1000).toFixed(1)} s`;
const visit = async (o: Visit = {}): Promise<Page> => {
  const w = o.w ?? 390, h = o.h ?? 844, phone = Math.min(w, h) < 700;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone, deviceScaleFactor: 1 });
  const store: Record<string, string> = { 'severgrow.settings.v1': JSON.stringify({ sound: false, music: false, reduceMotion: !!o.reduce }) };
  if (o.save) store['severgrow.save.v7'] = o.save;
  if (o.read) store['severgrow.facedown.read.v1'] = '1';
  await playedBefore(ctx);
  await ctx.addInitScript(`(() => {
    window.__name = (f) => f; // what the test runner's compiler leaves in a function it sends to the page
    if (!sessionStorage.getItem('face-down-set')) for (const [k, v] of Object.entries(${JSON.stringify(store)})) localStorage.setItem('${AT}' + k, v);
    sessionStorage.setItem('face-down-set', '1');
    // everything that moves inside a fight, and every line the display shows
    window.__moved = 0; window.__kept = []; window.__said = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (k, t) {
      if (this.closest?.('.fd-attacker, .seed-stone') && /transform/.test(JSON.stringify(k))) window.__moved++;
      if (this.closest?.('#hand') && /-9px/.test(JSON.stringify(k))) window.__kept.push(Number(this.dataset.card));
      return animate.call(this, k, t);
    };
    document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => {
      const t = document.getElementById('smart-led')?.title; if (t && window.__said.at(-1) !== t) window.__said.push(t);
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['title'] }));
  })()`);
  const p = await ctx.newPage();
  // 27 Dec: "end" lost its page in 3 of 4 runs on GitHub, never here (0 of about 40). What the engine says of it is written down.
  p.on('crash', () => console.log(`NOTE ${since()} the engine's page process died`));
  p.on('close', () => console.log(`NOTE ${since()} a page closed`));
  p.setDefaultTimeout(40_000);
  p.on('pageerror', (e) => { if (!/due to access control checks/.test(e.message)) errors.push(e.message); }); // WebKit reports a refused API call (there is no server here) as a page error
  await p.goto(`${f.origin}/test/${o.seed !== undefined ? `?faceseed=${o.seed}` : ''}`);
  await p.waitForFunction('(() => !!window.__severgrow?.ready?.())()');
  return p;
};
const state = (p: Page) => p.evaluate('window.__severgrow.state()') as Promise<FaceState>;
const openPlay = async (p: Page) => { await p.click('#menu-play'); await p.locator('#menu-face-down').waitFor({ state: 'visible' }); await p.waitForTimeout(500); };
const settled = (p: Page) => p.waitForFunction('(() => { const g = window.__severgrow; return !!g.state() && !g.busy() && document.getElementById("starter-lottery")?.hidden !== false; })()', undefined, { timeout: 60_000 });
const play = (p: Page, a: Action) => p.evaluate(`window.__severgrow.playFor(${JSON.stringify(a)}, 0)`) as Promise<boolean>;
const shot = async (p: Page, name: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${WEBKIT ? 'webkit' : 'chromium'}-${name}.png` }); };
const box = (b: State['board']) => JSON.stringify(Object.entries(b).filter(([, t]) => t).map(([k, t]) => [k, t!.owner, t!.strength]).sort());

const parts: Record<string, () => Promise<void>> = {
  async rules() {
    for (const [w, h] of [[320, 568], [390, 844], [844, 390], [1440, 900]] as const) {
      const p = await visit({ w, h, seed: 7 }), at = `${w}x${h}`;
      await openPlay(p);
      const order = await p.locator('#play-actions > button:visible').evaluateAll((els) => els.map((e) => e.id));
      check(`${at}: the key stands after the three ways to play`, order.join().startsWith('menu-campaign,menu-online,menu-new,menu-face-down'), order.join());
      await p.click('#menu-face-down');
      await p.locator('#face-down-rules').waitFor({ state: 'visible' });
      await p.waitForTimeout(500);
      await shot(p, `rules-${at}`);
      const seen = await p.evaluate(() => {
        const r = (e: Element) => e.getBoundingClientRect(), card = document.getElementById('face-down-rules')!, inside = (b: DOMRect) => b.left >= -0.5 && b.top >= -0.5 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5;
        return { lines: card.querySelectorAll('li').length, inside: [...card.querySelectorAll('li, h2, button')].every((e) => inside(r(e))), small: [...card.querySelectorAll('button')].filter((b) => r(b).width < 43.5 || r(b).height < 43.5).length, focus: card.contains(document.activeElement) };
      });
      check(`${at}: four rules, all on the glass, keys of 44px, the focus inside`, seen.lines === 4 && seen.inside && seen.small === 0 && seen.focus, JSON.stringify(seen));
      await p.keyboard.press('Escape');
      check(`${at}: Escape closes them, starts nothing, and the focus is back on the key`, await p.locator('#face-down-rules').count() === 0 && await p.evaluate(() => document.activeElement?.id === 'menu-face-down' && !(window as unknown as { __severgrow: { state(): unknown } }).__severgrow.state()));
      if (w === 390) {
        await p.click('#menu-face-down');
        await p.click('#face-down-rules .btn.primary');
        await settled(p);
        const s = await state(p);
        check('Play starts a Face Down match', !!s.faceDown && s.seed === 7);
      }
      await p.context().close();
    }
  },

  async fights() {
    const cases = {
      won: findMove((a, x) => a.t === 'Sprout' && x.length === 1 && x[0]!.hidden && x[0]!.won),
      lost: findMove((a, x) => a.t === 'Sprout' && x.length === 1 && x[0]!.hidden && !x[0]!.won),
      stopped: findMove((a, x, s) => a.t === 'Bloom' && x.some((y) => y.hidden && !y.won) && applyFace(s, a).hands[0]!.length > s.hands[0]!.length - a.hexes.length),
      bloom: findMove((a, x) => a.t === 'Bloom' && x.length > 1 && x.some((y) => y.won) && x.some((y) => !y.won)),
    };
    for (const [name, m] of Object.entries(cases)) for (const reduce of name === 'bloom' || name === 'stopped' ? [false] : [false, true]) {
      const p = await visit({ save: saveOf(m.s), read: true, reduce }), at = `${name}${reduce ? ', Reduce motion' : ''}`;
      await openPlay(p);
      await p.click('#menu-face-down');
      await settled(p);
      // The fight's own drawing is fetched as the match opens; a fight that beats it simply shows its outcome (by design:
      // GitHub, 2026-12-30). What is checked here is the drawing, so wait for it.
      await p.waitForSelector('#face-down-css', { state: 'attached' });
      await p.evaluate('window.__moved = 0');
      check(`${at}: the move is taken`, await play(p, m.a));
      await settled(p);
      const want = shownTo(applyFace(m.s, m.a), 0), got = await state(p);
      check(`${at}: the board is what the rules say`, box(got.board) === box(want.board));
      check(`${at}: the Throw pile holds what was lost`, got.discard.length === want.discard.length && got.discard.length === m.s.discard.length + m.fights.filter((x) => !x.won).length);
      const cards = await p.locator('#hand .card').count();
      check(`${at}: the hand on the screen is the hand the rules leave me`, cards === want.hands[0]!.length, `${cards} cards, ${want.hands[0]!.length} wanted`);
      if (name === 'stopped' && m.a.t === 'Bloom') {
        const stayed = m.a.cards.filter((id) => want.hands[0]!.some((c) => c.id === id)).sort(), lifted = (await p.evaluate('window.__kept') as number[]).sort();
        check(`${at}: the cards that stayed give a small lift`, stayed.length > 0 && lifted.join() === stayed.join(), `${lifted} lifted, ${stayed} stayed`);
      }
      // EVERY fight on a hidden tile, not only the last (2026-12-27: the first of a Bloom was thrown away while "+2" was on the sign)
      for (const fight of m.fights.filter((x) => x.hidden)) {
        const line = fightLine({ card: { rank: fight.rank } as never, stood: fight.stood, won: fight.won });
        const shown = await p.waitForFunction((l) => (window as unknown as { __said: string[] }).__said.includes(l), line, { timeout: 5000 }).then(() => true, () => false);
        check(`${at}: the display says ${line}`, shown, (await p.evaluate('window.__said') as string[]).join(' | '));
      }
      check(`${at}: nothing of the fight is left on the board`, await p.locator('.fd-attacker').count() === 0);
      const moved = await p.evaluate('window.__moved') as number;
      check(reduce ? `${at}: nothing in it moves` : `${at}: the stones move`, reduce ? moved === 0 : moved > 0, String(moved));
      await p.keyboard.press('u');
      await p.evaluate(() => document.querySelector<HTMLButtonElement>('#tool-undo:not([disabled])')?.click());
      await settled(p);
      check(`${at}: it cannot be taken back`, box((await state(p)).board) === box(want.board));
      if (name === 'lost' && !reduce) {
        await p.reload();
        await p.waitForFunction('(() => !!window.__severgrow?.ready?.())()');
        await openPlay(p);
        await p.click('#menu-face-down');
        await settled(p);
        const back = await state(p);
        check('after a reload the key goes back into the same match', back.seed === m.s.seed && box(back.board) === box(want.board));
        await p.click('#hud-menu');
        await p.click('#gm-howto');
        // 29 Dec: once, on GitHub, no window came (never here: 0 of 15, down to a tenth of the speed). What was there instead is written down.
        await p.locator('#face-down-rules').waitFor({ state: 'visible' }).catch(async (e) => {
          console.log('NOTE instead of the rules:', await p.evaluate(() => JSON.stringify({ windows: [...document.querySelectorAll('.sheet, [role="dialog"], #futasaku-glass')].filter((w) => w.getClientRects().length > 0).map((w) => w.id || w.className), focus: document.activeElement?.id, phase: (window as unknown as { __severgrow: { state(): { phase: string } | null } }).__severgrow.state()?.phase })));
          throw e;
        });
        await p.waitForTimeout(400);
        await shot(p, 'help');
        check('"How to play" opens the short rules, with a way to all of them', await p.locator('#face-down-rules .btn').count() === 2);
        await p.locator('#face-down-rules .btn.ghost').click();
        check('and that opens the full rules', await p.waitForFunction(() => !document.getElementById('face-down-rules') && [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].some((t) => /rules/i.test(t.textContent ?? ''))).then(() => true, () => false));
      }
      await p.context().close();
    }
  },

  async end() {
    const start = nearTheEnd(5), p = await visit({ save: saveOf(start), read: true });
    const streaks = await p.evaluate(`localStorage.getItem('severgrow.practice.streaks.v1')`);
    await openPlay(p);
    await p.click('#menu-face-down');
    await settled(p);
    let leaks = 0, looks = 0;
    for (let n = 0; n < 60; n++) {
      await settled(p);
      const s = await state(p);
      if (process.env.CI) console.log(`NOTE ${since()} look ${n}: ${s.phase}, player ${s.actor}`);
      if (s.phase === 'GAME_OVER') break;
      looks++;
      for (const t of Object.values(s.board)) if (t && t.owner === 1 && !t.root && (t as { down?: number }).down && t.strength !== 0) leaks++;
      if ((s.history ?? []).some((e) => (e.t === 'Sprout' || e.t === 'Strengthen') && e.player === 1 && e.card !== -1)) leaks++;
      if (s.actor !== 0) { await p.waitForTimeout(60); continue; }
      const v = viewFace(s, 0), pick = chooseFace(v, n, { replies: 0 });
      if (!(await play(p, pick)) && !(await play(p, legalActions(v)[0]!))) await p.waitForTimeout(100);
    }
    const over = await state(p);
    check('the match plays to its end', over.phase === 'GAME_OVER');
    check('the page never held one of their face-down numbers', looks > 3 && leaks === 0, `${leaks} in ${looks} looks`);
    check('at the end every number is up', Object.values(over.board).every((t) => !t || t.root || t.strength > 0));
    await p.locator('#gameover').waitFor({ state: 'visible', timeout: 60_000 });
    await p.waitForTimeout(1500);
    await shot(p, 'result');
    check('the result says what kind of match it was and how its fights went', /^face down match · \d+ of \d+ fights? won$/i.test((await p.locator('#go-sub').textContent()) ?? ''), (await p.locator('#go-sub').textContent()) ?? '');
    check('no Practice streak moved', await p.evaluate(`localStorage.getItem('severgrow.practice.streaks.v1')`) === streaks);
    await p.locator('#go-rematch').click();
    await p.waitForFunction((seed) => { const s = (window as unknown as { __severgrow: { state(): { seed: number; phase: string } | null } }).__severgrow.state(); return !!s && s.seed !== seed && s.phase !== 'GAME_OVER'; }, over.seed);
    check('Try again is another Face Down match', !!(await state(p)).faceDown);
    await settled(p);
    await p.context().close();
    // an ordinary Practice match knows nothing of it
    const q = await visit({ save: saveOf(start), read: true });
    await openPlay(q);
    await q.click('#menu-new');
    await q.locator('#levels .btn:visible').first().waitFor();
    await q.waitForTimeout(500);
    await q.locator('#levels .btn:visible').first().click();
    // The Face Down match is unfinished, so the key asks first (menu/practice-ask.ts, 2026-12-30).
    check('a Practice key asks before it ends an unfinished Face Down match', await q.locator('#psa-title').innerText({ timeout: 10_000 }) === 'Your Face Down game is unfinished.');
    await q.waitForTimeout(500);
    await q.click('#psa-start');
    await settled(q);
    const plain = await state(q);
    check('an ordinary Practice match afterwards is ordinary', !!plain && !('faceDown' in plain));
    await q.context().close();
  },
};
const names = Object.keys(parts).filter((n) => !ONLY || ONLY.includes(n));
await Promise.all(names.map(async (n) => { try { await parts[n]!(); } catch (e) { check(`${n} runs to its end`, false, String(e).slice(0, 400)); if (process.env.CI) console.log(spawnSync('sudo', ['-n', 'dmesg'], { encoding: 'utf8' }).stdout?.split('\n').slice(-8).join('\n')); } }));
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
await f.close();
console.log(failed ? `face-down: ${failed} FAILED` : 'face-down: all passed');
process.exit(failed ? 1 : 0);
