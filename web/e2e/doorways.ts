// A SURFACE GROWS OUT OF THE KEY THAT OPENED IT, measured in the built game (2026-12-20;
// `web/src/ui/key-grow.ts`, `web/src/ui/screen-grow.ts`). `web/tests/key-grow.test.ts` pins the rule
// and its wiring; this suite proves it where the player meets it, on a phone (390x844, touch) and on
// a computer (1440x900, mouse):
//   - PLAY, Settings, the report sheet and PLAY ONLINE each start at SCREEN_GROW of their size and
//     the point that does not move while they grow is the centre of the key that was pressed, within
//     1.5 px (the sign-in sheet and the Profile need a build with accounts on: `menu-profile.ts`
//     checks those two the same way, with the same recorder);
//   - each folds back into the same point when it is closed, then is hidden with nothing left on it
//     (no mark, no origin, no animation);
//   - a surface no key opened (Esc in a match on a computer opens the match menu) does not grow: it rises as it always has;
//   - with Reduce motion nothing grows and the surface is simply there.
//
// HOW THE POINT IS MEASURED. Not from the transform-origin the code wrote (that would only repeat the
// code's own arithmetic, and it is wrong for a sheet centred with a transform if the centring is
// forgotten). The surface's real box is read at the small end and at the full end of the very
// animation the game created, and the one point that is in the same place in both boxes is solved
// from them (`helpers/grow-recorder.ts`).
//
//   CHANNEL=futa05 VITE_FIND_OPPONENT=1 VITE_DUEL_API_URL=http://127.0.0.1:65530/functions/v1/duel \
//     VITE_SUPABASE_URL=http://127.0.0.1:65530 VITE_SUPABASE_ANON_KEY=local npm run web:build
//   PW_CHROMIUM=/opt/pw-browsers/chromium node --import tsx web/e2e/doorways.ts     (PW_ENGINE=webkit for the iPhone engine)
import { chromium, webkit } from 'playwright-core';
import type { BrowserContext, Page } from 'playwright-core';
import { productFixture } from './helpers/product-fixture.js';
import { SCREEN_GROW } from '../src/ui/screen-grow.js';
import { RECORDER, arrivalOver, centre, settledBox, stillPoint, takeGrows } from './helpers/grow-recorder.js';
import type { Grow } from './helpers/grow-recorder.js';
import { playedBefore } from './helpers/played-before.js';

let failed = 0;
const check = (name: string, ok: boolean, note = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};

const fixture = await productFixture({ offlineApiPort: 65530 });
const ENGINE = process.env.PW_ENGINE === 'webkit' ? 'webkit' : 'chromium';
const browser = ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const PREFIX = 'futa05:';
const QUIET = { sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false };

const grows = takeGrows;
const shown = (p: Page, sel: string) => p.waitForFunction((s) => {
  const el = document.querySelector<HTMLElement>(s);
  return !!el && !el.hidden && el.getClientRects().length > 0;
}, sel, { timeout: 15_000 });
const gone = (p: Page, sel: string) => p.waitForFunction((s) => {
  const el = document.querySelector<HTMLElement>(s);
  return !el || el.hidden || el.getClientRects().length === 0;
}, sel, { timeout: 15_000 });
/** Nothing of the grow stays on a surface that has closed. */
const clean = (p: Page, sel: string) => p.evaluate((s) => {
  const el = document.querySelector<HTMLElement>(s)!;
  return { mark: el.dataset.grow ?? null, origin: el.style.transformOrigin, anims: el.getAnimations().length, inert: el.hasAttribute('inert') };
}, sel);

type Size = { tag: string; width: number; height: number; touch: boolean };
const SIZES: Size[] = [
  { tag: 'phone 390x844', width: 390, height: 844, touch: true },
  { tag: 'computer 1440x900', width: 1440, height: 900, touch: false },
];

const open = async (size: Size, seed: Record<string, string>): Promise<{ context: BrowserContext; p: Page; errors: string[] }> => {
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, hasTouch: size.touch, isMobile: size.touch });
  await context.addInitScript(RECORDER);
  await playedBefore(context);
  await context.addInitScript((entries) => {
    (window as unknown as Record<string, unknown>).__name = (f: unknown) => f;
    for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
  }, seed);
  const p = await context.newPage();
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(fixture.origin + '/');
  await p.waitForFunction('window.__severgrow?.ready()', null, { timeout: 40_000 });
  await p.waitForTimeout(1200);
  await grows(p);
  return { context, p, errors };
};
const press = (p: Page, size: Size, sel: string) => (size.touch ? p.locator(sel).first().tap() : p.locator(sel).first().click());

/**
 * One doorway, end to end: press `key`, the surface grows out of it; close it with `close`, it folds
 * back into the same point and nothing is left on it.
 */
const doorway = async (p: Page, size: Size, name: string, key: string, surface: string, close: string | (() => Promise<void>)) => {
  const label = `[${ENGINE} ${size.tag}] ${name}`;
  const from = centre(await settledBox(p, key));
  await press(p, size, key);
  await shown(p, surface);
  const id = surface.startsWith('#') ? surface.slice(1) : null;
  const mine = (g: Grow) => id === null || g.id === id;
  const arrived = (await grows(p)).filter((g) => g.entering && mine(g));
  check(`${label}: it grows (one grow, marked)`, arrived.length === 1 && arrived[0]!.mark === '1', `${arrived.length} grow(s), mark ${arrived[0]?.mark ?? 'none'}${await p.evaluate('window.__growError ?? ""') ? ', recorder error' : ''}`);
  if (arrived.length === 1) {
    const at = stillPoint(arrived[0]!);
    check(`${label}: it starts at ${SCREEN_GROW} of its size`, Math.abs(at.scale - SCREEN_GROW) < 0.003, at.scale.toFixed(4));
    check(`${label}: it grows out of the key that was pressed`, Math.hypot(at.x - from.x, at.y - from.y) <= 1.5,
      `key ${from.x.toFixed(1)}, ${from.y.toFixed(1)}; still point ${at.x.toFixed(1)}, ${at.y.toFixed(1)}`);
  }
  await arrivalOver(p, surface);
  await p.waitForTimeout(60);
  const rest = await clean(p, surface);
  check(`${label}: open and at rest, it is live (not inert, nothing running)`, !rest.inert && rest.anims === 0, JSON.stringify(rest));
  if (typeof close === 'string') await press(p, size, close); else await close();
  const left = (await grows(p)).filter((g) => !g.entering && mine(g));
  check(`${label}: it folds back (one fold)`, left.length === 1, `${left.length}`);
  if (left.length === 1) {
    const at = stillPoint(left[0]!);
    check(`${label}: it folds into the same key`, Math.abs(at.scale - SCREEN_GROW) < 0.003 && Math.hypot(at.x - from.x, at.y - from.y) <= 1.5,
      `scale ${at.scale.toFixed(4)}; key ${from.x.toFixed(1)}, ${from.y.toFixed(1)}; still point ${at.x.toFixed(1)}, ${at.y.toFixed(1)}`);
  }
  await gone(p, surface);
  await p.waitForTimeout(120);
  const after = await clean(p, surface);
  check(`${label}: closed, nothing of it is left`, after.mark === null && after.origin === '' && after.anims === 0 && !after.inert, JSON.stringify(after));
};

for (const size of SIZES) {
  const tag = `[${ENGINE} ${size.tag}]`;
  // ---- PLAY, Settings, the report sheet, PLAY ONLINE
  {
    const { context, p, errors } = await open(size, { [`${PREFIX}severgrow.settings.v1`]: JSON.stringify(QUIET) });
    await doorway(p, size, 'PLAY', '#menu-play', '#play-menu', '#play-back');
    await shown(p, '#menu');
    await p.waitForTimeout(350);
    await doorway(p, size, 'Settings', '#menu-settings', '#sheet-settings', '#sheet-settings [data-close]');
    await p.waitForTimeout(350);

    // The report sheet (centred with a transform, like the sign-in sheets) opens from the menu's own
    // "Report a problem" line.
    await doorway(p, size, 'the report sheet', '#menu-beta button', '#fb-report', '#fb-report .win-close');
    await p.waitForTimeout(350);

    // PLAY ONLINE is a key of the PLAY screen: the press hides the very screen its key sits on, so
    // the hub grows out of where the key WAS, and folds back to that point while the menu arrives.
    await press(p, size, '#menu-play');
    await shown(p, '#play-menu');
    await p.waitForTimeout(450);
    await grows(p);
    await doorway(p, size, 'PLAY ONLINE', '#menu-online', '#online-hub', '#online-back');
    await shown(p, '#menu');

    // THE PLANET cannot grow as a screen: its window holds the globe, and the tiles never move
    // (owner, 2026-11-02). What grows out of the key is the furniture around the window (the head,
    // the Seeds line, the corner key), each about the SAME point, so they open as one sheet of glass
    // while the window and the globe behind it stay exactly where they are.
    {
      await p.waitForTimeout(350);
      await grows(p);
      const from = centre(await settledBox(p, '#menu-world'));
      await press(p, size, '#menu-world');
      await shown(p, '#online-world-screen');
      const arrived = (await grows(p)).filter((g) => g.entering);
      const parts: Array<[string, string, (g: Grow) => boolean]> = [
        ['the head', '#online-world-screen .online-head', (g) => g.cls.split(' ').includes('online-head')],
        ['the Seeds line', '#online-world-wallet', (g) => g.id === 'online-world-wallet'],
        ['the corner key', '#online-world-menu', (g) => g.id === 'online-world-menu'],
      ];
      for (const [name, , mine] of parts) {
        const got = arrived.filter(mine);
        check(`${tag} the Planet: ${name} grows (one grow, marked)`, got.length === 1 && got[0]!.mark === '1', `${got.length} grow(s), mark ${got[0]?.mark ?? 'none'}`);
        // A part with nothing in it yet (the Seeds line before the wallet answers) has no size to measure.
        if (got.length !== 1 || got[0]!.full.w < 1 || got[0]!.full.h < 1) continue;
        const at = stillPoint(got[0]!);
        check(`${tag} the Planet: ${name} grows out of THE PLANET key at ${SCREEN_GROW}`,
          Math.abs(at.scale - SCREEN_GROW) < 0.003 && Math.hypot(at.x - from.x, at.y - from.y) <= 1.5,
          `scale ${at.scale.toFixed(4)}; key ${from.x.toFixed(1)}, ${from.y.toFixed(1)}; still point ${at.x.toFixed(1)}, ${at.y.toFixed(1)}`);
      }
      check(`${tag} the Planet: nothing else grows`, arrived.length === parts.length, arrived.map((g) => g.id || g.cls).join(', '));
      // The window, the globe and the screen itself: nothing on them moves or scales them.
      const window_ = await p.evaluate(() => ['#online-world-screen', '#online-world-screen .online-inner', '#online-world-grid', '#online-world-screen .planet-canvas', '#online-world-screen .world-map-svg'].map((sel) => {
        const el = document.querySelector<HTMLElement>(sel);
        if (!el) return null;
        const moving = el.getAnimations().filter((a) => ((a.effect as KeyframeEffect | null)?.getKeyframes() ?? []).some((k) => 'scale' in k || 'translate' in k || 'transform' in k)).length;
        const c = getComputedStyle(el);
        return { sel, moving, scale: c.scale, translate: c.translate, transform: c.transform };
      }).filter((v) => v !== null));
      check(`${tag} the Planet: its window, its globe and the screen are never moved or scaled`,
        window_.length >= 3 && window_.every((w) => w.moving === 0 && w.scale === 'none' && w.translate === 'none' && w.transform === 'none'), JSON.stringify(window_));
      for (const [, sel] of parts) await arrivalOver(p, sel);
      await p.waitForTimeout(60);
      const rests = [];
      for (const [, sel] of parts) rests.push(await clean(p, sel));
      check(`${tag} the Planet: arrived, nothing of the grow is left on its parts`, rests.every((r) => r.mark === null && r.origin === '' && r.anims === 0 && !r.inert), JSON.stringify(rests));
      // where the menu's keys stand on every frame from the first one it is back
      await p.evaluate(() => {
        const w = window as unknown as { __stood: Set<number>; __standing: boolean; __looked: number };
        w.__stood = new Set(); w.__standing = true; w.__looked = 0;
        const look = () => { const k = document.getElementById('menu-settings')!; if (k.getClientRects().length && ++w.__looked) w.__stood.add(Math.round(k.offsetTop + k.offsetParent!.getBoundingClientRect().top)); if (w.__standing) requestAnimationFrame(look); };
        look();
      });
      await press(p, size, '#online-world-back');
      await shown(p, '#menu');
      await p.waitForTimeout(500);
      // a starved machine can go half a second without one frame (GitHub, 2026-12-24): nothing was looked at then
      await p.waitForFunction(() => (window as unknown as { __looked: number }).__looked >= 6, null, { timeout: 20_000 }).catch(() => undefined);
      await gone(p, '#online-world-screen');
      const leaving = await grows(p);
      const stood = await p.evaluate(() => { const w = window as unknown as { __stood: Set<number>; __standing: boolean }; w.__standing = false; return [...w.__stood]; });
      check(`${tag} the Planet: the menu comes back where it stands, and stays there`, stood.length === 1, `Settings stood at ${stood.join(', ')}`);
      check(`${tag} the Planet: Back returns to the menu at once (no fold: the globe is never scaled away)`, leaving.length === 0, `${leaving.length}`);
    }

    if (!size.touch) {
      await p.waitForTimeout(350);
      await grows(p);
      // Enter on a focused key IS a press of that key: the surface grows out of it all the same.
      const key = centre(await settledBox(p, '#menu-settings'));
      await p.locator('#menu-settings').focus();
      await p.keyboard.press('Enter');
      await shown(p, '#sheet-settings');
      const typed = (await grows(p)).filter((g) => g.entering && g.id === 'sheet-settings');
      check(`${tag} Enter on the Settings key grows Settings out of that key`,
        typed.length === 1 && typed[0]!.mark === '1' && Math.hypot(stillPoint(typed[0]!).x - key.x, stillPoint(typed[0]!).y - key.y) <= 1.5,
        typed.length === 1 ? `still point ${stillPoint(typed[0]!).x.toFixed(1)}, ${stillPoint(typed[0]!).y.toFixed(1)}; key ${key.x.toFixed(1)}, ${key.y.toFixed(1)}` : `${typed.length} grow(s)`);
      await p.waitForTimeout(450);
      await p.keyboard.press('Escape');
      await gone(p, '#sheet-settings');

      // A surface no key on screen opened: Esc in a match opens the match menu (`app/match-keys.ts`
      // presses the menu key for the player, and a letter or Esc forgets the last press). The sheet
      // is one that grows when its key is pressed, so here it must rise as it always has: no grow.
      await p.waitForTimeout(350);
      await press(p, size, '#menu-play');
      await shown(p, '#play-menu');
      await press(p, size, '#menu-new');
      await p.locator('.difficulty-tile').first().click();
      await p.waitForFunction(() => !!document.querySelector('#hand [data-card]'), null, { timeout: 30_000 });
      await p.waitForFunction(() => {
        const lottery = document.getElementById('starter-lottery');
        const hook = (window as unknown as { __severgrow?: { busy(): boolean; state(): { actor: number } | null } }).__severgrow;
        return (!lottery || lottery.hidden || !lottery.getClientRects().length) && !!hook && !hook.busy() && hook.state()?.actor === 0;
      }, null, { timeout: 60_000 });
      await p.mouse.move(4, 4);
      await grows(p);
      await p.keyboard.press('Escape');
      await shown(p, '#sheet-menu');
      const stray = await grows(p);
      const mark = await p.evaluate(() => document.querySelector<HTMLElement>('#sheet-menu')!.dataset.grow ?? null);
      check(`${tag} Esc in a match opens the match menu with no grow: no key was pressed`, stray.length === 0 && mark === null, `${stray.length} grow(s), mark ${mark}`);
      await p.keyboard.press('Escape');
      await gone(p, '#sheet-menu');
    }
    check(`${tag} no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await context.close();
  }
  // ---- A browser that takes an entrance and never starts it (every arrival held at time 0): the player still gets
  // the screen, whole, with nothing of the grow left on it. A machine too busy to draw does the same (GitHub, 2026-12-24).
  {
    const { context, p, errors } = await open(size, { [`${PREFIX}severgrow.settings.v1`]: JSON.stringify(QUIET) });
    await p.evaluate(() => {
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        const a = animate.apply(this, args), first = Array.isArray(args[0]) ? (args[0][0] as Keyframe) : null;
        if (first?.opacity === 0 && 'scale' in first) a.pause();
        return a;
      };
    });
    await press(p, size, '#menu-world');
    await shown(p, '#online-world-screen');
    // They let go on timers of their own (~0.8 s). The Planet draws without a graphics card here, and a machine
    // that busy runs them late (GitHub, 1440, 2026-12-24: not yet at 1.5 s), so the end is waited for, not a time.
    await p.waitForFunction(() => ['#online-world-screen .online-head', '#online-world-wallet', '#online-world-menu']
      .every((s) => getComputedStyle(document.querySelector(s)!).opacity === '1'), null, { timeout: 12_000 }).catch(() => undefined);
    const parts = [];
    for (const sel of ['#online-world-screen .online-head', '#online-world-wallet', '#online-world-menu'])
      parts.push({ ...await clean(p, sel), seen: await p.evaluate((s) => getComputedStyle(document.querySelector(s)!).opacity, sel) });
    check(`${tag} the Planet: entrances that never start end by themselves, seen and clean`,
      parts.every((r) => r.mark === null && r.origin === '' && r.anims === 0 && !r.inert && Number(r.seen) > 0), JSON.stringify(parts));
    // The board's own rise is written in CSS: held at time 0, it must still come into view (Android, 2026-12-24).
    await p.evaluate(() => document.getElementById('online-world-back')?.click());
    await shown(p, '#menu');
    const held = await p.evaluate(async () => {
      document.getElementById('menu-tutorial')!.click();
      const wrap = document.getElementById('board-wrap')!;
      for (const end = performance.now() + 20_000; performance.now() < end; await new Promise((r) => setTimeout(r, 5))) {
        const rise = document.getElementById('game')!.hidden ? [] : wrap.getAnimations().filter((a) => (a as CSSAnimation).animationName === 'v075-board-rise');
        if (!rise.length) continue;
        for (const a of rise) { a.playbackRate = 0; a.currentTime = 0; }
        return getComputedStyle(wrap).opacity;
      }
      return 'no rise';
    });
    const seen = await p.waitForFunction(() => getComputedStyle(document.getElementById('board-wrap')!).opacity === '1', null, { timeout: 12_000 }).then(() => true, () => false);
    check(`${tag} a match: a board whose rise never starts is seen all the same`, held === '0' && seen, `held at ${held}, seen ${seen}`);
    check(`${tag} entrances that never start: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await context.close();
  }
  // ---- Reduce motion: nothing grows, the surface is simply there
  {
    const { context, p, errors } = await open(size, { [`${PREFIX}severgrow.settings.v1`]: JSON.stringify({ ...QUIET, reduceMotion: true }) });
    await press(p, size, '#menu-settings');
    await shown(p, '#sheet-settings');
    const state = await clean(p, '#sheet-settings');
    const any = await grows(p);
    check(`${tag} Reduce motion: Settings does not grow, it is there`, any.length === 0 && state.mark === null && state.origin === '' && state.anims === 0, `${any.length} grow(s), ${JSON.stringify(state)}`);
    await press(p, size, '#sheet-settings [data-close]');
    await gone(p, '#sheet-settings');
    check(`${tag} Reduce motion: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await context.close();
  }
}

await browser.close();
await fixture.close();
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll doorway checks passed.');
process.exit(failed ? 1 : 0);
