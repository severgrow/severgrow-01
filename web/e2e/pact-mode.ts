/**
 * PACT ON /TEST (docs/PACT.md section 13): the playable mode, checked the way a player meets it, on
 * Chromium (`pact-mode`) and the iPhone engine (`pact-mode-ios`, PACT_WEBKIT=1).
 *
 *  1. The PLAY key: locked before lesson 10 (disabled, says why, a 44px target, no gold dot), open
 *     after it with its gold dot.
 *  2. The pick, at phone sizes upright, a landscape phone and a desktop (WebKit: 320, 390, landscape):
 *     three different plates on 44px targets; GOLD stays off on a vow ("NOT ON VOWS") and opens on a
 *     goal or an end; every readout is three words or fewer; SEAL; then mine shows face up and
 *     theirs sealed, both on 44px targets.
 *  3. Where the plates sit. Upright phones and tablets hang them from the header (owner, 2026-12-18):
 *     mine starts where the menu key's glyph starts, theirs ends where the logo ends, the same size
 *     and height, below the header, clear of every board cell, and their card seat sits below their
 *     plate; the goal panel opens below and stays on screen. Wider screens keep them beside the
 *     cockpit, clear of the piles and the display.
 *  4. Two full matches at 390 (week 2026-W51, fixed seeds; my side is played by the PACT bot chasing
 *     my own pick, `helpers/pact-player.ts`):
 *       A  the "?" card shows once, on the first PACT; I Call It right (their plate BURNED, points
 *          up); a reload mid-match and the PACT key bring the same match back (plates, calls, picks,
 *          turn); it ends on points: the REVEAL plays and the finish card's score is the engine's
 *          plus the pacts'; Play again deals a new PACT with no "?" card.
 *       B  Reduce motion on: I Call It wrong (MISS, points down, their plate stays sealed), a second
 *          call is refused; it ends in a Strangle (the plates turn over under STRANGLE, no points:
 *          the Strangle stands); nothing in PACT moved, it faded.
 *     Across both: a plate is punched and a plate is broken, and a plate that turned shows its
 *     points. Once a match is settled nothing in PACT animates (no idle motion).
 *     THE TABLE and THE BOT'S CALL (owner, 2026-12-18: "the bot never calls ... there is no way to look
 *     up what the pact options are to call"): a plain tap on their sealed plate opens the three pacts
 *     on the table, each with its goal in words, rows on 44px targets; after my call it says the call
 *     is used and marks the pact I named; the bot calls in at least one match, and its call is staged
 *     between the plates (THEY CALL, the pact's name, the verdict) for long enough to read, then stays
 *     marked under its plate ("CALL +7").
 *  5. No page errors anywhere.
 *
 * Build: the futa05-sphere artifact (CHANNEL=futa05 VITE_FIND_OPPONENT=1
 * VITE_DUEL_API_URL=http://127.0.0.1:65530/functions/v1/duel VITE_SUPABASE_URL=http://127.0.0.1:65530
 * VITE_SUPABASE_ANON_KEY=local). Nothing calls a real server.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';
import type { BrowserContext, Page } from 'playwright-core';
import { productFixture } from './helpers/product-fixture.js';
import { playMine, settled, snapshot, state, storedRun } from './helpers/pact-player.js';
import type { Snapshot } from './helpers/pact-player.js';
import { pactPick } from '../../src/bots/pact/index.js';
import { pactById } from '../../src/pact/index.js';
import type { PactTracker } from '../src/pact-mode/run.js';

const ios = process.env.PACT_WEBKIT === '1';
const tag = ios ? 'webkit' : 'chromium';
const out = process.env.SHOTS ?? 'docs/screens/pact-mode';
/** Wall-clock budget for one wait (a loaded machine can take a while to boot and paint). */
const WAIT = Number(process.env.PACT_WAIT_MS ?? 30_000);
const WEEK = '2026-W51';
const PREFIX = 'futa05-test:';
/** Local iteration only: `PACT_ONLY=matches` skips parts 1-3 (CI runs everything). */
const only = process.env.PACT_ONLY ?? '';
mkdirSync(out, { recursive: true });

const fixture = await productFixture({ offlineApiPort: Number(process.env.PACT_OFFLINE_PORT ?? 65530) });
const browser = await (ios ? webkit : chromium).launch(ios ? {} : { executablePath: process.env.PW_CHROMIUM ?? chromium.executablePath(), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pageErrors: string[] = [];

const progress = (lessons: number) => JSON.stringify({ version: 1, unlocked: lessons + 1, completed: Array.from({ length: lessons }, (_, i) => `c1-${String(i + 1).padStart(2, '0')}`), best: {} });
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/**
 * A fresh visit. The init script sets the settings, the lessons done and (unless `firstVisit`) the
 * seen "?" card, and records every PACT animation by kind: one that moves (transform) or one that
 * only fades. It also notes whether the reveal ever showed.
 */
const visit = async (o: { w: number; h: number; lessons?: number; firstVisit?: boolean; reduce?: boolean; seed?: number }) => {
  const ctx: BrowserContext = await browser.newContext({ viewport: { width: o.w, height: o.h }, hasTouch: o.w < 900, isMobile: o.w < 900, deviceScaleFactor: 1 });
  const settings = JSON.stringify({ sound: false, music: false, reduceMotion: !!o.reduce });
  await ctx.addInitScript(`(() => {
    localStorage.setItem(${JSON.stringify(PREFIX + 'severgrow.settings.v1')}, ${JSON.stringify(settings)});
    localStorage.setItem(${JSON.stringify(PREFIX + 'severgrow.campaign.progress.v3')}, ${JSON.stringify(progress(o.lessons ?? 10))});
    ${o.firstVisit ? '' : `localStorage.setItem(${JSON.stringify(PREFIX + 'severgrow.pact.help.v1')}, '1');`}
    // the count survives a reload in the same tab (match A reloads mid-match); the browser's own
    // storage calls, taken before the page prefixes keys per channel
    const getItem = Storage.prototype.getItem, setItem = Storage.prototype.setItem;
    const rec = (window.__pactMotion = JSON.parse(getItem.call(sessionStorage, 'pact-motion') || '{"moves":0,"fades":0}'));
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (k, t) {
      try {
        if (this.closest && this.closest('#pact-rail, #pact-pick, #pact-reveal, #pact-pop')) {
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
        if (c && !c.hidden && (!open || open.gone !== null)) window.__pactCallouts.push({ who: c.querySelector('.pc-who')?.textContent ?? '', name: c.querySelector('.pp-name')?.textContent ?? '', verdict: '', shown: performance.now(), gone: null });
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
const readout = (p: Page) => p.locator('#pact-pick .pk-readout').innerText();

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

// ---------------------------------------------------------------- 2 + 3. the pick and where the plates sit

type Geometry = {
  top: boolean; vw: number; vh: number;
  mine: R; theirs: R; mineKey: R; theirsKey: R; menuGlyph: R | null; menuKey: R | null; brand: R | null;
  seat: R | null; piles: R | null; panel: R | null; hexes: [number, number][][];
};
type R = { l: number; t: number; r: number; b: number; w: number; h: number };
const geometry = (p: Page) => p.evaluate(`(() => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const q = (s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? r(e) : null; };
  const hexes = [...document.querySelectorAll('#board .hex-cell > path.hex')].map((path) => {
    const m = path.getScreenCTM(); const n = 72; const len = path.getTotalLength(); const pts = [];
    for (let i = 0; i < n; i++) { const pt = path.getPointAtLength((len * i) / n); pts.push([m.a * pt.x + m.c * pt.y + m.e, m.b * pt.x + m.d * pt.y + m.f]); }
    return pts;
  });
  return {
    top: document.getElementById('pact-rail').classList.contains('pact-top'), vw: innerWidth, vh: innerHeight,
    mine: q('#pact-mine .pp-body'), theirs: q('#pact-theirs .pp-body'), mineKey: q('#pact-mine'), theirsKey: q('#pact-theirs'),
    menuGlyph: q('#hud-menu .i'), menuKey: q('#hud-menu'), brand: q('#hud-brand'),
    seat: q('#opp-seat'), piles: q('#dock .piles'), panel: q('#smart-panel'), hexes,
  };
})()`) as Promise<Geometry>;

const inside = (pt: [number, number], poly: [number, number][]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!; const [xj, yj] = poly[j]!;
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
/** The gap between a plate and the nearest board cell (negative: they overlap). */
const clearance = (rect: R, hexes: [number, number][][]) => {
  let min = Infinity;
  for (const poly of hexes) {
    const corners: [number, number][] = [[rect.l, rect.t], [rect.r, rect.t], [rect.l, rect.b], [rect.r, rect.b]];
    if (corners.some((c) => inside(c, poly))) return -1;
    for (const [x, y] of poly) {
      const dx = Math.max(rect.l - x, 0, x - rect.r); const dy = Math.max(rect.t - y, 0, y - rect.b);
      min = Math.min(min, Math.hypot(dx, dy));
    }
  }
  return min;
};
const overlaps = (a: R, b: R) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;

/** Every row of the table shows its plate's name whole, its goal in words and a note, on screen. */
/** `root`: the table's home, the sheet (#pact-pop) or, on a computer, the desk window's PACTS pane. */
const tableReadable = async (p: Page, offer: readonly string[], when: string, root = '#pact-pop') => {
  const rows = await p.evaluate(`(() => {
    const ROOT = ${JSON.stringify(root)};
    const pop = document.querySelector(ROOT).getBoundingClientRect();
    const out = { offScreen: pop.top < -0.5 || pop.left < -0.5 || pop.right > innerWidth + 0.5 || pop.bottom > innerHeight + 0.5, covered: false, rows: [] };
    for (const row of document.querySelectorAll(ROOT + ' .pact-row')) {
      const body = row.querySelector('.pp-body');
      const name = body.querySelector('.pp-name').getBoundingClientRect();
      const screws = body.querySelectorAll('.pp-screw');
      const end = screws[screws.length - 1].getBoundingClientRect();
      const goal = row.querySelector('.pc-goal');
      const rr = row.getBoundingClientRect();
      const atCentre = document.elementFromPoint(rr.x + rr.width / 2, rr.y + rr.height / 2);
      out.covered = out.covered || !(atCentre && document.querySelector(ROOT).contains(atCentre));
      out.rows.push({ id: row.dataset.pact, cut: name.width < 8 || getComputedStyle(body.querySelector('.pp-name')).display === 'none' || body.scrollWidth > body.clientWidth + 1 || name.right > end.left + 0.5, goal: goal.textContent.trim(), goalCut: goal.scrollWidth > goal.clientWidth + 1, note: row.querySelector('.pc-kind').textContent.trim() });
    }
    return out;
  })()`) as { offScreen: boolean; covered: boolean; rows: { id: string; cut: boolean; goal: string; goalCut: boolean; note: string }[] };
  assert.ok(!rows.offScreen, `${when}: the table stays on screen`);
  assert.ok(!rows.covered, `${when}: nothing covers the table (the desktop score plate once did)`);
  assert.deepEqual(rows.rows.map((r) => r.id), [...offer], `${when}: the three pacts on the table, in order`);
  for (const r of rows.rows) {
    assert.ok(!r.cut, `${when}: ${r.id}'s name shows whole on its plate`);
    assert.equal(r.goal, pactById(r.id).goal, `${when}: ${r.id}'s goal in words`);
    assert.ok(!r.goalCut, `${when}: ${r.id}'s goal is not cut`);
    assert.ok(r.note.length > 0, `${when}: ${r.id} says what it pays`);
  }
};


const sizes: [number, number][] = ios
  ? [[320, 568], [390, 844], [844, 390]]
  : [[320, 568], [375, 667], [390, 844], [412, 915], [768, 1024], [844, 390], [1440, 900]];
for (const [w, h] of only ? [] : sizes) {
  const { ctx, p } = await visit({ w, h, seed: 41 });
  await openPlay(p);
  await p.click('#menu-pact');
  await p.waitForSelector('#pact-pick.on', { timeout: WAIT });
  const ids = await p.$$eval('.pact-choice', (els) => els.map((e) => (e as HTMLElement).dataset.pact!));
  assert.equal(ids.length, 3, 'three plates on the table');
  assert.equal(new Set(ids).size, 3, 'three different pacts');
  for (let i = 0; i < 3; i++) await at44(p, `.pact-choice >> nth=${i}`, `pick plate ${i + 1}`);
  assert.ok(words(await readout(p)) <= 3, 'the first readout is three words or fewer');
  assert.ok(await p.locator('.pk-seal').isDisabled(), 'SEAL waits for a pick');
  const kinds = ids.map((id) => pactById(id).kind);
  let goldOn = '';
  for (const [i, id] of ids.entries()) {
    await p.click(`.pact-choice[data-pact="${id}"]`);
    assert.equal(await p.locator(`.pact-choice[data-pact="${id}"]`).getAttribute('aria-checked'), 'true', 'the chosen plate is checked');
    const vow = kinds[i] === 'vow';
    assert.equal(await p.locator('.pk-gold input').isDisabled(), vow, `GOLD is ${vow ? 'off on a vow' : 'open'} (${id})`);
    if (vow) assert.equal((await p.locator('.pk-stake').innerText()).trim(), 'NOT ON VOWS');
    assert.ok(words(await readout(p)) <= 3, `readout after ${id}: three words or fewer`);
    if (!vow && !goldOn) goldOn = id;
  }
  assert.ok(goldOn, 'the table has a goal or an end to gild');
  await p.click(`.pact-choice[data-pact="${goldOn}"]`);
  await p.click('.pk-gold');
  assert.equal(await p.locator(`.pact-choice[data-pact="${goldOn}"] .pact-plate`).getAttribute('data-gold'), '1', 'the gold plate shows gold');
  assert.ok(words(await readout(p)) <= 3, 'readout with gold: three words or fewer');
  await p.screenshot({ path: `${out}/${tag}-pick-${w}x${h}.png` });
  await p.click('.pk-seal');
  await p.waitForSelector('#pact-pick', { state: 'detached', timeout: WAIT });
  await p.waitForFunction('(() => { const k = window.__severgrow.pact(); return !!k && k.picked; })()', undefined, { timeout: WAIT });
  const k = (await snapshot(p))!;
  assert.deepEqual([k.plates[0]?.face, k.plates[0]?.pact, k.plates[0]?.gold], ['up', goldOn, true], 'my plate: face up, my pact, gold');
  assert.equal(k.plates[1]?.face, 'sealed', 'their plate: sealed');
  await settled(p);
  await at44(p, '#pact-mine', 'my plate');
  await at44(p, '#pact-theirs', 'their plate');

  const g = await geometry(p);
  const upright = h > w && w <= 900;
  assert.equal(g.top, upright, `${w}x${h}: the plates ${upright ? 'hang from the header' : 'sit beside the cockpit'}`);
  for (const [name, r] of [['mine', g.mine], ['theirs', g.theirs]] as const) {
    assert.ok(r.l >= 0 && r.r <= g.vw && r.t >= 0 && r.b <= g.vh, `${name} plate on screen`);
  }
  if (upright) {
    assert.ok(g.menuGlyph && g.brand && g.menuKey && g.seat, 'header and seat measured');
    assert.ok(Math.abs(g.mine.l - g.menuGlyph.l) <= 2.5, `mine starts under the menu glyph (${g.mine.l.toFixed(1)} vs ${g.menuGlyph.l.toFixed(1)})`);
    assert.ok(Math.abs(g.theirs.r - g.brand.r) <= 2.5, `theirs ends under the logo (${g.theirs.r.toFixed(1)} vs ${g.brand.r.toFixed(1)})`);
    assert.ok(Math.abs(g.mine.t - g.theirs.t) <= 0.5 && Math.abs(g.mine.h - g.theirs.h) <= 0.5 && Math.abs(g.mine.w - g.theirs.w) <= 0.5, 'a matched pair: same size, same height');
    assert.ok(g.mine.t >= Math.max(g.menuGlyph.b, g.brand.b) + 6, `below the header's glyphs (${g.mine.t.toFixed(1)})`);
    assert.ok(g.mineKey.t >= g.menuKey.b - 0.5, 'my plate never covers the menu key');
    for (const [name, r] of [['mine', g.mine], ['theirs', g.theirs]] as const) {
      const gap = clearance(r, g.hexes);
      assert.ok(gap >= 2, `${w}x${h}: ${name} plate clear of every board cell (gap ${gap.toFixed(1)}px)`);
    }
    if (g.seat.l < g.theirsKey.r && g.seat.r > g.theirsKey.l) assert.ok(g.seat.t >= g.theirsKey.b + 4, 'their card seat sits below their plate');
    await p.click('#pact-mine');
    await p.locator('#pact-pop').waitFor({ state: 'visible', timeout: WAIT });
    const pop = await box(p, '#pact-pop');
    assert.ok(pop.y >= g.mineKey.b - 2, 'the goal panel opens below the plates');
    assert.ok(pop.x >= 0 && pop.x + pop.width <= g.vw && pop.y + pop.height <= g.vh, 'the goal panel stays on screen');
    await p.screenshot({ path: `${out}/${tag}-pop-${w}x${h}.png` });
    await p.keyboard.press('Escape');
    await p.locator('#pact-pop').waitFor({ state: 'hidden', timeout: WAIT });
    assert.equal(await p.evaluate('document.activeElement?.id'), 'pact-mine', 'Escape hands focus back to the plate');
  }
  // the table at every size (the short phones hide plate names in the header rail, never in the table)
  const desk = await p.evaluate(`(() => { const d = document.getElementById('desk-window'); return !!d && !d.hidden && d.dataset.fit === '1'; })()`);
  if (desk) {
    // ON A COMPUTER THE TABLE IS ALWAYS ON SHOW (2026-12-18): the desk window above the cockpit opens
    // on its PACTS pane once the pacts are sealed, and their plate brings that pane forward (after
    // another pane was picked) instead of opening the sheet.
    assert.equal(await p.evaluate(`document.documentElement.dataset.deskPane`), 'pact', `${w}x${h}: the desk window opens on the pacts`);
    const other = p.locator('#desk-window .dw-key:not([data-pane="pact"])').first();
    if (await other.count()) { await other.click(); await p.waitForTimeout(200); }
    await p.click('#pact-theirs');
    await p.waitForSelector('#dw-pane-pact:not([hidden]) .pact-table', { timeout: WAIT });
    assert.equal(await p.evaluate(`document.documentElement.dataset.deskPane`), 'pact', `${w}x${h}: their plate brings the pacts pane forward`);
    assert.ok(await p.evaluate(`document.getElementById('pact-pop')?.hidden !== false`), `${w}x${h}: no sheet over the board on a computer`);
    await tableReadable(p, ids, `${w}x${h} desk table`, '#dw-pane-pact');
    await p.screenshot({ path: `${out}/${tag}-table-${w}x${h}.png` });
  } else {
    await p.click('#pact-theirs');
    await p.waitForSelector('#pact-pop:not([hidden]) .pact-table', { timeout: WAIT });
    await tableReadable(p, ids, `${w}x${h} table`);
    await p.screenshot({ path: `${out}/${tag}-table-${w}x${h}.png` });
    await p.keyboard.press('Escape');
    await p.locator('#pact-pop').waitFor({ state: 'hidden', timeout: WAIT });
  }
  if (!upright) {
    for (const [name, r] of [['mine', g.mine], ['theirs', g.theirs]] as const) {
      if (g.piles) assert.ok(!overlaps(r, g.piles), `${w}x${h}: ${name} plate clear of the piles`);
      if (g.panel) assert.ok(!overlaps(r, g.panel), `${w}x${h}: ${name} plate clear of the display`);
    }
  }
  await p.screenshot({ path: `${out}/${tag}-match-${w}x${h}.png` });
  console.log(`${tag} ${w}x${h}: pick, gold rules, seal, plates placed`);
  await ctx.close();
}

// ---------------------------------------------------------------- 4. two full matches

/** `plain`: my side plays plain moves with the first pact on the table (a weak player). */
type Plan = { label: string; seed: number; plain: boolean; reduce: boolean; firstVisit: boolean; callAt: number; callRight: boolean; reloadAt: number | null; ending: 'score' | 'strangle' };
// Seeds chosen so that, across both, a plate is punched (A, 21) and broken (B, 2) and the bot calls
// (B). The pact-0.8 pool and the bots' new pick and call (2026-12-18: the bot calls only on a strong
// read, from its own turn 5) changed match A: seed 13 now ends in a Strangle with no punch.
const PLANS: Plan[] = [
  { label: 'A', seed: Number(process.env.PACT_SEED_A ?? 21), plain: false, reduce: false, firstVisit: true, callAt: 3, callRight: true, reloadAt: 5, ending: 'score' },
  { label: 'B', seed: Number(process.env.PACT_SEED_B ?? 2), plain: true, reduce: true, firstVisit: false, callAt: 2, callRight: false, reloadAt: null, ending: 'strangle' },
];
const turned = new Set<string>();
let botCalls = 0;

const noIdleMotion = async (p: Page, when: string) => {
  const running = await p.evaluate(`document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#pact-rail, #pact-pop')).length`);
  assert.equal(running, 0, `nothing in PACT animates while settled (${when})`);
};

/**
 * A HOLD COUNTS EVEN WHEN THE PAGE IS TOO BUSY TO TIME IT (2026-12-18). CI's WebKit once handled the
 * lift before the hold's own timer, so a 650 ms press read as a tap (the "SEALED · GOLD" note instead
 * of the fan). A busy phone does the same. Here the page is kept busy past the hold while the finger
 * is down, so the lift arrives first: the press's own length (from the input's timestamps) decides.
 */
const holdThroughBusyPage = async (p: Page) => {
  const got = await p.evaluate(`(() => {
    const el = document.getElementById('pact-theirs');
    const r = el.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', at));
    const until = performance.now() + 520;
    while (performance.now() < until) { /* busy: the hold's timer cannot run before the lift */ }
    el.dispatchEvent(new PointerEvent('pointerup', { ...at, buttons: 0 }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: at.clientX, clientY: at.clientY }));
    const pop = document.getElementById('pact-pop');
    return { for: pop.dataset.for || null, hidden: pop.hidden };
  })()`) as { for: string | null; hidden: boolean };
  assert.deepEqual(got, { for: 'call', hidden: false }, 'a press as long as the hold opens Call It, even when the page was too busy to time it');
  await p.click('.pact-call-x');
  await p.waitForFunction(`document.getElementById('pact-pop').hidden`, undefined, { timeout: WAIT });
};

type Callout = { who: string; name: string; verdict: string; shown: number; gone: number | null };

/** A plain TAP on their sealed plate on my turn opens the table, ready to call; × closes it. */
const tapForTable = async (p: Page) => {
  const run = (await storedRun(p))!;
  await p.locator('#pact-theirs').tap();
  await p.waitForSelector('#pact-pop[data-for="call"]:not([hidden]) .pact-table', { timeout: WAIT });
  await tableReadable(p, run.offer, 'tap');
  assert.equal((await p.locator('#pact-pop .pt-head').innerText()).split('\n')[0]!.trim(), 'ON THE TABLE', 'the table names itself');
  await p.screenshot({ path: `${out}/${tag}-table-tap.png` });
  await at44(p, '.pact-call-x', 'the close key');
  await p.click('.pact-call-x');
  await p.waitForFunction(`document.getElementById('pact-pop').hidden`, undefined, { timeout: WAIT });
};

const callIt = async (p: Page, right: boolean, k: Snapshot) => {
  const run = (await storedRun(p))!;
  const theirs = run.picks[1]!.pact;
  // held as soon as the turn is mine, the way a player does: a drawn card may still be landing, and
  // the fan must open all the same (WebKit caught it saying YOUR TURN ONLY on the player's own turn)
  const b = await box(p, '#pact-theirs');
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.mouse.down();
  await p.waitForTimeout(650);
  await p.mouse.up();
  const fanOpen = await p.waitForSelector('#pact-pop[data-for="call"]:not([hidden]) .pact-table', { timeout: WAIT }).then(() => true, () => false);
  if (!fanOpen) {
    const why = await p.evaluate(`JSON.stringify({ led: document.querySelector('#display, .display-readout, [data-led]')?.textContent?.trim()?.slice(0, 40) ?? null, busy: window.__severgrow.busy(), pact: window.__severgrow.pact(), pop: document.getElementById('pact-pop')?.outerHTML?.slice(0, 200) ?? null })`);
    assert.fail(`press and hold on their plate opens the table, ready to call (${why})`);
  }
  await tableReadable(p, run.offer, 'Call It');
  const fan = await p.$$eval('.pact-table .pact-row', (els) => els.map((e) => (e as HTMLElement).dataset.pact!));
  assert.deepEqual([...fan].sort(), [...run.offer].sort(), 'the table holds the three pacts on the table');
  for (let i = 0; i < 3; i++) await at44(p, `.pact-table .pact-row >> nth=${i}`, `table row ${i + 1}`);
  assert.ok(await p.locator('.pact-call-go').isDisabled(), 'CALL waits for a name');
  const open = await p.$$eval('.pact-table button.pact-row:not([disabled])', (els) => els.map((e) => (e as HTMLElement).dataset.pact!));
  assert.ok(open.includes(theirs), 'their own pact is never ruled out');
  const named = right ? theirs : open.find((f) => f !== theirs) ?? assert.fail('a wrong pact to name');
  await p.click(`.pact-table .pact-row[data-pact="${named}"]`);
  assert.match(await p.locator('.pact-call-go').innerText(), /^CALL ±\d+$/, 'CALL shows its stake');
  await p.screenshot({ path: `${out}/${tag}-call-${right ? 'right' : 'wrong'}.png` });
  await p.click('.pact-call-go');
  await p.waitForSelector('#pact-callout:not([hidden])', { timeout: WAIT });
  await p.screenshot({ path: `${out}/${tag}-callout-mine-${right ? 'right' : 'wrong'}.png` });
  await p.waitForFunction(`(() => { const k = window.__severgrow.pact(); return !!k && k.calls.some((c) => c.caller === 0) && !k.moving; })()`, undefined, { timeout: WAIT });
  const staged = (await p.evaluate('window.__pactCallouts') as Callout[]).filter((c) => c.who === 'YOU CALL').at(-1);
  assert.ok(staged && staged.gone !== null, 'my call is staged between the plates');
  assert.equal(staged.name, pactById(named).name, 'it shows the pact I named');
  assert.match(staged.verdict, right ? /^RIGHT \+\d+$/ : /^WRONG −\d+$/, `its verdict says ${right ? 'RIGHT' : 'WRONG'} and the points`);
  assert.match((await p.locator('#pact-mine .pp-call').innerText()).trim(), right ? /^CALL \+\d+$/ : /^CALL −\d+$/, 'my used call stays marked under my plate');
  const after = (await snapshot(p))!;
  const mine = after.calls.find((c) => c.caller === 0)!;
  assert.equal(mine.right, right, `my call is ${right ? 'right' : 'wrong'}`);
  assert.ok(right ? mine.points > 0 : mine.points < 0, `a ${right ? 'right call pays' : 'wrong call costs'} (${mine.points})`);
  if (right) assert.deepEqual([after.plates[1]?.face, after.plates[1]?.status], ['up', 'burned'], 'their plate is BURNED');
  else assert.equal(after.plates[1]?.face, 'sealed', 'a MISS leaves their plate sealed');
  assert.equal(after.bonus[0], k.bonus[0] + mine.points, 'my pact points move by the call');
  await settled(p);
  if (!right) {
    // a second call is refused: a hold opens the table to look at, with no CALL key
    const b2 = await box(p, '#pact-theirs');
    await p.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2);
    await p.mouse.down();
    await p.waitForTimeout(650);
    await p.mouse.up();
    await p.waitForSelector('#pact-pop[data-for="table"]:not([hidden])', { timeout: WAIT });
    assert.equal(await p.locator('#pact-pop .pact-call-go').count(), 0, 'one call per match: no second CALL key');
    assert.equal((await p.locator('#pact-pop .pt-note').innerText()).trim(), 'YOUR CALL IS USED', 'the table says the call is used');
    assert.equal((await p.locator(`#pact-pop .pact-row[data-pact="${named}"] .pc-kind`).innerText()).trim(), 'YOU CALLED', 'and marks the pact I named');
    await p.screenshot({ path: `${out}/${tag}-table-after-call.png` });
    await p.click('.pact-call-x');
    await p.waitForFunction(`document.getElementById('pact-pop').hidden`, undefined, { timeout: WAIT });
    assert.equal((await snapshot(p))!.calls.filter((c) => c.caller === 0).length, 1, 'still one call of mine');
  }
};

const reloadAndResume = async (p: Page) => {
  const before = (await snapshot(p))!;
  const runBefore = (await storedRun(p))!;
  const stBefore = (await state(p))!;
  await p.reload();
  await p.waitForFunction('(() => !!window.__severgrow?.ready?.())()', undefined, { timeout: 60_000 });
  await openPlay(p);
  await p.click('#menu-pact');
  await p.waitForFunction('(() => { const k = window.__severgrow.pact(); return !!k && k.picked; })()', undefined, { timeout: WAIT });
  await settled(p);
  assert.equal(await p.locator('#pact-pick').count(), 0, 'a resumed match never asks for the pick again');
  const after = (await snapshot(p))!;
  const runAfter = (await storedRun(p))!;
  const stAfter = (await state(p))!;
  assert.deepEqual(after.plates, before.plates, 'the plates come back as they were');
  assert.deepEqual(after.calls, before.calls, 'the calls come back');
  assert.deepEqual(after.bonus, before.bonus, 'the pact points come back');
  assert.deepEqual(runAfter.picks, runBefore.picks, 'both secret picks come back unchanged');
  assert.equal(stAfter.turnNumber, stBefore.turnNumber, 'the same turn');
};

for (const plan of PLANS) {
  const { ctx, p } = await visit({ w: 390, h: 844, seed: plan.seed, reduce: plan.reduce, firstVisit: plan.firstVisit });
  await openPlay(p);
  await p.click('#menu-pact');
  if (plan.firstVisit) {
    await p.locator('.pact-help').waitFor({ state: 'visible', timeout: WAIT });
    assert.equal(await p.locator('.pact-help').getAttribute('role'), 'dialog');
    assert.ok(await p.evaluate(`document.activeElement?.classList.contains('pact-help-ok')`), 'the "?" card takes focus');
    await p.screenshot({ path: `${out}/${tag}-help.png` });
    await p.click('.pact-help-ok');
    assert.equal(await p.evaluate(`localStorage.getItem('severgrow.pact.help.v1')`), '1', 'the "?" card is remembered');
  }
  await p.waitForSelector('#pact-pick.on', { timeout: WAIT });
  assert.equal(await p.locator('.pact-help').count(), 0, 'no "?" card over the pick');
  const offer = await p.$$eval('.pact-choice', (els) => els.map((e) => (e as HTMLElement).dataset.pact!));
  const choice = plan.plain ? { pact: offer[0]!, gold: false } : pactPick(9, offer, plan.seed);
  await p.click(`.pact-choice[data-pact="${choice.pact}"]`);
  if (choice.gold && await p.locator('.pk-gold input').isEnabled()) await p.click('.pk-gold');
  await p.click('.pk-seal');
  await p.waitForSelector('#pact-pick', { state: 'detached', timeout: WAIT });

  const cache = { tracker: null as PactTracker | null };
  let myTurns = 0;
  let lastTurn = -1;
  let called = false;
  let reloaded = false;
  let idleChecked = false;
  let busyHoldChecked = false;
  let tapChecked = false;
  let botCallSeen = false;
  const t0 = Date.now();
  for (let i = 0; i < 6000; i++) {
    await settled(p);
    const k = (await snapshot(p))!;
    const st = (await state(p))!;
    for (const [seat, pl] of k.plates.entries()) {
      if (!pl || pl.status === 'sealed') continue;
      turned.add(pl.status);
      const pts = (await p.locator(seat === 0 ? '#pact-mine .pp-pts' : '#pact-theirs .pp-pts').innerText().catch(() => '')).trim();
      if (st.phase !== 'GAME_OVER' && pl.status !== 'burned') assert.match(pts, /^[+−-]?\d+$/, `a turned plate shows its points (${pl.status}: "${pts}")`);
    }
    if (!botCallSeen && k.calls.some((c) => c.caller === 1) && st.phase !== 'GAME_OVER') {
      botCallSeen = true;
      const theirs = k.calls.find((c) => c.caller === 1)!;
      // read at once (a reload later in the match starts the page's record afresh)
      const staged = (await p.evaluate('window.__pactCallouts') as Callout[]).filter((c) => c.who === 'THEY CALL');
      assert.equal(staged.length, 1, `${plan.label}: the bot's call is staged once`);
      const named = (await storedRun(p))!.calls.find((c) => c.caller === 1)!.named;
      assert.equal(staged[0]!.name, pactById(named).name, `${plan.label}: it shows the pact the bot named`);
      assert.match(staged[0]!.verdict, /^(RIGHT|WRONG) · THEM [+−]\d+$/, `${plan.label}: then the verdict`);
      const held = staged[0]!.gone! - staged[0]!.shown;
      assert.ok(held >= 2400, `${plan.label}: held long enough to read (${Math.round(held)} ms)`);
      botCalls++;
      assert.match((await p.locator('#pact-theirs .pp-call').innerText()).trim(), theirs.points > 0 ? /^CALL \+\d+$/ : /^CALL −\d+$/, 'their used call stays marked under their plate');
      await p.locator('#pact-mine').click();
      await p.waitForSelector('#pact-pop[data-for="mine"]:not([hidden]) .pp-called', { timeout: WAIT });
      assert.match((await p.locator('#pact-pop .pp-called').innerText()).replace(/\s+/g, ' ').trim(), /^THEY CALLED [A-Z ]+ (RIGHT|WRONG) [+−]\d+$/, 'my plate says what they called');
      await p.keyboard.press('Escape');
      await p.screenshot({ path: `${out}/${tag}-after-their-call-${plan.label}.png` });
    }
    if (st.phase === 'GAME_OVER') break;
    if (st.actor !== 0) { await p.waitForTimeout(40); continue; }
    if (st.turnNumber !== lastTurn) {
      lastTurn = st.turnNumber;
      myTurns++;
      if (!idleChecked && myTurns === 2) { await noIdleMotion(p, 'my second turn'); idleChecked = true; }
      if (!busyHoldChecked && myTurns === plan.callAt - 1 && k.plates[1]?.face === 'sealed') { await holdThroughBusyPage(p); busyHoldChecked = true; }
      if (!tapChecked && myTurns === plan.callAt - 1 && k.plates[1]?.face === 'sealed') { await tapForTable(p); tapChecked = true; }
      if (!called && myTurns >= plan.callAt && k.plates[1]?.face === 'sealed') {
        await callIt(p, plan.callRight, k);
        called = true;
        if (process.env.PACT_DEBUG) console.log('motion after call', await p.evaluate('JSON.stringify([window.__pactMotion, sessionStorage.getItem("pact-motion")])'));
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
  assert.ok(called, `${plan.label}: I called`);
  assert.ok(busyHoldChecked, `${plan.label}: a hold through a busy page was tried`);
  assert.ok(tapChecked, `${plan.label}: a tap opened the table`);

  if (plan.reloadAt !== null) assert.ok(reloaded, `${plan.label}: reloaded mid-match`);
  const st = (await state(p))!;
  assert.equal(st.phase, 'GAME_OVER', `${plan.label}: the match ended`);
  const k = (await snapshot(p))!;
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
  if (plan.label === 'A') {
    await p.click('#go-rematch');
    await p.waitForSelector('#pact-pick.on', { timeout: WAIT });
    assert.equal(await p.locator('.pact-help').count(), 0, 'Play again: the "?" card does not come back');
    console.log(`${tag}: Play again deals another PACT`);
  }
  await ctx.close();
}
assert.ok(turned.has('punched') || turned.has('kept'), `a plate was punched (seen: ${[...turned].join(' ')})`);
assert.ok(turned.has('broken'), `a plate was broken (seen: ${[...turned].join(' ')})`);
assert.ok(botCalls > 0, 'the bot called in at least one match (owner, 2026-12-18: "the bot never calls")');

assert.deepEqual(pageErrors, [], 'no page errors');
await browser.close();
await fixture.close();
console.log(`pact-mode${ios ? '-ios' : ''}: all checks passed`);
