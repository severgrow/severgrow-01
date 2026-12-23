/**
 * PACT ON /TEST (docs/PACT.md section 13): the playable mode, checked the way a player meets it, on
 * Chromium (`pact-mode`) and the iPhone engine (`pact-mode-ios`, PACT_WEBKIT=1). Rewritten 2026-12-23
 * for pact-2.0: three secret one-use powers in place of points (owner: "Build the powers").
 *
 *  1. The PLAY key: locked before level 20 (disabled, says why, a 44px target, no gold dot), open
 *     after it with its gold dot.
 *  2. THE PICK, on my turn 3, at phone sizes upright, a landscape phone, a tablet and a desktop. The
 *     strip stands over the cockpit with three different powers, each a picture, a name and a few
 *     words, on 44px targets and none of them cut; the board and the whole hand stay in view; no move
 *     can be made and the strip cannot be shut until one is TAKEN. The PACT key in the bulb's seat is
 *     lit. On a computer the same strip lives in the desk window's PACT pane.
 *  3. MY POWER, each of the five that are used by hand: what is on screen afterwards is exactly what
 *     the rules say (worked out in Node), the key goes dim, nothing before it can be taken back, and
 *     a reload brings the same position back. A power that needs a tile lights the tiles it may go on
 *     and nothing else; Escape and a tap elsewhere let go; the board makes no move meanwhile.
 *  4. THEIR POWER and MY HOLD: staged long enough to read, then the board shows it.
 *  5. THE GUESS: two presses; right, theirs is gone; wrong, mine is. One guess a match. Theirs too.
 *  6. Two full matches at 390 from the first card to the result: A with the three things to know, B
 *     with Reduce motion (nothing in PACT moves, it fades) and then an ordinary match, which gives the
 *     cockpit its bulb back. What they hold is never told before it is used. The score is the board's.
 *  7. No page errors anywhere.
 *
 * The positions are played out in Node by the shipped bots (`helpers/pact-positions.ts`).
 *
 * Build: the futa05-sphere artifact (CHANNEL=futa05 VITE_FIND_OPPONENT=1
 * VITE_DUEL_API_URL=http://127.0.0.1:65530/functions/v1/duel VITE_SUPABASE_URL=http://127.0.0.1:65530
 * VITE_SUPABASE_ANON_KEY=local). Nothing calls a real server.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';
import type { BrowserContext, Page } from 'playwright-core';
import { openMenuEntry } from './helpers/menu-nav.js';
import { productFixture } from './helpers/product-fixture.js';
import { HELP, playMine, settled, snapshot, state, storedRun } from './helpers/pact-player.js';
import { find, storageOf } from './helpers/pact-positions.js';
import type { Position } from './helpers/pact-positions.js';
import { canGuess, canUse, targetsOf, usePower } from '../../src/pact/index.js';
import type { PowerId } from '../../src/pact/index.js';
import { legalActions, viewFor } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import type { PactSnapshot } from '../src/pact-mode/mode.js';
import { skipPlan } from '../src/logic/emptyturn.js';
import { POWER_WORDS } from '../src/pact-mode/look.js';

const ios = process.env.PACT_WEBKIT === '1';
const tag = ios ? 'webkit' : 'chromium';
const out = process.env.SHOTS ?? 'docs/screens/pact-mode';
/** Wall-clock budget for one wait (a loaded machine can take a while to boot and paint). */
const WAIT = Number(process.env.PACT_WAIT_MS ?? 30_000);
/** Local iteration only: `PACT_SIZES=390x844,1440x900` keeps those screens. */
const onlySizes = process.env.PACT_SIZES?.split(',');
const wanted = (list: [number, number][]) => (onlySizes ? list.filter(([w, h]) => onlySizes.includes(`${w}x${h}`)) : list);
const PREFIX = 'futa05-test:';
/** Local iteration only: `PACT_ONLY=pick`, `use` (PACT_POWER=bridge: that one), `theirs`, `guess`, `A` or `B` runs that part alone (CI runs everything). */
const only = process.env.PACT_ONLY ?? '';
mkdirSync(out, { recursive: true });

const fixture = await productFixture({ offlineApiPort: Number(process.env.PACT_OFFLINE_PORT ?? 65530) });
const browser = await (ios ? webkit : chromium).launch(ios ? {} : { executablePath: process.env.PW_CHROMIUM ?? chromium.executablePath(), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pageErrors: string[] = [];

const progress = (levels: number) => JSON.stringify({ version: 1, unlocked: levels + 1, completed: Array.from({ length: levels }, (_, i) => `c${i < 10 ? 1 : 2}-${String(i + 1).padStart(2, '0')}`), best: {} });

/**
 * A fresh visit. The init script sets the settings, the levels done and (unless `firstVisit`) the
 * seen "?" card, and records every PACT animation by kind: one that moves (transform) or one that
 * only fades. It also notes every staged moment and how long it stood.
 */
const visit = async (o: { w: number; h: number; levels?: number; firstVisit?: boolean; reduce?: boolean; seed?: number; from?: Position }) => {
  const ctx: BrowserContext = await browser.newContext({ viewport: { width: o.w, height: o.h }, hasTouch: o.w < 900, isMobile: o.w < 900, deviceScaleFactor: 1 });
  const settings = JSON.stringify({ sound: false, music: false, reduceMotion: !!o.reduce });
  await ctx.addInitScript(`(() => {
    localStorage.setItem(${JSON.stringify(PREFIX + 'severgrow.settings.v1')}, ${JSON.stringify(settings)});
    localStorage.setItem(${JSON.stringify(PREFIX + 'severgrow.campaign.progress.v3')}, ${JSON.stringify(progress(o.levels ?? 20))});
    ${o.firstVisit ? '' : `localStorage.setItem(${JSON.stringify(PREFIX + HELP)}, '1');`}
    if (!sessionStorage.getItem('pact-from')) for (const [k, v] of Object.entries(${JSON.stringify(o.from ? storageOf(o.from) : {})})) localStorage.setItem(${JSON.stringify(PREFIX)} + k, v);
    sessionStorage.setItem('pact-from', '1');
    // the count survives a reload in the same tab (match A reloads mid-match); the browser's own
    // storage calls, taken before the page prefixes keys per channel
    const getItem = Storage.prototype.getItem, setItem = Storage.prototype.setItem;
    const rec = (window.__pactMotion = JSON.parse(getItem.call(sessionStorage, 'pact-motion') || '{"moves":0,"fades":0}'));
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (k, t) {
      try {
        if (this.closest && this.closest('#pact-window, #pact-desk, #futa04-help-button')) {
          if (/transform|translate|rotate|scale/.test(JSON.stringify(k))) rec.moves++; else rec.fades++;
          setItem.call(sessionStorage, 'pact-motion', JSON.stringify(rec));
        }
      } catch {}
      return animate.call(this, k, t);
    };
    // every staged moment: who, the power, the words under it, and how long it stayed on screen
    window.__pactCallouts = [];
    document.addEventListener('DOMContentLoaded', () => {
      new MutationObserver(() => {
        const c = document.getElementById('pact-callout');
        const open = window.__pactCallouts.at(-1);
        if (c && !c.hidden && (!open || open.gone !== null)) window.__pactCallouts.push({ who: c.querySelector('.pc-who')?.textContent ?? '', name: c.querySelector('.ps-name')?.textContent ?? '', verdict: '', then: '', shown: performance.now(), gone: null });
        if (c && open && open.gone === null) {
          open.verdict = c.querySelector('.pc-verdict')?.textContent || open.verdict;
          open.then = c.querySelector('.pc-then')?.textContent || open.then;
          if (c.hidden) open.gone = performance.now();
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    });
  })()`);
  const p = await ctx.newPage();
  p.setDefaultTimeout(WAIT);
  p.setDefaultNavigationTimeout(60_000);
  p.on('pageerror', (e) => pageErrors.push(`${tag} ${o.w}x${o.h}: ${e.message}`));
  await p.goto(`${fixture.origin}/test/${o.seed !== undefined ? `?pactseed=${o.seed}` : ''}`);
  await p.waitForFunction('(() => !!window.__severgrow?.ready?.())()', undefined, { timeout: 60_000 });
  return { ctx, p };
};

const openPlay = async (p: Page) => {
  await p.click('#menu-play');
  await p.locator('#menu-pact').waitFor({ state: 'visible', timeout: WAIT });
};
const box = async (p: Page, sel: string) => {
  const b = await p.locator(sel).first().boundingBox();
  assert.ok(b, `${sel} has a box`);
  return b;
};
const at44 = async (p: Page, sel: string, what: string) => {
  const b = await box(p, sel);
  assert.ok(b.width >= 44 - 0.5 && b.height >= 44 - 0.5, `${what}: a 44px target (${b.width.toFixed(1)}x${b.height.toFixed(1)})`);
};
const KEY = '#futa04-help-button';
const STRIP = '#pact-window';
const act = (root: string, a: string) => `${root} .ps-key[data-act="${a}"]`;
/** A tap where there is a finger, a click where there is a mouse. */
const press = (p: Page, sel: string) => (p.viewportSize()!.width < 900 ? p.locator(sel).tap() : p.click(sel));
const winShut = (p: Page) => p.waitForFunction(`document.getElementById('pact-window')?.hidden !== false`, undefined, { timeout: WAIT });
const askedFor = (p: Page, ask: 'pick') => p.waitForFunction(`window.__severgrow.pact()?.ask === '${ask}'`, undefined, { timeout: WAIT });
/** The strip is open over the cockpit (or, on a computer, in the desk window) and has arrived. */
const stripOpen = async (p: Page, root: string) => {
  await p.waitForSelector(root === STRIP ? '#pact-window:not([hidden]) .ps-cards, #pact-window:not([hidden]) .ps-help' : `${root} .ps-cards`, { timeout: WAIT });
  await p.waitForFunction(`document.querySelector('${root}').getAnimations().every((a) => a.playState !== 'running')`, undefined, { timeout: WAIT });
};
/** On a computer the strip lives in the desk window's PACT pane, everywhere else over the cockpit. */
const rootOf = async (p: Page) => {
  if (p.viewportSize()!.width < 1200) return STRIP;
  await p.waitForSelector('#desk-window[data-fit="1"] #pact-desk .ps-cards', { timeout: WAIT });
  await winShut(p);
  return '#pact-desk';
};
const enter = async (p: Page) => { await openPlay(p); await press(p, '#menu-pact'); };

// ---------------------------------------------------------------- 1. the key

if (!only) {
  const { ctx, p } = await visit({ w: 390, h: 844, levels: 19 });
  await openPlay(p);
  const key = p.locator('#menu-pact');
  assert.equal(await key.getAttribute('data-locked'), '1', 'locked before level 20');
  assert.ok(await key.isDisabled(), 'the locked key cannot be pressed');
  assert.match((await key.getAttribute('aria-label')) ?? '', /level 20/i, 'the locked key says when it opens');
  assert.ok(await p.locator('#menu-pact .pact-key-lock').isVisible(), 'the lock caption shows');
  assert.ok(!(await p.locator('#menu-pact .pact-dot').isVisible()), 'no gold dot while locked');
  await at44(p, '#menu-pact', 'the locked key');
  await p.screenshot({ path: `${out}/${tag}-key-locked.png` });
  await ctx.close();
}
if (!only) {
  const { ctx, p } = await visit({ w: 390, h: 844 });
  await openPlay(p);
  const key = p.locator('#menu-pact');
  assert.equal(await key.getAttribute('data-locked'), '0', 'open after level 20');
  assert.ok(await p.locator('#menu-pact .pact-dot').isVisible(), 'the gold dot shows');
  assert.ok(!(await p.locator('#menu-pact .pact-key-lock').isVisible()), 'no lock caption once open');
  await at44(p, '#menu-pact', 'the PACT key');
  await p.screenshot({ path: `${out}/${tag}-key-open.png` });
  await ctx.close();
}
if (!only) console.log(`${tag}: the key — locked before level 20, open after`);

// ---------------------------------------------------------------- 2-4. the strip and what it asks

type R = { l: number; t: number; r: number; b: number; w: number; h: number };
type Seen = {
  vw: number; vh: number; strip: R; brand: R | null; board: number; hand: { top: number; dim: number; shown: boolean; hit: boolean }[];
  cards: { id: string; name: string; does: string; pic: number; over: number; up: number; cut: string[]; r: R; hit: boolean }[];
  keys: { act: string; r: R; hit: boolean; cut: boolean }[]; lead: string; sub: string; headClash: boolean; onBoard: string[];
};
/** Everything a player reads the pick from, measured on the page. */
const look = (p: Page, root: string) => p.evaluate(`(() => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const root = document.querySelector('${root}');
  const hit = (e, k) => { const b = e.getBoundingClientRect(); const x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height * k); return !!x && (e === x || e.contains(x)); };
  const cut = (e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2;
  const lead = root.querySelector('.ps-lead');
  const parts = [...root.querySelectorAll('.ps-lead b, .ps-lead span')].map(r);
  const keys = [...root.querySelectorAll('.ps-key, .ps-close')].map(r);
  const brand = document.getElementById('hud-brand');
  return {
    vw: innerWidth, vh: innerHeight, strip: r(root), brand: brand && brand.getClientRects().length ? r(brand) : null,
    board: Math.max(...[...document.querySelectorAll('#board .hex-cell > path.hex')].map((h) => h.getBoundingClientRect().bottom)),
    hand: [...document.querySelectorAll('#hand .card')].map((c) => { const s = getComputedStyle(c); return { top: c.getBoundingClientRect().top, dim: Number(s.opacity), shown: s.filter === 'none', hit: hit(c, 0.35) }; }),
    cards: [...root.querySelectorAll('.ps-card')].map((c) => ({
      id: c.dataset.pact, name: c.querySelector('.ps-name').textContent, over: c.querySelector('.pact-pic').getBoundingClientRect().bottom - c.querySelector('.ps-name').getBoundingClientRect().top, up: c.getBoundingClientRect().top - c.querySelector('.pact-pic').getBoundingClientRect().top, does: c.querySelector('.ps-does').textContent,
      pic: c.querySelectorAll('.pact-pic :is(path, circle, rect)').length, r: r(c), hit: hit(c, 0.5),
      cut: ['.ps-name', '.ps-does', '.ps-tag'].filter((s) => { const e = c.querySelector(s); if (!e) return false; const b = e.getBoundingClientRect(); const o = c.getBoundingClientRect(); return cut(e) || b.right > o.right + 0.5 || b.left < o.left - 0.5 || b.bottom > o.bottom + 0.5; }),
    })),
    keys: [...root.querySelectorAll('.ps-key')].map((k) => ({ act: k.dataset.act, r: r(k), hit: hit(k, 0.5), cut: cut(k) })),
    lead: lead.querySelector('b').textContent.trim(), sub: lead.querySelector('span').textContent.trim(),
    headClash: parts.some((a) => keys.some((k) => a.l < k.r - 0.5 && k.l < a.r - 0.5 && a.t < k.b - 0.5 && k.t < a.b - 0.5)),
    // anything of PACT on show outside its strip and the key (the tiles lit for a power are asked apart)
    onBoard: [...document.querySelectorAll('[id^="pact-"], .ps-card, .pact-face')].filter((e) => e.getClientRects().length && !e.closest('#pact-window, #desk-window, #futa04-help-button')).map((e) => e.id || e.className),
  };
})()`) as Promise<Seen>;

/** The strip reads whole: three powers with a picture and a few words, on screen, over neither board nor hand. */
const stripReads = async (p: Page, root: string, offer: readonly string[], when: string): Promise<Seen> => {
  const s = await look(p, root);
  assert.deepEqual(s.onBoard, [], `${when}: nothing of PACT sits on the board`);
  assert.ok(s.strip.l >= -0.5 && s.strip.t >= -0.5 && s.strip.r <= s.vw + 0.5 && s.strip.b <= s.vh + 0.5, `${when}: the strip stays on screen`);
  assert.deepEqual(s.cards.map((c) => c.id), [...offer], `${when}: the three powers on the table, in order`);
  for (const c of s.cards) {
    const def = POWER_WORDS[c.id as PowerId];
    assert.equal(c.name, def.name, `${when}: ${c.id} by name`);
    assert.equal(c.does, def.does, `${when}: ${c.id} in a few words`);
    assert.ok(c.pic >= 2, `${when}: ${c.id} has its picture`);
    assert.ok(c.over <= 2.5 && c.up <= 0, `${when}: ${c.id}'s picture stays inside its card, clear of the name (${c.over.toFixed(1)}, ${c.up.toFixed(1)})`);
    assert.deepEqual(c.cut, [], `${when}: nothing on ${c.id}'s card is cut`);
    assert.ok(c.hit, `${when}: nothing covers ${c.id}'s card`);
    assert.ok(c.r.w >= 43.5 && c.r.h >= 43.5, `${when}: ${c.id} is a 44px target (${c.r.w.toFixed(1)}x${c.r.h.toFixed(1)})`);
  }
  for (const k of s.keys) {
    assert.ok(k.r.w >= 43.5 && k.r.h >= 43.5, `${when}: ${k.act} is a 44px target (${k.r.w.toFixed(1)}x${k.r.h.toFixed(1)})`);
    assert.ok(k.hit && !k.cut, `${when}: ${k.act} can be read and pressed`);
  }
  assert.ok(!s.headClash, `${when}: the words and the keys never collide`);
  if (s.brand) assert.ok(!(s.strip.l < s.brand.r - 0.5 && s.brand.l < s.strip.r - 0.5 && s.strip.t < s.brand.b - 0.5 && s.brand.t < s.strip.b - 0.5), `${when}: clear of the logo`);
  // what you decide from stays in view: every card in the hand, and the board when the screen has the room
  for (const c of s.hand) assert.ok(c.hit, `${when}: the strip covers no card in the hand`);
  const top = Math.min(...s.hand.map((c) => c.top));
  if (root === STRIP && s.board < top && top - s.board >= 140) assert.ok(s.strip.t >= s.board - 0.5, `${when}: the strip covers no tile (${s.strip.t.toFixed(1)} under ${s.board.toFixed(1)})`);
  return s;
};
const handLit = (s: Seen, when: string) => {
  assert.ok(s.hand.length > 0, `${when}: a hand to decide from`);
  for (const c of s.hand) assert.ok(c.dim > 0.99 && c.shown, `${when}: the hand stays lit while the table waits`);
};
/** Nothing can be played while the table waits for my word. */
const heldStill = async (p: Page, when: string) => {
  const before = (await state(p))!;
  await p.evaluate(`document.querySelector('#hand .card').click()`);
  await p.waitForTimeout(120);
  const after = (await state(p))!;
  assert.deepEqual([after.turnNumber, after.phase, after.hands[0].length], [before.turnNumber, before.phase, before.hands[0].length], `${when}: no move is made`);
};

const part = (name: string) => !only || only === name;
const sizes: [number, number][] = ios
  ? [[320, 568], [390, 844], [844, 390]]
  : [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [768, 1024], [844, 390], [1440, 900]];

if (part('pick')) {
  const from = find('my pick', 41, null, (h) => h.k === 'pick');
  for (const [w, h] of wanted(sizes)) {
    const at = `${w}x${h}`;
    const { ctx, p } = await visit({ w, h, from });
    await enter(p);
    await askedFor(p, 'pick');
    const root = await rootOf(p);
    await stripOpen(p, root);
    const s = await stripReads(p, root, from.ps.offer, `${at} pick`);
    handLit(s, at);
    assert.equal(new Set(from.ps.offer).size, 3, 'three different powers');
    assert.equal(s.lead, 'PICK A POWER');
    assert.equal(await p.locator('.pact-help, .ps-help').count(), 0, 'the three things to know show only once');
    assert.ok(await p.locator(act(root, 'take')).isDisabled(), `${at}: TAKE waits for a choice`);
    await heldStill(p, `${at} pick`);
    // it cannot be put off: Escape pauses the game as ever, and Resume finds the table still asking
    await p.keyboard.press('Escape');
    await p.locator('#gm-resume').waitFor({ state: 'visible', timeout: WAIT });
    await press(p, '#gm-resume');
    await p.locator('#sheet-menu').waitFor({ state: 'hidden', timeout: WAIT });
    assert.equal((await snapshot(p))!.ask, 'pick', `${at}: the table still asks after a pause`);
    await stripReads(p, root, from.ps.offer, `${at} pick, after a pause`);
    for (const id of from.ps.offer) {
      await press(p, `${root} .ps-card[data-pact="${id}"]`);
      assert.deepEqual(await p.$$eval(`${root} .ps-card[aria-checked="true"]`, (els) => els.map((e) => (e as HTMLElement).dataset.pact)), [id], `${at}: the chosen power is checked, and it alone`);
    }
    await p.screenshot({ path: `${out}/${tag}-pick-${at}.png` });
    if (root !== STRIP) {
      // the question follows the player to a smaller window and back, in one place at a time
      await p.setViewportSize({ width: 820, height: 1000 });
      await stripOpen(p, STRIP);
      assert.equal((await snapshot(p))!.ask, 'pick', `${at}: still asking in a smaller window`);
      await p.setViewportSize({ width: w, height: h });
      await p.waitForSelector(`${root} .ps-cards`, { state: 'visible', timeout: WAIT });
      await winShut(p);
    }
    // the "?" puts the three things to know in the cards' place, and GOT IT brings them back
    await press(p, act(root, 'help'));
    assert.equal(await p.locator(`${root} .ps-help li`).count(), 3, `${at}: three things to know`);
    await p.screenshot({ path: `${out}/${tag}-help-${at}.png` });
    const fits = await p.evaluate(`(() => { const o = document.querySelector('${root}').getBoundingClientRect(); return { box: [o.top, o.bottom], lines: [...document.querySelectorAll('${root} .ps-help li')].map((l) => { const b = l.getBoundingClientRect(); return [b.top, b.bottom, l.scrollWidth - l.clientWidth]; }) }; })()`) as { box: [number, number]; lines: [number, number, number][] };
    assert.ok(fits.lines.every(([t, b, over]) => t >= fits.box[0] - 0.5 && b <= fits.box[1] + 0.5 && over <= 1), `${at}: they fit (${JSON.stringify(fits)})`);
    await press(p, act(root, 'gotit'));
    const mine = from.ps.offer[1]!;
    await press(p, `${root} .ps-card[data-pact="${mine}"]`);
    await press(p, act(root, 'take'));
    await p.waitForFunction(`window.__severgrow.pact()?.mine.power === '${mine}'`, undefined, { timeout: WAIT });
    if (root === STRIP) await winShut(p);
    await settled(p);
    const k = (await snapshot(p))!;
    assert.deepEqual([k.ask, k.mine.status], [null, 'held'], `${at}: taken, and mine`);
    assert.equal(k.theirs.power, null, `${at}: theirs is secret`);

    // THE KEY: the bulb's seat, the PACT face, lit
    assert.equal((await p.locator(`${KEY} .pact-face`).innerText()).trim(), 'PACT', `${at}: the key shows the PACT face`);
    assert.ok(!(await p.locator(`${KEY} > .i`).isVisible()), `${at}: the bulb gives way to it`);
    assert.equal(await p.getAttribute(KEY, 'data-pact'), 'live', `${at}: the key is lit`);
    await at44(p, KEY, 'the PACT key');
    assert.match((await p.getAttribute(KEY, 'aria-label')) ?? '', /^PACT\. Your power: .+, yours\.$/, 'the key says my power, and its state');
    if (root !== STRIP) {
      const other = p.locator('#desk-window .dw-key:not([data-pane="pact"])').first();
      if (await other.count()) { await other.click(); await p.waitForTimeout(200); }
      await p.click(KEY);
      await p.waitForSelector('#dw-pane-pact:not([hidden]) .ps-cards', { timeout: WAIT });
      assert.equal(await p.evaluate(`document.documentElement.dataset.deskPane`), 'pact', `${at}: the key brings the PACT pane forward`);
      assert.ok(await p.evaluate(`document.getElementById('pact-window')?.hidden !== false`), `${at}: no window over the board on a computer`);
      await stripReads(p, root, from.ps.offer, `${at} desk pane`);
    } else {
      await press(p, KEY);
      await stripOpen(p, root);
      assert.equal(await p.getAttribute(KEY, 'aria-expanded'), 'true', 'the key says its strip is open');
      await stripReads(p, root, from.ps.offer, `${at} table`);
      assert.deepEqual(await p.$$eval(`${root} .ps-card:not([data-mine=""])`, (els) => els.map((e) => (e as HTMLElement).dataset.pact)), [mine], `${at}: it marks mine`);
      await at44(p, `${root} .ps-close`, 'the close key');
      await p.screenshot({ path: `${out}/${tag}-table-${at}.png` });
      await p.keyboard.press('Escape');
      await winShut(p);
      assert.equal(await p.evaluate('document.activeElement?.id'), 'futa04-help-button', 'Escape hands focus back to the key');
      assert.equal(await p.getAttribute(KEY, 'aria-expanded'), 'false', 'the key says its strip is shut');
    }
    console.log(`${tag} ${at}: the pick, the key and its strip`);
    await ctx.close();
  }
}

const few: [number, number][] = ios ? [[390, 844], [844, 390]] : [[320, 568], [390, 844], [844, 390], [1440, 900]];
type Callout = { who: string; name: string; verdict: string; then: string; shown: number; gone: number | null };
const callouts = (p: Page) => p.evaluate('window.__pactCallouts') as Promise<Callout[]>;
/** Opens the page at `from` and waits until the table is laid and still. */
const openAt = async (from: Position, w = 390, h = 844, reduce = false) => {
  const v = await visit({ w, h, from, reduce });
  await enter(v.p);
  await v.p.waitForFunction('!!window.__severgrow.pact()', undefined, { timeout: WAIT });
  return v;
};
/** The key's strip open (on a computer, the pane it already lives in). */
const openStrip = async (p: Page) => {
  const root = await rootOf(p);
  if (root === STRIP) await press(p, KEY);
  await stripOpen(p, root);
  return root;
};
const closeStrip = async (p: Page) => {
  await press(p, `${STRIP} .ps-close`);
  await winShut(p);
  assert.equal(await p.evaluate('document.activeElement?.id'), 'futa04-help-button', 'the × hands focus back to the key');
};
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const tableau = (s: { board: unknown; terrain: unknown; hands: unknown[]; phase: string; turnNumber: number }) => plain({ board: s.board, terrain: s.terrain, hand: s.hands[0], phase: s.phase, turn: s.turnNumber });
/** What the board draws agrees with the match: a rock on every rock, nothing where there is nothing. */
const drawn = (p: Page) => p.evaluate(`[...document.querySelectorAll('#board .hex-cell')].filter((c) => /rock/.test(c.getAttribute('class') + c.innerHTML)).map((c) => c.dataset.key).sort()`) as Promise<string[]>;
const noIdleMotion = async (p: Page, when: string) => {
  const running = await p.evaluate(`document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.target?.closest?.('#pact-window, #futa04-help-button, .pact-aim')).length`);
  assert.equal(running, 0, `nothing in PACT animates while settled (${when})`);
};

// ---------------------------------------------------------------- 3. my power
if (part('use')) {
  const one = process.env.PACT_POWER as PowerId | undefined;
  const powers: PowerId[] = one ? [one] : ios ? ['wall', 'fresh'] : ['wall', 'steal', 'bridge', 'double', 'fresh'];
  for (const power of powers) {
    const from = find(`my ${power}`, 41, power, (h, at) => h.k === 'mine' && at.state.phase === 'ACT' && canUse(at.ps, at.state, 0) && at.ps.seats[1].power !== 'hold');
    for (const [w, h] of wanted(power === 'wall' ? few : [[390, 844]])) {
      const at = `${power} ${w}x${h}`;
      const { ctx, p } = await openAt(from, w, h);
      await settled(p);
      // When nothing can grow the page moves on to the throw by itself, 250 ms after it settles: wait for
      // that move when the game's own rule says it comes, then start from what the page shows.
      const shown = (await state(p))!;
      if (shown.phase === 'ACT' && skipPlan(legalActions(viewFor(shown, 0)), shown.hands[0].length, true).kind === 'auto') {
        await p.waitForFunction(`window.__severgrow.state().phase === 'DISCARD'`, undefined, { timeout: WAIT });
        await settled(p);
      }
      const start = (await state(p))!;
      assert.equal(await p.getAttribute(KEY, 'data-pact'), 'ready', `${at}: the key is green while it can be used`);
      const root = await openStrip(p);
      await stripReads(p, root, from.ps.offer, at);
      await press(p, act(root, 'use'));
      const targets = targetsOf(start, 0, power);
      let key: string | null = null;
      if (targets.length) {
        await p.waitForSelector('.pact-aim [data-key]', { state: 'attached', timeout: WAIT });
        if (root === STRIP) await winShut(p);
        assert.deepEqual([...(await snapshot(p))!.aim].sort(), [...targets].sort(), `${at}: exactly the tiles it may go on are lit`);
        await noIdleMotion(p, `${at}: choosing a tile`);
        // Escape lets go, and so does a tap anywhere else on the board; neither makes a move
        await p.keyboard.press('Escape');
        assert.deepEqual((await snapshot(p))!.aim, [], `${at}: Escape lets go`);
        assert.ok(!(await p.locator('#gm-resume').isVisible()), `${at}: and does not pause the game`);
        const again = await openStrip(p);
        await press(p, act(again, 'use'));
        await p.waitForSelector('.pact-aim [data-key]', { state: 'attached', timeout: WAIT });
        const other = Object.keys(from.state.board).find((k) => from.state.board[k]?.root && from.state.board[k]!.owner === 0)!;
        await p.locator(`#board .hex-cell[data-key="${other}"] > path.hex`).first().click({ force: true });
        assert.deepEqual((await snapshot(p))!.aim, [], `${at}: a tap elsewhere lets go`);
        assert.deepEqual(tableau((await state(p))!), tableau(start), `${at}: no move was made`);
        await press(p, act(await openStrip(p), 'use'));
        await p.waitForSelector('.pact-aim [data-key]', { state: 'attached', timeout: WAIT });
        key = targets.find((k) => from.state.board[k]) ?? targets[0]!;
        const tile = p.locator(`.pact-aim [data-key="${key}"]`);
        await tile.click({ force: true });
        assert.equal(await tile.getAttribute('aria-pressed'), 'true', `${at}: the first tap picks the tile`);
        assert.equal((await snapshot(p))!.mine.status, 'held', `${at}: and does nothing yet`);
        await p.screenshot({ path: `${out}/${tag}-aim-${power}-${w}x${h}.png` });
        await tile.click({ force: true });
      }
      await p.waitForFunction(`window.__severgrow.pact()?.mine.status === 'used'`, undefined, { timeout: WAIT });
      await settled(p);
      const want = usePower(from.ps, start, 0, key);
      const st = (await state(p))!;
      assert.deepEqual(tableau(st), tableau(want.state), `${at}: the match stands exactly as the rules say`);
      const rocks = Object.keys(want.state.terrain).filter((k) => want.state.terrain[k] === 'rock').sort();
      assert.deepEqual(await drawn(p), rocks, `${at}: the board draws the rocks there are`);
      assert.equal(await p.getAttribute(KEY, 'data-pact'), 'spent', `${at}: the key goes dim`);
      assert.ok(await p.evaluate(`(() => { const u = document.getElementById('tool-undo'); return u.hidden || u.disabled; })()`), `${at}: it cannot be taken back`);
      await p.screenshot({ path: `${out}/${tag}-used-${power}-${w}x${h}.png` });
      // a reload brings back the very same position and table
      await p.reload();
      await p.waitForFunction('!!window.__severgrow?.ready?.()', undefined, { timeout: 60_000 });
      await enter(p);
      await p.waitForFunction(`window.__severgrow.pact()?.mine.status === 'used'`, undefined, { timeout: WAIT });
      assert.deepEqual(tableau((await state(p))!), tableau(want.state), `${at}: a reload finds it as it was`);
      await p.waitForFunction(`document.querySelector('${KEY}')?.dataset.pact === 'spent'`, undefined, { timeout: WAIT });
      console.log(`${tag} ${at}: used${key ? ` on ${key}` : ''}, exact, and back after a reload`);
      await ctx.close();
    }
  }
}

// ---------------------------------------------------------------- 4. their power, my HOLD
if (part('theirs')) {
  const from = find('their power', 41, null, (h) => h.k === 'use' && h.seat === 1);
  for (const [w, h] of wanted(few)) {
    const at = `their power ${w}x${h}`;
    const { ctx, p } = await openAt(from, w, h);
    await p.waitForFunction(`document.querySelector('#pact-callout .pc-verdict')?.textContent`, undefined, { timeout: 60_000 });
    await p.screenshot({ path: `${out}/${tag}-theirs-${w}x${h}.png` });
    await p.waitForFunction(`window.__severgrow.pact()?.theirs.status === 'used'`, undefined, { timeout: WAIT });
    await settled(p);
    const shown = (await callouts(p)).filter((c) => c.who === 'THEY USE');
    assert.equal(shown.length, 1, `${at}: staged once`);
    const k = (await snapshot(p))!;
    assert.equal(shown[0]!.name, POWER_WORDS[k.theirs.power!].name, `${at}: by name`);
    assert.ok(shown[0]!.gone! - shown[0]!.shown >= 2000, `${at}: held long enough to read (${Math.round(shown[0]!.gone! - shown[0]!.shown)} ms)`);
    if (w < 1200) assert.ok(await p.evaluate(`document.getElementById('pact-window').hidden`), `${at}: the strip shuts after it`);
    const root = await openStrip(p);
    assert.equal(await p.locator(`${root} .ps-card[data-pact="${k.theirs.power}"] .ps-tag`).textContent(), 'THEIRS', `${at}: the strip remembers whose it was`);
    console.log(`${tag} ${at}: ${k.theirs.power} staged and shown`);
    await ctx.close();
  }
  const held = find('my HOLD stops a cut', 41, 'hold', (h) => h.k === 'sprung' && h.seat === 0);
  const { ctx, p } = await openAt(held);
  await p.waitForFunction(`document.querySelector('#pact-callout .pc-verdict')?.textContent === 'THE CUT FAILED'`, undefined, { timeout: 60_000 });
  await p.screenshot({ path: `${out}/${tag}-hold.png` });
  await p.waitForFunction(`window.__severgrow.pact()?.mine.status === 'used'`, undefined, { timeout: WAIT });
  const mine = (s: Position['state']) => Object.keys(s.board).filter((k) => s.board[k]?.owner === 0).sort();
  assert.deepEqual(mine((await state(p))!), mine(held.state), 'everything of mine still stands');
  assert.equal((await callouts(p)).filter((c) => c.who === 'YOUR HOLD').length, 1, 'staged once');
  console.log(`${tag}: my HOLD stops the cut, and says so`);
  await ctx.close();
}

// ---------------------------------------------------------------- 5. the guess
if (part('guess')) {
  const from = find('my guess', 41, null, (h, at) => h.k === 'mine' && canGuess(at.ps, at.state, 0) && at.ps.seats[0].power !== at.ps.seats[1].power);
  for (const right of [true, false]) {
    const { ctx, p } = await openAt(from, 390, 844, !right);
    await settled(p);
    const root = await openStrip(p);
    await stripReads(p, root, from.ps.offer, 'the guess');
    assert.ok(await p.locator(act(root, 'guess')).isDisabled(), 'GUESS waits for a name');
    const theirs = from.ps.seats[1].power!;
    const named = right ? theirs : from.ps.offer.find((x) => x !== theirs)!;
    await press(p, `${root} .ps-card[data-pact="${named}"]`);
    await press(p, act(root, 'guess'));
    assert.equal((await snapshot(p))!.guesses.mine, null, 'the first press only warns');
    assert.match(await p.locator(`${root} .ps-lead span`).innerText(), /WRONG LOSES YOURS/, 'and says what a wrong one costs');
    await p.screenshot({ path: `${out}/${tag}-guess-armed.png` });
    await press(p, act(root, 'guess'));
    await p.waitForFunction(`document.querySelector('#pact-callout .pc-then')?.textContent`, undefined, { timeout: WAIT });
    await p.screenshot({ path: `${out}/${tag}-guess-${right ? 'right' : 'wrong'}.png` });
    await p.waitForFunction('!window.__severgrow.pact().moving', undefined, { timeout: WAIT });
    const k = (await snapshot(p))!;
    assert.deepEqual(k.guesses.mine, { named, right });
    assert.deepEqual([k.mine.status, k.theirs.status], right ? ['held', 'out'] : ['lost', 'held'], `a ${right ? 'right' : 'wrong'} guess`);
    assert.equal(k.theirs.power, right ? theirs : null, right ? 'theirs is known' : 'theirs stays secret');
    assert.equal(k.can.guess, false, 'one guess a match');
    const said = (await callouts(p)).at(-1)!;
    assert.deepEqual([said.who, said.verdict, said.then], ['YOU GUESS', right ? 'RIGHT' : 'WRONG', right ? 'THEIRS IS GONE' : 'YOURS IS GONE']);
    assert.deepEqual((await storedRun(p))!.ps.seats[0].guessed, { named, right }, 'and it is stored');
    console.log(`${tag}: a ${right ? 'right' : 'wrong'} guess`);
    await ctx.close();
  }
}

// ---------------------------------------------------------------- 6. two full matches
type Plan = { label: 'A' | 'B'; seed: number; reduce: boolean; firstVisit: boolean };
const PLANS: Plan[] = [{ label: 'A', seed: 42, reduce: false, firstVisit: true }, { label: 'B', seed: 45, reduce: true, firstVisit: false }];
for (const plan of PLANS.filter((x) => part(x.label))) {
  const { ctx, p } = await visit({ w: 390, h: 844, seed: plan.seed, reduce: plan.reduce, firstVisit: plan.firstVisit });
  await enter(p);
  await p.waitForFunction('!!window.__severgrow.pact()', undefined, { timeout: WAIT });
  let myTurns = 0, lastTurn = -1, picked = false, helped = false, idle = false;
  const t0 = Date.now();
  for (let i = 0; i < 6000; i++) {
    await settled(p);
    // one reading for both: between two of them a turn can pass, and the pick be asked
    const { k, st } = await p.evaluate('(() => ({ k: window.__severgrow.pact(), st: window.__severgrow.state() }))()') as { k: PactSnapshot; st: State };
    if (st.phase === 'GAME_OVER') break;
    if (k.theirs.status === 'held' || k.theirs.status === 'lost') assert.equal(k.theirs.power, null, `${plan.label}: what they hold is never told`);
    if (k.ask === 'pick') {
      assert.ok(!picked, `${plan.label}: asked once`);
      assert.equal(myTurns, 2, `${plan.label}: two turns played before the pick`);
      await stripOpen(p, STRIP);
      helped = (await p.locator(`${STRIP} .ps-help`).count()) > 0;
      if (helped) {
        await press(p, act(STRIP, 'gotit'));
        assert.equal(await p.evaluate(`localStorage.getItem('${HELP}')`), '1', 'and are remembered');
      }
      await press(p, `${STRIP} .ps-card[data-pact="${k.offer[0]}"]`);
      await press(p, act(STRIP, 'take'));
      await p.waitForFunction('window.__severgrow.pact()?.ask === null', undefined, { timeout: WAIT });
      picked = true;
      continue;
    }
    if (st.actor !== 0) { await p.waitForTimeout(40); continue; }
    if (st.turnNumber !== lastTurn && st.turnPlayer === 0) {
      lastTurn = st.turnNumber;
      myTurns++;
      if (!idle && myTurns === 4) { await noIdleMotion(p, 'my fourth turn'); idle = true; await openStrip(p); await closeStrip(p); }
    }
    await playMine(p, st);
  }
  assert.ok(picked, `${plan.label}: I picked`);
  assert.equal(helped, plan.firstVisit, `${plan.label}: the three things to know, on the first visit only`);
  const st = (await state(p))!;
  assert.equal(st.phase, 'GAME_OVER', `${plan.label}: the match ended`);
  await p.locator('#gameover').waitFor({ state: 'visible', timeout: 60_000 });
  const [you, them] = st.result!.scores;
  await p.waitForFunction(`(() => { const s = document.querySelector('#go-score'); return s?.querySelector('.you')?.textContent?.trim() === '${you}' && s?.querySelector('.bot')?.textContent?.trim() === '${them}'; })()`, undefined, { timeout: WAIT })
    .catch(async () => assert.fail(`${plan.label}: the score is the board's (${you}–${them}), got "${await p.locator('#go-score').innerText()}"`));
  const theirs = (await storedRun(p))!.ps.seats[1];
  const secret = theirs.power && (theirs.status === 'held' || theirs.status === 'lost') ? ` · THEY HELD ${POWER_WORDS[theirs.power].name}` : '';
  assert.equal((await p.locator('#go-sub').innerText()).trim(), `PACT${secret}`, `${plan.label}: the finish card names PACT, and what they held if it was never shown`);
  assert.ok(!(await p.getByText('WATCH REPLAY').isVisible()), `${plan.label}: a PACT match offers no replay`);
  const motion = await p.evaluate('window.__pactMotion') as { moves: number; fades: number };
  if (plan.reduce) {
    assert.equal(motion.moves, 0, `${plan.label}: with Reduce motion nothing in PACT moves`);
    assert.ok(motion.fades > 0, `${plan.label}: it fades instead (${JSON.stringify(motion)})`);
  } else assert.ok(motion.moves > 0, `${plan.label}: moments move when motion is on (${JSON.stringify(motion)})`);
  await p.screenshot({ path: `${out}/${tag}-finish-${plan.label}.png` });
  console.log(`${tag} match ${plan.label} (seed ${plan.seed}): ${you}–${them}, ${Math.round((Date.now() - t0) / 1000)} s`);
  if (plan.label === 'B') {
    // AN ORDINARY MATCH GIVES THE BULB BACK: Match Intel's key, its icon and its words
    await p.click('#go-menu');
    await openMenuEntry(p, 'menu-new');
    await p.click('#level-grid [data-difficulty="easy"]');
    await p.waitForFunction(`(() => { const k = document.querySelector('${KEY}'); const s = window.__severgrow.state(); return !!s && s.phase !== 'GAME_OVER' && !!k && !k.querySelector('.pact-face'); })()`, undefined, { timeout: 60_000 });
    assert.equal(await p.getAttribute(KEY, 'data-pact'), null, 'the key has no PACT light');
    assert.ok(await p.locator(`${KEY} > .i`).isVisible(), 'the bulb is back');
    assert.match((await p.getAttribute(KEY, 'aria-label')) ?? '', /^Match Intel/, 'and says Match Intel again');
    assert.equal(await p.getAttribute(KEY, 'aria-controls'), 'sheet-futa04-help', 'and controls Match Intel again');
    assert.equal(await p.locator('#pact-window:not([hidden])').count(), 0, 'no PACT window in an ordinary match');
    await p.screenshot({ path: `${out}/${tag}-bulb-back.png` });
    console.log(`${tag}: an ordinary match gives the bulb back`);
  }
  if (plan.label === 'A') {
    await p.click('#go-rematch');
    await p.waitForFunction(`(() => { const k = window.__severgrow.pact(); const s = window.__severgrow.state(); return !!k && !k.mine.power && !!s && s.phase !== 'GAME_OVER' && s.turnNumber <= 1; })()`, undefined, { timeout: WAIT });
    assert.equal(await p.getAttribute(KEY, 'data-pact'), 'off', 'a new match: the PACT key waits, unlit');
    console.log(`${tag}: Play again deals another PACT`);
  }
  await ctx.close();
}

assert.deepEqual(pageErrors, [], 'no page errors');
await browser.close();
await fixture.close();
console.log(`pact-mode${ios ? '-ios' : ''}: all checks passed`);
