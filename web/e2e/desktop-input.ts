// THE DESKTOP MOUSE AND KEYBOARD in the built game (Steam pass D2 + D3, 2026-12-16;
// docs/look/DESKTOP-STEAM.md). web/tests/desk-mouse.test.ts and desk-keys.test.ts pin the rules; this
// suite proves them where the player meets them, at 1920x1080 with a mouse:
//   - every key answers the mouse with the same warm step and no frame;
//   - dragging or double-clicking paints no text selection; a right-click never opens the browser's
//     menu in the game, and in a match it cancels a pick without ever opening the match menu;
//   - icon keys and the piles explain themselves in a FUTASAKU tooltip with their key cap, the
//     browser's own title is held back while it shows and given back after;
//   - Esc leaves PLAY and the levels; the arrow keys walk the menu; H opens How to play; the pause
//     menu's key legend shows H and Esc;
//   - the desk window over the cockpit (2026-12-18): placed on the cockpit's inner edges, frameless,
//     its keys tabs, its Planet at rest, the score plate gone;
// and on a phone (390x844, touch) none of it applies: text is as selectable as before, a tap shows
// no tooltip and no key changes its look.
//
//   CHANNEL=futa05 VITE_FIND_OPPONENT=1 VITE_DUEL_API_URL=http://127.0.0.1:65530/functions/v1/duel \
//     VITE_SUPABASE_URL=http://127.0.0.1:65530 VITE_SUPABASE_ANON_KEY=local npm run web:build
//   PW_CHROMIUM=/opt/pw-browsers/chromium node --import tsx web/e2e/desktop-input.ts     (PW_ENGINE=webkit for the iPhone engine)
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';
import type { Page } from 'playwright-core';
import { CAMPAIGN_LEVELS } from '../../src/campaign/levels.js';
import { newGame } from '../../src/engine/index.js';
import { positionSave } from './position.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { productFixture } from './helpers/product-fixture.js';
import { playedBefore } from './helpers/played-before.js';

const SHOTS = process.env.SHOTS ?? 'docs/screens/desktop-input';
mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, note = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};

const fixture = await productFixture({ offlineApiPort: 65530 });
const ENGINE = process.env.PW_ENGINE === 'webkit' ? 'webkit' : 'chromium';
const browser = ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const SETTINGS = JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, speed: 'skip', autoSkip: false, confirmPolicy: 'always' });
const errors: string[] = [];
// A REQUEST CUT OFF BY LEAVING THE PAGE IS NOT THE PAGE'S ERROR (the rule web/e2e/back-gesture.ts
// set on 2026-12-06, as eight-details.ts uses it). When a page is left while one of its own requests
// is in flight, WebKit cancels it and reports "Fetch API cannot load <url> due to access control
// checks." as a page error. This suite leaves the menu on purpose for a seeded match while the menu
// asks the offline server for a guest (desktop-input-ios, 2026-12-16: /v1/guests). So exactly that
// line, for this suite's own API address or the menu's one read of its own index.html (is a newer build
// out? cut the same way on GitHub, 2026-12-31), on WebKit, and only while leaving on purpose, is not
// counted. Anything else still is.
let leaving = false;
const cutByLeaving = (message: string) => leaving && ENGINE === 'webkit' &&
  /^(?:\w*Error: )?Fetch API cannot load http:\s?\/\/?127\.0\.0\.1:(?:65530\/functions\/v1\/duel\/[\w./-]+|\d+\/index\.html) due to access control checks\.$/.test(message);
// And it lets the page finish loading first: left three seconds after opening on a slow machine, the
// sign-in part was still downloading, and WebKit reports the cancelled part as "Importing a module
// script failed." (desktop-input-ios, 2026-12-27, both branches; the build before did the same).
// (Playwright's own 'networkidle' is true for good once it was ever reached; these parts load later.)
const busy = new WeakMap<Page, { n: number; since: number }>();
const countLoads = (q: Page) => {
  const b = { n: 0, since: Date.now() }; busy.set(q, b);
  const on = (d: number) => () => { b.n = Math.max(0, b.n + d); b.since = Date.now(); };
  q.on('request', on(1)); q.on('requestfinished', on(-1)); q.on('requestfailed', on(-1));
};
const settled = async (q: Page) => {
  const b = busy.get(q); if (!b) return;
  for (const until = Date.now() + 15_000; Date.now() < until && (b.n > 0 || Date.now() - b.since < 800);) await q.waitForTimeout(50);
};
const leaveFor = async (q: Page, url: string) => {
  await settled(q);
  leaving = true;
  try { await q.goto(url); await q.waitForTimeout(300); } finally { leaving = false; }
};
// Re-opening the menu on a page that is already showing the game leaves that page on purpose, so it
// is the same rule (desktop-input-ios, CI e7f6b031: a re-open cut the menu's own /v1/world request,
// and the one page error was counted once per listener, three times). A page is watched once.
const watched = new WeakSet<Page>();
const open = async (p: Page) => {
  if (!watched.has(p)) {
    watched.add(p);
    countLoads(p);
    p.on('pageerror', (e) => { if (!cutByLeaving(String(e))) errors.push(String(e)); });
    await p.addInitScript((settings) => {
      (window as unknown as Record<string, unknown>).__name = (f: unknown) => f;
      localStorage.setItem('futa05:severgrow.settings.v1', settings);
    }, SETTINGS);
  }
  if (p.url().startsWith(fixture.origin)) await leaveFor(p, fixture.origin + '/');
  else await p.goto(fixture.origin + '/');
  await p.waitForFunction('window.__severgrow?.ready()', null, { timeout: 40000 });
  await p.waitForTimeout(1200);
};

// ---------------------------------------------------------------- desktop, 1920x1080, a mouse
const W = 1920, H = 1080;
const p = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await playedBefore(p);
await open(p);
const shadow = (sel: string) => p.evaluate((s) => getComputedStyle(document.querySelector(s)!).boxShadow, sel);
const visibleId = (sel: string) => p.evaluate((s) => {
  const e = [...document.querySelectorAll<HTMLElement>(s)].find((b) => b.id && !b.hidden && b.getClientRects().length);
  return e ? `#${e.id}` : null;
}, sel);

/**
 * Rest the mouse on a key and let its warm-up land. The wash glides in on the key's own 90ms
 * box-shadow transition; WebKit sometimes starts it a few frames late, and read mid-way the shadow
 * list is still interpolating (measured: 1 of 6 reads 300ms after the hover, desktop-input-ios). So
 * the read waits for the key's own transitions to finish (bounded), as a player's eye would.
 */
let hoverTook = '';
const hoverSettled = async (sel: string) => {
  await p.hover(sel);
  await p.waitForTimeout(300);
  // On a busy runner WebKit can start that transition later still: twice in CI the pause key (hovered
  // while the match is running) was read at rest with nothing running yet (7a5df42c, e7f6b031; never
  // locally in 26 tries, even with the suite's waits cut to a fifth). So the read waits, bounded, for
  // the warm step itself to land and its transition to end. A key that never warms still fails.
  // 1 Jan 2027: and it is the PAGE'S time that counts, in frames it drew, not the clock's. On GitHub the pause key at
  // 1920 x 1080 was hovered with its 90 ms warm-up still running 3.3 s later: a page that had hardly drawn since.
  // Sixty frames are a second on a real screen; the note says how many it took and how long they were.
  hoverTook = await p.evaluate((s) => new Promise<string>((done) => {
    const e = document.querySelector(s)!, from = performance.now(); let frames = 0;
    const look = () => {
      const warm = getComputedStyle(e).boxShadow.includes('999px') && e.getAnimations().every((a) => a.playState !== 'running');
      if (warm || frames++ >= 60) done(`${frames} frames in ${Math.round(performance.now() - from)} ms`); else requestAnimationFrame(look);
    };
    look();
  }), sel);
};
const hoverNote = async (sel: string) => `${hoverTook}; ` + await p.evaluate((s) => {
  const e = document.querySelector(s)!;
  return `${s} hover ${e.matches(':hover')} pressed ${e.getAttribute('data-pressed') ?? '-'} running ${e.getAnimations().length}`;
}, sel);

const rest = await shadow('#menu-play');
await hoverSettled('#menu-play');
check('a menu key warms under the mouse (the same material, one more wash of light)', rest !== await shadow('#menu-play') && (await shadow('#menu-play')).includes('999px'));
const plain = await visibleId('#menu .btn:not(.suggest):not(.link)');
if (plain) {
  await p.hover(plain); await p.waitForTimeout(300);
  check('a hovered key wears no frame', await p.evaluate((s) => getComputedStyle(document.querySelector(s)!).borderTopColor, plain) === 'rgba(0, 0, 0, 0)', plain);
}
await p.screenshot({ path: `${SHOTS}/menu-hover.png` });
// The menu's corners are one pair (D5, owner: "alignment and symmetry ... everything looks
// intentional"): the sound key top left and the full-screen key top right share one size (the
// header's factor: 44 x 1.2 x 1.25 = 66px here) and one inset, and neither wears a ring.
const corners = await p.evaluate(() => {
  const s = document.getElementById('menu-sound'), w = document.getElementById('app-window');
  if (!s || !w || !s.getClientRects().length || !w.getClientRects().length) return null;
  const a = s.getBoundingClientRect(), b = w.getBoundingClientRect();
  return { sound: [a.left, a.top, a.width, a.height].map(Math.round), win: [innerWidth - b.right, b.top, b.width, b.height].map(Math.round), ring: getComputedStyle(w).borderTopWidth };
});
if (corners) {
  check('the menu\'s corner keys are one pair: one size, one inset, mirrored', JSON.stringify(corners.sound) === JSON.stringify(corners.win) && corners.sound[2] === 66, JSON.stringify(corners));
  check('the menu\'s full-screen key wears no ring', corners.ring === '0px', corners.ring);
} else console.log('(no full-screen key on this engine\'s menu: the corner pair is not compared)');

const selectable = (page: Page) => page.evaluate(() => { const c = getComputedStyle(document.body) as CSSStyleDeclaration & { webkitUserSelect?: string }; return c.userSelect || c.webkitUserSelect || ''; });
check('the game\'s words are not selectable', await selectable(p) === 'none');
// Big screens: the menus grow only where the engine measures zoomed boxes as drawn (Chromium);
// WebKit reports them unzoomed, so there the menus keep their laptop size (player/big-ui.ts).
const bigUi = await p.evaluate(() => document.documentElement.style.getPropertyValue('--big-ui'));
check(ENGINE === 'webkit' ? 'WebKit: no big-screen zoom (its zoomed boxes would be mis-measured)' : 'Chromium: the menus grow with the screen', ENGINE === 'webkit' ? bigUi === '' : bigUi === '1.2', bigUi || 'none');
await p.dblclick('#menu-play', { force: true }).catch(() => 0);
await p.waitForTimeout(400);
check('a double-click selects nothing', await p.evaluate(() => getSelection()?.toString() ?? '') === '');
await open(p);

const noBrowserMenu = (sel: string) => p.evaluate((s) => {
  const el = document.querySelector(s)!;
  const r = el.getBoundingClientRect();
  const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5, button: 2 });
  el.dispatchEvent(ev);
  return ev.defaultPrevented;
}, sel);
await p.mouse.move(W / 2, 30);
check('right-click on the menu: no browser menu', await noBrowserMenu('#menu-play'));

const screens = () => p.evaluate(() => [...document.querySelectorAll<HTMLElement>('section.screen')].filter((s) => !s.hidden && s.getClientRects().length).map((s) => s.id).join(','));
// The screens are read when the board of screens has CHANGED TO what is expected, not after a pause
// that guesses how long a fold takes: on GitHub (2026-12-21) PLAY was still folding away 600 ms after
// Esc, the check read both screens, and the very next read said "menu". Five seconds is the limit
// that still fails when the screen never leaves.
const screensBecome = async (ok: (now: string) => boolean): Promise<string> => {
  const until = Date.now() + 5000;
  let now = await screens();
  while (!ok(now) && Date.now() < until) { await p.waitForTimeout(50); now = await screens(); }
  return now;
};
await p.click('#menu-play'); await p.waitForTimeout(500);
await p.keyboard.press('Escape');
const afterEsc = await screensBecome((now) => now === 'menu');
// 27 Dec: both screens still up 5 s after Esc, once, on GitHub; 57 of 57 here at every moment of the opening. The fold's
// own clock, read twice, tells a stalled machine (it barely moves) from a screen the game left up (no fold at all).
const foldClock = () => p.evaluate(() => document.getElementById('play-menu')!.getAnimations().map((a) => `${a.id || 'motion'} ${a.playState} ${Math.round(Number(a.currentTime))}ms`).join(', ') || 'no fold');
const stalled = afterEsc === 'menu' ? '' : `; fold: ${await foldClock()}, half a second on: ${await p.waitForTimeout(500).then(foldClock)}`;
check('Esc leaves PLAY for the menu', afterEsc === 'menu', afterEsc + stalled);
await p.click('#menu-play'); await p.waitForTimeout(500);
await p.click('#menu-new');
const levels = await screensBecome((now) => !['menu', 'play-menu'].includes(now) && !now.includes(','));
await p.keyboard.press('Escape');
const leftLevels = await screensBecome((now) => now !== levels && !now.includes(','));
check('Esc leaves the levels', leftLevels !== levels && !leftLevels.includes(','), `${levels} -> ${leftLevels}`);

// FOCUS FOLLOWS THE PLAYER (app/screen-focus.ts). By keyboard alone: Enter opens a screen and focus
// lands on its main key; Esc gives focus back to the key that opened it. A mouse gets no ring.
await open(p);
const focusNow = () => p.evaluate(() => {
  const a = document.activeElement as HTMLElement | null;
  if (!a || a === document.body || !a.getClientRects().length) return { id: '', on: '', primary: false, ring: false };
  return { id: a.id, on: a.closest('section.screen')?.id ?? '', primary: a.classList.contains('primary'), ring: a.matches(':focus-visible') };
});
await p.locator('#menu-play').focus();
await p.keyboard.press('Enter'); await p.waitForTimeout(500);
const landed = await focusNow();
check('Enter on PLAY: focus lands on the PLAY screen\'s main key, with its ring', landed.on === 'play-menu' && landed.primary && landed.ring, JSON.stringify(landed));
await p.screenshot({ path: `${SHOTS}/focus-play.png` });
await p.keyboard.press('Escape'); await p.waitForTimeout(600);
const returned = await focusNow();
check('Esc gives focus back to the PLAY key, with its ring', returned.id === 'menu-play' && returned.ring, JSON.stringify(returned));
await p.keyboard.press('Enter'); await p.waitForTimeout(500);
await p.keyboard.press('Escape'); await p.waitForTimeout(600);
check('...and again: the round trip repeats', (await focusNow()).id === 'menu-play', JSON.stringify(await focusNow()));
// A QUICK HAND: Esc, and Enter again the moment focus is back on the PLAY key, while PLAY is still
// folding away. The re-opened screen never had its `hidden` mark set, so nothing lifts; focus must
// follow all the same (it used to stay on nothing for the rest of the visit).
await p.keyboard.press('Enter'); await p.waitForTimeout(500);
await p.keyboard.press('Escape');
await p.waitForFunction(() => document.activeElement?.id === 'menu-play', null, { timeout: 5_000 });
const folding = await p.evaluate(() => !document.getElementById('play-menu')!.hidden);
await p.keyboard.press('Enter'); await p.waitForTimeout(600);
const quick = await focusNow();
check('Esc then Enter at once: focus still lands on the PLAY screen\'s main key', quick.on === 'play-menu' && quick.primary && quick.ring, `${JSON.stringify(quick)}; PLAY was ${folding ? 'still folding away' : 'already gone'}`);
await p.keyboard.press('Escape'); await p.waitForTimeout(600);
check('...and Esc gives it back to the PLAY key', (await focusNow()).id === 'menu-play', JSON.stringify(await focusNow()));
await p.mouse.move(W / 2, 30);
await p.click('#menu-play'); await p.waitForTimeout(500);
const clicked = await focusNow();
check('a click on PLAY puts no focus ring on the PLAY screen', clicked.on !== 'play-menu', JSON.stringify(clicked));
await p.click('#play-back'); await p.waitForTimeout(500);

await open(p);
// The first press counts once the PLAY key is the topmost thing at its middle (one of six runs side by
// side on 2026-12-27 pressed before that, and the press did nothing).
const onTop = () => p.evaluate(() => { const r = document.querySelector('#menu-play')!.getBoundingClientRect(); const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return at?.closest('#menu-play') ? '' : `covered by ${at?.id || at?.className || 'nothing'}`; });
for (let i = 0; i < 100 && await onTop() !== ''; i++) await p.waitForTimeout(100);
const covered = await onTop();
await p.keyboard.press('ArrowDown');
const f1 = await p.evaluate(() => document.activeElement?.id ?? '');
await p.keyboard.press('ArrowDown');
const f2 = await p.evaluate(() => document.activeElement?.id ?? '');
check('the arrow keys walk the menu keys', !!f1 && !!f2 && f1 !== f2, `${f1} -> ${f2}${covered ? `; PLAY ${covered}` : ''}; page has the keyboard: ${await p.evaluate(() => document.hasFocus())}`);
await p.keyboard.press('ArrowUp');
check('ArrowUp walks back', await p.evaluate(() => document.activeElement?.id ?? '') === f1);
await p.screenshot({ path: `${SHOTS}/menu-arrows.png` });

// SETTINGS FOR A COMPUTER (D4): no phone rows, a Display group, and a Keys sheet that returns to Settings.
await p.click('#menu-settings'); await p.waitForTimeout(900);
const shownRows = () => p.evaluate(() => [...document.querySelectorAll<HTMLElement>('#sheet-settings .sheet-body h3, #sheet-settings .sheet-body .row')]
  .filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none').map((e) => e.id || e.textContent!.trim()));
const deskRows = await shownRows();
check('Settings on a computer: no Vibration, no PHONE group', !deskRows.includes('vibration-row') && !deskRows.some((r) => /^phone/i.test(r)), deskRows.join(','));
check('Settings on a computer: a Display group with Full screen and Keys', deskRows.includes('fullscreen-row') && deskRows.includes('settings-keys') && deskRows.some((r) => /^display$/i.test(r)), deskRows.join(','));
// A sheet's close key sits on its title's centre line (D5): the glyph's ink against the title's box.
const closeOnTitle = (sheet: string) => p.evaluate((sheet) => {
  const s = document.querySelector(sheet)!;
  const title = s.querySelector('.sheet-head > h2')!.getBoundingClientRect();
  let t = Infinity, b = -Infinity;
  for (const path of s.querySelectorAll<SVGGraphicsElement>('.sheet-head > .icon-only:last-child path')) {
    const r = path.getBoundingClientRect(); t = Math.min(t, r.top); b = Math.max(b, r.bottom);
  }
  return (t + b) / 2 - (title.top + title.height / 2);
}, sheet);
// Tab stays inside the open window (D6): it never walks out onto the menu behind Settings.
const outside: string[] = [];
for (let i = 0; i < 24; i++) {
  await p.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab');
  const where = await p.evaluate(() => { const a = document.activeElement; return a && document.getElementById('sheet-settings')!.contains(a) ? '' : `${a?.tagName.toLowerCase()}#${a?.id}`; });
  if (where) outside.push(where);
}
check('Tab and Shift+Tab stay inside Settings (never the menu behind it)', outside.length === 0, outside.slice(0, 4).join(', '));
const settingsClose = await closeOnTitle('#sheet-settings');
check('Settings: the close key sits on the title\'s centre line', Math.abs(settingsClose) <= 1, settingsClose.toFixed(2));
await p.click('#settings-keys'); await p.waitForTimeout(900);
const keysClose = await closeOnTitle('#sheet-keys');
check('Keys: the close key sits on the title\'s centre line', Math.abs(keysClose) <= 1, keysClose.toFixed(2));
const keysSheet = await p.evaluate(() => {
  const s = document.getElementById('sheet-keys')!;
  const r = s.getBoundingClientRect();
  return { open: !s.hidden, rows: s.querySelectorAll('.keys-row').length, inside: r.top >= 0 && r.bottom <= innerHeight };
});
check('Keys opens a sheet listing every key, inside the window', keysSheet.open && keysSheet.rows >= 14 && keysSheet.inside, JSON.stringify(keysSheet));
await p.screenshot({ path: `${SHOTS}/keys.png` });
await p.keyboard.press('Escape'); await p.waitForTimeout(900);
check('Esc on Keys goes back to Settings, on the Keys row', await p.evaluate(() => !document.getElementById('sheet-settings')!.hidden && document.getElementById('sheet-keys')!.hidden === true && document.activeElement?.id === 'settings-keys'));
await p.keyboard.press('Escape'); await p.waitForTimeout(900);
check('Esc again closes Settings', await p.evaluate(() => document.getElementById('sheet-settings')!.hidden === true));

// A match.
await p.mouse.move(5, H - 5);
await p.click('#menu-play'); await p.waitForTimeout(400);
// THE MARK STAYS PUT (D5): the corner mark on PLAY is the match header's mark, same size, same place.
const markBox = () => p.evaluate(() => {
  const e = document.getElementById('hud-brand');
  if (!e || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden' || getComputedStyle(e).display === 'none') return null;
  const r = e.getBoundingClientRect();
  return { l: r.left, t: r.top, r: r.right, b: r.bottom };
});
await p.waitForTimeout(400);
const playMark = await markBox();
await p.screenshot({ path: `${SHOTS}/play-mark.png`, clip: { x: 0, y: 0, width: W, height: 160 } });
await p.click('#menu-new'); await p.waitForTimeout(500);
await p.locator('.difficulty-tile').first().click();
await p.waitForFunction(() => document.querySelector('#hand [data-card]'), null, { timeout: 30000 });
await p.waitForFunction(() => { const r = document.getElementById('starter-lottery'); return !r || r.hidden || !r.getClientRects().length; }, null, { timeout: 20000 }).catch(() => 0);
await p.waitForTimeout(1500);
check('right-click on the board: no browser menu', await noBrowserMenu('#board'));
check('right-click on the hand: no browser menu', await noBrowserMenu('#hand'));

/** My turn, nothing moving: the opponent's thrown card cannot land under the pointer mid-check. The lamp says whose turn
 *  it is only once the opening ritual has gone: on a slow machine it lay over every key when a check began (CI 162736481407). */
const idle = () => p.waitForFunction(() => { const h = (window as any).__severgrow; return h && !h.busy() && h.state()?.actor === 0 && document.body.dataset.turn === 'you'; }, undefined, { timeout: 60_000 });
// THE TOOLTIPS ARE READ ON MY TURN, WITH THE BOARD STILL (2026-12-18). When the opponent started,
// its throw landed while the pointer rested on the draw pile, and the tip that came was the throw
// pile's (desktop-input-ios, CI cbe8fab6 and 71e0cfca: "Throw pile: 1 card ... T").
await idle();
const key = (await p.locator('#hand-sort').isVisible()) ? '#hand-sort' : '#futa04-help-button';
const title = await p.evaluate((s) => document.querySelector(s)!.getAttribute('title'), key);
// THE REST IS MEASURED ON THE PAGE'S OWN CLOCK (2026-12-18). This check read "no tip 150 ms after the
// hover" from the test's clock, so a CI runner that stalled the page for ~300 ms let the 450 ms rest
// run out before the look arrived (desktop-input, CI 50278125083). Now: start cold (the pointer on no
// key and the 600 ms warm window closed), then the tip must appear no sooner than the rest after the
// pointer reached the key, by the page's clock, whatever the runner's speed.
const quiet = await p.evaluate(`(() => {
  const hosts = '[title]:not([title=""]), [aria-keyshortcuts]';
  for (let y = 20; y < innerHeight; y += 40) for (let x = 20; x < innerWidth; x += 40) {
    const el = document.elementFromPoint(x, y);
    if (el && !el.closest(hosts)) return { x, y, on: el.id || el.tagName };
  }
  return null;
})()`) as { x: number; y: number } | null;
// Cold means: no tip up for 700 ms in a row by the page's clock. A fixed 700 ms from here let an earlier key's tip
// arrive late on a stalled machine and be read as this key's (CI 159520347454: shown 745 ms BEFORE the pointer came).
if (quiet) {
  await p.mouse.move(quiet.x, quiet.y);
  await p.evaluate(`new Promise((done) => { let since = performance.now(); const end = since + 15000; const look = () => {
    const now = performance.now(); if (document.querySelector('#desk-tip[data-on]')) since = now;
    if (now - since >= 700 || now > end) done(true); else setTimeout(look, 40); }; look(); })`);
}
await p.evaluate(`(() => {
  const key = ${JSON.stringify(key)};
  window.__tipOver = null; window.__tipShown = null; window.__tipLog = [];
  // (What the pointer met and what each tip said, so that a failure names its own cause.)
  const at = (what) => window.__tipLog.length < 24 && window.__tipLog.push(Math.round(performance.now()) + ' ' + what);
  document.addEventListener('pointerover', (e) => {
    const h = e.target instanceof Element ? e.target.closest('[id]') : null; at('over ' + (h ? h.id : '?') + ' ' + Math.round(e.clientX) + ',' + Math.round(e.clientY));
    if (window.__tipOver === null && e.target instanceof Element && e.target.closest(key)) window.__tipOver = performance.now();
  }, { capture: true });
  new MutationObserver(() => {
    const tip = document.querySelector('#desk-tip[data-on]'); if (tip) at('tip "' + tip.textContent + '"');
    if (window.__tipShown === null && document.querySelector('#desk-tip[data-on]')) window.__tipShown = performance.now();
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-on'] });
})()`);
await p.hover(key); await p.waitForTimeout(150);
const arrival = await p.evaluate(`({ over: window.__tipOver, shown: window.__tipShown, log: window.__tipLog })`) as { over: number | null; shown: number | null; log: string[] };
check('no tooltip before the pointer rests', !!quiet && arrival.over !== null && (arrival.shown === null || arrival.shown - arrival.over >= 400), JSON.stringify({ quiet, ...arrival }));
check('the browser\'s own title is held back while the pointer is on the key', await p.evaluate((s) => !document.querySelector(s)!.hasAttribute('title'), key));
await p.waitForTimeout(750);
const tip = await p.evaluate(() => {
  const t = document.querySelector<HTMLElement>('#desk-tip[data-on]');
  if (!t) return null;
  const r = t.getBoundingClientRect();
  return { text: t.innerText.replace(/\s+/g, ' ').trim(), caps: [...t.querySelectorAll('kbd')].map((k) => k.textContent), x: r.left, y: r.top, w: r.width, h: r.height, filter: getComputedStyle(t).backdropFilter };
});
check(`${key} shows its FUTASAKU tooltip with its key cap`, !!tip && tip.caps.length > 0 && tip.text.length > 2, JSON.stringify(tip));
check('the tooltip speaks to a mouse ("Click", never "Tap")', !!tip && !/\bTap\b/.test(tip.text), tip?.text);
check('the tooltip is inside the window', !!tip && tip.x >= 0 && tip.y >= 0 && tip.x + tip.w <= W && tip.y + tip.h <= H);
check('the tooltip is no blur layer', !tip || tip.filter === 'none' || tip.filter === '');
await p.screenshot({ path: `${SHOTS}/tooltip.png` });
await p.mouse.move(W / 2, 40); await p.waitForTimeout(300);
check('the title is given back when the pointer leaves', await p.evaluate((s) => document.querySelector(s)!.getAttribute('title'), key) === title);
check('the tooltip leaves with the pointer', await p.evaluate(() => !document.querySelector('#desk-tip[data-on]')));
await p.hover('#deck'); await p.waitForTimeout(800);
const deck = await p.evaluate(() => document.querySelector<HTMLElement>('#desk-tip[data-on]')?.innerText.replace(/\s+/g, ' ').trim() ?? '');
check('the draw pile names itself and its key D', /D$/.test(deck), deck);
await p.mouse.move(W / 2, 40); await p.waitForTimeout(300);

const picked = () => p.evaluate(() => { const s = (window as unknown as { __severgrow: { sel(): { card: unknown; kind: unknown; hex: unknown } | null } }).__severgrow.sel(); return !!s && (s.card != null || s.kind != null || s.hex != null); });
await p.evaluate(() => (window as unknown as { __severgrow: { pickKind(k: string): void } }).__severgrow.pickKind('sprout'));
await p.waitForTimeout(300);
const was = await picked();
const side = await p.evaluate(() => { const r = document.querySelector('#game')!.getBoundingClientRect(); return { x: r.left + 30, y: r.top + r.height / 2 }; });
await p.mouse.click(side.x, side.y, { button: 'right' }); await p.waitForTimeout(400);
check('a right-click cancels what is picked', was && !(await picked()), `picked before: ${was}`);
await p.mouse.click(side.x, side.y, { button: 'right' }); await p.waitForTimeout(400);
check('a right-click never opens the match menu', await p.evaluate(() => !document.querySelector('#sheet-menu:not([hidden])')));

// THE DESK WINDOW (owner, 2026-12-18, replacing the D1 score plate: "led display was supposed to do
// that ... in the space above the cockpit design a window"): one dark glass over the cockpit's own
// inner edges, between the header and the draw piles at their biggest, with no frame; its keys are
// tabs; the Planet in it rests; the score and the turn are the LED's, and no plate is left.
type DeskRead = { shown: boolean; fit: string; x: number; y: number; w: number; h: number; border: string; filter: string;
  kicker: string; panes: string; pane: string; inLeft: number; inRight: number; cockpitTop: number; pileTop: number; hudBottom: number;
  plate: boolean; led: string; ledShown: boolean };
const desk = () => p.evaluate(`(() => {
  const el = document.getElementById('desk-window');
  const r = el && el.getBoundingClientRect();
  const cs = el ? getComputedStyle(el) : null;
  const box = document.getElementById('futa04-box');
  const b = box.getBoundingClientRect(), bs = getComputedStyle(box);
  const pile = box.querySelector(':scope > .piles > .pile');
  const scale = pile ? (parseFloat(getComputedStyle(pile).getPropertyValue('--draw-pile-scale')) || 1.2532) : 1;
  const led = document.getElementById('smart-led-text');
  return {
    shown: !!el && !el.hidden && cs.display !== 'none' && r.width > 0,
    fit: el ? el.dataset.fit || '' : '',
    x: r ? r.left : 0, y: r ? r.top : 0, w: r ? r.width : 0, h: r ? r.height : 0,
    border: cs ? cs.borderTopWidth + ' ' + cs.outlineStyle : '',
    filter: cs ? (cs.backdropFilter || cs.webkitBackdropFilter || 'none') : '',
    kicker: (el && el.querySelector('.dw-kicker') ? el.querySelector('.dw-kicker').textContent : '').trim(),
    panes: el ? el.dataset.panes || '' : '',
    pane: document.documentElement.dataset.deskPane || '',
    inLeft: b.left + parseFloat(bs.paddingLeft), inRight: b.right - parseFloat(bs.paddingRight),
    cockpitTop: b.top,
    pileTop: pile ? pile.getBoundingClientRect().bottom - pile.offsetHeight * scale * 1.035 : b.top,
    hudBottom: Math.max(...['.game > .hud', '#hud-rail', '#hud-brand'].map((q) => { const m = document.querySelector(q); const mr = m && m.getBoundingClientRect(); return mr && mr.height > 0 && mr.top < innerHeight / 3 ? mr.bottom : 0; })),
    plate: !!document.getElementById('match-plate'),
    led: led ? (led.textContent || '').trim() : '',
    ledShown: !!led && led.getClientRects().length > 0,
  };
})()`) as Promise<DeskRead>;
// SHUT UNTIL ASKED FOR (owner, 2026-12-31: "closable and closed by default - its too distracting"): a match starts
// with one mark in the corner, in line with the full-screen one, and nothing of the window is built.
const shut = await p.evaluate(`(() => { const m = document.getElementById('hud-desk'), r = m && m.getBoundingClientRect(), f = document.getElementById('hud-window').getBoundingClientRect(), w = document.getElementById('desk-window');
  return { mark: !!m && !m.hidden && r.width >= 44 && r.height >= 44, inLine: !!m && Math.abs(r.top - f.top) < 1 && r.right <= f.left, expanded: m && m.getAttribute('aria-expanded'),
    shown: !!w && getComputedStyle(w).display !== 'none', built: !!w && w.querySelectorAll('.dw-pane > *').length, pane: document.documentElement.dataset.deskPane || '' }; })()`) as Record<string, unknown>;
check('a match starts with the window shut: one mark in the corner, nothing built', shut.mark === true && shut.inLine === true && shut.expanded === 'false' && !shut.shown && shut.built === 0 && shut.pane === '', JSON.stringify(shut));
await p.click('#hud-desk'); await p.waitForTimeout(400);
// (measured where they rest: on a slow machine the window is still easing in after 400 ms, and the cockpit still sliding down to make room)
await p.waitForFunction(() => { const dock = document.getElementById('dock')!; return [document.getElementById('desk-window')!, dock].every((e) => e.getAnimations().length === 0) && !('glide' in dock.dataset); });
const dw = await desk();
check('the desk window shows on a 1920 x 1080 computer', dw.shown && dw.fit === '1', JSON.stringify(dw));
check('the window stands on the cockpit\'s own inner edges', Math.abs(dw.x - dw.inLeft) <= 1 && Math.abs(dw.x + dw.w - dw.inRight) <= 1, `${dw.x}..${dw.x + dw.w} vs ${dw.inLeft}..${dw.inRight}`);
check('the window is clear of the header, the cockpit and the piles at their biggest', dw.y >= dw.hudBottom && dw.y + dw.h <= Math.min(dw.cockpitTop, dw.pileTop) + 0.5,
  `${dw.y}..${dw.y + dw.h} between ${dw.hudBottom} and ${Math.min(dw.cockpitTop, dw.pileTop)}`);
check('the window wears no frame and is no blur layer', dw.border === '0px none' && (dw.filter === 'none' || dw.filter === ''), `${dw.border} / ${dw.filter}`);
check('the window names the kind of match', /^PRACTICE\b/i.test(dw.kicker), dw.kicker);
check('a practice match offers the Planet and the global chat, and opens on one of them', /\bplanet\b/.test(dw.panes) && /\bworld\b/.test(dw.panes) && dw.panes.split(' ').includes(dw.pane), `${dw.panes} -> ${dw.pane}`);
check('the score plate is gone; the LED carries the read-out', !dw.plate && dw.ledShown && dw.led.length > 0, `plate ${dw.plate}, LED "${dw.led}"`);

// The keys are tabs: a click shows its pane, the arrow keys walk them, and only the shown one is in
// the Tab order.
const tabs = async (id: string) => { await p.click(`#dw-key-${id}`); await p.waitForTimeout(250);
  return p.evaluate(`(() => ({ pane: document.documentElement.dataset.deskPane || '',
    sel: [...document.querySelectorAll('#desk-window .dw-key')].filter((k) => k.getAttribute('aria-selected') === 'true').map((k) => k.dataset.pane).join(','),
    tab: [...document.querySelectorAll('#desk-window .dw-keys .dw-key')].filter((k) => k.tabIndex === 0).map((k) => k.dataset.pane).join(','),
    shown: [...document.querySelectorAll('#desk-window .dw-pane')].filter((h) => !h.hidden).map((h) => h.dataset.pane).join(',') }))()`) as Promise<{ pane: string; sel: string; tab: string; shown: string }>; };
const toWorld = await tabs('world');
check('the global chat key shows the global chat, alone', toWorld.pane === 'world' && toWorld.sel === 'world' && toWorld.tab === 'world' && toWorld.shown === 'world', JSON.stringify(toWorld));
check('the global chat moved into the window', await p.evaluate(`!!document.querySelector('#dw-pane-world #online-world-chat-panel[data-desk="true"]')`));
await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(250);
check('the arrow keys walk the window\'s keys', await p.evaluate(`document.documentElement.dataset.deskPane === 'planet' && document.activeElement?.id === 'dw-key-planet'`));
// ...and it shuts three ways: its own key, Escape inside it, the mark. The keyboard goes back to the mark.
for (const [how, act] of [['its close key', () => p.click('.dw-close')], ['Escape', () => p.keyboard.press('Escape')], ['the mark', () => p.click('#hud-desk')]] as const) {
  await act(); await p.waitForTimeout(250);
  const away = await p.evaluate(`({ shown: getComputedStyle(document.getElementById('desk-window')).display !== 'none', pane: document.documentElement.dataset.deskPane || '', at: document.activeElement && document.activeElement.id, menu: !!document.querySelector('#sheet-menu:not([hidden])') })`) as Record<string, unknown>;
  check(`the window shuts with ${how}`, !away.shown && away.pane === '' && away.at === 'hud-desk' && !away.menu, JSON.stringify(away));
  await p.click('#hud-desk'); await p.waitForTimeout(250);
}
check('opened again it is on the page it was left on', await p.evaluate(`document.documentElement.dataset.deskPane === 'planet'`));
await p.mouse.move(W / 2, 40);
// The Planet in the window drifts not, and at rest asks for no frame (the settled Planet rule,
// docs/PERFORMANCE-RELIABILITY-2026-11.md): requestAnimationFrame is counted for 3 s at rest.
await idle(); await p.waitForTimeout(2500);
const frames = await p.evaluate(`new Promise((done) => {
  const real = window.requestAnimationFrame.bind(window); let n = 0;
  window.requestAnimationFrame = (f) => { n++; return real(f); };
  setTimeout(() => { window.requestAnimationFrame = real; done(n); }, 3000);
})`) as number;
check('with the Planet in the window, the resting match asks for no frame', frames === 0, `${frames} frames in 3 s`);
await p.screenshot({ path: `${SHOTS}/desk-window.png` });

// THE BLOOM COMBINATIONS OPEN OVER THE WINDOW (owner, 2026-12-22: "the new desktop window covers the
// bloom combinations"): a saved hand with seven of them, every one in sight and under the mouse, and the
// window's own keys still take a click.
{
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const q = await c.newPage();
  await playedBefore(q);
  q.on('pageerror', (e) => { if (!/due to access control checks/.test(String(e))) errors.push(String(e)); });
  const start = newGame(11);
  const card = (id: number, suit: number, rank: number) => ({ id, suit, rank });
  const hand = [...[5, 6, 7, 8, 9].map((r, i) => card(900 + i, 0, r)), ...[1, 2, 3].map((r, i) => card(910 + i, 1, r))];
  const save = positionSave({ state: { ...start, phase: 'ACT', actor: 0, turnPlayer: 0, hands: [hand, start.hands[1]] } } as unknown as Parameters<typeof positionSave>[0]);
  await q.addInitScript(({ save: text, settings }) => {
    (window as unknown as Record<string, unknown>).__name = (fn: unknown) => fn;
    for (const x of ['', 'futa05-test:', 'futa05:', 'main2:']) {
      localStorage.setItem(`${x}severgrow.save.v7`, typeof text === 'string' ? text : JSON.stringify(text));
      localStorage.setItem(`${x}severgrow.settings.v1`, settings);
    }
  }, { save, settings: SETTINGS });
  await q.goto(`${fixture.origin}/test/`);
  await q.waitForFunction('window.__severgrow?.ready?.()');
  await resumeSavedGame(q);
  await q.locator('#hud-desk').click({ timeout: 20_000 });
  await q.waitForSelector('#desk-window .dw-key', { state: 'visible', timeout: 20_000 });
  await q.locator('#smart-bloom-button').click();
  await q.waitForSelector('#smart-bloom-selector:not([hidden])');
  const tray = await q.evaluate(() => {
    const owner = (el: Element) => { const r = el.getBoundingClientRect(); const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!at && (el === at || el.contains(at)); };
    const list = document.querySelector<HTMLElement>('#smart-bloom-selector')!;
    const window_ = document.querySelector('#desk-window')!.getBoundingClientRect();
    return {
      choices: list.children.length, seen: [...list.children].filter(owner).length,
      sideways: list.scrollWidth - list.clientWidth, over: list.getBoundingClientRect().top < window_.bottom,
      keys: [...document.querySelectorAll('#desk-window .dw-key')].every(owner),
    };
  });
  check('every Bloom combination shows over the desk window, and can be clicked', tray.over && tray.choices >= 5 && tray.seen === tray.choices && tray.sideways <= 1, JSON.stringify(tray));
  check('the desk window\'s keys still take the mouse', tray.keys);
  await q.screenshot({ path: `${SHOTS}/bloom-over-window.png` });
  await c.close();
}

// A whole turn of mine, then the opponent's: the window holds still; the LED follows.
const play = (code: string) => p.evaluate((c) => {
  const h = (window as any).__severgrow;
  const a = h.legal().find(new Function('a', `return ${c}`));
  if (a) h.playFor(a, 0);
  return !!a;
}, code);
await idle();
for (const code of ["a.t==='Draw'", "a.t==='Sprout'", "a.t==='EndAct'", "a.t==='Discard'"]) {
  await play(code); await p.waitForTimeout(400);
  if (code !== "a.t==='Discard'") await idle();
}
await idle(); await p.waitForTimeout(1500);
const after = await desk();
check('after a whole turn each, the window has not moved and still shows the Planet', after.shown && after.y === dw.y && after.h === dw.h && after.pane === 'planet', `${after.y}/${after.h} vs ${dw.y}/${dw.h}, ${after.pane}`);

// THE DESKTOP HEADER (D5): the menu key, the corner mark and the full-screen key grow by one factor,
// the screen's (--big-size) and a quarter more on a computer (owner, 2026-12-16: "logo, menu button,
// etc could be bigger"); the mark still drawn from the menu key's ink, the rail still under it. And the
// two corners mirror each other (owner: "alignment and symmetry ... everything looks intentional"):
// the mark's ink ends as far from the right edge as the menu glyph's ink starts from the left, both
// inks share one centre line, and the full-screen glyph's ink ends on the mark's ink.
const header = (q: Page) => q.evaluate(() => {
  const b = (s: string) => { const e = document.querySelector<HTMLElement>(s); return e && e.getClientRects().length ? e.getBoundingClientRect() : null; };
  /** The painted extent of an SVG's strokes (their boxes, widened by half the stroke). */
  const inkOf = (svg: Element | null | undefined) => {
    const parts = svg ? [...svg.querySelectorAll<SVGGraphicsElement>('path, rect')] : [];
    if (!parts.length) return null;
    const boxes = parts.map((el) => { const r = el.getBoundingClientRect(); const m = el.getScreenCTM(); const half = (parseFloat(getComputedStyle(el).strokeWidth) || 0) * (m ? Math.hypot(m.a, m.b) : 1) / 2; return { l: r.left - half, t: r.top - half, r: r.right + half, b: r.bottom + half }; });
    return { l: Math.min(...boxes.map((x) => x.l)), t: Math.min(...boxes.map((x) => x.t)), r: Math.max(...boxes.map((x) => x.r)), b: Math.max(...boxes.map((x) => x.b)) };
  };
  const menu = b('#hud-menu'), brand = b('#hud-brand'), win = b('#hud-window'), rail = b('#hud-rail');
  const menuInk = inkOf(document.querySelector('#hud-menu .i svg') ?? document.querySelector('#hud-menu .i'));
  const winInk = inkOf(document.querySelector('#hud-window svg'));
  // plain-wordmark.svg: the ink is inset 56/662 of the mark's height on the right and centred in its box
  const brandInkRight = brand ? brand.right - brand.height * (56 / 662) : 0;
  return { big: parseFloat(document.documentElement.style.getPropertyValue('--big-size')) || 1, quad: document.documentElement.dataset.quad === '1', w: innerWidth,
    menu: menu?.width ?? 0, menuH: menu?.height ?? 0, brand: brand?.height ?? 0, brandBottom: brand?.bottom ?? 0, win: win?.width ?? null, railTop: rail?.top ?? null,
    menuInkLeft: menuInk?.l ?? 0, menuInkMid: menuInk ? (menuInk.t + menuInk.b) / 2 : 0, brandInkRight, brandMid: brand ? brand.top + brand.height / 2 : 0,
    winInkRight: winInk?.r ?? null };
});
const headerChecks = (at: string, hd: Awaited<ReturnType<typeof header>>, big: number) => {
  const k = big * 1.25;
  check(`${at}: the header grows by the screen's factor ${big}, and a quarter more on a computer`, hd.quad && Math.abs(hd.big - big) < 0.01, `${hd.big} quad ${hd.quad}`);
  check(`${at}: the menu key is ${Math.round(44 * k)}px square`, Math.abs(hd.menu - 44 * k) <= 1 && Math.abs(hd.menuH - 44 * k) <= 1, `${hd.menu}x${hd.menuH}`);
  // branding.ts draws the mark from the glyph's measured ink, which comes out at half the menu key's
  // height on a laptop (22 of 44 px at 1440 x 900): the same half at every size means it followed.
  check(`${at}: the corner mark grows with the menu key`, hd.brand > 0 && Math.abs(hd.brand / hd.menuH - 0.5) < 0.03, `${hd.brand} / ${hd.menuH}`);
  check(`${at}: the full-screen key grows with it`, hd.win === null || Math.abs(hd.win - 44 * k) <= 1, String(hd.win));
  check(`${at}: the rail still starts under the mark`, hd.railTop === null || hd.railTop >= hd.brandBottom - 1, `${hd.railTop} vs ${hd.brandBottom}`);
  check(`${at}: the mark ends as far from the right edge as the menu glyph starts from the left`, hd.menuInkLeft > 0 && Math.abs((hd.w - hd.brandInkRight) - hd.menuInkLeft) <= 1, `${(hd.w - hd.brandInkRight).toFixed(1)} vs ${hd.menuInkLeft.toFixed(1)}`);
  check(`${at}: the mark and the menu glyph share one centre line`, Math.abs(hd.brandMid - hd.menuInkMid) <= 1, `${hd.brandMid.toFixed(1)} vs ${hd.menuInkMid.toFixed(1)}`);
  check(`${at}: the full-screen glyph ends on the mark`, hd.winInkRight === null || Math.abs(hd.winInkRight - hd.brandInkRight) <= 1, `${hd.winInkRight?.toFixed(1)} vs ${hd.brandInkRight.toFixed(1)}`);
};
/**
 * The same mirror read off the PICTURE, so it does not lean on the wordmark's measured bearing: in
 * each corner's box, the columns and rows where the glyph is at least half as bright as its own
 * brightest pixels (half coverage, so the dim menu glyph and the cream mark are judged alike). The
 * backdrop's stars can sit inside a key's box, as bright as the dim menu glyph: "brightest" is the
 * 12th brightest pixel (no star is that big), and only patches of 12 pixels or more are ink.
 */
const paintedInk = async (q: Page) => {
  const boxes = await q.evaluate(() => {
    const b = (s: string) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && r.width ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; };
    return { menu: b('#hud-menu'), brand: b('#hud-brand'), win: b('#hud-window') };
  });
  const bottom = Math.ceil(Math.max(...[boxes.menu, boxes.brand, boxes.win].map((r) => (r ? r.y + r.h : 0)))) + 2;
  const png = await q.screenshot({ clip: { x: 0, y: 0, width: q.viewportSize()!.width, height: bottom } });
  writeFileSync(`${SHOTS}/header-ink-${q.viewportSize()!.width}.png`, png);
  const shot = png.toString('base64');
  return q.evaluate(async ({ shot, boxes }) => {
    const image = new Image(); image.src = `data:image/png;base64,${shot}`; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d', { willReadFrequently: true })!; context.drawImage(image, 0, 0);
    const scale = image.width / innerWidth;
    const ink = (box: { x: number; y: number; w: number; h: number } | null) => {
      if (!box) return null;
      const x0 = Math.round(box.x * scale), y0 = Math.round(box.y * scale), w = Math.round(box.w * scale), h = Math.round(box.h * scale);
      const d = context.getImageData(x0, y0, w, h).data;
      const lum = (i: number) => Math.max(d[i]!, d[i + 1]!, d[i + 2]!);
      const all: number[] = [];
      for (let i = 0; i < d.length; i += 4) all.push(lum(i));
      const sorted = [...all].sort((a, b) => a - b);
      const min = Math.round(12 * scale * scale);
      const lo = sorted[0]!, hi = sorted[Math.max(0, sorted.length - min)]!;
      if (hi - lo < 20) return null;
      const cut = lo + (hi - lo) / 2;
      // Label the bright patches (4-connected) and keep the ones of glyph size.
      const seen = new Uint8Array(w * h);
      let l = w, r = -1, t = h, bt = -1;
      for (let start = 0; start < w * h; start++) {
        if (seen[start] || all[start]! < cut) continue;
        const patch: number[] = [start]; seen[start] = 1;
        for (let k = 0; k < patch.length; k++) {
          const at = patch[k]!, x = at % w, y = (at - x) / w;
          for (const n of [x > 0 ? at - 1 : -1, x < w - 1 ? at + 1 : -1, y > 0 ? at - w : -1, y < h - 1 ? at + w : -1]) {
            if (n >= 0 && !seen[n] && all[n]! >= cut) { seen[n] = 1; patch.push(n); }
          }
        }
        if (patch.length < min) continue;
        for (const at of patch) { const x = at % w, y = (at - x) / w; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); bt = Math.max(bt, y); }
      }
      if (r < 0) return null;
      return { l: (x0 + l) / scale, r: (x0 + r + 1) / scale, mid: (y0 + (t + bt + 1) / 2) / scale };
    };
    return { w: innerWidth, menu: ink(boxes.menu), brand: ink(boxes.brand), win: ink(boxes.win) };
  }, { shot, boxes });
};
const paintedChecks = (at: string, ink: Awaited<ReturnType<typeof paintedInk>>) => {
  const { menu, brand, win } = ink;
  check(`${at}: (picture) the mark's ink ends as far from the right edge as the menu glyph's starts from the left`, !!menu && !!brand && Math.abs((ink.w - brand.r) - menu.l) <= 1.5, `${brand ? (ink.w - brand.r).toFixed(1) : '?'} vs ${menu?.l.toFixed(1)}`);
  check(`${at}: (picture) the mark and the menu glyph share one centre line`, !!menu && !!brand && Math.abs(brand.mid - menu.mid) <= 1.5, `${brand?.mid.toFixed(1)} vs ${menu?.mid.toFixed(1)}`);
  check(`${at}: (picture) the full-screen glyph ends on the mark`, !win || (!!brand && Math.abs(win.r - brand.r) <= 1.5), `${win?.r.toFixed(1)} vs ${brand?.r.toFixed(1)}`);
};
headerChecks('1920 x 1080', await header(p), 1.2);
paintedChecks('1920 x 1080', await paintedInk(p));
const matchMark = await markBox();
const markMoved = playMark && matchMark ? Math.max(...(['l', 't', 'r', 'b'] as const).map((k) => Math.abs(playMark[k] - matchMark[k]))) : Infinity;
check('the corner mark on PLAY is the match header\'s: same size, same place', markMoved <= 1, `PLAY ${JSON.stringify(playMark)} match ${JSON.stringify(matchMark)}`);

await p.keyboard.press('h'); await p.waitForTimeout(700);
check('H opens How to play', await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.sheet, #futasaku-glass')].some((s) => !s.hidden && s.getClientRects().length)));
await p.keyboard.press('Escape'); await p.waitForTimeout(700);
await p.keyboard.press('Escape'); await p.waitForTimeout(800);
const legend = await p.evaluate(() => document.querySelector<HTMLElement>('#sheet-menu .gm-keys')?.innerText.replace(/\s+/g, ' ') ?? '');
check('the pause menu\'s key legend shows H and Esc', /\bH\b/.test(legend) && /\bESC\b/i.test(legend), legend);
// The pause title row is the plate's own glass (D5): no second blur of its own at rest, which in
// Chromium laid the plate's tint over itself again as a hard-edged darker band.
const pauseHead = await p.evaluate(() => { const h = document.querySelector('#sheet-menu .sheet-head')!; const cs = getComputedStyle(h); return `${cs.backdropFilter || (cs as unknown as { webkitBackdropFilter: string }).webkitBackdropFilter || 'none'}`; });
check('the pause title row has no blur of its own at rest (no double glass)', pauseHead === 'none', pauseHead);
const pauseKey = await visibleId('#sheet-menu .btn:not(.link)');
if (pauseKey) {
  await hoverSettled(pauseKey);
  check('a pause menu key warms under the mouse', (await shadow(pauseKey)).includes('999px'), await hoverNote(pauseKey));
}
await p.screenshot({ path: `${SHOTS}/pause.png` });
await p.close();

// ---------------------------------------------------------------- a 2560 x 1440 monitor: the header at full size
const big = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
await playedBefore(big);
await open(big);
await leaveFor(big, `${fixture.origin}/?seed=219682080`);
await big.waitForFunction(() => document.querySelector('#hand [data-card]'), null, { timeout: 30000 });
await big.waitForTimeout(1500);
const bigHead = await header(big);
headerChecks('2560 x 1440', bigHead, 1.5);
paintedChecks('2560 x 1440', await paintedInk(big));
// The bigger keys never sit on the board: neither the menu key nor the full-screen key overlaps the
// tiles' box (the menu key is now taller than the gap above the board, so it sits BESIDE the board).
const clash = await big.evaluate(() => {
  const tiles = document.querySelector('#board-wrap .l-base')?.getBoundingClientRect();
  if (!tiles) return 'no tiles';
  return ['#hud-menu', '#hud-window'].map((s) => {
    const k = document.querySelector(s)?.getBoundingClientRect();
    const hit = !!k && k.width > 0 && k.left < tiles.right - 0.5 && k.right > tiles.left + 0.5 && k.top < tiles.bottom - 0.5 && k.bottom > tiles.top + 0.5;
    return hit ? `${s} [${Math.round(k!.left)},${Math.round(k!.top)},${Math.round(k!.right)},${Math.round(k!.bottom)}] on tiles [${Math.round(tiles.left)},${Math.round(tiles.top)},${Math.round(tiles.right)},${Math.round(tiles.bottom)}]` : '';
  }).filter(Boolean).join('; ');
});
check('2560 x 1440: the bigger header keys sit clear of the board', clash === '', clash);
await big.screenshot({ path: `${SHOTS}/header-2560.png`, clip: { x: 0, y: 0, width: 2560, height: 240 } });
await big.close();

// ---------------------------------------------------------------- a phone: nothing changed
const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
await playedBefore(phone);
await open(phone);
check('phone: text selection is as before', await selectable(phone) !== 'none');
const phoneRest = await phone.evaluate(() => getComputedStyle(document.querySelector('#menu-play')!).boxShadow);
await phone.tap('#menu-settings').catch(() => 0);
await phone.waitForTimeout(900);
check('phone: a tap shows no tooltip', await phone.evaluate(() => !document.querySelector('#desk-tip')));
check('phone: keys keep their look', !phoneRest.includes('999px'));
const phoneRows = await phone.evaluate(() => [...document.querySelectorAll<HTMLElement>('#sheet-settings .sheet-body h3, #sheet-settings .sheet-body .row')]
  .filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none').map((e) => e.id || e.textContent!.trim()));
check('phone: Settings keeps its PHONE group and shows no Display group', phoneRows.some((r) => /^phone/i.test(r)) && !phoneRows.includes('settings-keys') && !phoneRows.includes('fullscreen-row'), phoneRows.join(','));
await leaveFor(phone, `${fixture.origin}/?seed=219682080`);
await phone.waitForFunction(() => document.querySelector('#hand [data-card]'), null, { timeout: 30000 });
check('phone: a match shows no desk window and no plate', await phone.evaluate(() => { const el = document.getElementById('desk-window'); return !document.getElementById('match-plate') && (!el || el.hidden || getComputedStyle(el).display === 'none'); }) === true);
await phone.close();

// The piles slide aside as my Draw step starts: a press already on its way to the Draw pile must not take the Throw
// pile's card (app/pile-aim.ts). Pressed where the Draw pile stood, a fifth of a second into the step.
for (const [width, height] of [[1440, 900], [844, 390]] as const) {
  const q = await (await browser.newContext({ viewport: { width, height }, hasTouch: width < 1000 })).newPage();
  q.on('pageerror', (e) => { if (!/access control checks/.test(String(e))) errors.push(String(e)); });
  await q.addInitScript((ids) => { for (const x of ['futa05:', 'futa05-test:']) { localStorage.setItem(x + 'severgrow.unlocks.v1', 'all'); localStorage.setItem(x + 'severgrow.campaign.progress.v3', JSON.stringify({ version: 1, unlocked: 12, completed: ids, best: {} })); } }, CAMPAIGN_LEVELS.slice(0, 11).map((l) => l.id));
  await q.goto(`${fixture.origin}/test/`);
  await q.waitForFunction('window.__severgrow?.ready()');
  await q.waitForTimeout(400);
  await q.click('#menu-play');
  await q.waitForTimeout(700);
  await q.click('#menu-campaign');
  await q.waitForFunction("window.__severgrow.state()?.actor === 1 && document.documentElement.dataset.step !== 'draw' && document.querySelector('#deck').getBoundingClientRect().width > 0");
  const at = await q.evaluate(`new Promise((done) => { let last; const look = () => { if (document.documentElement.dataset.step === 'draw') return done(last); const r = document.querySelector('#deck').getBoundingClientRect(); last = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; requestAnimationFrame(look); }; look(); })`) as { x: number; y: number };
  await q.waitForTimeout(200);
  if (width < 1000) await q.touchscreen.tap(at.x, at.y); else await q.mouse.click(at.x, at.y);
  await q.waitForTimeout(500);
  const from = await q.evaluate("window.__severgrow.state().history.filter((e) => e.t === 'Draw' && e.player === 0).at(-1)?.from ?? 'nothing'");
  check(`${width}x${height}: a press on the Draw pile as the piles slide aside draws from it`, from === 'deck', String(from));
  await q.close();
}

check('no page error', errors.length === 0, errors.join(' | ').slice(0, 300));
await browser.close();
await fixture.close?.();
console.log(failed === 0 ? '\nALL CHECKS PASSED' : `\n${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
