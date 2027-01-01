// THE BULB AND THE TWO KEYS (owner, 2026-12-31, live since 2027-01-01; docs/game/BULB.md). On a phone, the smallest phone, a phone on its
// side and a computer, in real positions from simulated games:
//   the cockpit shows the bulb and undo, one size, side by side; the sort key under the round key's place (owner, 2027-01-01), no "?"; a third key only with something to do;
//   a tap lights the answer's own cards and tiles and says its line, clear of the board, the display and the cards;
//   the next tap is another idea; touching a card puts it away and still picks the card up;
//   a hold opens the rules, over nothing else; at rest the answer asks for no frames; the live address has the same.
//     FUTA_DIST=… node --import tsx web/e2e/bulb.ts        (PW_ENGINE=webkit for the iPhone engine)
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import { launchIphoneEngine } from './helpers/iphone-engine.js';
import { apply, legalActions, newMatch, viewFor } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../src/bots/levels.js';
import { bulbIdeas } from '../src/logic/bulb.js';
import type { IdeaKind } from '../src/logic/bulb.js';
import { bulbMoves } from '../src/logic/bulb-moves.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { productFixture } from './helpers/product-fixture.js';
import { positionSave } from './position.js';

const WEBKIT = process.env.PW_ENGINE === 'webkit';
const f = await productFixture({ offlineApiPort: Number(process.env.OFFLINE_API_PORT ?? 65530) });
const browser = WEBKIT ? await launchIphoneEngine() : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });
const ok = (what: string) => console.log(`  ok ${what}`);

/** My steps whose first idea is each of these, from fixed games (level 5 against itself). */
const find = (kinds: IdeaKind[]): Map<IdeaKind, State> => {
  const out = new Map<IdeaKind, State>();
  for (let g = 0; g < 90 && out.size < kinds.length; g++) {
    let s = newMatch(300 + g);
    while (s.phase !== 'GAME_OVER') {
      const seed = botSeed(s.seed, 8, s.turnNumber, s.history?.length ?? 0), v = viewFor(s, s.actor);
      if (s.actor === 0 && s.turnNumber > 8) {
        const ideas = bulbIdeas({ view: v, legal: legalActions(v), moves: bulbMoves(v, seed), mode: 'moves', card: null }), k = ideas[0]!.kind;
        // two ideas or more, so the second tap has something to say
        if (kinds.includes(k) && !out.has(k) && (ideas.length > 1 || k !== 'bloom')) out.set(k, s);
      }
      s = apply(s, chooseLevelAction(v, 5, seed));
    }
  }
  assert.equal(out.size, kinds.length, `positions found: ${[...out.keys()]}`);
  return out;
};
const spots = find(['bloom', 'cut', 'home', 'throw']);

const open = async (state: State, size: { width: number; height: number }, path = '/test/'): Promise<{ page: Page; errors: string[]; done: () => Promise<void> }> => {
  const touch = size.width < 900;
  const context = await browser.newContext({ viewport: size, hasTouch: touch, ...(WEBKIT || !touch ? {} : { isMobile: true }) });
  const page = await context.newPage(), errors: string[] = [];
  page.on('pageerror', (e) => { if (!/access control checks/.test(String(e))) errors.push(String(e).slice(0, 200)); });
  await page.addInitScript((save) => {
    (window as any).__name = (x: unknown) => x;
    for (const x of ['futa05:', 'futa05-test:']) if (!localStorage.getItem(`${x}severgrow.save.v7`)) {
      localStorage.setItem(`${x}severgrow.save.v7`, save);
      localStorage.setItem(`${x}severgrow.unlocks.v1`, 'all');
      localStorage.setItem(`${x}severgrow.install-prompt.v1`, '{"never":true}');
      localStorage.setItem(`${x}severgrow.settings.v1`, JSON.stringify({ soundOn: false, sound: false, soundChosenAt: 4102444800000, music: false }));
    }
  }, positionSave({ state, level: 7 }));
  await page.goto(f.origin + path);
  await page.waitForFunction('window.__severgrow?.ready()');
  await resumeSavedGame(page);
  await page.waitForFunction(() => !!document.querySelector('#hand .card') && !document.getElementById('game')!.hidden);
  await page.waitForTimeout(1600);
  return { page, errors, done: async () => { assert.deepEqual(errors, [], 'no page errors'); await context.close(); } };
};
const BULB = '#futa04-help-button';
const line = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.first-words')].at(-1)?.textContent ?? null);
const said = async (page: Page, not: string | null = null): Promise<string> => {
  await page.waitForFunction((was) => { const t = [...document.querySelectorAll('.first-words')].at(-1)?.textContent; return !!t && t !== was; }, not, { timeout: 8_000 });
  await page.waitForTimeout(900);
  // (a slow machine may still be flying the board into its place, and the line with it: read once both stand still)
  await page.evaluate(() => new Promise<void>((done) => {
    const look = (was: string, looks: number): void => {
      const at = (q: string) => [...document.querySelectorAll(q)].at(-1)?.getBoundingClientRect(), b = at('#board .hex-cell > path.hex'), now = `${b?.x} ${b?.y} ${at('.first-words')?.y}`;
      if (now === was || !looks) done(); else setTimeout(look, 550, now, looks - 1);
    };
    look('', 12);
  }));
  return (await line(page))!;
};
const up = (page: Page) => page.evaluate((k) => document.querySelector(k)!.getAttribute('aria-pressed') === 'true', BULB);

// A CARD ALWAYS LOOKS LIKE A CARD (owner, 2027-01-01: the squeezed Bloom icon of a small phone "looks terrible"): on every screen
// a Bloom of 3 to 8 cards is drawn in real card proportions, inside its key, clear of the display, the keys and the piles.
const bloomCards = async (size: { width: number; height: number }) => {
  const { page, done } = await open(spots.get('bloom')!, size);
  const rows = await page.evaluate(() => {
    const k = document.querySelector<HTMLElement>('#smart-bloom-button .futa04-combination')!, first = k.cloneNode(true) as HTMLElement;
    const b = (e: Element) => e.getBoundingClientRect(), key = b(document.getElementById('smart-bloom-button')!);
    const near = ['#smart-led', '#smart-context', '#hand-sort', '#deck .pile-card', '#discard .pile-card'].map((q) => [q, b(document.querySelector(q)!)] as const);
    const cross = (p: DOMRect, q: DOMRect) => p.width > 0 && q.width > 0 && p.left < q.right - .5 && p.right > q.left + .5 && p.top < q.bottom - .5 && p.bottom > q.top + .5;
    const edges = near.flatMap(([, q]) => [q.left, innerWidth - q.right]);
    return [3, 4, 5, 6, 7, 8].map((n) => {
      k.replaceChildren(...Array.from({ length: n }, (_, i) => first.children[i % first.children.length]!.cloneNode(true))); k.dataset.n = String(n);
      const c = [...k.children].map(b);
      return { n, w: Math.min(...c.map((q) => q.width)), ratio: Math.max(...c.map((q) => q.height / q.width)), out: Math.max(...c.map((q) => Math.max(key.left - q.left, q.right - key.right, key.top - q.top, q.bottom - key.bottom))),
        over: [...near.filter(([, q]) => c.some((p) => cross(p, q))).map(([name]) => name), ...(c.some((p, i) => c.some((q, j) => j > i && cross(p, q))) ? ['each other'] : [])], edge: Math.min(...edges) };
    });
  });
  for (const r of rows) {
    const at = `${size.width}x${size.height}, a Bloom of ${r.n}: ${JSON.stringify(r)}`;
    assert.ok(r.w >= (r.n > 6 ? 14.5 : 20.5) && r.ratio <= (r.n > 6 ? 2.25 : 1.8), `${at}: cards, not slivers`);
    assert.ok(r.out <= .6 && !r.over.length, `${at}: inside its key, over nothing`);
    assert.ok(r.edge >= 3.5, `${at}: the row keeps its margin`);
  }
  await done();
};

try {
  for (const [width, height] of [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [667, 375], [844, 390], [1024, 768], [1440, 900]] as const) await bloomCards({ width, height });
  ok('a Bloom of 3 to 8 cards looks like cards on nine screens');
  for (const size of [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 844, height: 390 }, { width: 1440, height: 900 }]) {
    const name = `${size.width}x${size.height}`;
    for (const [kind, state] of spots) {
      if (size.width !== 390 && kind !== 'bloom' && kind !== 'home') continue;
      const { page, done } = await open(state, size);
      if (kind === 'bloom') {
        const keys = await page.evaluate((k) => {
          const box = (e: Element | null) => { const b = e?.getBoundingClientRect(); return b?.width ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
          const seen = [...document.querySelectorAll<HTMLElement>('#dock button')].filter((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > .05 && !e.matches('.card, #deck, #discard, #smart-bloom-button'));
          return { bulb: box(document.querySelector(k)), undo: box(document.getElementById('tool-undo')), sort: box(document.getElementById('hand-sort')), round: box(document.getElementById('smart-context')), ids: seen.map((e) => e.id), text: seen.map((e) => e.textContent?.trim() ?? '') };
        }, BULB);
        assert.ok(keys.bulb && keys.undo, `${name}: the bulb and undo are there (${keys.ids})`);
        assert.ok(Math.abs(keys.bulb.y - keys.undo.y) < 1 && Math.abs(keys.bulb.w - keys.undo.w) < 1 && Math.abs(keys.bulb.h - keys.undo.h) < 1, `${name}: one row, one size (${JSON.stringify(keys)})`);
        assert.ok(keys.bulb.w >= 40 && keys.bulb.h >= 40, `${name}: big enough to press (${keys.bulb.w} x ${keys.bulb.h})`);
        assert.ok(!keys.text.includes('?'), `${name}: no "?" (${keys.ids})`);
        // THE SORTING KEY (owner, 2027-01-01: "bring it back"): same row, same size, under the round key's place.
        assert.ok(keys.sort && keys.round, `${name}: the sorting key is there (${keys.ids})`);
        assert.ok(Math.abs(keys.sort.y - keys.bulb.y) < 1 && Math.abs(keys.sort.w - keys.bulb.w) < 1 && Math.abs(keys.sort.h - keys.bulb.h) < 1, `${name}: the sorting key is one of the row (${JSON.stringify(keys)})`);
        assert.ok(Math.abs(keys.sort.x + keys.sort.w / 2 - keys.round.x - keys.round.w / 2) < 1, `${name}: and stands under the round key (${JSON.stringify(keys)})`);
        const order = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#hand .card')].map((c) => ({ x: c.offsetLeft, n: c.dataset.card })).sort((a, b) => a.x - b.x).map((c) => c.n).join(' '));
        const byNumber = await order();
        await page.click('#hand-sort'); await page.waitForTimeout(600);
        const bySuit = await order();
        await page.click('#hand-sort'); await page.waitForTimeout(600);
        assert.ok(bySuit !== byNumber && await order() === byNumber, `${name}: a tap sorts the other way, the next one back (${byNumber} / ${bySuit})`);
        assert.ok(['soft', 'warm'].includes((await page.getAttribute(BULB, 'data-glow'))!), `${name}: a Bloom lying there lights the bulb`);
        ok(`${name}: the bulb, undo and sort, one size, and the bulb is lit`);
      }
      const expected = bulbIdeas({ view: viewFor(state, 0), legal: legalActions(viewFor(state, 0)), moves: bulbMoves(viewFor(state, 0), 1), mode: 'moves', card: null });
      await page.click(BULB);
      const first = await said(page);
      assert.ok(await up(page), `${name} ${kind}: the answer is up`);
      const seen = await page.evaluate(() => {
        const w = [...document.querySelectorAll<HTMLElement>('.first-words')].at(-1)!, a = w.getBoundingClientRect();
        const over = ['#hud-menu', '#hud-brand', '#deck', '#discard', '#smart-led', '#smart-bloom-button', '#hand .card', '#board .hex-cell > path.hex']
          .filter((q) => [...document.querySelectorAll(q)].some((e) => { const b = e.getBoundingClientRect(), by = q.startsWith('#board') && innerWidth < 360 ? 20 : 5; return b.width && a.left < b.right - by && a.right > b.left + by && a.top < b.bottom - by && a.bottom > b.top + by; }));
        return { over, inside: a.left >= 4 && a.right <= innerWidth - 4, taps: getComputedStyle(w).pointerEvents, holes: document.querySelectorAll('.focus-hole, #first-half').length, windows: [...document.querySelectorAll<HTMLElement>('.sheet:not([hidden])')].filter((e) => e.offsetParent).length };
      });
      assert.deepEqual(seen.over, [], `${name} ${kind}: "${first}" covers nothing`);
      assert.ok(seen.inside && seen.taps === 'none' && seen.holes > 0 && seen.windows === 0, `${name} ${kind}: ${JSON.stringify(seen)}`);
      if (kind === 'home') assert.match(first, /home/i);
      if (kind === 'cut') assert.match(first, /cuts/);
      ok(`${name} ${kind}: "${first}", lit, clear of everything`);

      if (kind === 'bloom' && expected.length > 1) {
        await page.click(BULB);
        const second = await said(page, first);
        assert.notEqual(second, first);
        ok(`${name}: the next tap says another thing: "${second}"`);
      }
      // touch a card: the answer goes and the card is picked up, in one touch
      if (kind === 'bloom') {
        const card = page.locator('#hand .card').first(), box = (await card.boundingBox())!;
        if (size.width < 900) await page.touchscreen.tap(box.x + 10, box.y + box.height * .4); else await page.mouse.click(box.x + 10, box.y + box.height * .4);
        await page.waitForTimeout(500);
        assert.equal(await up(page), false, `${name}: touched away`);
        assert.ok(await page.evaluate(() => !!document.querySelector('#hand .card.selected, #hand .card[aria-pressed="true"], #hand .card.picked, #hand .card.is-selected') || (window as any).__severgrow.session?.()?.sel?.card != null), `${name}: and the same touch picked the card up`);
        ok(`${name}: touching a card puts it away and still picks the card up`);
      }
      if (kind === 'throw') {
        await page.waitForTimeout(6000);
        // The dot display may change its message meanwhile (some twenty frames, then still; named on the iPhone engine,
        // 2027-01-01), so one window can land on that. Anything that keeps asking fills all four; the bar is the same.
        const windows = await page.evaluate(async () => {
          const real = window.requestAnimationFrame, all: number[] = [];
          for (let i = 0; i < 4 && !(all.at(-1)! <= 3); i++) {
            let n = 0; window.requestAnimationFrame = (cb) => { n++; return real(cb); };
            await new Promise((r) => setTimeout(r, 1500)); all.push(n);
          }
          window.requestAnimationFrame = real; return all;
        });
        const frames = Math.min(...windows);
        assert.ok(frames <= 3, `at rest the answer asks for no frames (${windows.join(', ')})`);
        ok(`the answer at rest asks for no frames (${windows.join(', ')})`);
      }
      if (kind === 'home') {
        if (await up(page)) { await page.keyboard.press('Escape'); assert.equal(await up(page), false, 'Escape puts it away'); }
        const box = (await page.locator(BULB).boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up();
        await page.waitForTimeout(700);
        assert.equal(await page.getAttribute(BULB, 'aria-expanded'), 'true', `${name}: a hold opens the rules`);
        assert.equal(await up(page), false, `${name}: and nothing is lit under them`);
        assert.equal(await page.getAttribute(BULB, 'aria-label'), 'Show me', `${name}: the key keeps its name`);
        await page.keyboard.press('Escape'); await page.waitForTimeout(600);
        assert.equal(await page.getAttribute(BULB, 'aria-expanded'), 'false', `${name}: Escape closes them`);
        ok(`${name}: hold for the rules, Escape to close`);
      }
      await done();
    }
  }

  // THE RULES IN A LEVEL THAT STILL TEACHES (found 1 Jan: the lesson's next repaint shut the window it shares the glass
  // with): opened from the pause menu or by a hold, they stay until they are closed, with nothing lit under them, and then
  // the lesson goes on. `/` is the live route.
  for (const [route, finished] of [['/test/', 0], ['/test/', 3], ['/test/', 6], ['/', 0], ['/', 6]] as const) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, ...(WEBKIT ? {} : { isMobile: true }) });
    const page = await context.newPage(), what = `${route} level ${finished + 1}`;
    await page.addInitScript((n) => {
      (window as any).__name = (x: unknown) => x;
      for (const x of ['futa05:', 'futa05-test:']) {
        localStorage.setItem(`${x}severgrow.install-prompt.v1`, '{"never":true}');
        localStorage.setItem(`${x}severgrow.settings.v1`, JSON.stringify({ soundOn: false, sound: false, soundChosenAt: 4102444800000, music: false }));
        localStorage.setItem(`${x}severgrow.campaign.progress.v3`, JSON.stringify({ version: 1, unlocked: n + 1, completed: Array.from({ length: n }, (_, i) => `c1-${String(i + 1).padStart(2, '0')}`), best: {} }));
      }
    }, finished);
    await page.goto(f.origin + route);
    await page.waitForFunction('window.__severgrow?.ready()');
    await page.click('#menu-play');
    await page.waitForTimeout(600);
    if (await page.locator('#menu-campaign').isVisible()) await page.click('#menu-campaign');
    await page.waitForFunction('window.__severgrow.state() && !window.__severgrow.busy() && window.__severgrow.state().actor === 0');
    await page.waitForTimeout(2500);
    const rules = () => page.evaluate(() => { const g = document.querySelector<HTMLElement>('#futasaku-glass'); return { open: !!g?.getClientRects().length && !!g.querySelector('.intel-howto'), lit: [...document.querySelectorAll('#tutorial-focus, #first-show')].filter((e) => e.getClientRects().length).length, words: [...document.querySelectorAll<HTMLElement>('.first-words')].filter((e) => !e.dataset.leaving).length }; });
    const stay = async (how: string) => {
      await page.waitForTimeout(3000); // longer than the lesson waits before it shows the move
      assert.deepEqual(await rules(), { open: true, lit: 0, words: 0 }, `${what}: the rules stay open ${how}, and nothing is lit or said under them`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(700);
      assert.equal((await rules()).open, false, `${what}: and close`);
    };
    await page.click('#hud-menu');
    await page.click('#gm-howto');
    await stay('from the pause menu');
    if (finished) {
      const box = (await page.locator(BULB).boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up();
      await page.locator('#futasaku-glass [data-intel-tab="rules"]').click();
      await stay('after a hold');
    }
    // the lesson was only resting
    await page.waitForFunction(() => [...document.querySelectorAll('#tutorial-focus, #first-show, .first-words')].some((e) => e.getClientRects().length), undefined, { timeout: 15_000 });
    await context.close();
    ok(`${what}: the rules stay open until they are closed, then the lesson goes on`);
  }

  const { page, done } = await open(spots.get('bloom')!, { width: 390, height: 844 }, '/');
  // Owner, 2027-01-01 ("All four on"): until that day this pinned "live keeps its keys".
  assert.ok(await page.evaluate((k) => document.documentElement.classList.contains('two-keys') && document.querySelector<HTMLElement>(k)?.dataset.glow !== undefined, BULB), 'the live address has the bulb');
  await page.click(BULB); await said(page);
  assert.ok(await up(page), 'and it answers there');
  ok('the live address has the same bulb');
  await done();
} finally {
  await browser.close();
  await f.close();
}
console.log('bulb: two keys, one answer: all good');
