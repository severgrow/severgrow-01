// THE WAY OUT IS NEVER UNDER THE NOTCH (owner, 2026-12-12: "Make sure x button that closes current
// window is visible on all phones, on iPhone 15 pro it could be behind the notch and not visible -
// player is stuck can't go back - should never happen").
//
// What went wrong: floating windows were capped at "the screen's height minus 20px". On a notched
// phone running the installed app the window is anchored ABOVE the home bar (34px), so a window
// whose content is tall (a long move history, Settings with large text) grew 14px past the top of
// the screen and carried its sticky title bar, and the Close key in it, under the Dynamic Island.
//
// This suite gives Chromium a real notch (the DevTools safe-area override feeds CSS env()), opens
// every window the offline game can reach, pads each one with far more content than it will ever
// hold, and then requires that the window still offers a way out that is (a) wholly inside the
// safe area, (b) the thing a finger actually hits there and (c) not drawn under the corner logo,
// which sits above every window (the second way the key went missing: a tall window in a match
// climbed into the logo's corner). Portrait is the iPhone 15 Pro's
// installed app (59px above, 34px below); landscape is the same phone on its side (59px each side,
// 21px below). A third, small phone (360x640) has no notch at all: the logo rule holds there too,
// and nothing about the fix may cost a small screen its way out.
//
//   CHANNEL=futa05 VITE_FIND_OPPONENT=1 VITE_DUEL_API_URL=http://127.0.0.1:65530/functions/v1/duel \
//     VITE_SUPABASE_URL=http://127.0.0.1:65530 VITE_SUPABASE_ANON_KEY=local npm run web:build
//   PW_CHROMIUM=/opt/pw-browsers/chromium node --import tsx web/e2e/notch-clearance.ts
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { productFixture } from './helpers/product-fixture.js';
import { openMenuEntry } from './helpers/menu-nav.js';
import { placedByABlur } from './helpers/blur-frame.js';
import { playedBefore } from './helpers/played-before.js';

const SHOTS = process.env.SHOTS ?? 'docs/screens/notch-clearance';
mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, note = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};

type Insets = { top: number; bottom: number; left: number; right: number };
const PHONES: { name: string; size: { width: number; height: number }; insets: Insets }[] = [
  { name: 'portrait', size: { width: 393, height: 852 }, insets: { top: 59, bottom: 34, left: 0, right: 0 } },
  { name: 'landscape', size: { width: 852, height: 393 }, insets: { top: 0, bottom: 21, left: 59, right: 59 } },
  // "All phones": a small phone with no notch at all. The corner logo still sits above every window there.
  { name: 'small', size: { width: 360, height: 640 }, insets: { top: 0, bottom: 0, left: 0, right: 0 } },
];

/** Every control that takes the player out of the window they are in. */
const EXITS = '[data-close], [data-profile-close], [aria-label="Close"], [aria-label^="Back"], [data-rp="close"], #go-result-close';

type Exit = { name: string; box: number[]; clear: boolean; onTop: boolean; underMark: boolean };
const exitsOf = (page: Page, insets: Insets, within: string): Promise<Exit[]> =>
  page.evaluate(({ ins, sel, root }) => {
    const out: { name: string; box: number[]; clear: boolean; onTop: boolean; underMark: boolean }[] = [];
    // The corner logo is drawn above every window and takes no taps: a key under it works but cannot be seen.
    const marks = [...document.querySelectorAll<SVGElement | HTMLElement>('#hud-brand, .online-brand')].filter((m) => m.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })).map((m) => m.getBoundingClientRect()).filter((m) => m.width > 2);
    const host = document.querySelector(root);
    if (!host) return out;
    const keys = [...host.querySelectorAll<HTMLElement>(sel)];
    // A window may also say "Cancel" or "Back to ..." in words instead of wearing a cross.
    for (const b of host.querySelectorAll<HTMLElement>('button')) {
      if (/^(cancel|close|done|back\b.*|keep playing|resume)$/i.test((b.textContent ?? '').trim()) && !keys.includes(b)) keys.push(b);
    }
    for (const el of keys) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      out.push({
        name: el.id || el.getAttribute('aria-label') || (el.textContent ?? '').trim().slice(0, 20) || el.className.toString(),
        box: [r.left, r.top, r.right, r.bottom].map(Math.round),
        clear: r.top >= ins.top - 0.5 && r.bottom <= innerHeight - ins.bottom + 0.5 && r.left >= ins.left - 0.5 && r.right <= innerWidth - ins.right + 0.5,
        onTop: !!hit && (hit === el || el.contains(hit)),
        underMark: marks.some((m) => m.left < r.right && m.right > r.left && m.top < r.bottom && m.bottom > r.top),
      });
    }
    return out;
  }, { ins: insets, sel: EXITS, root: within });

/** Fill a window with far more than it will ever hold: the tallest case is the one that hid the key. */
const overfill = (page: Page, within: string) =>
  page.evaluate((root) => {
    const host = document.querySelector<HTMLElement>(root);
    if (!host || host.querySelector('.notch-overfill')) return;
    const body = host.querySelector<HTMLElement>('.sheet-body, .gm-body, .go-result-body, .intel-body, form') ?? host;
    const pad = document.createElement('div');
    pad.className = 'notch-overfill';
    pad.style.cssText = 'height:1600px;flex:none;pointer-events:none';
    body.append(pad);
  }, within);

const fixture = await productFixture({ offlineApiPort: 65530 });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });

for (const phone of PHONES) {
  const page = await browser.newPage({ viewport: phone.size, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const cdp = await page.context().newCDPSession(page);
  // Not in Playwright's typed protocol yet; Chromium 124+ implements it.
  await (cdp as unknown as { send: (m: string, p: unknown) => Promise<unknown> }).send('Emulation.setSafeAreaInsetsOverride', { insets: phone.insets });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await playedBefore(page);
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).__name = (f: unknown) => f;
    Object.defineProperty(navigator, 'standalone', { get: () => true });
    localStorage.setItem('futa05:severgrow.settings.v1', JSON.stringify({ soundOn: false, soundChosenAt: 4102444800000, largeText: true, reduceMotion: true }));
  });
  const tag = (s: string) => `${phone.name}: ${s}`;
  const home = async () => {
    await page.goto(fixture.origin + '/');
    await page.waitForFunction('window.__severgrow?.ready()');
    await page.waitForTimeout(700);
  };
  /** The window `within` is open: it must offer a clear, hittable way out, before and after overfilling. */
  const mustHaveExit = async (label: string, within: string) => {
    await page.waitForTimeout(450);
    for (const pass of ['as it opens', 'overfilled'] as const) {
      if (pass === 'overfilled') { await overfill(page, within); await page.waitForTimeout(250); }
      const exits = await exitsOf(page, phone.insets, within);
      const good = exits.filter((e) => e.clear && e.onTop && !e.underMark);
      const hidden = exits.filter((e) => !e.clear);
      check(tag(`${label} (${pass}) has a way out inside the safe area`), good.length > 0,
        exits.length ? exits.map((e) => `${e.name} [${e.box.join(',')}]${e.clear ? '' : ' UNSAFE'}${e.onTop ? '' : ' COVERED'}${e.underMark ? ' UNDER THE LOGO' : ''}`).join('; ') : 'no exit key found');
      check(tag(`${label} (${pass}) draws no exit key under the corner logo`), !exits.some((e) => e.underMark),
        exits.filter((e) => e.underMark).map((e) => `${e.name} [${e.box.join(',')}]`).join('; '));
      check(tag(`${label} (${pass}) hides no exit key under the notch or an edge`), hidden.length === 0,
        hidden.map((e) => `${e.name} [${e.box.join(',')}]`).join('; '));
      // ...and nothing in it owes its place to a blur: on a browser that cannot blur, such a key
      // lands somewhere else (helpers/blur-frame.ts; the Paused window's Close did, 2026-12-14).
      if (pass === 'as it opens') {
        const loose = await page.evaluate(placedByABlur);
        check(tag(`${label}: nothing is placed by a blur`), loose.length === 0, loose.join('; '));
      }
    }
    await page.screenshot({ path: `${SHOTS}/${phone.name}-${label.replace(/[^a-z0-9]+/gi, '-')}.png` });
  };
  const open = async (label: string, within: string, action: () => Promise<unknown>) => {
    try { await action(); await page.waitForSelector(within, { state: 'visible', timeout: 8000 }); }
    catch (e) { check(tag(`${label} opens`), false, String(e).split('\n')[0]!.slice(0, 140)); return false; }
    await mustHaveExit(label, within);
    return true;
  };

  await home();
  const notched = phone.insets.top + phone.insets.bottom + phone.insets.left + phone.insets.right > 0;
  check(tag(notched ? 'the page is the installed app with a notch' : 'the page is the installed app without a notch'), await page.evaluate((wantNotch) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.append(probe);
    const s = getComputedStyle(probe);
    const sum = parseFloat(s.paddingTop) + parseFloat(s.paddingBottom) + parseFloat(s.paddingLeft) + parseFloat(s.paddingRight);
    probe.remove();
    return (wantNotch ? sum > 50 : sum === 0) && document.documentElement.classList.contains('home-screen-app');
  }, notched));

  // The menu's own windows.
  await open('Settings', '#sheet-settings', () => page.click('#menu-settings'));
  await open('Tutorial list', '#sheet-tutorial', async () => { await page.evaluate(() => { document.getElementById('sheet-settings')!.scrollTop = 0; }); await page.click('#settings-tutorial'); });
  await home();
  await open('Report a problem (menu)', '.fb-glass:not([hidden])', () => page.locator('#menu-beta button').click());
  await home();
  await open('PLAY menu', '#play-menu', () => page.click('#menu-play'));
  await open('Practice match', '#levels', () => openMenuEntry(page, 'menu-new'));
  await home();
  await open('The Planet', '.online-world', async () => { await page.click('#menu-world'); await page.waitForTimeout(1500); });

  // A match and everything that opens over it.
  await home();
  await page.click('#menu-play');
  await page.waitForTimeout(400);
  await openMenuEntry(page, 'menu-new');
  await page.waitForTimeout(500);
  await page.click('#level-grid [data-difficulty="easy"]');
  await page.waitForFunction('!!window.__severgrow.state() && !window.__severgrow.busy()', null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  // One move first: Restart only asks "are you sure?" when there is something to lose.
  await page.evaluate(() => { const h = (window as any).__severgrow; const a = h.legal().find((x: any) => x.t === 'Draw'); if (a) h.playFor(a, 0); });
  await page.waitForTimeout(900);
  const pause = async () => { if (!(await page.locator('#sheet-menu').isVisible())) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); if (!(await page.locator('#sheet-menu').isVisible())) await page.click('#hud-menu'); await page.waitForTimeout(350); } };
  await open('Paused', '#sheet-menu', () => page.click('#hud-menu'));
  for (const [key, within] of [['RULES', '#futasaku-glass[data-mode="intel"]'], ['HISTORY', '#sheet-history'], ['REPORT', '.fb-glass:not([hidden])'], ['SETTINGS', '#sheet-settings'], ['RESTART', '#sheet-restart']] as const) {
    await pause();
    await open(`Paused > ${key}`, within, () => page.locator('#sheet-menu button:visible', { hasText: key }).first().click());
    await page.keyboard.press('Escape');
    await page.waitForTimeout(350);
  }

  // The end of a match: the result card's own keys, then the full result and the replay.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.evaluate(() => { document.querySelectorAll('.sheet:not([hidden]) [data-close]').forEach((b) => (b as HTMLElement).click()); });
  const t0 = Date.now();
  while (Date.now() - t0 < 150_000) {
    const s = await page.evaluate(() => { const h = (window as any).__severgrow; const st = h.state(); const l = h.legal(); return { over: !!st?.result, mine: st?.turnPlayer === 0, busy: h.busy(), n: l.length }; });
    if (s.over) break;
    if (s.busy || !s.n || !s.mine) { await page.waitForTimeout(60); continue; }
    await page.evaluate(() => { const h = (window as any).__severgrow; const l = h.legal(); const a = ['Draw', 'Sprout', 'EndAct', 'Discard'].map((k) => l.find((x: any) => x.t === k)).find(Boolean) ?? l[0]; h.playFor(a, 0); });
    await page.waitForTimeout(40);
  }
  const finished = await page.waitForSelector('#go-result', { state: 'visible', timeout: 30000 }).then(() => true, () => false);
  check(tag('the match reaches its result card'), finished);
  if (finished) {
    await page.waitForTimeout(1200);
    const keys = await page.evaluate((ins) => [...document.querySelectorAll<HTMLElement>('#gameover button')].filter((b) => b.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && b.getBoundingClientRect().width > 2)
      .map((b) => { const r = b.getBoundingClientRect(); return { name: b.id, box: [r.left, r.top, r.right, r.bottom].map(Math.round), clear: r.top >= ins.top - 0.5 && r.bottom <= innerHeight - ins.bottom + 0.5 && r.left >= ins.left - 0.5 && r.right <= innerWidth - ins.right + 0.5 }; }), phone.insets);
    const menuKey = keys.find((k) => k.name === 'go-menu');
    check(tag('the result card keeps BACK TO MENU inside the safe area'), !!menuKey?.clear, JSON.stringify(menuKey ?? keys.map((k) => k.name)));
    await open('Result details', '#go-result-sheet', () => page.click('#go-result'));
    await page.click('#go-result-close').catch(() => {});
    await page.waitForTimeout(350);
    await open('Replay', '#replay', () => page.click('#go-replay'));
  }
  check(tag('no page errors'), errors.length === 0, errors.slice(0, 2).join(' | '));
  await page.close();
}

await browser.close();
await fixture.close();
console.log(failed ? `\n${failed} check(s) FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
