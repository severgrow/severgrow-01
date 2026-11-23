// Browser test for the poker duel (docs/POKER.md), test copy only.
//   CHANNEL=test npm run web:build && npx tsx web/e2e/poker.ts [--shots=dir]
// Checks the menu's Experimental button, then plays whole duels at every level by tapping
// the page the way a person would, with no page errors.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { preview } from 'vite';

const shotsDir = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, note?: string) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};

const server = await preview({ configFile: 'web/vite.config.ts', preview: { port: 4181, strictPort: true }, logLevel: 'silent' });
const BASE = 'http://localhost:4181/';
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});

const open = async (query: string, size = { width: 390, height: 844 }) => {
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: shotsDir ? 2 : 1 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(BASE + query);
  return { page, errors };
};

const shot = async (page: Page, name: string) => {
  if (shotsDir) await page.screenshot({ path: `${shotsDir}/${name}.png` });
};

// the menu entry
{
  const { page, errors } = await open('');
  const btn = page.locator('#menu-experimental');
  await btn.waitFor({ state: 'attached' });
  // the opening splash may cover the menu for a moment
  await page.waitForTimeout(1500);
  check('the test copy shows an Experimental button', await btn.isVisible());
  await btn.click({ force: true });
  // the Experimental menu lists both modes
  await page.locator('[data-mode="spores"]').waitFor({ timeout: 5000 });
  check('the Experimental menu lists Poker duel and Spores', (await page.locator('[data-mode]').count()) === 2);
  await page.locator('[data-mode="poker"]').click();
  await page.locator('.pk-start').waitFor({ timeout: 5000 });
  check('it opens the poker duel', await page.locator('.pk-levels [data-level]').count() === 3);
  await page.locator('.pk-back').click();
  await page.waitForTimeout(200);
  check('Menu goes back to the menu', (await page.locator('.poker').count()) === 0 && (await page.locator('#menu').isVisible()));
  check('no page errors (menu)', errors.length === 0, errors.join(' | '));
  await page.close();
}

/** fixed duels, so the run is repeatable */
const SEEDS = (process.env.POKER_SEEDS ?? '11,12,13,14,15').split(',').map(Number);
let claims = 0;
/** UI rule (web/tests/opponent-words.test.ts): the player never sees the word "bot". */
const botWords: string[] = [];
const scanWords = async (page: Page) => {
  const text = await page.evaluate(() => {
    const root = document.querySelector('.poker');
    if (!root) return '';
    const labels = [...root.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label'));
    return [(root as HTMLElement).innerText, root.getAttribute('aria-label'), ...labels].join(' | ');
  });
  const m = /\bbots?\b/i.exec(text);
  if (m) botWords.push(text.slice(Math.max(0, m.index - 30), m.index + 30));
};
/** Plays one duel by tapping: stakes now and then, matches when it can, claims what glows. */
const playDuel = async (level: string, salt: number, seed: number) => {
  const { page, errors } = await open(`?poker=1&pokerSeed=${seed}`);
  await page.locator(`[data-level="${level}"]`).click();
  await page.locator('.pk-start').click();
  let steps = 0;
  let rounds = 0;
  let sawClaim = false;
  let sawStake = false;
  const pick = (n: number) => (salt * 7 + steps * 13) % n;
  for (; steps < 400; steps++) {
    const dock = page.locator('.pk-dock');
    await page.waitForFunction(() => !document.querySelector('.pk-dock')?.textContent?.includes('thinking'), undefined, { timeout: 10000 });
    await scanWords(page);
    if (await page.locator('[data-do="again"]').count()) break;
    if (await page.locator('[data-do="continue"]').count()) {
      if (rounds === 0) await shot(page, `${level}-round-end`);
      rounds++;
      await page.locator('[data-do="continue"]').click();
      continue;
    }
    const can = page.locator('.pk-hex.can');
    const text = (await dock.textContent()) ?? '';
    if (text.startsWith('Claim')) {
      sawClaim = true;
      await shot(page, `${level}-claim`);
      await can.first().dispatchEvent('click');
      continue;
    }
    if (await page.locator('[data-do="fold"]').count()) {
      const match = page.locator('[data-do="match"]');
      if (await match.count()) {
        // pick my tiles until the match is reached
        for (let i = 0; i < 40 && (await match.isDisabled()); i++) {
          const free = page.locator('.pk-hex.can:not(.picked)');
          if ((await free.count()) === 0) break;
          await free.first().dispatchEvent('click');
        }
        if (!(await match.isDisabled())) {
          await match.click();
          continue;
        }
      }
      await page.locator('[data-do="fold"]').click();
      continue;
    }
    if (await page.locator('[data-do="check"]').count()) {
      const n = await can.count();
      if (n > 0 && pick(4) === 0) {
        if (!sawStake) await shot(page, `${level}-grow`);
        sawStake = true;
        await can.nth(pick(n)).dispatchEvent('click');
      } else await page.locator('[data-do="check"]').click();
      continue;
    }
    await page.waitForTimeout(100);
  }
  const over = (await page.locator('[data-do="again"]').count()) > 0;
  await shot(page, `${level}-over`);
  claims += sawClaim ? 1 : 0;
  check(`${level}: a whole duel by tapping ends with a result`, over, `${steps} steps, ${rounds} rounds shown${sawClaim ? ', claimed' : ''}${sawStake ? ', staked' : ''}`);
  check(`${level}: 3 rounds`, rounds === 3);
  check(`${level}: no page errors`, errors.length === 0, errors.join(' | '));
  // no sideways scroll at phone width
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check(`${level}: no sideways scroll`, !wide);
  await page.close();
};

for (const [i, level] of ['easy', 'medium', 'hard', 'easy', 'hard'].entries()) await playDuel(level, i + 1, SEEDS[i]!);

check('the word "bot" never shows', botWords.length === 0, botWords.slice(0, 3).join(' / '));
check('a claim was made by tapping in at least one duel', claims > 0, `${claims} duels`);

await browser.close();
await server.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
