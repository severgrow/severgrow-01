// TAP BUDGET (performance pass, 2026-12-05). How much work each everyday tap costs the page, counted
// rather than timed, so the numbers do not change with the machine: whole-page redraws (render()),
// changes to the page (DOM mutations), and layout / style passes. Times are printed too (4x slower
// CPU, the speed recorder's own measure), for the record, but only counts are gated.
//
// The ceilings are what the game costs today; a change that does more work per tap fails here. The
// performance pass lowers them as it removes work (docs/PERFORMANCE-RELIABILITY-2026-11.md).
// Needs a futa05 build (CI's futa05-sphere):
//   node --import tsx web/e2e/tap-budget.ts          (TAP_BUDGET_REPORT=1 prints without gating)
// It also counts the style passes of two WAITING screens (2026-12-13): a board that only waits for
// the player must not be redrawn by the page at all. Those two are read on several games, each a
// fresh page: whether a loop is handed to the graphics layer can depend on what else was moving
// when it began, so one lucky deal proves nothing.
// And a third (2026-12-14): the first lesson while the player only reads. Its highlight used to
// measure its target on every frame for as long as the lesson stood (about 106 passes in 2 s).
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import type { CDPSession, Page } from 'playwright-core';
import { servePreview, closePreview } from './helpers/preview-port.js';

const REPORT_ONLY = process.env.TAP_BUDGET_REPORT === '1';
const SEED = 219682080;

/**
 * Today's cost per tap. `renders` = whole-page redraws; `mutations` = DOM changes. Lower them when
 * work is removed; never raise one to make a change pass without saying why in the commit.
 */
const BUDGET: Record<string, { renders: number; mutations: number }> = {
  // Measured 2026-12-05 (page changes vary by a few per cent with timers). Before the pass: draw 4
  // redraws / 434 changes, grow 7 / 791-809, throw and their turn 23 / 2397-2471. Then a Grow that
  // plays at once no longer draws the in-between picked tile first, and a settle step no longer
  // redraws when another redraw follows at once (logic/redraw-follows.ts).
  'menu: open Settings': { renders: 0, mutations: 65 }, // 54
  'menu: close Settings': { renders: 0, mutations: 30 }, // 24
  // 2026-12-20: my own Draw leaves its redraw to the flight's first step (logic/redraw-follows.ts,
  // `firstStepRedraws`) and the page is measured once, at the end of a redraw: 3 redraws / 361-362
  // changes became 2 / 284.
  'game: draw a card': { renders: 2, mutations: 330 }, // 284
  'game: pick a card': { renders: 1, mutations: 250 }, // 199-218
  'game: grow on a tile': { renders: 5, mutations: 720 }, // 617-623
  'game: throw a card (and their turn)': { renders: 18, mutations: 2450 }, // 2113-2118
  // The in-game menu (2026-12-05): opening it redrew the whole match only to quiet the board's idle
  // life; now only that life is redrawn. Closing still redraws (changes made under the sheet).
  'game: open the menu': { renders: 0, mutations: 85 }, // 76, the same on every run
  'game: close the menu': { renders: 1, mutations: 125 }, // 104
};

/**
 * WAITING COSTS NOTHING (2026-12-13). Style passes in two seconds while the game only waits for the
 * player. An endless loop the browser cannot run on its graphics layer makes the page restyle every
 * animated element on every frame: about 120 passes in two seconds, however fast the machine. Before
 * the pass: 90-120 (the territory heartbeat and travelling light, and a card pulse that began while
 * its card was still sliding). After: 0-21 (a few passes when a one-shot starts or ends).
 */
const WAIT_BUDGET: Record<string, number> = {
  'waiting: my turn, territory joined': 50, // 0-21
  'waiting: after the deal': 50, // 9-20
};
/** How many games the two waiting screens are read on. The taps are counted on the first only. */
const DEALS = 3;
/**
 * THE FIRST LESSON WAITS TOO (2026-12-14). A lesson is where a new player sits longest without
 * touching anything: they are reading. Its highlight followed its target by measuring it on every
 * frame, which also made every animation on the screen cost a style pass per frame: 266 passes in
 * five seconds and 820-952 ms of page work per second at 4x slower CPU. It now rests once its
 * target has stood still (web/src/player/focus-rest.ts): 0-23 passes in five seconds, 3-85 ms/s.
 */
const LESSON_WAIT = 'waiting: the first lesson, reading';
const LESSON_BUDGET = 50; // 0-10
/**
 * THE LESSON'S HAND-OVER TO THE IDLE SLEEP (2026-12-14). Twenty seconds after the last touch the
 * idle sleep lets each endless decorative loop finish its beat, one after the other. Every one of
 * those ends, and the star background stopping, woke the resting highlight for a third of a second:
 * 126 frames asked for and 176 style passes, once, on a lesson nobody was touching. The highlight
 * now sleeps through it (focus-rest.ts `wakesFocus`); what is left is the idle sleep's own work,
 * a pass or two for each loop it ends. Read over the twelve seconds around the twenty-second mark.
 */
const LESSON_HANDOVER = 'waiting: the first lesson, falling asleep';
const HANDOVER_FRAMES = 6; // seen: 0
const HANDOVER_STYLES = 110; // seen: 50-55 (was 176)

/**
 * A FRAME ON MY TURN (2026-12-20). How many elements the page restyles for ONE frame while the hand
 * breathes and nothing else moves: what every frame of a card pick, a drag, a hover or a Bloom being
 * painted pays before its own work. The breath runs on the graphics layer, but any frame the page
 * does draw restyles each animated element, and it used to restyle everything inside each card too,
 * because three layers of a card took its corner with `border-radius: inherit` (76 elements a
 * frame, 6-12 ms of style work at 4x slower CPU; now 41 and 2.3-2.9 ms: web/tests/card-corner.test.ts).
 * A count, so it reads the same on any machine. Thirty frames are asked for and the middle one is taken.
 */
const FRAME_NAME = 'a frame on my turn (hand breathing)';
const FRAME_BUDGET = 50; // seen: 39-41 (was 76)
const frames: number[] = [];

const served = await servePreview(0, { logLevel: 'silent' });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });

type Row = { name: string; renders: number; tiles: number; mutations: number; layouts: number; styles: number; tapMs: number | null };
const rows: Row[] = [];

const COUNTER = `(() => {
  window.__name = (f) => f;
  window.__tb = { muts: 0, taps: [], frames: 0 };
  const frame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => { window.__tb.frames += 1; return frame(cb); };
  new MutationObserver((rs) => { window.__tb.muts += rs.length; }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__tb.taps.push({ at: e.startTime, ms: e.duration }); })
      .observe({ type: 'event', durationThreshold: 16, buffered: true });
  } catch {}
})()`;

const metric = async (cdp: CDPSession): Promise<Record<string, number>> => {
  const { metrics } = (await cdp.send('Performance.getMetrics')) as { metrics: { name: string; value: number }[] };
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
};

const tapAt = async (page: Page, selector: string): Promise<boolean> => {
  const el = page.locator(selector).first();
  if (!(await el.isVisible().catch(() => false))) return false;
  const box = await el.boundingBox();
  if (!box) return false;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  return true;
};

const idle = (page: Page) =>
  page.waitForFunction(() => { const h = (window as any).__severgrow; return !!h && !h.busy(); }, undefined, { timeout: 30_000 }).catch(() => undefined);

/** `counted` false: the same tap and the same waits, to reach the same place, with nothing recorded. */
let counted = true;
const measure = async (page: Page, cdp: CDPSession, name: string, act: () => Promise<boolean>, settleMs = 900, until?: () => Promise<unknown>): Promise<boolean> => {
  await page.evaluate(() => { const h = (window as any).__severgrow; h.clearRenderCosts(); (window as any).__tb.muts = 0; });
  const before = await metric(cdp);
  const from = await page.evaluate(() => performance.now());
  if (!(await act())) {
    console.log(`SKIP  ${name} (nothing to tap)`);
    return false;
  }
  await page.waitForTimeout(150);
  if (until) await until();
  await idle(page);
  await page.waitForTimeout(settleMs);
  if (!counted) return true;
  const after = await metric(cdp);
  const r = await page.evaluate(() => {
    const h = (window as any).__severgrow;
    const costs = h.renderCosts() as { kind: string }[];
    return { renders: costs.filter((c) => c.kind === 'full').length, tiles: costs.filter((c) => c.kind === 'tile').length, muts: (window as any).__tb.muts as number,
      taps: (window as any).__tb.taps as { at: number; ms: number }[] };
  });
  const mine = r.taps.filter((t) => t.at >= from).map((t) => t.ms);
  const tapMs = mine.length ? Math.max(...mine) : null;
  const row: Row = { name, renders: r.renders, tiles: r.tiles, mutations: r.muts, layouts: after.LayoutCount! - before.LayoutCount!, styles: after.RecalcStyleCount! - before.RecalcStyleCount!, tapMs };
  rows.push(row);
  console.log(`MEASURE ${name}: renders ${row.renders} (+${row.tiles} tile) · mutations ${row.mutations} · layouts ${row.layouts} · style passes ${row.styles}`);
  return true;
};

const waits: { name: string; styles: number; layouts: number }[] = [];
let handover: { frames: number; styles: number; loopsBefore: number; loopsAfter: number } | null = null;
const waiting = async (page: Page, cdp: CDPSession, name: string): Promise<void> => {
  const before = await metric(cdp);
  await page.waitForTimeout(2000);
  const after = await metric(cdp);
  const row = { name, styles: after.RecalcStyleCount! - before.RecalcStyleCount!, layouts: after.LayoutCount! - before.LayoutCount! };
  waits.push(row);
  // Nothing animates where nothing is shown (2026-12-13: a hidden ring kept pulsing, and cost the
  // page a redraw on every frame).
  const unseen = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => {
    const effect = a.effect as KeyframeEffect | null;
    const target = effect?.target;
    if (!target || effect.pseudoElement) return null;
    for (let node: Element | null = target; node; node = node.parentElement) {
      if (getComputedStyle(node).display === 'none') return `${(a as CSSAnimation).animationName ?? a.id} on ${target.tagName}.${target.getAttribute('class') ?? ''}`;
    }
    return null;
  }).filter(Boolean));
  assert.deepEqual(unseen, [], `${name}: animations running on elements that are not shown`);
  console.log(`MEASURE ${name}: style passes ${row.styles} · layouts ${row.layouts} in 2 s`);
};

/** One look at the breathing hand: how many elements each style pass touches, and how many passes a second. */
const breathWindow = async (page: Page): Promise<{ counts: number[]; perSecond: number }> => {
  await browser.startTracing(page, { categories: ['devtools.timeline'] });
  // Two seconds, not thirty frames (2026-12-27): the hand breathes on the shared beat now (ui/decor-beat.ts), 20 steps a
  // second, so thirty frames no longer hold the 20 samples a fair median needs.
  const seconds = await page.evaluate(() => new Promise<number>((done) => { const t = performance.now(); const tick = () => { const s = (performance.now() - t) / 1000; if (s >= 2) done(s); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); }));
  const trace = JSON.parse((await browser.stopTracing()).toString()) as { traceEvents?: { name: string; ph: string; args?: { elementCount?: number } }[] };
  const counts = (trace.traceEvents ?? []).filter((e) => e.name === 'UpdateLayoutTree' && e.ph === 'X').map((e) => e.args?.elementCount ?? 0).sort((a, b) => a - b);
  return { counts, perSecond: counts.length / seconds };
};

const frameElements = async (page: Page): Promise<number> => {
  assert(await page.evaluate(() => document.getElementById('hand')!.classList.contains('breathing')), `${FRAME_NAME}: the hand is not breathing, so there is nothing to measure`);
  // THE HAND STAYS ON THE BEAT (57 passes a second before it, about 20 on it): one smooth loop let back in asks for every
  // frame, for good. Loops that begin glide for 0.4 s until they are brought in, so a window that held a start is looked at
  // again, twice at most.
  let seen = await breathWindow(page);
  for (let again = 0; again < 2 && seen.perSecond > 30; again++) seen = await breathWindow(page);
  const { counts, perSecond } = seen;
  assert(counts.length >= 20, `${FRAME_NAME}: only ${counts.length} style passes were seen in 2 s`);
  assert(perSecond <= 30, `${FRAME_NAME}: ${perSecond.toFixed(0)} style passes a second: a loop has left the shared beat (20 a second)`);
  const middle = counts[Math.floor(counts.length / 2)]!;
  console.log(`MEASURE ${FRAME_NAME}: ${middle} elements restyled per pass (${counts.length} passes, ${perSecond.toFixed(0)} a second, ${counts[0]}-${counts.at(-1)})`);
  return middle;
};

const open = async (url: string) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await context.addInitScript(COUNTER);
  const page = await context.newPage();
  await page.route('**/v1/**', (route) => route.fulfill({ status: 404, json: { ok: false, code: 'NOT_FOUND' } }));
  await page.goto(url);
  await page.waitForFunction(() => !!(window as any).__severgrow?.ready?.(), undefined, { timeout: 60_000 });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  return { context, page, cdp };
};

// ---- the menu
{
  const { context, page, cdp } = await open(served.url);
  await page.waitForTimeout(2500);
  await measure(page, cdp, 'menu: open Settings', () => tapAt(page, '#menu-settings'));
  await measure(page, cdp, 'menu: close Settings', async () => { await page.keyboard.press('Escape'); return true; });
  await context.close();
}

// ---- a Practice game, the human's first turn (the same seed every time: the same deal)
for (let deal = 0; deal < DEALS; deal++) {
  counted = deal === 0;
  const { context, page, cdp } = await open(`${served.url}?seed=${SEED}`);
  await page.waitForFunction(() => { const h = (window as any).__severgrow; return !!h?.state?.(); }, undefined, { timeout: 30_000 });
  await page.waitForFunction(() => { const r = document.getElementById('starter-lottery'); return !r || r.hidden || !r.getClientRects().length; }, undefined, { timeout: 30_000 }).catch(() => undefined);
  // (The lamp says whose turn it is only once the opening ritual has gone; a tap before that lands on the ritual.)
  await page.waitForFunction(() => { const h = (window as any).__severgrow; const s = h.state(); return s.actor === 0 && s.phase !== 'GAME_OVER' && !h.busy() && document.body.dataset.turn === 'you'; }, undefined, { timeout: 60_000 });
  // THE TURN SIGN HAS GONE (2026-12-30). It fades out about 1.4 s after the turn opens and writes to the
  // page on each of its frames. A tap at 1.2 s counted its last frames as the menu's own: 76 page
  // changes by itself, 82 with one frame of the sign, 87 (over the budget) with two on a slow machine.
  await page.waitForFunction(() => document.getElementById('turn-pill')!.hidden, undefined, { timeout: 30_000 });
  await page.waitForTimeout(1200);
  const phase = () => page.evaluate(() => (window as any).__severgrow.state().phase as string);
  console.log(`game ${deal + 1} of ${DEALS}, first human phase:`, await phase());
  await measure(page, cdp, 'game: open the menu', () => tapAt(page, '#hud-menu'));
  await measure(page, cdp, 'game: close the menu', async () => { await page.keyboard.press('Escape'); return true; });
  if ((await phase()) === 'DRAW') await measure(page, cdp, 'game: draw a card', () => tapAt(page, '#deck'), 1200);
  if ((await phase()) === 'ACT') {
    await measure(page, cdp, 'game: pick a card', () => tapAt(page, '#hand [data-card]'), 400);
    await measure(page, cdp, 'game: grow on a tile', () => tapAt(page, '.target'), 1200);
  }
  await page.waitForFunction(() => { const h = (window as any).__severgrow; const s = h.state(); return s.actor === 0 && !h.busy(); }, undefined, { timeout: 30_000 }).catch(() => undefined);
  if ((await phase()) === 'DISCARD') {
    await tapAt(page, '#hand [data-card]');
    await page.waitForTimeout(400);
    // Until the turn is the human's again: the opponent's whole reply, however long it thinks.
    await measure(page, cdp, 'game: throw a card (and their turn)', () => tapAt(page, '#discard'), 1200, () =>
      page.waitForFunction(() => { const h = (window as any).__severgrow; const s = h.state(); return s.actor === 0 && s.turnPlayer === 0 && s.phase === 'DRAW' && !h.busy(); }, undefined, { timeout: 60_000 }));
  }
  console.log('phase after:', await phase());
  // ---- waiting: the second turn, with territory joined on both sides, then the hand after the deal
  if ((await phase()) === 'DRAW') {
    // Read from the game: the flat board drew a branch between joined tiles, the board with depth draws none.
    const joined = await page.evaluate(() => { const c = (window as any).__severgrow.state().board as Record<string, { owner?: number } | undefined>; const held = [0, 0]; for (const k in c) { const o = c[k]?.owner; if (o === 0 || o === 1) held[o]!++; } return held; });
    assert(joined.every((n) => n >= 2), `the second turn of this game should have joined territory on both sides (tiles held: ${joined.join(' and ')})`);
    await page.waitForTimeout(1500);
    await waiting(page, cdp, 'waiting: my turn, territory joined');
    await tapAt(page, '#deck');
    await page.waitForFunction(() => { const h = (window as any).__severgrow; const s = h.state(); return s.actor === 0 && s.phase === 'ACT' && !h.busy(); }, undefined, { timeout: 30_000 });
    await page.waitForTimeout(1500);
    await waiting(page, cdp, 'waiting: after the deal');
    frames.push(await frameElements(page));
  }
  await context.close();
}

// ---- the first lesson, while the player reads its first step
{
  const { context, page, cdp } = await open(served.url);
  await page.waitForTimeout(1500);
  await tapAt(page, '#menu-play');
  // (A new player's PLAY is the first lesson: no menu in between.)
  await page.waitForFunction(() => document.documentElement.classList.contains('tutorial-mode') || document.body.classList.contains('tutorial-mode') || !!document.querySelector('#glass-focus, .glass-focus'), undefined, { timeout: 30_000 }).catch(() => undefined);
  // The lesson's arrival (its sheet, the board's deal, the highlight easing to its target and its
  // last looks at it) is over.
  await page.waitForTimeout(6000);
  await waiting(page, cdp, LESSON_WAIT);
  // ---- and as the idle sleep takes over. The idle clock is started here, by a mouse move (which
  // the lesson ignores), so that the twenty-second mark falls inside the window on any machine.
  const endless = () => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getTiming().iterations ?? 1) === Infinity).length);
  await page.mouse.move(6, 6);
  await page.waitForTimeout(17_000);
  const framesAsked = () => page.evaluate(() => (window as any).__tb.frames as number);
  const loopsBefore = await endless();
  const before = await metric(cdp);
  const framesBefore = await framesAsked();
  await page.waitForTimeout(12_000);
  const after = await metric(cdp);
  handover = { frames: (await framesAsked()) - framesBefore, styles: after.RecalcStyleCount! - before.RecalcStyleCount!, loopsBefore, loopsAfter: await endless() };
  console.log(`MEASURE ${LESSON_HANDOVER}: frames asked ${handover.frames} · style passes ${handover.styles} in 12 s · endless loops running ${handover.loopsBefore} -> ${handover.loopsAfter}`);
  await context.close();
}

await browser.close();
await closePreview(served.server);

console.log('\nTAP BUDGET (counts gate; times at 4x slower CPU, for the record)');
for (const r of rows) console.log(`  ${r.name.padEnd(36)} renders ${String(r.renders).padStart(2)} · mutations ${String(r.mutations).padStart(5)} · layouts ${String(r.layouts).padStart(3)} · style ${String(r.styles).padStart(3)} · tap ${r.tapMs ?? '—'} ms`);
for (const w of waits) console.log(`  ${w.name.padEnd(36)} style ${String(w.styles).padStart(3)} · layouts ${String(w.layouts).padStart(3)} in 2 s`);
console.log(`  ${FRAME_NAME.padEnd(36)} ${frames.join(', ')} elements restyled per frame`);
if (!REPORT_ONLY) {
  for (const r of rows) {
    const b = BUDGET[r.name];
    if (!b) continue;
    assert(r.renders <= b.renders, `${r.name}: ${r.renders} whole-page redraws, budget ${b.renders}`);
    assert(r.mutations <= b.mutations, `${r.name}: ${r.mutations} page changes, budget ${b.mutations}`);
  }
  assert(rows.length >= 4, `only ${rows.length} taps were measured`);
  const budgetFor = (name: string) => (name === LESSON_WAIT ? LESSON_BUDGET : WAIT_BUDGET[name]!);
  for (const w of waits) assert(w.styles <= budgetFor(w.name), `${w.name}: ${w.styles} style passes in 2 s, budget ${budgetFor(w.name)} (an endless loop is being drawn by the page)`);
  const games = waits.filter((w) => w.name !== LESSON_WAIT).length;
  assert(games === Object.keys(WAIT_BUDGET).length * DEALS, `only ${games} waiting states were measured, of ${Object.keys(WAIT_BUDGET).length} on each of ${DEALS} games`);
  assert(waits.length === games + 1, 'the first lesson was not measured');
  assert(frames.length === DEALS, `${FRAME_NAME}: measured on ${frames.length} of ${DEALS} games`);
  for (const f of frames) assert(f <= FRAME_BUDGET, `${FRAME_NAME}: ${f} elements restyled per frame, budget ${FRAME_BUDGET} (something inside an animated element is tied to it, e.g. a child with \`inherit\` on a box property)`);
  assert(handover, 'the lesson falling asleep was not measured');
  assert(handover.loopsAfter < handover.loopsBefore, `${LESSON_HANDOVER}: ${handover.loopsBefore} endless loops before and ${handover.loopsAfter} after: the idle sleep did not take over inside the window, so nothing was measured`);
  assert(handover.frames <= HANDOVER_FRAMES, `${LESSON_HANDOVER}: ${handover.frames} frames asked for in 12 s, budget ${HANDOVER_FRAMES} (something wakes the resting highlight as the idle sleep ends each loop)`);
  assert(handover.styles <= HANDOVER_STYLES, `${LESSON_HANDOVER}: ${handover.styles} style passes in 12 s, budget ${HANDOVER_STYLES}`);
  console.log(`PASS  tap budget (${rows.length} taps, ${games} waiting screens on ${DEALS} games, and the first lesson)`);
}
process.exit(0);
