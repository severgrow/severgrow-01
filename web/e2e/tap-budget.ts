// TAP BUDGET (performance pass, 2026-12-05). How much work each everyday tap costs the page, counted
// rather than timed, so the numbers do not change with the machine: whole-page redraws (render()),
// changes to the page (DOM mutations), and layout / style passes. Times are printed too (4x slower
// CPU, the speed recorder's own measure), for the record, but only counts are gated.
//
// The ceilings are what the game costs today; a change that does more work per tap fails here. The
// performance pass lowers them as it removes work (docs/PERFORMANCE-RELIABILITY-2026-11.md).
// Needs a futa05 build (CI's futa05-sphere):
//   node --import tsx web/e2e/tap-budget.ts          (TAP_BUDGET_REPORT=1 prints without gating)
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
  'game: draw a card': { renders: 3, mutations: 420 }, // 361-362
  'game: pick a card': { renders: 1, mutations: 250 }, // 199-218
  'game: grow on a tile': { renders: 5, mutations: 720 }, // 617-623
  'game: throw a card (and their turn)': { renders: 18, mutations: 2450 }, // 2113-2118
  // The in-game menu (2026-12-05): opening it redrew the whole match only to quiet the board's idle
  // life; now only that life is redrawn. Closing still redraws (changes made under the sheet).
  'game: open the menu': { renders: 0, mutations: 85 }, // 69
  'game: close the menu': { renders: 1, mutations: 125 }, // 104
};

const served = await servePreview(0, { logLevel: 'silent' });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });

type Row = { name: string; renders: number; tiles: number; mutations: number; layouts: number; styles: number; tapMs: number | null };
const rows: Row[] = [];

const COUNTER = `(() => {
  window.__name = (f) => f;
  window.__tb = { muts: 0, taps: [] };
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

// ---- a Practice game, the human's first turn
{
  const { context, page, cdp } = await open(`${served.url}?seed=${SEED}`);
  await page.waitForFunction(() => { const h = (window as any).__severgrow; return !!h?.state?.(); }, undefined, { timeout: 30_000 });
  await page.waitForFunction(() => { const r = document.getElementById('starter-lottery'); return !r || r.hidden || !r.getClientRects().length; }, undefined, { timeout: 30_000 }).catch(() => undefined);
  await page.waitForFunction(() => { const h = (window as any).__severgrow; const s = h.state(); return s.actor === 0 && s.phase !== 'GAME_OVER' && !h.busy(); }, undefined, { timeout: 60_000 });
  await page.waitForTimeout(1200);
  const phase = () => page.evaluate(() => (window as any).__severgrow.state().phase as string);
  console.log('first human phase:', await phase());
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
  await context.close();
}

await browser.close();
await closePreview(served.server);

console.log('\nTAP BUDGET (counts gate; times at 4x slower CPU, for the record)');
for (const r of rows) console.log(`  ${r.name.padEnd(36)} renders ${String(r.renders).padStart(2)} · mutations ${String(r.mutations).padStart(5)} · layouts ${String(r.layouts).padStart(3)} · style ${String(r.styles).padStart(3)} · tap ${r.tapMs ?? '—'} ms`);
if (!REPORT_ONLY) {
  for (const r of rows) {
    const b = BUDGET[r.name];
    if (!b) continue;
    assert(r.renders <= b.renders, `${r.name}: ${r.renders} whole-page redraws, budget ${b.renders}`);
    assert(r.mutations <= b.mutations, `${r.name}: ${r.mutations} page changes, budget ${b.mutations}`);
  }
  assert(rows.length >= 4, `only ${rows.length} taps were measured`);
  console.log(`PASS  tap budget (${rows.length} taps)`);
}
process.exit(0);
