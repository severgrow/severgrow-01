// Browser test for Spores (docs/SPORES.md), test copy only.
//   CHANNEL=test npm run web:build && npx tsx web/e2e/spores.ts [--shots=dir]
// Plays whole runs by tapping cards, hexes and shop offers (the moves come from the engine's
// auto-player), checks the shown score against the engine, and that a run ends cleanly.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { preview } from 'vite';
import { bestPlay } from '../../src/spores/index.js';
import type { RunState } from '../../src/spores/index.js';

const shotsDir = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, note?: string) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};
const SEEDS = (process.env.SPORES_SEEDS ?? '3,8').split(',').map(Number);

const server = await preview({ configFile: 'web/vite.config.ts', preview: { port: 4182, strictPort: true }, logLevel: 'silent' });
const BASE = 'http://localhost:4182/';
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});

const state = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('severgrow.spores.v1') ?? 'null') as unknown) as Promise<RunState | null>;
const shot = async (page: Page, name: string) => {
  if (shotsDir) await page.screenshot({ path: `${shotsDir}/${name}.png` });
};

for (const seed of SEEDS) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shotsDir ? 2 : 1 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`${BASE}?spores=1&sporesSeed=${seed}`);
  await page.locator('.sp-board').waitFor({ timeout: 5000 });
  let plays = 0;
  let shops = 0;
  let scoreOk = true;
  let wide = false;
  for (let step = 0; step < 600; step++) {
    if (await page.locator('.sp-end h2').count()) break;
    const s = await state(page);
    if (!s) break;
    wide ||= await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    if (s.phase === 'SHOP') {
      if (shops === 0) await shot(page, 'shop');
      shops++;
      const i = s.shop!.offers.findIndex((o) => o && o.kind === 'mutation' && o.price <= s.spores && s.mutations.length < s.config.mutationSlots);
      if (i >= 0) await page.locator(`[data-offer="${i}"]`).click();
      else await page.locator('[data-do="leave"]').click();
      continue;
    }
    const c = s.challenge!;
    const extra = s.items.indexOf('extraHand');
    if (extra >= 0 && c.handsLeft === 1) {
      await page.locator(`[data-item="${extra}"]`).click();
      continue;
    }
    const a = bestPlay(s);
    if (a.t === 'Play') {
      for (const x of a.cards) await page.locator(`[data-card="${x.id}"]`).click();
      for (const x of a.cards) await page.locator(`.sp-hex[data-key="${x.hex}"]`).dispatchEvent('click');
      if (plays === 2) await shot(page, 'play');
      const before = c.score;
      await page.locator('[data-do="play"]').click();
      plays++;
      const after = await state(page);
      if (after?.challenge && after.phase === 'PLAY') {
        const shown = Number(await page.locator('.sp-score').textContent());
        scoreOk &&= shown === after.challenge.score && after.challenge.score === before + after.challenge.lastScore!;
      }
    } else if (a.t === 'Discard') {
      for (const id of a.ids) await page.locator(`[data-card="${id}"]`).click();
      await page.locator('[data-do="discard"]').click();
    }
  }
  const end = page.locator('.sp-end h2');
  const ended = (await end.count()) > 0;
  await shot(page, 'end');
  check(`seed ${seed}: a whole run by tapping ends`, ended, `${ended ? await end.textContent() : 'no end'}, ${plays} hands, ${shops} shop moves`);
  check(`seed ${seed}: the shown score matches the engine`, scoreOk);
  check(`seed ${seed}: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  check(`seed ${seed}: no sideways scroll`, !wide);
  await page.close();
}

await browser.close();
await server.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
