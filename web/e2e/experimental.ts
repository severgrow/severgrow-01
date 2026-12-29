// EXPERIMENTAL MODES browser suite (docs/game/POKER.md, docs/game/SPORES.md).
//   CHANNEL=futa04 npm run web:build && node --import tsx web/e2e/experimental.ts [--shots=dir]
// 1. Hidden on live: the PLAY submenu has no Experimental key on the root address, with or without
//    ?experimental (owner, 2026-11-23: /test only, so a promote never shows them).
// 2. On /test/, the key opens a list with Poker duel and Spores.
// 3. Whole poker duels (every level) and whole Spores runs, played by tapping the real board and
//    cards; the Spores score on screen is checked against the engine. No page errors.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { preview } from 'vite';
import { bestPlay } from '../../src/spores/index.js';
import { hexDistance, parseKey } from '../../src/engine/index.js';
import type { RunState } from '../../src/spores/index.js';

const shotsDir = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, note?: string) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};
const PORT = 4791;
const BASE = `http://127.0.0.1:${PORT}/`;
// The same build serves live (/) and /test/ in production; locally, /test/... is rewritten to the
// build's root so the page runs at a /test/ address exactly as it does on futasaku.com/test/.
const server = await preview({
  configFile: 'web/vite.config.ts',
  preview: { host: '127.0.0.1', port: PORT, strictPort: true },
  logLevel: 'error',
  plugins: [{
    name: 'serve-test-route',
    configurePreviewServer(srv) {
      srv.middlewares.use((req, _res, next) => {
        if (req.url && /^\/test(\/|$)/.test(req.url)) req.url = req.url.replace(/^\/test/, '') || '/';
        next();
      });
    },
  }],
});
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});

const open = async (query: string) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shotsDir ? 2 : 1 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + query);
  return { page, errors };
};
const shot = async (page: Page, name: string) => {
  if (shotsDir) await page.screenshot({ path: `${shotsDir}/${name}.png` });
};
/**
 * A tap on a board hex: a press and a release on that hex, through the board's own pointer
 * handlers (BoardView.bindHex), so it never depends on where the hex is drawn at that instant.
 */
const tapHex = async (page: Page, key: string) => {
  const hex = page.locator(`#experimental .hex-cell[data-key="${key}"]`);
  if ((await hex.count()) === 0) throw new Error(`no hex ${key}`);
  await hex.dispatchEvent('pointerdown', { pointerType: 'mouse', bubbles: true });
  await hex.dispatchEvent('pointerup', { pointerType: 'mouse', bubbles: true });
};

// 1-2: hidden, then the list
{
  const { page, errors } = await open('');
  await page.waitForTimeout(2500);
  check('the live address has no Experimental key', (await page.locator('#menu-experimental').count()) === 0);
  await page.close();
  const forced = await open('?experimental');
  await forced.page.waitForTimeout(2500);
  check('?experimental on the live address still has no key', (await forced.page.locator('#menu-experimental').count()) === 0);
  await forced.page.close();
  const second = await open('test/');
  await second.page.locator('#menu-experimental').waitFor({ state: 'attached', timeout: 15000 });
  check('/test/ adds the key to the PLAY submenu', (await second.page.locator('#play-actions #menu-experimental').count()) === 1);
  await second.page.evaluate(() => (document.getElementById('menu-experimental') as HTMLButtonElement).click());
  await second.page.locator('#experimental [data-mode="spores"]').waitFor({ timeout: 5000 });
  check('the list shows Poker duel and Spores', (await second.page.locator('#experimental [data-mode]').count()) === 2);
  await shot(second.page, 'list');
  check('no page errors (menu)', errors.length + second.errors.length === 0, [...errors, ...second.errors].slice(0, 3).join(' | '));
  await second.page.close();
}

// 3a: poker duels
let claims = 0;
/** fixed duels, so the run is repeatable (chosen so that at least one reaches a claim) */
const POKER_SEEDS = (process.env.POKER_SEEDS ?? '21,22,23').split(',').map(Number);
for (const [i, level] of (['easy', 'medium', 'hard'] as const).entries()) {
  const { page, errors } = await open(`test/?experimental=poker&pokerSeed=${POKER_SEEDS[i]}`);
  await page.locator('#experimental .xp-start').waitFor({ timeout: 15000 });
  await page.locator(`#experimental [data-level="${level}"]`).click();
  await page.locator('#experimental .xp-start').click();
  let rounds = 0;
  let steps = 0;
  for (; steps < 300; steps++) {
    await page.waitForFunction(() => !document.querySelector('#experimental .xp-dock')?.textContent?.includes('thinking'), undefined, { timeout: 10000 });
    if (await page.locator('#experimental [data-do="again"]').count()) break;
    if (await page.locator('#experimental [data-do="continue"]').count()) {
      if (rounds === 0) await shot(page, `poker-${level}-round`);
      rounds++;
      await page.locator('#experimental [data-do="continue"]').click();
      continue;
    }
    const text = (await page.locator('#experimental .xp-dock').textContent()) ?? '';
    const targets = ((await page.locator('#experimental').getAttribute('data-targets')) ?? '').split(' ').filter(Boolean);
    if (text.startsWith('Claim')) {
      claims++;
      if (claims === 1) await shot(page, 'poker-claim');
      await tapHex(page, targets[0]!);
      continue;
    }
    if (await page.locator('#experimental [data-do="fold"]').count()) {
      const match = page.locator('#experimental [data-do="match"]');
      if (await match.count()) {
        for (const k of targets) {
          if (!(await match.isDisabled())) break;
          await tapHex(page, k);
        }
        if (!(await match.isDisabled())) {
          await match.click();
          continue;
        }
      }
      await page.locator('#experimental [data-do="fold"]').click();
      continue;
    }
    if (await page.locator('#experimental [data-do="check"]').count()) {
      if (targets.length && (steps + i) % 4 === 0) {
        if (steps < 6) await shot(page, `poker-${level}-grow`);
        await tapHex(page, targets[(steps * 7) % targets.length]!);
      } else await page.locator('#experimental [data-do="check"]').click();
      continue;
    }
    await page.waitForTimeout(100);
  }
  await shot(page, `poker-${level}-over`);
  check(`poker ${level}: a whole duel by tapping ends`, (await page.locator('#experimental [data-do="again"]').count()) > 0, `${steps} steps`);
  check(`poker ${level}: 3 rounds`, rounds === 3);
  check(`poker ${level}: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.close();
}
check('poker: a claim was made by tapping', claims > 0, `${claims}`);

if (process.env.POKER_ONLY) process.exit(failed ? 1 : 0);

// 3b: Spores runs
const sporesState = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('severgrow.spores.v1') ?? 'null') as unknown) as Promise<RunState | null>;
for (const seed of [3, 8]) {
  const { page, errors } = await open(`test/?experimental=spores&sporesSeed=${seed}`);
  await page.locator('#experimental .xp-board').waitFor({ timeout: 15000 });
  let plays = 0;
  let scoreOk = true;
  let wide = false;
  for (let step = 0; step < 700; step++) {
    if (await page.locator('#experimental .xp-end').count()) break;
    const s = await sporesState(page);
    if (!s) break;
    wide ||= await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    if (s.phase === 'SHOP') {
      if (step < 30) await shot(page, 'spores-shop');
      const i = s.shop!.offers.findIndex((o) => o && o.kind === 'mutation' && o.price <= s.spores && s.mutations.length < s.config.mutationSlots);
      if (i >= 0) await page.locator(`#experimental [data-offer="${i}"]`).click();
      else await page.locator('#experimental [data-do="leave"]').click();
      continue;
    }
    const c = s.challenge!;
    const extra = s.items.indexOf('extraHand');
    if (extra >= 0 && c.handsLeft === 1) {
      await page.locator(`#experimental [data-item="${extra}"]`).click();
      continue;
    }
    const a = bestPlay(s);
    if (a.t === 'Play') {
      // grow order: each card's hex must touch home, my tiles or a hex placed before it
      const reach = new Set([c.home, ...Object.keys(c.board).filter((k) => c.board[k] !== null)]);
      const touch = (k: string) => [...reach].some((o) => hexDistance(parseKey(k), parseKey(o)) === 1);
      const order: typeof a.cards = [];
      const left = [...a.cards];
      while (left.length) {
        const i = left.findIndex((x) => touch(x.hex));
        const next = left.splice(i < 0 ? 0 : i, 1)[0]!;
        order.push(next);
        reach.add(next.hex);
      }
      for (const x of order) await page.locator(`#experimental [data-card="${x.id}"]`).click();
      for (const x of order) await tapHex(page, x.hex);
      if (plays === 2) await shot(page, 'spores-play');
      const before = c.score;
      await page.locator('#experimental [data-do="play"]').click();
      plays++;
      const after = await sporesState(page);
      if (after?.phase === 'PLAY' && after.challenge) {
        const shown = Number(await page.locator('#experimental .xp-sc').textContent());
        scoreOk &&= shown === after.challenge.score && after.challenge.score === before + after.challenge.lastScore!;
      }
    } else if (a.t === 'Discard') {
      for (const id of a.ids) await page.locator(`#experimental [data-card="${id}"]`).click();
      await page.locator('#experimental [data-do="discard"]').click();
    }
  }
  const ended = (await page.locator('#experimental .xp-end').count()) > 0;
  await shot(page, `spores-end-${seed}`);
  check(`spores seed ${seed}: a whole run by tapping ends`, ended, `${plays} hands`);
  check(`spores seed ${seed}: the shown score matches the engine`, scoreOk);
  check(`spores seed ${seed}: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  check(`spores seed ${seed}: no sideways scroll`, !wide);
  await page.close();
}

await browser.close();
await server.close();
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exit(failed ? 1 : 0);
