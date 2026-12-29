// THE EIGHT DETAILS (owner, 2026-12-13: "Do all 8 of the ideas").
//
// Eight small pieces of feel, each proven in the built game rather than in its source text:
//
//   1  a Settings switch is a slide switch: a ridged cap in a slot, and a lamp that lights when on;
//   2  a two-way selector moves ONE plate between its choices and keeps its buttons (and focus);
//   3  the turn lamp strikes fast when it becomes my turn and fades slowly when it stops being mine;
//   4  the Blitz clock's last seconds tick with LIGHT (a glow that comes and goes), never with size;
//   5  the keys of a sheet are dealt onto it one after another, six at most, tappable throughout;
//   6  the Planet's loading and "could not load" are on the dot display, with a real Try again key;
//   7  a Seeds balance rolls from the old number to the new on the game's counter drum;
//   8  the film grain steps to a new frame when a window opens, and holds still otherwise.
//
// Each also has to stay honest about cost and comfort: nothing keeps animating once it has arrived,
// and with Reduce motion on none of them moves at all.
//
//   CHANNEL=futa05 VITE_FIND_OPPONENT=1 VITE_DUEL_API_URL=http://127.0.0.1:65530/functions/v1/duel \
//     VITE_SUPABASE_URL=http://127.0.0.1:65530 VITE_SUPABASE_ANON_KEY=local npm run web:build
//   PW_CHROMIUM=/opt/pw-browsers/chromium node --import tsx web/e2e/eight-details.ts      (eight-details-ios.ts for the iPhone engine)
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
import { dragFader, faderNow } from './helpers/fader.js';
import { productFixture } from './helpers/product-fixture.js';
import { openMenuEntry } from './helpers/menu-nav.js';
import { WORLD_VERSION, seenWorld } from '../../server/src/world.js';
import { ONLINE } from '../../src/strings.js';
import { DEAL } from '../src/ui/dealt-keys.js';
import { DRUM } from '../src/ui/counter-drum.js';
import { BLITZ_TICK_GLOW } from '../src/blitz/timer.js';
import { playedBefore } from './helpers/played-before.js';

const SHOTS = process.env.SHOTS ?? 'docs/screens/eight-details';
mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, note = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};
const near = (a: number, b: number, by = 1) => Math.abs(a - b) <= by;

/** Every script-started animation the page runs, as the page asked for it. */
type Asked = { on: string; within: string; delay: number; duration: number; props: string[]; at: number };
const askedOf = (page: Page): Promise<Asked[]> => page.evaluate(() => (window as unknown as { __asked: Asked[] }).__asked.slice());
const forget = (page: Page) => page.evaluate(() => { (window as unknown as { __asked: unknown[] }).__asked.length = 0; });

const fixture = await productFixture({ offlineApiPort: 65530 });
// The same checks on the iPhone engine: eight-details-ios.ts sets PW_ENGINE.
const ENGINE = process.env.PW_ENGINE === 'webkit' ? 'webkit' : 'chromium';
const browser: Browser = ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// A REQUEST CUT OFF BY LEAVING THE PAGE IS NOT THE PAGE'S ERROR (the rule web/e2e/back-gesture.ts set
// on 2026-12-06). When a page is left while one of its own requests is in flight, WebKit cancels the
// request and reports "Fetch API cannot load <url> due to access control checks." on the channel
// Playwright reads page errors from. The reduce-motion pass leaves the open Planet, which polls its
// server, to go back to the menu (CI, eight-details-ios, 40f651c4: /v1/players/me/challenges). So
// exactly that line, for this suite's own API address, on WebKit, and only while the suite is
// leaving a page on purpose, is not counted. Anything else still is.
let leaving = false;
const cutByLeaving = (message: string) => leaving && ENGINE === 'webkit' &&
  /^(?:\w*Error: )?Fetch API cannot load http:\s?\/\/?127\.0\.0\.1:65530\/functions\/v1\/duel\/[\w./-]+ due to access control checks\.$/.test(message);

const open = async (settings: Record<string, unknown>, route?: (page: Page) => Promise<void>) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => { if (!cutByLeaving(String(e))) errors.push(String(e)); });
  if (route) await route(page);
  await playedBefore(page);
  await page.addInitScript((stored) => {
    (window as unknown as Record<string, unknown>).__name = (f: unknown) => f;
    localStorage.setItem('futa05:severgrow.settings.v1', JSON.stringify({ soundOn: false, soundChosenAt: 4102444800000, ...stored }));
    // This player took the music down. (Since 2026-12-13 music a player never chose is on quietly
    // and comes with the game's sounds, owner: "On quietly by default yeah"; web/e2e/music.ts has
    // that. The checks here are about the Sound fader and the menu's key on their own.)
    localStorage.setItem('futa05:music.on', '0');
    const asked: unknown[] = [];
    (window as unknown as { __asked: unknown[] }).__asked = asked;
    const real = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, keyframes: Keyframe[] | PropertyIndexedKeyframes | null, options?: number | KeyframeAnimationOptions) {
      const timing = typeof options === 'number' ? { duration: options } : options ?? {};
      const frames = Array.isArray(keyframes) ? keyframes : keyframes ? [keyframes] : [];
      const props = [...new Set(frames.flatMap((f) => Object.keys(f)))].filter((k) => k !== 'offset' && k !== 'easing' && k !== 'composite');
      asked.push({ on: this.id ? `#${this.id}` : `.${this.getAttribute('class') ?? this.tagName.toLowerCase()}`,
        within: this.closest('[id]:not(:scope)')?.id ?? '', delay: Number(timing.delay ?? 0), duration: Number(timing.duration ?? 0), props, at: performance.now() });
      return real.call(this, keyframes, options);
    };
  }, settings);
  await page.goto(fixture.origin + '/');
  await page.waitForFunction('window.__severgrow?.ready()');
  await page.waitForTimeout(700);
  return { page, errors };
};

const openPractice = async (page: Page) => {
  await page.click('#menu-play');
  await page.waitForTimeout(350);
  await openMenuEntry(page, 'menu-new');
  await page.waitForSelector('#levels', { state: 'visible' });
};

// ----------------------------------------------------------------------------------------------
// Motion on: details 1, 2, 5, 8 from the menu; 3 and 4 in a match.
// ----------------------------------------------------------------------------------------------
{
  const { page, errors } = await open({});

  // 8: the grain holds still on a settled screen, and steps when a window opens.
  const grainAt = () => page.evaluate(() => getComputedStyle(document.getElementById('futa04-film-grain')!).backgroundPosition);
  const grain0 = await grainAt();
  await page.waitForTimeout(900);
  check('8: the grain does not move while nothing opens', (await grainAt()) === grain0, grain0);
  await forget(page);
  await page.click('#menu-settings');
  await page.waitForSelector('#sheet-settings', { state: 'visible' });
  const grain1 = await grainAt();
  check('8: the grain steps to a new frame when a window opens', grain1 !== grain0, `${grain0} -> ${grain1}`);
  await page.waitForTimeout(700);
  check('8: and then holds that frame', (await grainAt()) === grain1);
  check('8: the grain layer itself is never animated', await page.evaluate(() => document.getElementById('futa04-film-grain')!.getAnimations().length === 0
    && getComputedStyle(document.getElementById('futa04-film-grain')!).transitionDuration.split(',').every((d) => parseFloat(d) === 0)));

  // 1: the slide switch.
  // OWNER CHANGED THE CONTROL (2026-12-13: "Sound and music should be faders in settings in style of
  // toggles"): "Sound" was the first switch and these checks tapped it. Sound is a fader now (checked
  // below), so the switch they tap is "Large text", which is there on every phone and starts off.
  const SWITCH = '#sheet-settings [data-setting="largeText"]';
  const switchOf = () => page.evaluate((selector) => {
    const boxes = [...document.querySelectorAll<HTMLInputElement>('#sheet-settings .row input[type="checkbox"]')].filter((b) => b.getClientRects().length > 0);
    const box = document.querySelector<HTMLInputElement>(selector)!;
    const r = box.getBoundingClientRect();
    const cap = getComputedStyle(box, '::after'), lamp = getComputedStyle(box, '::before');
    const shift = cap.transform === 'none' ? 0 : new DOMMatrixReadOnly(cap.transform).m41;
    return { count: boxes.length, w: r.width, h: r.height, right: r.right, on: box.checked, shift, capRadius: cap.borderTopLeftRadius, capW: parseFloat(cap.width), capH: parseFloat(cap.height),
      lamp: parseFloat(lamp.opacity), slot: getComputedStyle(box).backgroundColor, capMove: cap.transitionDuration, row: (box.closest('.row')?.textContent ?? '').trim().slice(0, 24),
      // The longest "delay + duration" each part is told to take, in ms.
      told: [cap, lamp].map((part) => { const ms = (list: string) => list.split(',').map((v) => parseFloat(v) * (v.trim().endsWith('ms') ? 1 : 1000));
        const d = ms(part.transitionDuration), w = ms(part.transitionDelay); return Math.max(...d.map((v, k) => v + (w[k % w.length] ?? 0))); }) };
  }, SWITCH);
  // THE SWITCH IS WAITED FOR, NOT A CLOCK. The checks used to look a fixed 650 ms after the tap. On
  // CI (67c1ae18, one run of two) the machine drew no frame for about 0.7 s, so the slide had not
  // begun when they looked: checked, cap at 0, both transitions still waiting. The slide is now
  // waited for until it has ended (eight seconds at most), and how long it MAY take is pinned by
  // what the parts are told ("seat within 400 ms"), which no machine's mood can change.
  // ...and then two frames: the iPhone engine calls a transition finished by the clock, one frame before the
  // style it answers with has caught up (GitHub, 2026-12-24: 'finished', and the cap read at 21.5 of 22 px).
  const switchSeated = () => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || !/::(before|after)/.test((a.effect as KeyframeEffect | null)?.pseudoElement ?? '')),
    undefined, { timeout: 8000 }).then(() => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))).then(() => true, () => false);
  // THE WINDOW IS WAITED FOR TOO. The switch is measured to the exact pixel, and the window it sits
  // in arrives with a small scale. The checks above leave 700 ms for that; on CI (iPhone engine,
  // 5ab18a6f, once) the machine stalled and the switch was read a hair before the window had
  // landed: 52.004 x 28.002. Whatever is still carrying the switch is waited for until it has ended
  // (eight seconds at most); the size asked for is the same exact 52 x 28.
  await page.evaluate((selector) => {
    const box = document.querySelector(selector)!;
    const carrying = document.getAnimations().filter((a) => { const target = (a.effect as KeyframeEffect | null)?.target;
      return !!target && target !== box && target.contains(box) && Number.isFinite(a.effect?.getComputedTiming().iterations ?? Infinity); });
    return Promise.race([Promise.all(carrying.map((a) => a.finished.catch(() => undefined))), new Promise((done) => setTimeout(done, 8000))]).then(() => undefined);
  }, SWITCH);
  const before = await switchOf();
  check('1: a Settings switch is a 52 x 28 slot', before.w === 52 && before.h === 28, `${before.w} x ${before.h}, ${before.count} switches`);
  check('1: its cap is a squared block, not a round dot', before.capRadius === '5px' && before.capW === 24 && before.capH === 22, `${before.capW} x ${before.capH}, radius ${before.capRadius}`);
  check('1: off: the cap rests left and the lamp is dark', !before.on && before.shift === 0 && before.lamp < 0.1, `shift ${before.shift}, lamp ${before.lamp}`);
  // It starts off here. Tap it the way a thumb does.
  const firstSwitch = page.locator(SWITCH);
  // The slides are heard STARTING, not looked for 60 ms later: a stalled machine had already finished them
  // (GitHub, 2026-12-24: "0 running", and the switch correctly on).
  await page.evaluate((selector) => { const w = window as unknown as { __slid: string[] }; w.__slid = [];
    document.querySelector(selector)!.addEventListener('transitionrun', (e) => { const t = e as TransitionEvent; if (/::(before|after)/.test(t.pseudoElement)) w.__slid.push(t.pseudoElement + t.propertyName); }); }, SWITCH);
  await firstSwitch.click();
  await page.waitForFunction(() => (window as unknown as { __slid: string[] }).__slid.length > 0, undefined, { timeout: 8000 }).catch(() => undefined);
  const moving = await page.evaluate(() => (window as unknown as { __slid: string[] }).__slid.length);
  check('1: the cap slides and the lamp lights as transitions of the switch itself', moving >= 1, `${moving} started`);
  const seated = await switchSeated();
  const lit = await switchOf();
  check('1: on: the cap has travelled 22px and the lamp is fully lit', lit.on && near(lit.shift, 22, 0.01) && lit.lamp === 1, `${lit.on ? 'on' : 'off'}, shift ${lit.shift}, lamp ${lit.lamp}`);
  check('1: the slot keeps its colour on and off (the lamp says it, not a fill)', lit.slot === before.slot, `${before.slot} / ${lit.slot}`);
  check('1: the cap and the lamp are told to seat within 400 ms, on and off', [...before.told, ...lit.told].every((ms) => ms > 0 && ms <= 400), `off ${before.told.join(' / ')} ms, on ${lit.told.join(' / ')} ms`);
  check('1: nothing is left running once the switch has seated', seated && await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && /::(before|after)/.test((a.effect as KeyframeEffect | null)?.pseudoElement ?? '')).length === 0));
  await page.screenshot({ path: `${SHOTS}/1-switch-on.png` });
  await firstSwitch.click();
  await page.waitForTimeout(60);
  const returned = await switchSeated();
  const dark = await switchOf();
  check('1: off again: the cap returns and the lamp goes dark', returned && !dark.on && dark.shift === 0 && dark.lamp < 0.1, `shift ${dark.shift}, lamp ${dark.lamp}`);

  // 1, made long: the Sound fader (owner, 2026-12-13). The same slot, cap and lamp; the lamp's
  // length is the level, and all the way down is off. Sound starts off here.
  // (read by the page's own name for it: the page adds the channel's prefix itself, channel.ts)
  const savedSound = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('severgrow.settings.v1') ?? '{}') as { soundOn?: boolean; sfxVolume?: number }; return { on: s.soundOn, level: s.sfxVolume }; });
  const down = await faderNow(page, 'sound-fader');
  check('fader: Sound is a 148 x 28 slot of the switch\'s own colour, ending where the switches end', down.slot.width === 148 && down.slot.height === 28 && down.slot.colour === before.slot && near(down.slot.right, before.right, 0.5),
    `${down.slot.width} x ${down.slot.height}, right edge ${down.slot.right} / ${before.right}`);
  check('fader: a thumb has 44px to hold it', down.touch.height === 44 && down.touch.width >= 140, `${down.touch.width} x ${down.touch.height}`);
  check('fader: sound off: the cap rests at the bottom and the lamp is dark', down.value === 0 && down.off && down.lamp.opacity === 0 && down.said === 'Off', `level ${down.value}, lamp ${down.lamp.opacity}, "${down.said}"`);
  await dragFader(page, 'sound-fader', 60);
  await page.waitForTimeout(450);
  // The lamp lights over the page's own frames, like its fade to dark below. A loaded machine can
  // hold those frames back (CI f32640d0, the iPhone engine: opacity 0.53 at 450 ms, the level already
  // set), so wait for the full light itself, for at most two seconds, then read everything as before.
  await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('#sound-fader')!.parentElement!.querySelector('.fader-lamp')!).opacity) === 1, undefined, { timeout: 2000 }).catch(() => undefined);
  const up = await faderNow(page, 'sound-fader');
  check('fader: dragging the cap up turns sound on at that level', up.value === 60 && !up.off && up.said === '60%', `level ${up.value}, "${up.said}"`);
  check('fader: the lamp is lit from the left end to the middle of the cap', up.lamp.opacity === 1 && near(up.lamp.width, 10 + 118 * 0.6, 0.6), `${up.lamp.width.toFixed(1)}px, opacity ${up.lamp.opacity}`);
  const savedUp = await savedSound();
  check('fader: the choice and the level are saved when the player lets go', savedUp.on === true && savedUp.level === 60, JSON.stringify(savedUp));
  check('fader: nothing is left running once it rests', up.running === 0, `${up.running} running`);
  await page.screenshot({ path: `${SHOTS}/1-fader-60.png` });
  await page.locator('#sound-fader').press('ArrowLeft');
  const stepped = await faderNow(page, 'sound-fader');
  check('fader: an arrow key moves it one step of 5', stepped.value === 55 && (await savedSound()).level === 55, `level ${stepped.value}`);
  await dragFader(page, 'sound-fader', 0);
  await page.waitForTimeout(450);
  // The lamp dies away over 320 ms of the page's own frames. A loaded machine can hold those frames
  // back (CI 77b65180, the iPhone engine: still fully lit at 450 ms, with the fader already off and
  // saved), so wait for the dark itself, for at most two seconds, then read everything as before.
  await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('#sound-fader')!.parentElement!.querySelector('.fader-lamp')!).opacity) === 0, undefined, { timeout: 2000 }).catch(() => undefined);
  const off = await faderNow(page, 'sound-fader');
  const savedOff = await savedSound();
  check('fader: all the way down is off; the lamp goes dark and the level is kept for next time', off.value === 0 && off.off && off.lamp.opacity === 0 && savedOff.on === false && savedOff.level === 55,
    `level ${off.value}, lamp ${off.lamp.opacity}, saved ${JSON.stringify(savedOff)}`);
  check('fader: the menu\'s speaker follows it', await page.evaluate(() => document.getElementById('menu-sound')?.getAttribute('aria-pressed') === 'false'));
  // The menu's corner key (owner, 2026-12-13: it switches everything). This player took the music
  // down, so everything is the game's sounds. Settings lies over the menu, so the key is pressed
  // through the page: its own click handler, the same one a finger reaches.
  const pressKey = () => page.evaluate(() => { const key = document.getElementById('menu-sound')!; key.click(); return key.getAttribute('aria-pressed'); });
  const keyOn = await pressKey();
  await page.waitForTimeout(200);
  const keyedOn = await faderNow(page, 'sound-fader');
  const savedKeyOn = await savedSound();
  check('key: with nothing playing a press turns the game\'s sounds on, at the level the player left', keyOn === 'true' && keyedOn.value === 55 && savedKeyOn.on === true && savedKeyOn.level === 55,
    `pressed ${keyOn}, fader ${keyedOn.value}, saved ${JSON.stringify(savedKeyOn)}`);
  const keyOff = await pressKey();
  await page.waitForTimeout(200);
  const keyedOff = await faderNow(page, 'sound-fader');
  const savedKeyOff = await savedSound();
  check('key: pressed again it silences them, and Settings shows it', keyOff === 'false' && keyedOff.value === 0 && keyedOff.off && savedKeyOff.on === false && savedKeyOff.level === 55,
    `pressed ${keyOff}, fader ${keyedOff.value}, saved ${JSON.stringify(savedKeyOff)}`);
  // (THE OWNER CHANGED THE START, 2026-12-13: this pinned "music the player never raised stays down,
  // and nothing is saved for it". Never-chosen music now plays quietly; a player's own "down" is kept.)
  check('key: music the player took down stays down through all of it', await page.evaluate(() => (document.getElementById('music-fader') as HTMLInputElement | null)?.value === '0' && localStorage.getItem('music.on') === '0'));

  // 2: the two-way selector.
  const segOf = () => page.evaluate(() => {
    const seg = document.getElementById('hand-side-seg')!;
    const plate = getComputedStyle(seg, '::before');
    const buttons = [...seg.querySelectorAll<HTMLElement>('.seg-btn')];
    const r = seg.getBoundingClientRect();
    return { plate: seg.dataset.plate !== undefined, at: seg.style.getPropertyValue('--seg-at'), x: plate.transform === 'none' ? 0 : new DOMMatrixReadOnly(plate.transform).m41,
      plateW: parseFloat(plate.width), w: r.width, on: buttons.findIndex((b) => b.classList.contains('on')), checked: buttons.map((b) => b.getAttribute('aria-checked')),
      widths: buttons.map((b) => b.getBoundingClientRect().width), fills: buttons.map((b) => getComputedStyle(b).backgroundColor),
      focus: buttons.indexOf(document.activeElement as HTMLElement), heights: buttons.map((b) => b.getBoundingClientRect().height) };
  });
  await page.evaluate(() => {
    const seg = document.getElementById('hand-side-seg')!;
    seg.scrollIntoView({ block: 'center' });
    [...seg.querySelectorAll('.seg-btn')].forEach((b, i) => { (b as unknown as { __kept: number }).__kept = i + 1; });
  });
  await page.waitForTimeout(150);
  const seg0 = await segOf();
  check('2: Hand side is a two-way selector with one plate', seg0.plate && seg0.widths.length === 2 && near(seg0.widths[0]!, seg0.widths[1]!, 0.5), JSON.stringify(seg0.widths));
  check('2: the plate sits under the chosen side', seg0.on === 0 && seg0.x === 0 && seg0.checked.join() === 'true,false', `on ${seg0.on}, x ${seg0.x}`);
  check('2: the chosen button has no fill of its own (the plate is the fill)', seg0.fills.every((f) => f === 'rgba(0, 0, 0, 0)'), seg0.fills.join(' | '));
  check('2: each side is a 44px touch target', seg0.heights.every((h) => h >= 44), seg0.heights.join(', '));
  const left = page.locator('#hand-side-seg .seg-btn').nth(1);
  await left.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(50);
  const travelling = await page.evaluate(() => document.getAnimations().some((a) => (a.effect as KeyframeEffect | null)?.pseudoElement === '::before' && (a.effect as KeyframeEffect).target?.id === 'hand-side-seg'));
  check('2: choosing the other side moves the plate (a transition, not a swap)', travelling);
  await page.screenshot({ path: `${SHOTS}/2-selector-travelling.png` });
  // Until the plate's own slide is over (a slow machine starts it late), then where it stands.
  await page.waitForFunction(() => !document.getAnimations().some((a) => (a.effect as KeyframeEffect | null)?.target?.id === 'hand-side-seg'), undefined, { timeout: 5000 });
  const seg1 = await segOf();
  check('2: the plate has arrived under Left', seg1.on === 1 && seg1.checked.join() === 'false,true' && near(seg1.x, seg1.plateW + 2, 1), `x ${seg1.x}, plate ${seg1.plateW}`);
  check('2: the same two buttons are still there', await page.evaluate(() => [...document.querySelectorAll('#hand-side-seg .seg-btn')].map((b) => (b as unknown as { __kept?: number }).__kept).join() === '1,2'));
  check('2: focus stays on the button that was pressed', seg1.focus === 1, `focus index ${seg1.focus}`);
  check('2: the selector did not change size', near(seg1.w, seg0.w, 0.5), `${seg0.w} -> ${seg1.w}`);
  await page.locator('#hand-side-seg .seg-btn').nth(0).click();
  await page.waitForTimeout(450);
  check('2: a tap moves it back', (await segOf()).on === 0);
  await page.screenshot({ path: `${SHOTS}/1-2-settings.png` });

  // 5: the Tutorial list has nine levels; six are dealt, in order, and the rest are simply there.
  await page.evaluate(() => { document.getElementById('sheet-settings')!.scrollTop = 0; });
  await forget(page);
  await page.click('#settings-tutorial');
  await page.waitForSelector('#sheet-tutorial', { state: 'visible' });
  await page.waitForTimeout(120);
  await page.screenshot({ path: `${SHOTS}/5-tutorial-mid-deal.png` });
  const dealtTutorial = (await askedOf(page)).filter((a) => a.props.includes('translate') && a.within === 'tutorial-levels');
  const rows = await page.evaluate(() => document.querySelectorAll('#tutorial-levels > *').length);
  check('5: the Tutorial list deals six of its keys and no more', rows > DEAL.cap && dealtTutorial.length === DEAL.cap, `${rows} rows, ${dealtTutorial.length} dealt`);
  const steps = dealtTutorial.map((a, i) => (i ? a.delay - dealtTutorial[i - 1]!.delay : 0)).slice(1);
  check('5: one after another, a steady beat apart', steps.length === DEAL.cap - 1 && steps.every((s) => s === DEAL.step), steps.join(','));
  check('5: a dealt key only fades and travels a few pixels (no filter, no size)', dealtTutorial.every((a) => a.props.sort().join() === 'opacity,translate' && a.duration <= 200), JSON.stringify(dealtTutorial[0] ?? null));
  await page.waitForTimeout(900);
  check('5: nothing of the deal remains afterwards', await page.evaluate(() => [...document.querySelectorAll('#tutorial-levels > *')].every((k) => k.getAnimations().length === 0 && getComputedStyle(k).opacity === '1')));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // 5, and the way into a match: Practice match deals its four levels, and a key works at once.
  await page.goto(fixture.origin + '/');
  await page.waitForFunction('window.__severgrow?.ready()');
  await page.waitForTimeout(600);
  await forget(page);
  await openPractice(page);
  const dealtLevels = (await askedOf(page)).filter((a) => a.props.includes('translate') && a.within === 'level-grid');
  const levelKeys = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#level-grid > *')].filter((k) => k.getClientRects().length > 0).length);
  check('5: Practice match deals each of its level keys', levelKeys >= 3 && dealtLevels.length === Math.min(levelKeys, DEAL.cap), `${levelKeys} keys, ${dealtLevels.length} dealt`);
  check('5: the first key waits one short beat after its sheet', dealtLevels.length > 0 && dealtLevels[0]!.delay >= DEAL.first && dealtLevels[0]!.delay <= DEAL.first + 150, String(dealtLevels[0]?.delay));
  await page.screenshot({ path: `${SHOTS}/5-practice-mid-deal.png` });
  // No wait: a key is tappable from the first frame of its deal.
  await page.click('#level-grid [data-difficulty="easy"]');
  await page.waitForFunction('!!window.__severgrow.state() && !window.__severgrow.busy()', null, { timeout: 30000 });
  check('5: a key pressed while it is still being dealt starts the match', true);
  await page.waitForTimeout(1500);

  // 3: the turn lamp. Sample it on my turn, then play until it is the opponent's.
  const lamp = () => page.evaluate(() => {
    const rim = document.querySelector('#board .planet-turn-rim'), glow = document.querySelector('#board .planet-turn-glow');
    const line = document.querySelector('#board .planet-turn-line');
    return { turn: document.body.dataset.turn ?? '', rim: rim ? getComputedStyle(rim).transitionDuration : 'missing', glow: glow ? getComputedStyle(glow).transitionDuration : 'missing',
      rimEase: rim ? getComputedStyle(rim).transitionTimingFunction : '', rimOpacity: rim ? parseFloat(getComputedStyle(rim).opacity) : -1,
      halo: line ? getComputedStyle(line).filter : 'missing', filtered: [rim, glow].map((n) => (n ? getComputedStyle(n).filter : 'missing')).join() };
  });
  const seen = new Map<string, Awaited<ReturnType<typeof lamp>>>();
  const t0 = Date.now();
  while (Date.now() - t0 < 60_000 && !(seen.has('you') && seen.has('opponent'))) {
    const sample = await lamp();
    if (!seen.has(sample.turn)) seen.set(sample.turn, sample);
    const s = await page.evaluate(() => { const h = (window as unknown as { __severgrow: { state(): { result?: unknown; turnPlayer: number } | null; legal(): { t: string }[]; busy(): boolean; playFor(a: unknown, who: number): void } }).__severgrow; const st = h.state(); return { over: !!st?.result, mine: st?.turnPlayer === 0, busy: h.busy(), n: h.legal().length }; });
    if (s.over) break;
    if (s.busy || !s.n || !s.mine) { await page.waitForTimeout(50); continue; }
    await page.evaluate(() => { const h = (window as unknown as { __severgrow: { legal(): { t: string }[]; playFor(a: unknown, who: number): void } }).__severgrow; const l = h.legal(); const a = ['Draw', 'EndAct', 'Discard', 'Sprout'].map((k) => l.find((x) => x.t === k)).find(Boolean) ?? l[0]; h.playFor(a, 0); });
    await page.waitForTimeout(40);
  }
  const mine = seen.get('you'), theirs = seen.get('opponent');
  check('3: on my turn the lamp strikes in under a tenth of a second', mine?.rim === '0.09s' && mine.rimEase === 'linear', JSON.stringify(mine ?? [...seen.keys()]));
  check('3: its glow blooms a little later than the line', mine?.glow === '0.3s', mine?.glow ?? '');
  check('3: when the turn passes it fades slowly (the afterglow)', theirs?.rim === '0.46s' && theirs.glow === '0.46s', JSON.stringify(theirs ?? [...seen.keys()]));
  check('3: nothing with a filter fades: the line wears no halo while it dims', theirs?.halo === 'none' && theirs.filtered === 'none,none', JSON.stringify({ halo: theirs?.halo, filtered: theirs?.filtered }));
  // Back on my turn and settled. The light is a strip in the slab's edge now (owner, 2026-12-22): it glows by a
  // painted stroke round the back, and never by a filter.
  const litAgain = await page.waitForFunction(() => { const [line, glow] = ['line', 'glow'].map((n) => document.querySelector(`#board .planet-turn-${n}`)); return document.body.dataset.turn === 'you' && !!line && !!glow && getComputedStyle(line).filter === 'none' && getComputedStyle(glow).opacity === '1' && glow.getAnimations().length === 0; }, null, { timeout: 60_000 }).then(() => true, () => false);
  check('3: once lit and still, the strip and its glow are full on, with no filter', litAgain);
  await page.screenshot({ path: `${SHOTS}/3-turn-lamp.png` });
  check('menu and match pages raised no script errors', errors.length === 0, errors.join(' | ').slice(0, 300));
  await page.close();
}

// ----------------------------------------------------------------------------------------------
// Detail 4: the Blitz clock's last three seconds.
// ----------------------------------------------------------------------------------------------
{
  const { page, errors } = await open({});
  await openPractice(page);
  await page.waitForTimeout(500);
  await page.click('#level-grid [data-difficulty="pro"]');
  await page.waitForSelector('#blitz-clock', { state: 'visible', timeout: 30000 });
  await page.waitForTimeout(1200);
  await forget(page);
  const clock = await page.evaluate(() => {
    const root = document.getElementById('blitz-clock')!;
    const flare = root.querySelector('.bc-flare');
    const off = root.querySelector('polygon:not(.on)'), on = root.querySelector('polygon.on');
    return { flare: !!flare, flareOpacity: flare ? getComputedStyle(flare).opacity : '', flareHidden: flare?.getAttribute('aria-hidden'), flareTaps: flare ? getComputedStyle(flare).pointerEvents : '',
      off: off ? getComputedStyle(off).transitionDuration : 'none found', on: on ? getComputedStyle(on).transitionDuration : 'none found' };
  });
  check('4: the clock has a light behind its digits that is dark at rest', clock.flare && clock.flareOpacity === '0' && clock.flareHidden === 'true' && clock.flareTaps === 'none', JSON.stringify(clock));
  check('4: a segment lights at once and fades like phosphor when it goes out', clock.on === '0s' && clock.off === '0.11s', `on ${clock.on}, off ${clock.off}`);
  // The last three seconds of MY 30 s turn. If the computer moves first, mine starts after it.
  const ticked = await page.waitForFunction(() => (window as unknown as { __asked: { on: string }[] }).__asked.filter((a) => /bc-flare/.test(a.on)).length >= 2, null, { timeout: 75_000 }).then(() => true, () => false);
  const ticks = (await askedOf(page)).filter((a) => /bc-flare/.test(a.on));
  check('4: the last seconds tick', ticked, `${ticks.length} ticks`);
  check('4: each tick is light only: opacity, never size', ticks.length > 0 && ticks.every((a) => a.props.join() === 'opacity' && a.duration === BLITZ_TICK_GLOW.ms), JSON.stringify(ticks[0] ?? null));
  check('4: the ticks are a second apart', ticks.length >= 2 && near(ticks[1]!.at - ticks[0]!.at, 1000, 120), ticks.length >= 2 ? String(Math.round(ticks[1]!.at - ticks[0]!.at)) : '');
  const sized = (await askedOf(page)).filter((a) => a.within === 'blitz-clock' || a.on === '#blitz-clock').filter((a) => a.props.some((p) => /transform|scale/.test(p)));
  check('4: nothing on the clock is scaled', sized.length === 0, JSON.stringify(sized));
  await page.screenshot({ path: `${SHOTS}/4-blitz-clock.png` });
  // Up to three ticks, a second apart: wait for a moment between or after them.
  const darkAgain = await page.waitForFunction(() => { const flare = document.querySelector('#blitz-clock .bc-flare')!; return flare.getAnimations().length === 0 && getComputedStyle(flare).opacity === '0'; }, null, { timeout: 5000 }).then(() => true, () => false);
  check('4: the light is dark again after a tick, with nothing left running', darkAgain);
  check('the Blitz page raised no script errors', errors.length === 0, errors.join(' | ').slice(0, 300));
  await page.close();
}

// ----------------------------------------------------------------------------------------------
// Detail 6, offline: the Planet cannot be read.
// ----------------------------------------------------------------------------------------------
const noticeOf = (page: Page) => page.evaluate(() => {
  const n = document.getElementById('online-world-notice')!;
  const canvas = n.querySelector('canvas'), key = n.querySelector<HTMLElement>('.world-notice-retry');
  const k = key?.getBoundingClientRect();
  const hit = k ? document.elementFromPoint(k.left + k.width / 2, k.top + k.height / 2) : null;
  const panel = n.getBoundingClientRect();
  return { led: n.dataset.led ?? '', text: (n.textContent ?? '').trim(), role: n.getAttribute('role'), shown: n.getClientRects().length > 0,
    canvas: canvas ? [canvas.getBoundingClientRect().width, canvas.getBoundingClientRect().height].map(Math.round) : null, ledHidden: n.querySelector('.world-notice-led')?.getAttribute('aria-hidden'),
    blink: canvas ? getComputedStyle(canvas).animationName : '', count: canvas ? getComputedStyle(canvas).animationIterationCount : '',
    key: k ? { w: k.width, h: k.height, label: key!.getAttribute('aria-label'), drawn: getComputedStyle(key!, '::after').content, hit: !!hit && (hit === key || key!.contains(hit)), inside: k.left >= 0 && k.right <= innerWidth && k.top >= 0 && k.bottom <= innerHeight } : null,
    box: [panel.left, panel.top, panel.right, panel.bottom].map(Math.round), wide: innerWidth };
});
{
  const { page, errors } = await open({});
  await page.click('#menu-world');
  const failedRead = await page.waitForFunction(() => document.getElementById('online-world-notice')?.dataset.led === 'nomap', null, { timeout: 45_000 }).then(() => true, () => false);
  check('6: with no connection the Planet says so on the dot display', failedRead);
  await page.waitForTimeout(300);
  const n = await noticeOf(page);
  check('6: the sentence is still the notice\'s only text, for screen readers and checks', n.text === ONLINE.worldError && n.role === 'status' && n.ledHidden === 'true', n.text);
  check('6: the display is drawn', !!n.canvas && n.canvas[0]! > 60 && n.canvas[1]! > 8, JSON.stringify(n.canvas));
  check('6: a failure does not blink', n.blink === 'none', n.blink);
  check('6: there is a real Try again key, 44px tall, on screen and the thing a finger hits', !!n.key && n.key.h >= 44 && n.key.w >= 44 && n.key.hit && n.key.inside && n.key.label === ONLINE.worldRetry && n.key.drawn.includes(ONLINE.worldRetry), JSON.stringify(n.key));
  check('6: the notice fits the phone', n.box[0]! >= 0 && n.box[2]! <= n.wide, JSON.stringify(n.box));
  await page.screenshot({ path: `${SHOTS}/6-planet-no-map.png` });
  const afterPress = await page.evaluate(() => {
    const key = document.querySelector<HTMLElement>('#online-world-notice .world-notice-retry')!;
    key.click();
    const n = document.getElementById('online-world-notice')!;
    return { led: n.dataset.led ?? '', text: (n.textContent ?? '').trim(), key: !!n.querySelector('.world-notice-retry') };
  });
  check('6: pressing it goes straight back to reading the map', afterPress.led === 'scanning' && afterPress.text === ONLINE.worldLoading && !afterPress.key, JSON.stringify(afterPress));
  const again = await page.waitForFunction(() => document.getElementById('online-world-notice')?.dataset.led === 'nomap', null, { timeout: 45_000 }).then(() => true, () => false);
  check('6: and reports the failure again when the read fails again', again);
  await page.keyboard.press('Tab');
  check('6: the key is reachable from the keyboard', await page.evaluate(() => { const key = document.querySelector<HTMLElement>('#online-world-notice .world-notice-retry'); key?.focus(); return document.activeElement === key; }));
  check('the offline Planet raised no script errors', errors.length === 0, errors.join(' | ').slice(0, 300));
  await page.close();
}

// ----------------------------------------------------------------------------------------------
// Details 6 and 7 with a server: SCANNING while the map is on its way, then a balance that changes.
// ----------------------------------------------------------------------------------------------
const PLAYER = '22222222-2222-4222-8222-222222222222';
const claim = (cellId: string) => ({ cellId, ownerId: 'other', ownerName: 'Cedar', ownerTag: 'ABCD', ownerLevel: 3, colour: 'hsl(150 32% 52%)', claimedAt: 1 });
const world = { version: WORLD_VERSION, revision: 7, cost: 100, challengeStake: 0, cells: seenWorld(['0,0', '1,0']), claims: [claim('0,0')], disputes: [] };
let balance = 40;
let worldDelay = 2600;
const served = (page: Page) => page.route('http://127.0.0.1:65530/**', async (route) => {
  const req = route.request();
  const headers = { 'content-type': 'application/json', 'access-control-allow-origin': (await req.headerValue('origin')) ?? '*', 'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': (await req.headerValue('access-control-request-headers')) ?? 'authorization,content-type,x-futasaku-client-version,x-futasaku-rules-version' };
  if (req.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers }); return; }
  if (/\/realtime\//.test(req.url())) { await route.abort(); return; }
  const path = new URL(req.url()).pathname.replace(/^\/functions\/v1\/duel/, '');
  const reply = (status: number, body: unknown) => route.fulfill({ status, headers, body: JSON.stringify(body) }).catch(() => undefined);
  switch (`${req.method()} ${path}`) {
    case 'GET /v1/health': return reply(200, { ok: true, features: {} });
    case 'POST /v1/guests': return reply(201, { ok: true, player: { id: PLAYER, kind: 'guest', displayName: 'MossyGrove' }, token: 'eight-token', serverNow: Date.now() });
    case 'GET /v1/world': await new Promise((r) => setTimeout(r, worldDelay)); return reply(200, { ok: true, world });
    case 'GET /v1/seeds/wallet': return reply(200, { ok: true, wallet: { balance, lifetimeEarned: balance, lifetimeSpent: 0, worldInvitationSeen: true }, campaignHighestLevel: null });
    case 'GET /v1/world/challenges': return reply(200, { ok: true, incoming: [], outgoing: [], serverNow: Date.now() });
    case 'GET /v1/world/colour': return reply(200, { ok: true, colour: { colourId: 0, colour: 'hsl(150 32% 52%)', name: 'Moss', chosen: false, canChange: true, nextChangeAt: null } });
    default: return reply(503, { ok: false, code: 'UNAVAILABLE', message: 'not in this fixture' });
  }
});
type WalletRow = { row: { numberMid: number; wordMid: number; iconMid: number; numberH: number }; wordH: number };
const oneRow = (name: string, w: WalletRow) => check(name,
  Math.abs(w.row.numberMid - w.row.wordMid) <= 2 && Math.abs(w.row.iconMid - w.row.wordMid) <= 3 && w.wordH > 0 && w.wordH <= w.row.numberH + 2,
  JSON.stringify({ ...w.row, wordH: w.wordH }));
const walletOf = (page: Page) => page.evaluate(() => {
  const seeds = document.querySelector<HTMLElement>('#online-world-wallet .world-seeds');
  const number = seeds?.querySelector<HTMLElement>('.seed-balance-number');
  const word = seeds?.querySelector<HTMLElement>('.seed-balance');
  const windows = [...(number?.querySelectorAll<HTMLElement>('.count-drum-window') ?? [])];
  const w = word?.getBoundingClientRect(), s = seeds?.getBoundingClientRect();
  // ONE ROW, BY EYE (owner screenshot, 2026-12-19: on an iPhone the number rode a full line above
  // "SEEDS" while the row's own box simply grew with it, so a height-only check passed). The number,
  // the word beside it and the leaf are compared by their vertical centres.
  const after = [...(word?.childNodes ?? [])].find((x) => x.nodeType === Node.TEXT_NODE && /SEEDS/.test(x.textContent ?? ''));
  const range = document.createRange();
  if (after) range.selectNodeContents(after);
  const t = after ? range.getBoundingClientRect() : null, n = number?.getBoundingClientRect(), i = seeds?.querySelector('.seed-icon')?.getBoundingClientRect();
  const mid = (r: DOMRect | null | undefined) => (r ? r.top + r.height / 2 : NaN);
  const row = { numberMid: +mid(n).toFixed(1), wordMid: +mid(t).toFixed(1), iconMid: +mid(i).toFixed(1), numberH: n ? Math.round(n.height) : 0 };
  return { row, text: (seeds?.textContent ?? '').trim(), windows: windows.length, digits: windows.map((x) => x.querySelector<HTMLElement>(':scope > .count-drum-face')?.dataset.digit ?? '').join(''),
    turning: document.querySelectorAll('#online-world-wallet .is-turning, #online-world-wallet .count-drum-drum').length, kept: (seeds as unknown as { __kept?: boolean } | null)?.__kept === true,
    wordH: w ? Math.round(w.height) : 0, lineH: s ? Math.round(s.height) : 0, spoken: number?.querySelector('.count-drum-sr')?.textContent ?? '', hiddenWindows: windows.every((x) => x.getAttribute('aria-hidden') === 'true') };
});
{
  const { page, errors } = await open({}, served);
  await page.click('#menu-world');
  await page.waitForFunction(() => document.getElementById('online-world-notice')?.dataset.led === 'scanning', null, { timeout: 15_000 }).catch(() => undefined);
  const n = await noticeOf(page);
  check('6: while the map is on its way the display reads SCANNING', n.led === 'scanning' && n.text === ONLINE.worldLoading && n.shown && !!n.canvas, JSON.stringify({ led: n.led, text: n.text }));
  check('6: its blink is counted, so it ends by itself', n.blink === 'world-led-scan' && Number(n.count) > 0 && Number.isFinite(Number(n.count)), `${n.blink} x ${n.count}`);
  check('6: there is no key while it is only loading', n.key === null);
  await page.screenshot({ path: `${SHOTS}/6-planet-scanning.png` });
  const cleared = await page.waitForFunction(() => { const x = document.getElementById('online-world-notice')!; return x.dataset.led === undefined && (x.textContent ?? '') === ''; }, null, { timeout: 30_000 }).then(() => true, () => false);
  check('6: when the map arrives the display goes away', cleared);

  // 7: the balance.
  await page.waitForFunction(() => /SEEDS/.test(document.querySelector('#online-world-wallet .world-seeds')?.textContent ?? ''), null, { timeout: 30_000 }).catch(() => undefined);
  await page.waitForTimeout(400);
  const first = await walletOf(page);
  check('7: the wallet reads "40 SEEDS", exactly as before', first.text === '40 SEEDS', first.text);
  check('7: each digit sits in its own window, and a screen reader gets the plain number', first.windows === 2 && first.digits === '40' && first.spoken === '40' && first.hiddenWindows, JSON.stringify(first));
  check('7: the first paint does not roll', first.turning === 0 && (await askedOf(page)).filter((a) => /count-drum-drum/.test(a.on)).length === 0);
  check('7: the number sits on the same line as its word', first.wordH > 0 && first.wordH <= first.lineH + 1, `${first.wordH} in ${first.lineH}`);
  oneRow('7: the number, its word and the leaf share one row', first);
  await page.screenshot({ path: `${SHOTS}/7-seeds-40.png` });
  await page.evaluate(() => { (document.querySelector('#online-world-wallet .world-seeds') as unknown as { __kept: boolean }).__kept = true; });
  await forget(page);
  balance = 135;
  worldDelay = 0;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const rolled = await page.waitForFunction(() => /^135 SEEDS$/.test((document.querySelector('#online-world-wallet .world-seeds')?.textContent ?? '').trim()), null, { timeout: 30_000 }).then(() => true, () => false);
  check('7: a new balance arrives as "135 SEEDS"', rolled, (await walletOf(page)).text);
  const during = await walletOf(page);
  const wheels = (await askedOf(page)).filter((a) => /count-drum-drum/.test(a.on));
  check('7: it is the same element as before (that is what lets it roll)', during.kept);
  check('7: every wheel that changed turns, the lowest first, each carry a beat later', wheels.length === 3 && wheels.map((w) => w.delay).join() === [0, DRUM.carryDelay, 2 * DRUM.carryDelay].join() && wheels[0]!.duration === DRUM.ms && wheels[1]!.duration === DRUM.carryMs, JSON.stringify(wheels.map((w) => [w.delay, w.duration])));
  check('7: a wheel only slides (transform), nothing else', wheels.every((w) => w.props.join() === 'transform'));
  await page.screenshot({ path: `${SHOTS}/7-seeds-rolling.png` });
  await page.waitForTimeout(1400);
  const settled = await walletOf(page);
  check('7: afterwards it is plain digits again with nothing left running', settled.turning === 0 && settled.digits === '135' && settled.windows === 3 && settled.text === '135 SEEDS', JSON.stringify(settled));
  oneRow('7: after the roll the number, its word and the leaf still share one row', settled);
  await forget(page);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(1500);
  check('7: the same balance again moves nothing', (await askedOf(page)).filter((a) => /count-drum-drum/.test(a.on)).length === 0);
  await page.screenshot({ path: `${SHOTS}/7-seeds-135.png` });
  check('the served Planet raised no script errors', errors.length === 0, errors.join(' | ').slice(0, 300));
  await page.close();
}

// ----------------------------------------------------------------------------------------------
// Reduce motion: none of the eight moves.
// ----------------------------------------------------------------------------------------------
{
  balance = 40; worldDelay = 2600;
  const { page, errors } = await open({ reduceMotion: true }, served);
  // The Planet first, while its map is still on the way.
  await page.click('#menu-world');
  await page.waitForFunction(() => document.getElementById('online-world-notice')?.dataset.led === 'scanning', null, { timeout: 15_000 }).catch(() => undefined);
  const n = await noticeOf(page);
  check('reduce motion, 6: SCANNING is shown steadily, without a blink', n.led === 'scanning' && n.blink === 'none', `${n.led} ${n.blink}`);
  await page.waitForFunction(() => /SEEDS/.test(document.querySelector('#online-world-wallet .world-seeds')?.textContent ?? ''), null, { timeout: 30_000 }).catch(() => undefined);
  await forget(page);
  balance = 135; worldDelay = 0;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => /^135 SEEDS$/.test((document.querySelector('#online-world-wallet .world-seeds')?.textContent ?? '').trim()), null, { timeout: 30_000 }).catch(() => undefined);
  const w = await walletOf(page);
  check('reduce motion, 7: the new balance is simply there', w.text === '135 SEEDS' && w.turning === 0 && (await askedOf(page)).filter((a) => /count-drum-drum/.test(a.on)).length === 0, JSON.stringify(w));
  leaving = true;
  await page.goto(fixture.origin + '/');
  await page.waitForFunction('window.__severgrow?.ready()');
  await page.waitForTimeout(500);
  leaving = false;
  const grain0 = await page.evaluate(() => getComputedStyle(document.getElementById('futa04-film-grain')!).backgroundPosition);
  await page.click('#menu-settings');
  await page.waitForSelector('#sheet-settings', { state: 'visible' });
  await page.waitForTimeout(300);
  check('reduce motion, 8: the grain stays on its frame', (await page.evaluate(() => getComputedStyle(document.getElementById('futa04-film-grain')!).backgroundPosition)) === grain0);
  const calm = await page.evaluate(() => {
    const box = [...document.querySelectorAll<HTMLInputElement>('#sheet-settings .row input[type="checkbox"]')].find((b) => b.getClientRects().length > 0)!;
    const seg = document.getElementById('hand-side-seg')!;
    const zero = (d: string) => d.split(',').every((x) => parseFloat(x) === 0);
    return { cap: zero(getComputedStyle(box, '::after').transitionDuration) || getComputedStyle(box, '::after').transitionProperty === 'none',
      plate: zero(getComputedStyle(seg, '::before').transitionDuration) || getComputedStyle(seg, '::before').transitionProperty === 'none' };
  });
  check('reduce motion, 1: the cap changes side without sliding', calm.cap);
  check('reduce motion, 2: the plate changes side without travelling', calm.plate);
  await forget(page);
  await page.evaluate(() => { document.getElementById('sheet-settings')!.scrollTop = 0; });
  await page.click('#settings-tutorial');
  await page.waitForSelector('#sheet-tutorial', { state: 'visible' });
  await page.waitForTimeout(400);
  check('reduce motion, 5: no key is dealt', (await askedOf(page)).filter((a) => a.props.includes('translate')).length === 0);
  const rim = await page.evaluate(() => { const probe = document.createElement('div'); probe.id = 'board'; probe.innerHTML = '<i class="planet-turn-rim"></i>'; probe.hidden = false; probe.style.cssText = 'position:fixed;left:-99px'; document.body.append(probe); const d = getComputedStyle(probe.firstElementChild!); const out = d.transitionProperty === 'none' || d.transitionDuration.split(',').every((x) => parseFloat(x) === 0); probe.remove(); return out; });
  check('reduce motion, 3: the turn lamp changes without a fade', rim);
  check('the reduce-motion pages raised no script errors', errors.length === 0, errors.join(' | ').slice(0, 300));
  await page.close();
}

await browser.close();
await fixture.close();
console.log(failed ? `\n${failed} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
