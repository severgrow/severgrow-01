// A LONG SITTING ON ONE PAGE: a new player's three games, then level after level, never reloading. What a
// phone must survive: the page is still there after every win, no page error, and what the browser holds
// levels off instead of climbing with each game.
//
// Written for the live release of 2026-12-29: Linux's WebKit lost its page at a win now and then, and only
// Apple's own engine can say whether an iPhone would (.github/workflows/apple-engine.yml runs this on a Mac).
//   FUTA_DIST=… GAMES=10 node --import tsx web/e2e/long-sitting.ts     (PW_ENGINE=chromium for the other engine)
// START=11 opens on a phone that has won ten levels: then two builds with different lessons play the same games.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { launchIphoneEngine } from './helpers/iphone-engine.js';
import { CAMPAIGN_LEVELS } from '../../src/campaign/index.js';
import { productFixture } from './helpers/product-fixture.js';

type Action = { t: string };
type Hook = { ready(): boolean; busy(): boolean; state(): { phase: string; actor: number; result?: { winner: number; reason: string } } | null; legal(): Action[]; playFor(a: Action, p: number): boolean; lessonMove?(): Action | null; lesson?(): { level: number } | null };

const ENGINE = process.env.PW_ENGINE === 'chromium' ? 'chromium' : 'webkit';
const GAMES = Number(process.env.GAMES ?? 10);
const START = Number(process.env.START ?? 1);
const NAME = process.env.LABEL ?? 'this build';
const f = await productFixture({ offlineApiPort: Number(process.env.OFFLINE_API_PORT ?? 65530) });
const browser = ENGINE === 'webkit' ? await launchIphoneEngine()
  : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });
const started = Date.now();
const processes = () => execFileSync('ps', ['-axo', 'pid=,rss=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')
  .map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter((m) => !!m && /WebProcess|WebContent|--type=renderer/.test(m[3]!))
  .map((m) => ({ pid: m![1]!, mb: Math.round(Number(m![2]) / 1024) }));
const before = new Set(processes().map((p) => p.pid));
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DPR ?? 3), hasTouch: true });
const mine = () => processes().filter((p) => !before.has(p.pid)).sort((a, b) => b.mb - a.mb)[0];
const held = () => mine()?.mb ?? 0;
/** What the memory is made of (a Mac only; a report, never a reason to fail): the biggest kinds in the
 *  system's own table, so a climb has a name. */
const madeOf = (when: string) => {
  if (process.platform !== 'darwin') return;
  try {
    const table = execFileSync('sudo', ['-n', 'vmmap', '--summary', mine()!.pid], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
    const mb = (t: string) => Number.parseFloat(t) * ({ K: 1 / 1024, M: 1, G: 1024 }[t.at(-1)!] ?? 0);
    const kinds = table.split('\n').map((l) => /^(\S.*?)\s{2,}([\d.]+[KMG])\s+([\d.]+[KMG])\s+([\d.]+[KMG])\s+([\d.]+[KMG])/.exec(l)).filter((m) => !!m && !/^TOTAL/.test(m[1]!))
      .map((m) => ({ name: m![1]!, dirty: mb(m![4]!), swapped: mb(m![5]!) })).filter((k) => k.dirty + k.swapped >= 4).sort((a, b) => b.dirty - a.dirty).slice(0, 12);
    console.log(`      ${when}: ${/Physical footprint:\s+(\S+)/.exec(table)?.[1] ?? '?'} in all; ${kinds.map((k) => `${k.name} ${Math.round(k.dirty)}${k.swapped >= 1 ? `+${Math.round(k.swapped)} swapped` : ''}`).join(', ')}`);
  } catch (e) { console.log(`      ${when}: not read (${String((e as Error).message).slice(0, 120)})`); }
};

const errors: string[] = [];
let died = '';
page.on('crash', () => { died = 'the page process died'; });
page.on('close', () => { died ||= 'the page closed'; });
// (There is no server here: WebKit reports each refused call as a page error.)
page.on('pageerror', (e) => { if (!/access control checks/.test(String(e))) errors.push(String(e).slice(0, 200)); });
await page.addInitScript((won) => {
  (window as unknown as Record<string, unknown>).__name = (x: unknown) => x;
  if (!localStorage.getItem('futa05:severgrow.settings.v1')) localStorage.setItem('futa05:severgrow.settings.v1', JSON.stringify({ soundOn: false, soundChosenAt: 4102444800000, music: false }));
  if (won.length && !localStorage.getItem('futa05:severgrow.campaign.progress.v3')) {
    localStorage.setItem('futa05:severgrow.unlocks.v1', 'all');
    localStorage.setItem('futa05:severgrow.campaign.progress.v3', JSON.stringify({ version: 1, unlocked: won.length + 1, completed: won, best: {} }));
  }
}, CAMPAIGN_LEVELS.slice(0, START - 1).map((l) => l.id));

/** One move for the player, or how the game stands. */
const step = (): Promise<string> => page.evaluate(() => {
  const h = (window as unknown as { __severgrow: Hook }).__severgrow, s = h.state();
  if (!s) return 'none';
  if (s.phase === 'GAME_OVER') return `${s.result!.winner === 0 ? 'won' : 'lost'} by ${s.result!.reason}`;
  if (h.busy() || s.actor !== 0) return '';
  const legal = h.legal(), of = (t: string) => legal.find((a) => a.t === t);
  h.playFor(h.lessonMove?.() ?? of('Bloom') ?? of('Sprout') ?? of('EndAct') ?? legal[0]!, 0);
  return '';
});

const kept: number[] = [];
try {
  await page.goto(`${f.origin}/`);
  await page.waitForFunction(() => (window as unknown as { __severgrow?: Hook }).__severgrow?.ready());
  await page.waitForTimeout(1500);
  console.log(`${NAME}, ${ENGINE}: the menu holds ${held()} MB`);
  await page.tap('#menu-play');
  await page.waitForTimeout(800);
  if (await step() === 'none') { await page.tap('#menu-campaign'); await page.waitForTimeout(1500); }
  for (let game = 1; game <= GAMES; game++) {
    let end = '';
    for (const until = Date.now() + 240_000; !end && Date.now() < until;) { end = await step(); if (end === 'none') end = ''; await page.waitForTimeout(120); }
    assert.ok(end, `game ${game} came to an end`);
    await page.waitForFunction(() => !(document.getElementById('gameover') as HTMLElement).hidden, undefined, { timeout: 30_000 });
    await page.waitForTimeout(2500);
    kept.push(held());
    console.log(`  ok  game ${game}: ${end}, the card is up; ${kept.at(-1)} MB (${Math.round((Date.now() - started) / 1000)} s)`);
    if (game === 2 || game === GAMES) {
      madeOf(`game ${game}`);
      // What the page has let go of but the browser has not swept yet is not a leak: sweep, then read again.
      await page.requestGC(); await page.waitForTimeout(1500);
      console.log(`      game ${game}, swept: ${held()} MB`); madeOf(`game ${game}, swept`);
    }
    if (game === GAMES) break;
    // (The "add to Home Screen" card comes up after a few games: closed as a player would.)
    if (await page.locator('.install-prompt-scrim').isVisible()) { await page.touchscreen.tap(195, 40); await page.waitForSelector('.install-prompt-scrim', { state: 'hidden' }); }
    await page.tap('#go-rematch');
    await page.waitForFunction(() => { const s = (window as unknown as { __severgrow: Hook }).__severgrow.state(); return !!s && s.phase !== 'GAME_OVER'; }, undefined, { timeout: 30_000 });
  }
  // A phone that runs short asks every app to give back what it can spare: how much of it is spare?
  if (process.platform === 'darwin') {
    try { execFileSync('sudo', ['-n', 'memory_pressure', '-S', '-l', 'critical', '-s', '6'], { stdio: 'ignore', timeout: 60_000 }); } catch { /* the reading below says it all */ }
    await page.waitForTimeout(4000);
    console.log(`      asked for memory back: ${held()} MB`); madeOf('after');
  }
  assert.deepEqual(errors, [], 'no page errors');
  console.log(`long-sitting (${NAME}, ${ENGINE}): PASS, ${GAMES} games on one page, ${kept.join(' ')} MB`);
} catch (e) {
  console.error(`FAIL  ${NAME}, ${ENGINE}, after ${kept.length} games: ${died || String((e as Error).message).slice(0, 300)}; ${kept.join(' ')} MB; on top of the key: ${await page.evaluate(() => { const r = document.getElementById('go-rematch')!.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return `${t?.id || t?.className || t?.tagName} (${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)} of ${innerHeight})`; }).catch(() => '?')}`);
  await browser.close().catch(() => undefined);
  process.exit(1);
}
await browser.close();
await f.close();
process.exit(0);
