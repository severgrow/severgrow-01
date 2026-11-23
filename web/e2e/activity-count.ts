// COUNTING EVERY NEW PLAYER, in a real browser (launch readiness, 2026-11-23).
// A first visit from a Reddit link: the ?from= tag is read and taken out of the address bar, and one
// batch reaches the server with today, "opened", the tag and the referring DOMAIN only (never the
// Reddit page). With Settings > Share anonymous usage stats off, nothing is sent at all.
// Needs a futa05 build (an online build): see /home/user/builds/build.sh or CI's futa05-sphere.
//   node --import tsx web/e2e/activity-count.ts
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import type { Page, Route } from 'playwright-core';
import { servePreview, closePreview } from './helpers/preview-port.js';

const served = await servePreview(0, { logLevel: 'silent' });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });
let checks = 0;
const check = (ok: unknown, name: string, note = '') => {
  assert(ok, `${name}${note ? ` (${note})` : ''}`);
  checks++;
  console.log(`PASS  ${name}${note ? `  (${note})` : ''}`);
};

type Sent = { body: Record<string, unknown>; at: number };
const visit = async (opts: { statsOff?: boolean }): Promise<{ page: Page; sent: Sent[] }> => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await context.addInitScript(() => { (window as unknown as { __name: unknown }).__name = (f: unknown) => f; });
  if (opts.statsOff) {
    await context.addInitScript(() => {
      for (const p of ['', 'futa05:', 'main2:']) localStorage.setItem(`${p}severgrow.share-stats.v1`, 'off');
    });
  }
  const page = await context.newPage();
  const sent: Sent[] = [];
  const started = Date.now();
  await page.route('**/v1/**', async (route: Route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/v1/guests')) {
      return route.fulfill({ json: { token: 'e2e-token', player: { id: '22222222-2222-4222-8222-222222222222', displayName: 'MapleFox', kind: 'guest' } } });
    }
    if (url.pathname.endsWith('/v1/players/me/activity')) {
      sent.push({ body: route.request().postDataJSON() as Record<string, unknown>, at: Date.now() - started });
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } });
  });
  await page.goto(`${served.url}?from=playmygame`, {
    waitUntil: 'domcontentloaded',
    referer: 'https://www.reddit.com/r/playmygame/comments/abc123/i_made_a_hex_card_game/',
  });
  await page.waitForFunction(() => !!(window as unknown as { __severgrow?: { ready?: () => boolean } }).__severgrow?.ready?.(), undefined, { timeout: 60_000 });
  return { page, sent };
};

try {
  {
    const { page, sent } = await visit({});
    await page.waitForTimeout(1_000);
    check(!(await page.evaluate(() => location.search)).includes('from='), 'the ?from= tag is taken out of the address bar');
    check(sent.length === 0, 'nothing is sent during start-up', `${sent.length} sent in the first second`);
    for (let i = 0; i < 40 && sent.length === 0; i++) await page.waitForTimeout(500);
    check(sent.length === 1, 'one batch reaches the server once the app is idle', `${sent.length} after ${sent[0]?.at ?? '-'} ms`);
    const body = sent[0]!.body as { days: string[]; milestones: { name: string }[]; source: string; referrer: string };
    check(body.days.includes(new Date().toISOString().slice(0, 10)), 'it says "here today"', body.days.join(','));
    check(body.milestones.some((m) => m.name === 'opened'), 'it carries "opened"');
    check(body.source === 'playmygame', 'it carries the link\'s tag', body.source);
    check(body.referrer === 'https://reddit.com/', 'only the referring DOMAIN is sent', body.referrer);
    check(!JSON.stringify(body).includes('abc123') && !JSON.stringify(body).includes('hex_card'), 'never the Reddit page itself');
    // Hidden: nothing is sent while the page is in the background.
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(6_000);
    check(sent.length === 1, 'nothing is sent while the page is hidden', `${sent.length} sent`);
    await page.context().close();
  }
  {
    const { page, sent } = await visit({ statsOff: true });
    await page.waitForTimeout(12_000);
    check(sent.length === 0, 'with "Share anonymous usage stats" off, nothing is sent', `${sent.length} sent`);
    check(!(await page.evaluate(() => location.search)).includes('from='), 'the tag is still taken out of the address bar');
    await page.context().close();
  }
  console.log(`${checks} activity checks passed`);
} finally {
  await browser.close();
  await closePreview(served.server);
}
