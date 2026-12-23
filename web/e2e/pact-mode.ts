/**
 * PACT ON /TEST (docs/PACT.md section 13): the playable mode, checked the way a player meets it, on
 * Chromium (`pact-mode`) and the iPhone engine (`pact-mode-ios`, PACT_WEBKIT=1). Rewritten 2026-12-23
 * for pact-1.0 (owner: "late in the game you can double your own pact ... you pick your pact after a
 * turn or two, not before the first card ... the best 9, each with a picture and a few words").
 *
 *  1. The PLAY key: locked before lesson 10 (disabled, says why, a 44px target, no gold dot), open
 *     after it with its gold dot.
 *  2. THE PICK, on my turn 3, at phone sizes upright, a landscape phone, a tablet and a desktop
 *     (WebKit: 320, 390, landscape). The strip stands over the cockpit with three different pacts,
 *     each a picture, a name and a few words, on 44px targets and none of them cut; the board and the
 *     whole hand stay in view and the hand stays lit; no move can be made and the strip cannot be
 *     shut until a pact is SEALED; then the match goes on. The PACT key in the bulb's seat is lit;
 *     its strip shows mine and Escape hands focus back. On a computer the same strip lives in the
 *     desk window's PACT pane and no window opens over the board.
 *  3. THEY RAISE: the strip asks (CALL or PASS), nothing else can be played; PASS lets the match go
 *     on, and what they hold stays secret. A right CALL burns it.
 *  4. I RAISE: the first press says what it wins and costs, the second does it; it is staged, the key
 *     turns gold, a second raise is not offered.
 *  5. Two full matches at 390 (fixed week and seeds; my side is played by the PACT bot chasing my own
 *     pick, `helpers/pact-player.ts`):
 *       A  the three things to know show once, before the first pick; I call right (BURNED, points
 *          up); a reload mid-match brings the same match back; it ends on points: the reveal plays and
 *          the finish card's score is the engine's plus the pacts'; Play again deals a new PACT.
 *       B  Reduce motion on: I call wrong (points down, their pact stays secret), a second call is
 *          not offered; it ends in a Strangle (no pact points). Nothing in PACT moved, it faded. Then
 *          an ordinary match gives the cockpit its bulb back.
 *     Across both: a pact is punched, a pact is broken and the bot calls. Their pact stays secret
 *     until the end unless my right call burns it (owner, 2026-12-19). Their call is staged long
 *     enough to read. Once a match is settled nothing in PACT animates (no idle motion).
 *  6. No page errors anywhere.
 *
 * The positions of 2-4 are played out in Node by the shipped bots (`helpers/pact-positions.ts`): the
 * first seed that reaches the moment, so a retrained bot moves the seed and never the check.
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
import { playMine, settled, snapshot, state, storedRun } from './helpers/pact-player.js';
import type { Snapshot } from './helpers/pact-player.js';
import { playTo, storageOf, wrongName } from './helpers/pact-positions.js';
import type { Position } from './helpers/pact-positions.js';
import { pactById } from '../../src/pact/index.js';
import type { PactTracker } from '../src/pact-mode/run.js';

const ios = process.env.PACT_WEBKIT === '1';
const tag = ios ? 'webkit' : 'chromium';
const out = process.env.SHOTS ?? 'docs/screens/pact-mode';
/** Wall-clock budget for one wait (a loaded machine can take a while to boot and paint). */
const WAIT = Number(process.env.PACT_WAIT_MS ?? 30_000);
/** Local iteration only: `PACT_SIZES=390x844,1440x900` keeps those screens. */
const onlySizes = process.env.PACT_SIZES?.split(',');
const wanted = (list: [number, number][]) => (onlySizes ? list.filter(([w, h]) => onlySizes.includes(`${w}x${h}`)) : list);
const WEEK = '2026-W51';
const PREFIX = 'futa05-test:';
/** Local iteration only: `PACT_ONLY=matches` plays the two matches alone; `A` or `B` one of them; `pick`, `answer`, `raise` that part (CI runs everything). */
const only = process.env.PACT_ONLY ?? '';
mkdirSync(out, { recursive: true });

const fixture = await productFixture({ offlineApiPort: Number(process.env.PACT_OFFLINE_PORT ?? 65530) });
const browser = await (ios ? webkit : chromium).launch(ios ? {} : { executablePath: process.env.PW_CHROMIUM ?? chromium.executablePath(), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pageErrors: string[] = [];

const progress = (lessons: number) => JSON.stringify({ version: 1, unlocked: lessons + 1, completed: Array.from({ length: lessons }, (_, i) => `c1-${String(i + 1).padStart(2, '0')}`), best: {} });

/**
 * A fresh visit. The init script sets the settings, the lessons done and (unless `firstVisit`) the
 * seen "?" card, and records every PACT animation by kind: one that moves (transform) or one that
 * only fades. It also notes whether the reveal ever showed.
 */
const visit = async (o: { w: number; h: number; lessons?: number; firstVisit?: boolean; reduce?: boolean; seed?: number; from?: Position }) => {
  const ctx: BrowserContext = await browser.newContext({ viewport: { width: o.w, height: o.h }, hasTouch: o.w < 900, isMobile: o.w < 900, deviceScaleFactor: 1 });
  const settings = JSON.stringify({ sound: false, music: false, reduceMotion: !!o.reduce });
  await ctx.addInitScript(`(() => {
    localStorage.setItem(${JSON.stringify(PREFIX + 'severgrow.settings.v1')}, ${JSON.stringify(settings)});
    localStorage.setItem(${JSON.stringify(PREFIX + 'severgrow.campaign.progress.v3')}, ${JSON.stringify(progress(o.lessons ?? 10))});
    ${o.firstVisit ? '' : `localStorage.setItem(${JSON.stringify(PREFIX + 'severgrow.pact.help.v2')}, '1');`}
    if (!sessionStorage.getItem('pact-from')) for (const [k, v] of Object.entries(${JSON.stringify(o.from ? storageOf(o.from) : {})})) localStorage.setItem(${JSON.stringify(PREFIX)} + k, v);
    sessionStorage.setItem('pact-from', '1');
    // the count survives a reload in the same tab (match A reloads mid-match); the browser's own
    // storage calls, taken before the page prefixes keys per channel
    const getItem = Storage.prototype.getItem, setItem = Storage.prototype.setItem;
    const rec = (window.__pactMotion = JSON.parse(getItem.call(sessionStorage, 'pact-motion') || '{"moves":0,"fades":0}'));
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (k, t) {
      try {
        if (this.closest && this.closest('#pact-window, #pact-desk, #pact-reveal, #futa04-help-button')) {
          if (/transform|translate|rotate|scale/.test(JSON.stringify(k))) rec.moves++; else rec.fades++;
          setItem.call(sessionStorage, 'pact-motion', JSON.stringify(rec));
        }
      } catch {}
      return animate.call(this, k, t);
    };
    window.__pactRevealSeen = false;
    // every call moment: who, the pact named, the verdict, and how long it stayed on screen
    window.__pactCallouts = [];
    // what the display says from the reveal on (its title is the word on the glass)
    window.__pactLedEnd = [];
    document.addEventListener('DOMContentLoaded', () => {
      new MutationObserver(() => {
        const c = document.getElementById('pact-callout');
        const open = window.__pactCallouts.at(-1);
        if (c && !c.hidden && (!open || open.gone !== null)) window.__pactCallouts.push({ who: c.querySelector('.pc-who')?.textContent ?? '', name: c.querySelector('.ps-name')?.textContent ?? '', verdict: '', shown: performance.now(), gone: null });
        if (c && open && open.gone === null) {
          const v = c.querySelector('.pc-verdict')?.textContent ?? '';
          if (v) open.verdict = v;
          if (c.hidden) open.gone = performance.now();
        }
        const veil = !window.__pactRevealSeen && document.getElementById('pact-reveal');
        if (veil) { window.__pactRevealSeen = true; window.__pactRevealWord = veil.querySelector('.pr-word')?.textContent ?? ''; }
        const said = window.__pactRevealSeen && document.getElementById('smart-led')?.title;
        if (said && window.__pactLedEnd.at(-1) !== said) window.__pactLedEnd.push(said);
      })
        .observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'hidden'] });
    });
  })()`);
  const p = await ctx.newPage();
  p.setDefaultTimeout(WAIT);
  p.setDefaultNavigationTimeout(60_000);
  p.on('pageerror', (e) => pageErrors.push(`${tag} ${o.w}x${o.h}: ${e.message}`));
  await p.goto(`${fixture.origin}/test/${o.seed !== undefined ? `?pactseed=${o.seed}&pactweek=${WEEK}` : ''}`);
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
const askedFor = (p: Page, ask: 'pick' | 'answer') => p.waitForFunction(`window.__severgrow.pact()?.ask === '${ask}'`, undefined, { timeout: WAIT });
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

/** The first seed whose match reaches the moment `stop` describes. */
const find = (what: string, stop: (t: PactTracker) => boolean, from = 41): Position => {
  for (let seed = from; seed < from + 40; seed++) {
    const r = playTo(seed, WEEK, { pick: (offer) => offer[0]! }, stop);
    if (r.stopped) return r;
  }
  return assert.fail(`no match from seed ${from} reaches: ${what}`);
};

// ---------------------------------------------------------------- 1. the key

if (!only) {
  const { ctx, p } = await visit({ w: 390, h: 844, lessons: 9 });
  await openPlay(p);
  const key = p.locator('#menu-pact');
  assert.equal(await key.getAttribute('data-locked'), '1', 'locked before lesson 10');
  assert.ok(await key.isDisabled(), 'the locked key cannot be pressed');
  assert.match((await key.getAttribute('aria-label')) ?? '', /lesson 10/i, 'the locked key says when it opens');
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
  assert.equal(await key.getAttribute('data-locked'), '0', 'open after lesson 10');
  assert.ok(await p.locator('#menu-pact .pact-dot').isVisible(), 'the gold dot shows');
  assert.ok(!(await p.locator('#menu-pact .pact-key-lock').isVisible()), 'no lock caption once open');
  await at44(p, '#menu-pact', 'the PACT key');
  await p.screenshot({ path: `${out}/${tag}-key-open.png` });
  await ctx.close();
}
if (!only) console.log(`${tag}: the key — locked before lesson 10, open after`);

// ---------------------------------------------------------------- 2-4. the strip and what it asks

type R = { l: number; t: number; r: number; b: number; w: number; h: number };
type Seen = {
  vw: number; vh: number; strip: R; brand: R | null; board: number; hand: { top: number; dim: number; shown: boolean; hit: boolean }[];
  cards: { id: string; name: string; goal: string; pays: string; pic: number; cut: string[]; r: R; hit: boolean }[];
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
      id: c.dataset.pact, name: c.querySelector('.ps-name').textContent, goal: c.querySelector('.ps-goal').textContent, pays: c.querySelector('.ps-pays').textContent,
      pic: c.querySelectorAll('.pact-pic path, .pact-pic circle').length, r: r(c), hit: hit(c, 0.5),
      cut: ['.ps-name', '.ps-goal', '.ps-pays'].filter((s) => { const e = c.querySelector(s); const b = e.getBoundingClientRect(); const o = c.getBoundingClientRect(); return cut(e) || b.right > o.right + 0.5 || b.left < o.left - 0.5 || b.bottom > o.bottom + 0.5; }),
    })),
    keys: [...root.querySelectorAll('.ps-key')].map((k) => ({ act: k.dataset.act, r: r(k), hit: hit(k, 0.5), cut: cut(k) })),
    lead: lead.querySelector('b').textContent.trim(), sub: lead.querySelector('span').textContent.trim(),
    headClash: parts.some((a) => keys.some((k) => a.l < k.r - 0.5 && k.l < a.r - 0.5 && a.t < k.b - 0.5 && k.t < a.b - 0.5)),
    // anything of PACT on show outside its strip and the key (the plates once hung over the board)
    onBoard: [...document.querySelectorAll('[id^="pact-"], .ps-card, .pact-face')].filter((e) => e.getClientRects().length && !e.closest('#pact-window, #desk-window, #futa04-help-button')).map((e) => e.id || e.className),
  };
})()`) as Promise<Seen>;

/** The strip reads whole: three pacts with a picture and a few words, on screen, over neither board nor hand. */
const stripReads = async (p: Page, root: string, offer: readonly string[], when: string): Promise<Seen> => {
  const s = await look(p, root);
  assert.deepEqual(s.onBoard, [], `${when}: nothing of PACT sits on the board`);
  assert.ok(s.strip.l >= -0.5 && s.strip.t >= -0.5 && s.strip.r <= s.vw + 0.5 && s.strip.b <= s.vh + 0.5, `${when}: the strip stays on screen`);
  assert.deepEqual(s.cards.map((c) => c.id), [...offer], `${when}: the three pacts on the table, in order`);
  for (const c of s.cards) {
    const def = pactById(c.id);
    assert.equal(c.name, def.name, `${when}: ${c.id} by name`);
    assert.equal(c.goal, def.goal, `${when}: ${c.id} in a few words`);
    assert.ok(c.pic >= 2, `${when}: ${c.id} has its picture`);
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
  const from = find('my pick', (t) => t.mustPick(0));
  for (const [w, h] of wanted(sizes)) {
    const at = `${w}x${h}`;
    const { ctx, p } = await visit({ w, h, from });
    await enter(p);
    await askedFor(p, 'pick');
    const root = await rootOf(p);
    await stripOpen(p, root);
    const s = await stripReads(p, root, from.run.offer, `${at} pick`);
    handLit(s, at);
    assert.equal(new Set(from.run.offer).size, 3, 'three different pacts');
    assert.equal(s.lead, 'PICK A PACT');
    assert.equal(await p.locator('.pact-help, .ps-help').count(), 0, 'the three things to know show only once');
    assert.ok(await p.locator(act(root, 'seal')).isDisabled(), `${at}: SEAL waits for a choice`);
    await heldStill(p, `${at} pick`);
    // it cannot be put off: Escape pauses the game as ever, and Resume finds the table still asking
    await p.keyboard.press('Escape');
    await p.locator('#gm-resume').waitFor({ state: 'visible', timeout: WAIT });
    await press(p, '#gm-resume');
    await p.locator('#sheet-menu').waitFor({ state: 'hidden', timeout: WAIT });
    assert.equal((await snapshot(p))!.ask, 'pick', `${at}: the table still asks after a pause`);
    await stripReads(p, root, from.run.offer, `${at} pick, after a pause`);
    for (const id of from.run.offer) {
      await press(p, `${root} .ps-card[data-pact="${id}"]`);
      assert.deepEqual(await p.$$eval(`${root} .ps-card[aria-checked="true"]`, (els) => els.map((e) => (e as HTMLElement).dataset.pact)), [id], `${at}: the chosen pact is checked, and it alone`);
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
    const mine = from.run.offer[1]!;
    await press(p, `${root} .ps-card[data-pact="${mine}"]`);
    await press(p, act(root, 'seal'));
    await p.waitForFunction(`window.__severgrow.pact()?.plates[0]?.pact === '${mine}'`, undefined, { timeout: WAIT });
    if (root === STRIP) await winShut(p);
    await settled(p);
    const k = (await snapshot(p))!;
    assert.deepEqual([k.ask, k.plates[0]?.face], [null, 'up'], `${at}: sealed, and mine to see`);
    assert.equal(k.plates[1]?.face ?? 'sealed', 'sealed', `${at}: theirs is secret`);

    // THE KEY: the bulb's seat, the PACT face, lit
    assert.equal((await p.locator(`${KEY} .pact-face`).innerText()).trim(), 'PACT', `${at}: the key shows the PACT face`);
    assert.ok(!(await p.locator(`${KEY} > .i`).isVisible()), `${at}: the bulb gives way to it`);
    assert.equal(await p.getAttribute(KEY, 'data-pact'), 'live', `${at}: the key is lit`);
    await at44(p, KEY, 'the PACT key');
    assert.match((await p.getAttribute(KEY, 'aria-label')) ?? '', /^PACT\. Your pact: .+, sealed\. Shows the three pacts\.$/, 'the key says whose pact, and its state');
    if (root !== STRIP) {
      const other = p.locator('#desk-window .dw-key:not([data-pane="pact"])').first();
      if (await other.count()) { await other.click(); await p.waitForTimeout(200); }
      await p.click(KEY);
      await p.waitForSelector('#dw-pane-pact:not([hidden]) .ps-cards', { timeout: WAIT });
      assert.equal(await p.evaluate(`document.documentElement.dataset.deskPane`), 'pact', `${at}: the key brings the pacts pane forward`);
      assert.ok(await p.evaluate(`document.getElementById('pact-window')?.hidden !== false`), `${at}: no window over the board on a computer`);
      await stripReads(p, root, from.run.offer, `${at} desk pane`);
    } else {
      await press(p, KEY);
      await stripOpen(p, root);
      assert.equal(await p.getAttribute(KEY, 'aria-expanded'), 'true', 'the key says its strip is open');
      await stripReads(p, root, from.run.offer, `${at} table`);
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
if (part('answer')) {
  const from = find('their raise', (t) => t.owesAnswer(0));
  const theirs = from.run.words.find((w) => w.k === 'pick' && w.seat === 1) as { pact: string };
  for (const [i, [w, h]] of wanted(few).entries()) {
    const at = `${w}x${h}`;
    const { ctx, p } = await visit({ w, h, from });
    await enter(p);
    await askedFor(p, 'answer');
    const root = await rootOf(p);
    await stripOpen(p, root);
    const s = await stripReads(p, root, from.run.offer, `${at} answer`);
    handLit(s, at);
    assert.equal(s.lead, 'THEY RAISED');
    assert.equal(await p.getAttribute(`${root}${root === STRIP ? ' .pact-strip' : ''}`, 'data-pact'), 'gold', `${at}: the strip is lit gold`);
    assert.ok(await p.locator(act(root, 'call')).isDisabled(), `${at}: CALL waits for a name`);
    await heldStill(p, `${at} answer`);
    await p.screenshot({ path: `${out}/${tag}-answer-${at}.png` });
    if (i % 2) {
      const before = (await snapshot(p))!;
      await press(p, `${root} .ps-card[data-pact="${theirs.pact}"]`);
      assert.match(await p.locator(act(root, 'call')).innerText(), /^CALL ±\d+$/, 'CALL shows its stake');
      await press(p, act(root, 'call'));
      await p.waitForSelector('#pact-callout:not([hidden])', { timeout: WAIT });
      await settled(p);
      const k = (await snapshot(p))!;
      assert.equal(k.plates[1]?.status, 'burned', `${at}: a right call burns a raised pact`);
      assert.ok(k.bonus[0] > before.bonus[0], `${at}: and pays me`);
    } else {
      await press(p, act(root, 'stand'));
      await p.waitForFunction('window.__severgrow.pact()?.ask === null', undefined, { timeout: WAIT });
      await settled(p);
      const k = (await snapshot(p))!;
      assert.deepEqual([k.plates[1]?.face, k.plates[1]?.gold, k.raises.at(-1)?.answer], ['sealed', true, 'stand'], `${at}: raised, passed, still secret`);
    }
    assert.equal((await state(p))!.actor, 0, `${at}: and my turn goes on`);
    console.log(`${tag} ${at}: they raise, I ${i % 2 ? 'call it' : 'pass'}`);
    await ctx.close();
  }
}
if (part('raise')) {
  const from = find('my raise', (t) => t.canRaise(0) && !t.owesAnswer(0) && t.current().seats[0].status === 'sealed');
  for (const [w, h] of wanted(few)) {
    const at = `${w}x${h}`;
    const { ctx, p } = await visit({ w, h, from });
    await enter(p);
    await p.waitForFunction('window.__severgrow.pact()?.can.raise', undefined, { timeout: WAIT });
    await settled(p);
    const root = await rootOf(p);
    await press(p, KEY);
    await stripOpen(p, root);
    await stripReads(p, root, from.run.offer, `${at} raise`);
    await press(p, act(root, 'raise'));
    const mine = pactById((await snapshot(p))!.plates[0]!.pact!);
    assert.equal(await p.locator(act(root, 'raise')).innerText(), `+${mine.value * 2} / −${mine.value}`, `${at}: the first press says what it wins and costs`);
    assert.equal((await snapshot(p))!.raises.filter((r) => r.seat === 0).length, 0, `${at}: and does nothing yet`);
    await stripReads(p, root, from.run.offer, `${at} raise, armed`);
    await p.screenshot({ path: `${out}/${tag}-raise-${at}.png` });
    await press(p, act(root, 'raise'));
    await p.waitForSelector('#pact-callout:not([hidden])', { timeout: WAIT });
    await p.waitForFunction(`document.querySelector('#pact-callout .pc-verdict')?.textContent`, undefined, { timeout: WAIT });
    await p.screenshot({ path: `${out}/${tag}-raised-${at}.png` });
    if (root !== STRIP) assert.ok(await p.evaluate(`(() => { const m = document.getElementById('pact-window').getBoundingClientRect(); const d = document.getElementById('desk-window').getBoundingClientRect(); return m.left >= d.left - 1 && m.right <= d.right + 1 && m.top >= d.top - 1 && m.bottom <= d.bottom + 1; })()`), `${at}: on a computer it is staged in the desk window, never over the cockpit`);
    await settled(p);
    const k = (await snapshot(p))!;
    assert.deepEqual([k.plates[0]?.gold, k.can.raise, k.raises.filter((r) => r.seat === 0).length], [true, false, 1], `${at}: raised, once`);
    await p.waitForFunction(`document.querySelector('${KEY}').dataset.pact === 'gold'`, undefined, { timeout: WAIT });
    console.log(`${tag} ${at}: I raise in two presses`);
    await ctx.close();
  }
}

// ---------------------------------------------------------------- 5. two full matches

/** `plain`: my side plays plain moves with a vow on the table (a weak player who breaks their promise). */
type Plan = { label: 'A' | 'B'; seed: number; plain: boolean; reduce: boolean; firstVisit: boolean; callAt: number; callRight: boolean; reloadAt: number | null; ending: 'score' | 'strangle' };
const PLANS: Plan[] = [
  { label: 'A', seed: Number(process.env.PACT_SEED_A ?? 42), plain: false, reduce: false, firstVisit: true, callAt: 5, callRight: true, reloadAt: 7, ending: 'score' },
  { label: 'B', seed: Number(process.env.PACT_SEED_B ?? 6), plain: true, reduce: true, firstVisit: false, callAt: 5, callRight: false, reloadAt: null, ending: 'strangle' },
];
const turned = new Set<string>();
let botCalls = 0;

const noIdleMotion = async (p: Page, when: string) => {
  const running = await p.evaluate(`document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#pact-window, #futa04-help-button')).length`);
  assert.equal(running, 0, `nothing in PACT animates while settled (${when})`);
};
/** The key's light for my pact as the snapshot shows it (look.ts `keyLight`). */
const lightOf = (pl: Snapshot['plates'][0]) =>
  !pl ? 'off' : pl.status === 'sealed' ? (pl.gold ? 'gold' : 'live') : pl.status === 'punched' || pl.status === 'kept' ? 'kept' : 'lost';
type Callout = { who: string; name: string; verdict: string; shown: number; gone: number | null };
const lead = async (p: Page) => (await p.locator(`${STRIP} .ps-lead`).innerText()).replace(/\s+/g, ' ').trim();
const openStrip = async (p: Page) => { await press(p, KEY); await stripOpen(p, STRIP); };
const closeStrip = async (p: Page) => {
  await press(p, `${STRIP} .ps-close`);
  await winShut(p);
  assert.equal(await p.evaluate('document.activeElement?.id'), 'futa04-help-button', 'the × hands focus back to the key');
};

const callIt = async (p: Page, right: boolean, k: Snapshot) => {
  const run = (await storedRun(p))!;
  const theirs = (run.words.find((w) => w.k === 'pick' && w.seat === 1) as { pact: string }).pact;
  const mine = k.plates[0]!.pact!;
  // pressed as soon as the turn is mine, the way a player does: a drawn card may still be landing,
  // and the table must be callable all the same (WebKit once said YOUR TURN ONLY on the player's own turn)
  await openStrip(p);
  await stripReads(p, STRIP, run.offer, 'the call');
  assert.ok(await p.locator(act(STRIP, 'call')).isDisabled(), 'CALL waits for a name');
  const open = await p.$$eval(`${STRIP} button.ps-card:not([disabled])`, (els) => els.map((e) => (e as HTMLElement).dataset.pact!));
  assert.deepEqual([...open].sort(), [...run.offer].sort(), 'any of the three may be named: we may hold the same one');
  const named = right ? theirs : wrongName(run.offer, theirs, mine);
  await press(p, `${STRIP} .ps-card[data-pact="${named}"]`);
  assert.match(await p.locator(act(STRIP, 'call')).innerText(), /^CALL ±\d+$/, 'CALL shows its stake');
  await p.screenshot({ path: `${out}/${tag}-call-${right ? 'right' : 'wrong'}.png` });
  await press(p, act(STRIP, 'call'));
  await p.waitForSelector('#pact-callout:not([hidden])', { timeout: WAIT });
  await p.waitForFunction(`document.querySelector('#pact-callout .pc-verdict')?.textContent`, undefined, { timeout: WAIT });
  await p.screenshot({ path: `${out}/${tag}-callout-mine-${right ? 'right' : 'wrong'}.png` });
  await p.waitForFunction(`(() => { const k = window.__severgrow.pact(); return !!k && k.calls.some((c) => c.caller === 0) && !k.moving; })()`, undefined, { timeout: WAIT });
  const staged = (await p.evaluate('window.__pactCallouts') as Callout[]).filter((c) => c.who === 'YOU CALL').at(-1);
  assert.ok(staged && staged.gone !== null, 'my call is staged');
  assert.equal(staged.name, pactById(named).name, 'it shows the pact I named');
  assert.match(staged.verdict, right ? /^RIGHT \+\d+$/ : /^WRONG −\d+$/, `its verdict says ${right ? 'RIGHT' : 'WRONG'} and the points`);
  await winShut(p);
  const after = (await snapshot(p))!;
  const call = after.calls.find((c) => c.caller === 0)!;
  assert.equal(call.right, right, `my call is ${right ? 'right' : 'wrong'}`);
  assert.equal(call.points, (right ? 1 : -1) * pactById(named).value, `a ${right ? 'right call pays' : 'wrong call costs'} the pact's own value`);
  if (right) assert.deepEqual([after.plates[1]?.face, after.plates[1]?.status], ['up', 'burned'], 'their pact is BURNED');
  else assert.equal(after.plates[1]?.face, 'sealed', 'a miss leaves their pact secret');
  assert.equal(after.bonus[0], k.bonus[0] + call.points, 'my pact points move by the call');
  await settled(p);
  // the strip remembers it, and one call a match means no second CALL
  await openStrip(p);
  assert.equal(await p.locator(act(STRIP, 'call')).count(), 0, 'one call per match: no second CALL key');
  assert.match(await lead(p), new RegExp(`YOU CALLED ${pactById(named).name} [+−]\\d+$`), 'the strip says what I called');
  if (!right) assert.equal(await p.getAttribute(`${STRIP} .ps-card[data-pact="${named}"]`, 'data-out'), '1', 'and marks the pact that was not theirs');
  await closeStrip(p);
};

const reloadAndResume = async (p: Page) => {
  const before = (await snapshot(p))!;
  const runBefore = (await storedRun(p))!;
  const stBefore = (await state(p))!;
  const lightBefore = await p.getAttribute(KEY, 'data-pact');
  await p.reload();
  await p.waitForFunction('(() => !!window.__severgrow?.ready?.())()', undefined, { timeout: 60_000 });
  await enter(p);
  await p.waitForFunction('(() => { const k = window.__severgrow.pact(); return !!k && k.picked; })()', undefined, { timeout: WAIT });
  await settled(p);
  const after = (await snapshot(p))!;
  assert.equal(after.ask, null, 'a resumed match never asks for the pick again');
  assert.deepEqual([after.plates, after.calls, after.raises, after.bonus], [before.plates, before.calls, before.raises, before.bonus], 'the pacts, calls, raises and points come back');
  assert.deepEqual((await storedRun(p))!.words, runBefore.words, 'every word said at the table comes back');
  assert.equal((await state(p))!.turnNumber, stBefore.turnNumber, 'the same turn');
  await p.waitForFunction(`document.querySelector('${KEY}')?.dataset.pact === '${lightBefore}'`, undefined, { timeout: WAIT })
    .catch(async () => assert.fail(`the key comes back lit as it was (${lightBefore}, got ${await p.getAttribute(KEY, 'data-pact')})`));
};

for (const plan of PLANS.filter((x) => !only || only === 'matches' || x.label === only)) {
  const { ctx, p } = await visit({ w: 390, h: 844, seed: plan.seed, reduce: plan.reduce, firstVisit: plan.firstVisit });
  await enter(p);
  await p.waitForFunction('(() => !!window.__severgrow.pact())()', undefined, { timeout: WAIT });
  const cache = { tracker: null as PactTracker | null };
  let myTurns = 0, lastTurn = -1, called = false, reloaded = false, idleChecked = false, botCallSeen = false, picked = false, helped = false;
  let lastLight = '';
  const t0 = Date.now();
  for (let i = 0; i < 6000; i++) {
    await settled(p);
    const k = (await snapshot(p))!;
    const st = (await state(p))!;
    for (const pl of k.plates) if (pl && pl.status !== 'sealed') turned.add(pl.status);
    if (st.phase === 'GAME_OVER') break;
    // THEIR PACT STAYS SECRET (owner, 2026-12-19) until the end or a right call burns it, and what it
    // paid stays out of their score; only the calls show
    if (k.plates[1] && k.plates[1].status !== 'burned') {
      assert.equal(k.plates[1].face, 'sealed', `${plan.label}: their pact stays secret until the end`);
      assert.equal(k.bonus[1], k.calls.filter((c) => c.caller === 1).reduce((t, c) => t + c.points, 0), `${plan.label}: their score shows only their calls until the reveal`);
    }
    if (k.ask === 'pick') {
      assert.ok(!picked, `${plan.label}: asked for one pick, once`);
      assert.equal(myTurns, 2, `${plan.label}: two turns played before the pick`);
      await stripOpen(p, STRIP);
      const helpUp = await p.locator(`${STRIP} .ps-help`).count();
      assert.equal(helpUp, plan.firstVisit ? 1 : 0, `${plan.label}: the three things to know show before the first pick only`);
      if (helpUp) {
        helped = true;
        await p.screenshot({ path: `${out}/${tag}-help.png` });
        await press(p, act(STRIP, 'gotit'));
        assert.equal(await p.evaluate(`localStorage.getItem('severgrow.pact.help.v2')`), '1', 'and are remembered');
      }
      const offer = (await storedRun(p))!.offer;
      const id = (plan.plain ? offer.find((o) => pactById(o).kind === 'vow') : undefined) ?? offer[0]!;
      await press(p, `${STRIP} .ps-card[data-pact="${id}"]`);
      await press(p, act(STRIP, 'seal'));
      await p.waitForFunction('window.__severgrow.pact()?.ask === null', undefined, { timeout: WAIT });
      picked = true;
      continue;
    }
    if (k.ask === 'answer') {
      await stripOpen(p, STRIP);
      await press(p, act(STRIP, 'stand'));
      await p.waitForFunction('window.__severgrow.pact()?.ask === null', undefined, { timeout: WAIT });
      continue;
    }
    // THE KEY'S LAMP follows my pact while the match runs (the reveal repaints it at the end)
    if (k.picked && lightOf(k.plates[0]) !== lastLight) {
      const want = lightOf(k.plates[0]);
      await p.waitForFunction(`document.querySelector('${KEY}')?.dataset.pact === '${want}'`, undefined, { timeout: 5000 })
        .catch(async () => assert.fail(`${plan.label}: the key's lamp follows my pact (${k.plates[0]?.status}: want ${want}, got ${await p.getAttribute(KEY, 'data-pact')})`));
      // and the strip says what became of it
      if (lastLight && k.plates[0]!.status !== 'sealed') {
        await openStrip(p);
        const word = { punched: 'DONE', kept: 'KEPT', broken: 'BROKEN', failed: 'FAILED', burned: 'BURNED' }[k.plates[0]!.status as 'punched'];
        assert.match(await lead(p), new RegExp(`^YOURS ${word}`), `${plan.label}: the strip says my pact is ${k.plates[0]!.status}`);
        await p.screenshot({ path: `${out}/${tag}-turned-${plan.label}-${k.plates[0]!.status}.png` });
        await closeStrip(p);
      }
      lastLight = want;
    }
    if (!botCallSeen && k.calls.some((c) => c.caller === 1)) {
      botCallSeen = true;
      // read at once (a reload later in the match starts the page's record afresh)
      const staged = (await p.evaluate('window.__pactCallouts') as Callout[]).filter((c) => c.who === 'THEY CALL');
      assert.equal(staged.length, 1, `${plan.label}: the bot's call is staged once`);
      const named = ((await storedRun(p))!.words.find((w) => w.k === 'call' && w.seat === 1) as { named: string }).named;
      assert.equal(staged[0]!.name, pactById(named).name, `${plan.label}: it shows the pact the bot named`);
      assert.match(staged[0]!.verdict, /^(RIGHT|WRONG) · THEM [+−]\d+$/, `${plan.label}: then the verdict`);
      const held = staged[0]!.gone! - staged[0]!.shown;
      assert.ok(held >= 2400, `${plan.label}: held long enough to read (${Math.round(held)} ms)`);
      botCalls++;
      assert.ok(await p.evaluate(`document.getElementById('pact-window').hidden`), `${plan.label}: the strip opened for their call shuts after it`);
    }
    if (st.actor !== 0) { await p.waitForTimeout(40); continue; }
    if (st.turnNumber !== lastTurn && st.turnPlayer === 0) {
      lastTurn = st.turnNumber;
      myTurns++;
      if (!idleChecked && myTurns === 4) { await noIdleMotion(p, 'my fourth turn'); idleChecked = true; }
      if (!called && myTurns >= plan.callAt && k.can.call && k.plates[1]?.face === 'sealed') {
        await callIt(p, plan.callRight, k);
        called = true;
        continue;
      }
      if (called && plan.reloadAt !== null && !reloaded && myTurns >= plan.reloadAt) {
        await reloadAndResume(p);
        reloaded = true;
        cache.tracker = null;
        continue;
      }
    }
    await playMine(p, st, cache, plan.plain);
  }
  assert.ok(picked, `${plan.label}: I picked`);
  assert.ok(called, `${plan.label}: I called`);
  assert.equal(helped, plan.firstVisit, `${plan.label}: the three things to know, on the first visit only`);

  if (plan.reloadAt !== null) assert.ok(reloaded, `${plan.label}: reloaded mid-match`);
  const st = (await state(p))!;
  assert.equal(st.phase, 'GAME_OVER', `${plan.label}: the match ended`);
  const k = (await snapshot(p))!;
  if (process.env.PACT_DEBUG) console.log(plan.label, 'picks', JSON.stringify((await storedRun(p))?.words), 'plates', JSON.stringify(k.plates), 'calls', JSON.stringify(k.calls));
  assert.equal(k.ended, plan.ending, `${plan.label}: ends by ${plan.ending} (seed ${plan.seed}, week ${WEEK})`);
  await p.locator('#gameover').waitFor({ state: 'visible', timeout: 60_000 });
  // Both endings turn the plates over; only a score ending counts them (a Strangle stands as it is).
  const [seen, word] = await p.evaluate('[window.__pactRevealSeen, window.__pactRevealWord]') as [boolean, string];
  assert.ok(seen, `${plan.label}: the plates are revealed`);
  if (plan.ending === 'score') assert.notEqual(word, 'STRANGLE', `${plan.label}: a score ending reveals and counts`);
  else assert.equal(word, 'STRANGLE', `${plan.label}: a Strangle reveals under STRANGLE, without points`);
  const totals = plan.ending === 'score' ? [st.result!.scores[0] + k.bonus[0], st.result!.scores[1] + k.bonus[1]] : [st.result!.scores[0], st.result!.scores[1]];
  await p.waitForFunction(`(() => { const s = document.querySelector('#go-score'); return !!s && s.querySelector('.you')?.textContent?.trim() === '${totals[0]}' && s.querySelector('.bot')?.textContent?.trim() === '${totals[1]}'; })()`, undefined, { timeout: WAIT })
    .catch(async () => assert.fail(`${plan.label}: the finish card shows ${totals.join('–')}, got "${await p.locator('#go-score').innerText()}"`));
  assert.equal((await p.locator('#go-sub').innerText()).trim(), 'PACT', 'the finish card names PACT');
  // The display says the match's result (with the pacts at a score ending), never the board's alone.
  const won = plan.ending === 'score' ? Math.sign(totals[0]! - totals[1]!) : st.result!.winner === null ? 0 : st.result!.winner === 0 ? 1 : -1;
  const WORDS = { 1: /^(YOU )?WIN$/, '-1': /^(LOSS|OPP WINS)$/, 0: /^DRAW( GAME)?$/ } as Record<string, RegExp>;
  await p.waitForFunction(`(window.__pactLedEnd || []).some((w) => ${WORDS[String(won)]}.test(w))`, undefined, { timeout: WAIT })
    .catch(async () => assert.fail(`${plan.label}: the display says the result after the reveal (saw ${JSON.stringify(await p.evaluate('window.__pactLedEnd'))})`));
  const ledEnd = await p.evaluate('window.__pactLedEnd') as string[];
  for (const other of Object.keys(WORDS).filter((k) => k !== String(won))) {
    assert.ok(!ledEnd.some((w) => WORDS[other]!.test(w)), `${plan.label}: the display never contradicts the result (${JSON.stringify(ledEnd)})`);
  }
  const motion = await p.evaluate('window.__pactMotion') as { moves: number; fades: number };
  if (plan.reduce) {
    assert.equal(motion.moves, 0, `${plan.label}: with Reduce motion nothing in PACT moves`);
    assert.ok(motion.fades > 0, `${plan.label}: with Reduce motion PACT fades instead (${JSON.stringify(motion)})`);
  } else assert.ok(motion.moves > 0, `${plan.label}: plates move when motion is on (${JSON.stringify(motion)})`);
  await p.screenshot({ path: `${out}/${tag}-finish-${plan.label}.png` });
  console.log(`${tag} match ${plan.label} (seed ${plan.seed}): ${plan.ending}, call ${plan.callRight ? 'right' : 'wrong'}, ${Math.round((Date.now() - t0) / 1000)} s, plates seen: ${[...turned].join(' ')}`);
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
    await p.waitForFunction(`(() => { const k = window.__severgrow.pact(); const s = window.__severgrow.state(); return !!k && !k.picked && !k.ended && !!s && s.phase !== 'GAME_OVER' && s.turnNumber <= 1; })()`, undefined, { timeout: WAIT });
    assert.equal(await p.getAttribute(KEY, 'data-pact'), 'off', 'a new match: the PACT key waits, unlit');
    console.log(`${tag}: Play again deals another PACT`);
  }
  await ctx.close();
}
if (only.length !== 1 && part('matches')) {
assert.ok(turned.has('punched') || turned.has('kept'), `a plate was punched (seen: ${[...turned].join(' ')})`);
assert.ok(turned.has('broken'), `a plate was broken (seen: ${[...turned].join(' ')})`);
assert.ok(botCalls > 0, 'the bot called in at least one match (owner, 2026-12-18: "the bot never calls")');
}

assert.deepEqual(pageErrors, [], 'no page errors');
await browser.close();
await fixture.close();
console.log(`pact-mode${ios ? '-ios' : ''}: all checks passed`);
