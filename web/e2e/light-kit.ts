// THE SHADOW AND LIGHT PASS in the built game (owner, 2026-12-13: "slight shadow to quite a lot
// things, slight light on some elements to make it feel more hardware like ... Smart cheap").
//
// web/tests/light-kit.test.ts pins the kit's own text. This suite looks at what the player's browser
// actually paints:
//   - every menu and window key is lit on its top edge, shaded on its bottom edge and casts downwards;
//   - a pressed key is only shade; the suggested key keeps its quiet halo on top of the same seat;
//   - the word on a key and the title of a window are printed (a hair of shade below them);
//   - a text field is a slot in the surface; the flat "Your matches" bar is a raised part like its
//     neighbours;
//   - a WINDOW got nothing: still its one soft shadow, no edge;
//   - cheap: none of it is a filter, none of it animates, and no key changed size.
//
//   CHANNEL=futa05 VITE_FIND_OPPONENT=1 VITE_DUEL_API_URL=http://127.0.0.1:65530/functions/v1/duel \
//     VITE_SUPABASE_URL=http://127.0.0.1:65530 VITE_SUPABASE_ANON_KEY=local npm run web:build
//   PW_CHROMIUM=/opt/pw-browsers/chromium node --import tsx web/e2e/light-kit.ts     (PW_ENGINE=webkit for the iPhone engine)
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';
import type { Page } from 'playwright-core';
import { productFixture } from './helpers/product-fixture.js';
import { openMenuEntry } from './helpers/menu-nav.js';
import { playedBefore } from './helpers/played-before.js';

const SHOTS = process.env.SHOTS ?? 'docs/screens/light-kit';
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
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
await playedBefore(page);
await page.addInitScript(() => {
  (window as unknown as Record<string, unknown>).__name = (f: unknown) => f;
  localStorage.setItem('futa05:severgrow.settings.v1', JSON.stringify({ soundOn: false, soundChosenAt: 4102444800000 }));
});
const home = async () => { await page.goto(fixture.origin + '/'); await page.waitForFunction('window.__severgrow?.ready()'); await page.waitForTimeout(900); };

/** One shadow layer as the browser reports it. */
type Layer = { inset: boolean; x: number; y: number; blur: number; light: boolean; alpha: number };
type Seen = { box: Layer[]; text: Layer[]; raw: string; filter: string; running: number; h: number; w: number };
const look = (p: Page, selector: string): Promise<Seen | null> => p.evaluate((sel) => {
  const el = document.querySelector<HTMLElement>(sel);
  if (!el) return null;
  const cs = getComputedStyle(el);
  const parse = (value: string) => value === 'none' ? [] : value.split(/,(?![^(]*\))/).map((part) => {
    const colour = /(rgba?\([^)]*\)|color\([^)]*\))/.exec(part)?.[0] ?? '';
    const nums = part.replace(colour, '').replace('inset', '').trim().split(/\s+/).map((n) => parseFloat(n));
    const ch = (colour.match(/-?[\d.]+/g) ?? []).map(Number);
    const srgb = colour.startsWith('color(');
    const [r, g, b] = srgb ? [ch[0]! * 255, ch[1]! * 255, ch[2]! * 255] : [ch[0]!, ch[1]!, ch[2]!];
    return { inset: /\binset\b/.test(part), x: nums[0] ?? 0, y: nums[1] ?? 0, blur: nums[2] ?? 0, light: r + g + b > 300, alpha: ch.length > 3 ? ch[3]! : 1 };
  });
  const r = el.getBoundingClientRect();
  return { box: parse(cs.boxShadow), text: parse(cs.textShadow), raw: cs.boxShadow, filter: cs.filter,
    running: el.getAnimations().filter((a) => a.playState === 'running').length, h: r.height, w: r.width };
}, selector);

const raised = (s: Seen | null) => !!s && s.box.length >= 3
  && s.box[0]!.inset && s.box[0]!.light && s.box[0]!.y === 1 && s.box[0]!.blur === 0
  && s.box.some((l) => l.inset && !l.light && l.y < 0)
  && s.box.some((l) => !l.inset && !l.light && l.y > 0);
const cheap = (s: Seen | null) => !!s && s.filter === 'none' && s.running === 0 && s.box.every((l) => l.blur <= 16) && s.box.filter((l) => l.light && l.inset).every((l) => l.alpha <= 0.12);
const printed = (s: Seen | null) => !!s && s.text.length >= 1 && s.text.every((l) => !l.light && l.x === 0 && l.y > 0);
const ONE_WINDOW_SHADOW = /^rgba\(0, 0, 0, 0\.22\) 0px 10px 28px 0px$/;

// ---- The menu: three keys, one of them suggested. --------------------------------------------
await home();
const world = await look(page, '#menu-world'), settings = await look(page, '#menu-settings'), play = await look(page, '#menu-play');
check('menu: an ordinary key is lit on top, shaded below and casts downwards', raised(world) && raised(settings), world?.raw.slice(0, 120));
check('menu: the light on its top edge is slight (at most 12%)', !!world && world.box[0]!.alpha > 0.05 && world.box[0]!.alpha <= 0.12, String(world?.box[0]?.alpha));
const body = await page.evaluate(() => getComputedStyle(document.getElementById('menu-world')!).backgroundImage);
check('menu: a key has a body, painted as a gradient (lit at the top, shaded at the bottom) and never as a blurred inner shadow',
  /^linear-gradient\(rgba\(250, 231, 200, 0\.0\d+\)/.test(body) && /rgba\(0, 0, 0, 0\.\d+\)\)$/.test(body) && !!world && world.box.every((l) => !l.inset || l.blur === 0), body.slice(0, 140));
check('menu: every ordinary key wears the same seat', world?.raw === settings?.raw);
check('menu: the suggested key is the same seat plus its halo', raised(play) && (play?.box.length ?? 0) === (world?.box.length ?? 0) + 1 && play!.raw.startsWith(world!.raw.slice(0, 60)), `${play?.box.length} layers`);
check('menu: no key is a filter or an animation, and the light is slight', cheap(world) && cheap(settings) && !!play && play.filter === 'none' && play.running === 0);
// Half a pixel of tolerance: the browser reports 50.00003 on some machines (the same rounding the other suites allow).
const fifty = (s: Seen | null) => !!s && Math.abs(s.h - 50) < 0.5;
check('menu: keys kept their size (50px)', fifty(world) && fifty(settings) && fifty(play), `${play?.h}/${world?.h}/${settings?.h}`);
check('menu: the word on a key is printed', printed(settings) && printed(await look(page, '#menu-world-label')) , JSON.stringify(settings?.text));
await page.screenshot({ path: `${SHOTS}/menu.png` });
{
  const key = page.locator('#menu-settings'), box = (await key.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(180);
  const down = await look(page, '#menu-settings');
  check('menu: a pressed key is only shade, inside', !!down && down.box.length >= 1 && down.box.every((l) => l.inset && !l.light), down?.raw);
  await page.mouse.move(1, 1); await page.mouse.up(); await page.waitForTimeout(250);
}

// ---- A window and its keys: the glass gets nothing, its title is printed. --------------------
await page.click('#menu-settings');
await page.waitForSelector('#sheet-settings', { state: 'visible' });
await page.waitForTimeout(700);
const sheet = await look(page, '#sheet-settings');
check('window: Settings still wears its one soft shadow and nothing else', !!sheet && ONE_WINDOW_SHADOW.test(sheet.raw), sheet?.raw);
check('window: its title is printed', printed(await look(page, '#settings-title')));
await page.screenshot({ path: `${SHOTS}/settings.png` });
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

await page.click('#menu-play');
await page.waitForTimeout(450);
const playSheet = await look(page, '#play-menu .levels-inner');
check('window: the Play window still wears its one soft shadow', !!playSheet && ONE_WINDOW_SHADOW.test(playSheet.raw), playSheet?.raw);
check('window: its keys are the same raised key', raised(await look(page, '#menu-new')) && cheap(await look(page, '#menu-new')));

// ---- A match: the pause window. -----------------------------------------------------------------
await openMenuEntry(page, 'menu-new');
await page.waitForSelector('#levels', { state: 'visible' });
await page.click('#level-grid [data-difficulty="easy"]');
await page.waitForFunction('!!window.__severgrow.state() && !window.__severgrow.busy()', null, { timeout: 30000 });
await page.waitForTimeout(1200);
await page.click('#hud-menu');
await page.waitForSelector('#sheet-menu', { state: 'visible' });
await page.waitForTimeout(600);
const pause = await look(page, '#sheet-menu');
check('pause: the window still wears its one soft shadow', !!pause && ONE_WINDOW_SHADOW.test(pause.raw), pause?.raw);
check('pause: Resume and its neighbours are raised keys', raised(await look(page, '#gm-resume')) && raised(await look(page, '#gm-main')));
check('pause: the title and the score are printed', printed(await look(page, '#gm-title')) && printed(await look(page, '#gm-score-you')));
const turn = await look(page, '#gm-turn');
check('pause: whose turn it is glows in its own colour (a lamp, not a shade)', !!turn && turn.text.length === 1 && turn.text[0]!.x === 0 && turn.text[0]!.y === 0 && turn.text[0]!.blur > 0 && turn.text[0]!.blur <= 12, JSON.stringify(turn?.text));
await page.screenshot({ path: `${SHOTS}/pause.png` });

// ---- Play online: the flat bar is raised, the code field is a slot. ---------------------------
await home();
await page.click('#menu-play');
await page.waitForTimeout(400);
await openMenuEntry(page, 'menu-online');
await page.waitForSelector('#online-hub', { state: 'visible' });
await page.waitForTimeout(800);
const bar = await look(page, '#online-matches-toggle');
check('online: the Your matches bar is a raised part, like the keys above it', raised(bar) && cheap(bar) && bar!.box.length === 3, bar?.raw);
check('online: its words and the screen title are printed', printed(bar) && printed(await look(page, '#online-hub-title')));
await page.screenshot({ path: `${SHOTS}/online.png` });
await page.click('#online-join-open');
await page.waitForSelector('#online-join', { state: 'visible' });
await page.waitForTimeout(600);
const field = await look(page, '#online-join-code');
check('online: the code field is a slot (shade under its top edge, light on its lower lip)', !!field && field.box.length >= 2 && field.box[0]!.inset && !field.box[0]!.light && field.box[0]!.y > 0
  && field.box.some((l) => l.light && (l.inset ? l.y < 0 : l.y > 0)) && field.filter === 'none', field?.raw);
check('online: the field kept its 44px height', (field?.h ?? 0) >= 44, String(field?.h));
await page.screenshot({ path: `${SHOTS}/join.png` });

check('no page error', errors.length === 0, errors.join(' | ').slice(0, 300));
await browser.close();
await fixture.close?.();
console.log(failed === 0 ? '\nALL CHECKS PASSED' : `\n${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
