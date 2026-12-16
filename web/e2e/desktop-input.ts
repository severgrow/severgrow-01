// THE DESKTOP MOUSE AND KEYBOARD in the built game (Steam pass D2 + D3, 2026-12-16;
// docs/DESKTOP-STEAM.md). web/tests/desk-mouse.test.ts and desk-keys.test.ts pin the rules; this
// suite proves them where the player meets them, at 1920x1080 with a mouse:
//   - every key answers the mouse with the same warm step and no frame;
//   - dragging or double-clicking paints no text selection; a right-click never opens the browser's
//     menu in the game, and in a match it cancels a pick without ever opening the match menu;
//   - icon keys and the piles explain themselves in a FUTASAKU tooltip with their key cap, the
//     browser's own title is held back while it shows and given back after;
//   - Esc leaves PLAY and the levels; the arrow keys walk the menu; H opens How to play; the pause
//     menu's key legend shows H and Esc;
// and on a phone (390x844, touch) none of it applies: text is as selectable as before, a tap shows
// no tooltip and no key changes its look.
//
//   CHANNEL=futa05 VITE_FIND_OPPONENT=1 VITE_DUEL_API_URL=http://127.0.0.1:65530/functions/v1/duel \
//     VITE_SUPABASE_URL=http://127.0.0.1:65530 VITE_SUPABASE_ANON_KEY=local npm run web:build
//   PW_CHROMIUM=/opt/pw-browsers/chromium node --import tsx web/e2e/desktop-input.ts     (PW_ENGINE=webkit for the iPhone engine)
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';
import type { Page } from 'playwright-core';
import { productFixture } from './helpers/product-fixture.js';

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
const open = async (p: Page) => {
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.addInitScript((settings) => {
    (window as unknown as Record<string, unknown>).__name = (f: unknown) => f;
    localStorage.setItem('futa05:severgrow.settings.v1', settings);
  }, SETTINGS);
  await p.goto(fixture.origin + '/');
  await p.waitForFunction('window.__severgrow?.ready()', null, { timeout: 40000 });
  await p.waitForTimeout(1200);
};

// ---------------------------------------------------------------- desktop, 1920x1080, a mouse
const W = 1920, H = 1080;
const p = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await open(p);
const shadow = (sel: string) => p.evaluate((s) => getComputedStyle(document.querySelector(s)!).boxShadow, sel);
const visibleId = (sel: string) => p.evaluate((s) => {
  const e = [...document.querySelectorAll<HTMLElement>(s)].find((b) => b.id && !b.hidden && b.getClientRects().length);
  return e ? `#${e.id}` : null;
}, sel);

const rest = await shadow('#menu-play');
await p.hover('#menu-play'); await p.waitForTimeout(300);
check('a menu key warms under the mouse (the same material, one more wash of light)', rest !== await shadow('#menu-play') && (await shadow('#menu-play')).includes('999px'));
const plain = await visibleId('#menu .btn:not(.suggest):not(.link)');
if (plain) {
  await p.hover(plain); await p.waitForTimeout(300);
  check('a hovered key wears no frame', await p.evaluate((s) => getComputedStyle(document.querySelector(s)!).borderTopColor, plain) === 'rgba(0, 0, 0, 0)', plain);
}
await p.screenshot({ path: `${SHOTS}/menu-hover.png` });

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
await p.click('#menu-play'); await p.waitForTimeout(500);
await p.keyboard.press('Escape'); await p.waitForTimeout(600);
check('Esc leaves PLAY for the menu', (await screens()) === 'menu', await screens());
await p.click('#menu-play'); await p.waitForTimeout(500);
await p.click('#menu-new'); await p.waitForTimeout(600);
const levels = await screens();
await p.keyboard.press('Escape'); await p.waitForTimeout(600);
check('Esc leaves the levels', (await screens()) !== levels, `${levels} -> ${await screens()}`);

await open(p);
await p.keyboard.press('ArrowDown');
const f1 = await p.evaluate(() => document.activeElement?.id ?? '');
await p.keyboard.press('ArrowDown');
const f2 = await p.evaluate(() => document.activeElement?.id ?? '');
check('the arrow keys walk the menu keys', !!f1 && !!f2 && f1 !== f2, `${f1} -> ${f2}`);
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
await p.click('#settings-keys'); await p.waitForTimeout(900);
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
await p.click('#menu-new'); await p.waitForTimeout(500);
await p.locator('.difficulty-tile').first().click();
await p.waitForFunction(() => document.querySelector('#hand [data-card]'), null, { timeout: 30000 });
await p.waitForFunction(() => { const r = document.getElementById('starter-lottery'); return !r || r.hidden || !r.getClientRects().length; }, null, { timeout: 20000 }).catch(() => 0);
await p.waitForTimeout(1500);
check('right-click on the board: no browser menu', await noBrowserMenu('#board'));
check('right-click on the hand: no browser menu', await noBrowserMenu('#hand'));

const key = (await p.locator('#hand-sort').isVisible()) ? '#hand-sort' : '#futa04-help-button';
const title = await p.evaluate((s) => document.querySelector(s)!.getAttribute('title'), key);
await p.hover(key); await p.waitForTimeout(150);
check('no tooltip before the pointer rests', await p.evaluate(() => !document.querySelector('#desk-tip[data-on]')));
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

// THE MATCH PLATE (D1): the right column's read-out, on the cockpit's axis, above the cockpit.
type PlateRead = { shown: boolean; x: number; y: number; w: number; h: number; border: string; kicker: string;
  you: string; bot: string; turn: string; side: string; cockpitTop: number; hudBottom: number; scoreYou: string; scoreBot: string };
const plate = () => p.evaluate((): PlateRead => {
  const el = document.getElementById('match-plate');
  const r = el?.getBoundingClientRect();
  const cs = el ? getComputedStyle(el) : null;
  const t = (s: string) => el?.querySelector<HTMLElement>(s)?.textContent?.trim() ?? '';
  return {
    shown: !!el && cs!.display !== 'none' && !!r && r.width > 0,
    x: r?.left ?? 0, y: r?.top ?? 0, w: r?.width ?? 0, h: r?.height ?? 0,
    border: cs ? `${cs.borderTopWidth} ${cs.outlineStyle}` : '',
    kicker: t('.mp-kicker'), you: t('.mp-you .mp-num'), bot: t('.mp-bot .mp-num'),
    turn: el?.querySelector<HTMLElement>('.mp-turn')?.hidden ? '' : t('.mp-turn'),
    side: el?.querySelector<HTMLElement>('.mp-turn')?.dataset.side ?? '',
    cockpitTop: document.getElementById('futa04-box')?.getBoundingClientRect().top ?? 0,
    hudBottom: Math.max(...['#hud', '#hud-rail', '#hud-brand'].map((q) => document.querySelector(q)?.getBoundingClientRect().bottom ?? 0)),
    scoreYou: document.getElementById('score-you')?.textContent?.trim() ?? '',
    scoreBot: document.getElementById('score-bot')?.textContent?.trim() ?? '',
  };
});
const pl = await plate();
check('the match plate shows on a 1920 x 1080 computer', pl.shown, JSON.stringify(pl));
check('the plate sits in the right half, on the cockpit\'s axis', pl.x >= W / 2 && Math.abs(pl.x + pl.w / 2 - W * 0.75) <= 2, `${pl.x}+${pl.w}`);
check('the plate is clear of the header and of the cockpit', pl.y >= pl.hudBottom && pl.y + pl.h <= pl.cockpitTop, `${pl.y}..${pl.y + pl.h} between ${pl.hudBottom} and ${pl.cockpitTop}`);
check('the plate wears no frame', pl.border === '0px none', pl.border);
check('the plate names the kind of match', /^Practice\b/.test(pl.kicker), pl.kicker);
check('the plate says it is your turn, in your colour', pl.turn === 'Your turn' && pl.side === 'you', `${pl.turn} ${pl.side}`);
check('the plate shows the match\'s scores', pl.you === pl.scoreYou && pl.bot === pl.scoreBot, `${pl.you}:${pl.bot} vs ${pl.scoreYou}:${pl.scoreBot}`);

// A whole turn of mine, then the opponent's: the turn word follows, and the scores still agree.
const idle = () => p.waitForFunction(() => { const h = (window as any).__severgrow; return h && !h.busy() && h.state()?.actor === 0; }, undefined, { timeout: 60_000 });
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
const theirs = await p.waitForFunction(() => document.querySelector<HTMLElement>('#match-plate .mp-turn')?.dataset.side === 'bot', undefined, { timeout: 15_000 }).then(() => true, () => false);
check('on the opponent\'s turn the plate says so, in their colour', theirs, (await plate()).turn);
await idle(); await p.waitForTimeout(1500);
const after = await plate();
check('back on my turn the plate says so', after.side === 'you', after.turn);
check('after the opponent\'s turn the plate\'s scores still agree with the match', after.you === after.scoreYou && after.bot === after.scoreBot, `${after.you}:${after.bot} vs ${after.scoreYou}:${after.scoreBot}`);
await p.screenshot({ path: `${SHOTS}/match-plate.png` });

await p.keyboard.press('h'); await p.waitForTimeout(700);
check('H opens How to play', await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.sheet, #futasaku-glass')].some((s) => !s.hidden && s.getClientRects().length)));
await p.keyboard.press('Escape'); await p.waitForTimeout(700);
await p.keyboard.press('Escape'); await p.waitForTimeout(800);
const legend = await p.evaluate(() => document.querySelector<HTMLElement>('#sheet-menu .gm-keys')?.innerText.replace(/\s+/g, ' ') ?? '');
check('the pause menu\'s key legend shows H and Esc', /\bH\b/.test(legend) && /\bESC\b/i.test(legend), legend);
const pauseKey = await visibleId('#sheet-menu .btn:not(.link)');
if (pauseKey) {
  await p.hover(pauseKey); await p.waitForTimeout(300);
  check('a pause menu key warms under the mouse', (await shadow(pauseKey)).includes('999px'), pauseKey);
}
await p.screenshot({ path: `${SHOTS}/pause.png` });
await p.close();

// ---------------------------------------------------------------- a phone: nothing changed
const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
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
await phone.goto(`${fixture.origin}/?seed=219682080`);
await phone.waitForFunction(() => document.querySelector('#hand [data-card]'), null, { timeout: 30000 });
check('phone: a match shows no plate', await phone.evaluate(() => { const el = document.getElementById('match-plate'); return !el || getComputedStyle(el).display === 'none'; }));
await phone.close();

check('no page error', errors.length === 0, errors.join(' | ').slice(0, 300));
await browser.close();
await fixture.close?.();
console.log(failed === 0 ? '\nALL CHECKS PASSED' : `\n${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
