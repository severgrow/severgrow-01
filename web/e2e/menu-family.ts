// ONE FAMILY OF MENUS (owner, 2026-12-22: "all buttons, menus, windows, text, titles, alignment,
// symmetry, design, submenus share the same FUTASAKU visual language"). Measured on the painted page
// at three sizes: every menu key keeps the main menu's own left and right edges, height and letters,
// so nothing jumps sideways from one menu to the next; every window's title is one size and sits on
// its window's centre line; and no list of tiles leaves one alone on its row.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { productFixture } from './helpers/product-fixture.js';
import { playedBefore } from './helpers/played-before.js';

const fixture = await productFixture();
const browser = process.env.PW_ENGINE === 'webkit'
  ? await webkit.launch()
  : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let checks = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail: unknown = '') => {
  checks++; if (!ok) failures.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : ` — ${JSON.stringify(detail)}`}`);
};
type Look = { title: { text: string; size: number; middle: number; centre: number } | null; keys: { top: number; left: number; right: number; height: number; size: number }[]; tiles: { left: number; right: number; top: number }[] };
const SCREENS: Record<string, { root: string; taps: string[] }> = {
  menu: { root: '#menu', taps: [] },
  play: { root: '#play-menu', taps: ['#menu-play'] },
  practice: { root: '#levels', taps: ['#menu-play', '#menu-new'] },
  online: { root: '#online-hub', taps: ['#menu-play', '#menu-online'] },
  join: { root: '#online-join', taps: ['#menu-play', '#menu-online', '#online-join-open'] },
  settings: { root: '#sheet-settings', taps: ['#menu-settings'] },
  experimental: { root: '#experimental', taps: ['#menu-play', '#menu-experimental'] },
  tutorial: { root: '#sheet-tutorial', taps: ['#menu-settings', '#settings-tutorial'] },
  report: { root: '#fb-report', taps: ['#menu-beta button'] },
  'sign in': { root: '#acct-email', taps: ['#menu-login'] },
  welcome: { root: '#acct-welcome', taps: ['#menu-play', '#menu-online'] },
  planet: { root: '#online-world-screen', taps: ['#menu-world'] },
};
try {
  for (const [width, height] of [[320, 568], [390, 844], [1440, 900]] as const) {
    const context = await browser.newContext({ viewport: { width, height }, ...(width < 700 ? { isMobile: true, hasTouch: true } : {}) });
    const page = await context.newPage();
    // The local build's server is not there; WebKit reports each refused request on this channel.
    page.on('pageerror', (e) => { if (!/due to access control checks/.test(e.message)) failures.push(`page error: ${e.message}`); });
    await playedBefore(page);
    await page.addInitScript(() => {
      (window as unknown as { __name: unknown }).__name = (fn: unknown) => fn;
      for (const ns of ['', 'futa05-test:', 'futa05:', 'futa04:'])
        localStorage.setItem(`${ns}severgrow.settings.v1`, JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, vibration: false, reduceMotion: true }));
    });
    const seen: Record<string, Look> = {};
    // The account windows exist only once the account service has answered; a stand-in says email works.
    // Only for them: a visitor with accounts meets the welcome before PLAY ONLINE.
    const json = (body: unknown) => ({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json', body: JSON.stringify(body) });
    for (const [name, screen] of Object.entries(SCREENS)) {
      const account = name === 'sign in' || name === 'welcome';
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      if (account) {
        await page.route('**/v1/auth/methods*', (r) => r.fulfill(json({ ok: true, email: true })));
        await page.route('**/auth/v1/settings*', (r) => r.fulfill(json({ external: { email: true, google: false } })));
      }
      await page.goto(`${fixture.origin}/test/`);
      await page.waitForFunction('window.__severgrow?.ready?.()');
      // A build without accounts has no sign-in window at all.
      if (account) await page.waitForFunction(() => document.body.classList.contains('acct-on'));
      for (const tap of screen.taps) await page.locator(tap).click();
      await page.locator(screen.root).waitFor({ state: 'visible' });
      await page.waitForTimeout(500);
      seen[name] = await page.evaluate((root): Look => {
        const at = document.querySelector<HTMLElement>(root)!;
        const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
        const px = (v: number) => Math.round(v * 10) / 10;
        const h = [...at.querySelectorAll('h2')].find(shown);
        const words = document.createRange(); if (h) words.selectNodeContents(h);
        const w = h && words.getBoundingClientRect();
        const pane = (h?.closest('.levels-inner, .online-inner, .sheet') ?? at).getBoundingClientRect();
        return {
          title: h && w ? { text: h.textContent!, size: px(parseFloat(getComputedStyle(h).fontSize)), middle: px(w.left + w.width / 2), centre: px(pane.left + pane.width / 2) } : null,
          keys: [...at.querySelectorAll<HTMLElement>('.menu-buttons .btn, .difficulty-tile')].filter(shown).filter((b) => b.offsetWidth > 120).map((b) => {
            const r = b.getBoundingClientRect(); return { top: px(r.top), left: px(r.left), right: px(r.right), height: px(r.height), size: px(parseFloat(getComputedStyle(b).fontSize)) };
          }),
          tiles: [...at.querySelectorAll('#tutorial-levels > *')].filter(shown).map((b) => { const r = b.getBoundingClientRect(); return { left: px(r.left), right: px(r.right), top: px(r.top) }; }),
        };
      }, screen.root);
    }
    const tag = `${width}x${height}`;
    const model = seen.menu!.keys[0]!;
    for (const [name, look] of Object.entries(seen)) {
      if (look.keys.length) check(`${tag} ${name}: every key is the main menu's key (edges, height, letters)`,
        // By the row: SIGN IN and SETTINGS share one, and together they run from edge to edge like every other key.
        look.keys.every((k) => k.height === model.height && k.size === model.size)
          && [...new Set(look.keys.map((k) => k.top))].map((top) => look.keys.filter((k) => k.top === top))
            .every((row) => Math.abs(Math.min(...row.map((k) => k.left)) - model.left) <= 0.6 && Math.abs(Math.max(...row.map((k) => k.right)) - model.right) <= 0.6), look.keys[0]);
      if (name !== 'menu') {
        check(`${tag} ${name}: "${look.title?.text}" sits on its window's centre line`, !!look.title && Math.abs(look.title.middle - look.title.centre) <= 1, look.title);
        check(`${tag} ${name}: the title is the one window-title size, in normal case`, look.title?.size === seen.play!.title!.size && look.title.text !== look.title.text.toUpperCase(), look.title?.size);
      }
    }
    const tiles = seen.tutorial!.tiles;
    const rows = [...new Set(tiles.map((t) => t.top))].map((top) => tiles.filter((t) => t.top === top));
    check(`${tag} tutorial: nine lessons, every row full from edge to edge`, tiles.length === 9 && rows.every((r) => r[0]!.left === rows[0]![0]!.left && r.at(-1)!.right === rows[0]!.at(-1)!.right), rows.map((r) => r.length));
    // The Planet's title and the wordmark share ONE top edge (owner, 2026-10-16), in ink: the drawn top
    // of the letters, not of their line. The back arrow sits on the title's middle line.
    await page.waitForTimeout(200);
    const head = await page.evaluate(() => {
      const h = document.querySelector('#online-world-title')!, style = getComputedStyle(h);
      const range = document.createRange(); range.selectNodeContents(h);
      const pen = document.createElement('canvas').getContext('2d')!; pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const m = pen.measureText('TP'), line = range.getBoundingClientRect().top + m.fontBoundingBoxAscent;
      const arrow = document.querySelector('#online-world-back svg')!.getBoundingClientRect(), mark = document.querySelector('#online-brand')!.getBoundingClientRect();
      return { ink: line - m.actualBoundingBoxAscent, middle: line - m.actualBoundingBoxAscent / 2, mark: mark.top, arrow: arrow.top + arrow.height / 2 };
    });
    check(`${tag} planet: the title and the wordmark share one top edge`, Math.abs(head.ink - head.mark) <= 1, head);
    check(`${tag} planet: the back arrow is on the title's line`, Math.abs(head.arrow - head.middle) <= 1.5, head);
    // ONE PLACE FOR THE MARK (owner, 2026-12-31: "symmetry, alignment, intentional design, across any game, any menu"):
    // before a match, in a match and on the Planet it keeps one middle line, and in a match it mirrors the menu key.
    const markLine = (id: string) => page.evaluate((q) => { const r = document.querySelector(q)!.getBoundingClientRect(); return { mid: r.top + r.height / 2, ink: innerWidth - r.right + r.height * 0.0846 }; }, id);
    const planet = await markLine('#online-brand');
    await page.goto(`${fixture.origin}/test/`);
    await page.waitForFunction('window.__severgrow?.ready?.()');
    await page.locator('#menu-play').click();
    await page.waitForTimeout(400);
    const play = await markLine('#hud-brand');
    await page.locator('#menu-new').click();
    await page.locator('.difficulty-tile').first().click();
    await page.waitForFunction('window.__severgrow.state() && !window.__severgrow.busy()');
    await page.waitForTimeout(400);
    const match = await markLine('#hud-brand');
    const key = await page.evaluate(() => { const g = document.querySelector<SVGGraphicsElement>('#hud-menu path')!, r = g.getBoundingClientRect(), half = parseFloat(getComputedStyle(g).strokeWidth) * g.getScreenCTM()!.d / 2; return { mid: r.top + r.height / 2, ink: r.left - half }; });
    check(`${tag} header: the mark is on the menu key's middle line, as far from its edge as the key's ink`, Math.abs(match.mid - key.mid) <= 0.6 && Math.abs(match.ink - key.ink) <= 0.6, { match, key });
    check(`${tag} header: the mark never moves from PLAY to a match to the Planet`, Math.abs(play.mid - match.mid) <= 0.6 && Math.abs(play.ink - match.ink) <= 0.6 && Math.abs(planet.mid - match.mid) <= 0.6, { play: play.mid, match: match.mid, planet: planet.mid });
    await context.close();
  }
} finally { await browser.close(); await fixture.close(); }
console.log(`${checks} checks, ${failures.length} failed`);
assert.deepEqual(failures, []);
