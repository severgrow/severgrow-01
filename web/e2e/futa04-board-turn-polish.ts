// Behavioral checks for the Futa04 board/turn polish. Build CHANNEL=futa04 first.
// PW_CHROMIUM=/usr/bin/chromium node --import tsx web/e2e/futa04-board-turn-polish.ts
// FUTA04_URL / FUTA04_DIST may target an existing preview or an isolated built folder.
// Hooks only read the session: every Draw, placement, Undo, Skip and Throw uses real UI input.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { CDPSession, Page } from 'playwright-core';
import { preview } from 'vite';
import { apply, coordKey, legalActions, newGame, viewFor } from '../../src/engine/index.js';
import type { Action, State } from '../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../src/bots/levels.js';
import { decodeSave } from '../src/logic/persist.js';
import { hexCenter } from './drawing.js';
import { positionSave } from './position.js';
import { assertDistChannel } from './helpers/dist-channel.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { fruitPosition, NINE_CHAIN } from './fruitcards-pos.js';
import { goldFrameSize } from '../src/ui/goldframe-geometry.js';
import { GOLD_ATLAS_SIZE, GOLD_LOOK_COUNT } from '../src/ui/forestAshData.js';
import { fixture } from '../../tests/helpers.js';
import { peakGlow, reachOf } from './helpers/card-light.js';

const port = Number(process.env.FUTA04_POLISH_PORT ?? 4198);
const external = process.env.FUTA04_URL;
const base = external ?? `http://localhost:${port}/`;
const server = external ? null : await preview({ configFile: 'web/vite.config.ts', build: { outDir: process.env.FUTA04_DIST ?? 'dist' }, preview: { port, strictPort: true }, logLevel: 'silent' });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'], ...(external && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}) });
const dir = '/tmp/futa04-board-turn-polish';
mkdirSync(dir, { recursive: true });
const presets = [[360,640],[390,664],[390,844],[430,932],[768,1024],[1280,800],[1440,900],[1600,980],[1920,1080]] as const;
const filter = process.env.FUTA04_POLISH_VIEWPORTS?.split(',');
let checks = 0;
const failures: string[] = [];
const measurements: unknown[] = [];
const evidenceNames = new Set(['360x640-grow', '390x664-bloom', '1280x800-bloom', '360x640-futasaku-menu', '360x640-throw-preview', '390x664-bloom-choices', '390x844-bomb-cards', '1280x800-bomb-cards', '390x844-bloom-ready', '1280x800-bloom-ready']);
const evidenceWritten = new Set<string>();
const check = (value: unknown, label: string) => { assert(value, label); checks++; };
const equal = (actual: unknown, expected: unknown, label: string) => { assert.deepEqual(actual, expected, label); checks++; };
const state = (page: Page): Promise<State> => page.evaluate(() => (window as any).__severgrow.state());
const idle = (page: Page) => page.waitForFunction(() => { const h = (window as any).__severgrow; return h?.state() && !h.busy() && (h.state().actor === 0 || h.state().phase === 'GAME_OVER'); }, undefined, { timeout: 30000 });
const rawSave = (page: Page): Promise<string | null> => page.evaluate(() => Object.entries(localStorage).find(([key]) => key === 'main2:severgrow.save.v7')?.[1] ?? null);
const savedMatches = async (page: Page, label: string) => equal(decodeSave(await rawSave(page))?.state, await state(page), `${label}: autosave replays the exact current state`);
// The fan intentionally overlaps; find that card's exposed region instead of assuming its
// centre is tappable (a coarse grid misses thin strips, a first-hit scan picks brittle edges).
// Tap the exposed point closest to the region's centroid so small layout shifts keep the hit.
async function tapCard(page: Page, id: number) {
  const card = page.locator(`#hand [data-card="${id}"]`);
  await card.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)).catch(() => {})).catch(() => {});
  const point = await card.evaluate(el => {
    const r=el.getBoundingClientRect(), hits: {x:number;y:number}[] = [];
    for (let y=r.top+1;y<r.bottom;y+=3) for (let x=r.left+1;x<r.right;x+=3) {
      if (document.elementFromPoint(x,y)?.closest('[data-card]') === el) hits.push({x,y});
    }
    if (!hits.length) return null;
    const cx = hits.reduce((sum,p)=>sum+p.x,0)/hits.length, cy = hits.reduce((sum,p)=>sum+p.y,0)/hits.length;
    return hits.reduce((best,p) => Math.hypot(p.x-cx,p.y-cy) < Math.hypot(best.x-cx,best.y-cy) ? p : best);
  });
  assert(point,`card ${id} retains an exposed, real tap target`);
  if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) await page.touchscreen.tap(point.x,point.y);
  else await page.mouse.click(point.x,point.y);
}
const cdps = new WeakMap<Page, CDPSession>();
const cdp = async (page: Page) => { if (!cdps.has(page)) cdps.set(page, await page.context().newCDPSession(page)); return cdps.get(page)!; };
const tapHex = async (page: Page, key: string, touch: boolean) => {
  const point = await hexCenter(page,key);
  if (touch) {
    await page.touchscreen.tap(point.x,point.y);
  } else await page.mouse.click(point.x,point.y);
};

/** Selected phone/desktop states, individually bounded to 192 KiB for CI log review. */
async function evidence(page: Page, name: string) {
  if (!evidenceNames.has(name) || evidenceWritten.has(name)) return;
  let bytes = await page.screenshot({ type: 'jpeg', quality: 35, scale: 'css' });
  if (bytes.length > 192 * 1024) bytes = await page.screenshot({ type: 'jpeg', quality: 15, scale: 'css' });
  evidenceWritten.add(name);
  if (bytes.length > 192 * 1024) {
    console.log(`FUTA04_SCREENSHOT_OMITTED ${name}.jpg exceeds 192 KiB`);
    return;
  }
  writeFileSync(`${dir}/${name}.jpg`,bytes);
  console.log(`FUTA04_SCREENSHOT_BEGIN ${name}.jpg image/jpeg ${bytes.length} bytes`);
  console.log(bytes.toString('base64'));
  console.log(`FUTA04_SCREENSHOT_END ${name}.jpg`);
}

async function open(width: number, height: number, seed: number, humanFirst = false) {
  const touch = width <= 600;
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, ignoreHTTPSErrors: Boolean(external) });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => {
    (window as any).__name = (f: unknown) => f;
    if (!sessionStorage.getItem('polish-seeded')) {
      sessionStorage.setItem('polish-seeded', '1');
      localStorage.setItem('severgrow.save.v7', 'MAIN-POLISH-SENTINEL');
      localStorage.setItem('test:severgrow.save.v7', 'TEST-POLISH-SENTINEL');
      localStorage.setItem('main2:severgrow.settings.v1', JSON.stringify({ level: 7, sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, vibration: false, coach: false, speed: 'skip', reduceMotion: true, autoSkip: false, confirmPolicy: 'always' }));
      localStorage.setItem('main2:severgrow.tips.v1', JSON.stringify({ fruit: true, strengthen: true, draw: true }));
    }
  });
  if (humanFirst) {
    // Futa04 hands the opening to the bot on odd seeds (main.ts startGame). Seed the authored
    // human-first position directly so a check written for a specific odd-seed line still tests
    // that position instead of silently running on a bot-opened board.
    await page.addInitScript(save => localStorage.setItem('main2:severgrow.save.v7', save), positionSave({ state: newGame(seed) }));
    await page.goto(base);
    await assertDistChannel(page);   // loud if the served dist was built for another channel
    await resumeSavedGame(page);
  } else {
    await page.goto(`${base}?seed=${seed}`);
    await assertDistChannel(page);   // loud if the served dist was built for another channel
  }
  await idle(page);
  await page.locator('#game').waitFor({state:'visible'});
  await page.waitForFunction(() => document.querySelectorAll('#board .hex-cell').length > 0);
  await page.locator('#splash').waitFor({state:'hidden'});
  await page.waitForFunction(() => document.fonts.status === 'loaded');
  // The pre-game card ritual (starter-ritual.ts) owns the screen and swallows pointers/keys while
  // it plays; the game is only ready to drive after it has gathered itself into the real draw pile.
  await page.waitForSelector('#starter-lottery', { state: 'hidden', timeout: 20_000 });
  await page.waitForTimeout(180);
  equal(await state(page), newGame(seed), `${width}x${height}: seeded Classic setup`);
  return { page, touch, errors };
}

async function geometry(page: Page, width: number, height: number, label: string) {
  const before = await state(page);
  const orientation = await page.evaluate(() => {
    const board = (window as any).__severgrow.state().board as Record<string, { owner: number; root?: boolean } | null>;
    const homes = Object.entries(board).filter(([, tile]) => tile?.root);
    const centre = (key: string) => {
      const box = document.querySelector<SVGPathElement>(`#board .hex-cell[data-key="${key}"] > .hex`)!.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    };
    const mine = centre(homes.find(([, tile]) => tile?.owner === 0)![0]);
    const theirs = centre(homes.find(([, tile]) => tile?.owner === 1)![0]);
    const cells = [...document.querySelectorAll<SVGGElement>('#board .hex-cell[data-key]')].map(cell => centre(cell.dataset.key!));
    const top = Math.min(...cells.map(cell => cell.y));
    const bottom = Math.max(...cells.map(cell => cell.y));
    return { family: document.documentElement.dataset.orient, mine, theirs,
      topCount: cells.filter(cell => Math.abs(cell.y - top) < 1).length,
      bottomCount: cells.filter(cell => Math.abs(cell.y - bottom) < 1).length };
  });
  check(orientation.family === 'flat' && orientation.mine.y > orientation.theirs.y &&
    Math.abs(orientation.mine.x - orientation.theirs.x) < 2 &&
    orientation.topCount === 1 && orientation.bottomCount === 1,
    `${label}: fixed orientation puts the player below the opponent and a single hex at each point (${JSON.stringify(orientation)})`);
  const brand = await page.evaluate(async () => {
    const menu = document.querySelector<HTMLElement>('#hud-menu')!.getBoundingClientRect();
    const lines = document.querySelector<SVGSVGElement>('#hud-menu svg')!.getBoundingClientRect();
    const image = document.querySelector<SVGSVGElement>('#hud-brand')!;
    const asset = new Image();
    asset.src = image.querySelector('image')!.getAttribute('href')!;
    await asset.decode();
    const box = image.getBoundingClientRect();
    const race = document.querySelector<HTMLElement>('#race')!;
    // The brand mark (branding.ts) is painted with the live theme accent --c-accent. The Futa04
    // menu surface gives its Continue button its own --fu-cream (#e8ddc5), so the two creams are
    // intentionally distinct; resolve the accent token through a probe so the check still proves
    // the mark is themed rather than a stale hardcoded fill.
    const probe = document.createElement('span');
    probe.style.cssText = 'display:none;background:var(--c-accent)';
    document.body.append(probe);
    const accentColor = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { title: document.title, loaded: asset.complete && asset.naturalWidth > 0,
      height: box.height, menuHeight: lines.height / 2, top:box.top, inkTop:menu.top+menu.height/2-lines.height/4, center: box.top + box.height / 2,
      color: getComputedStyle(image.querySelector('feFlood')!).floodColor,
      accentColor,
      menuCenter: menu.top + menu.height / 2, right: box.right,
      raceVisible: race.getClientRects().length > 0 && getComputedStyle(race).display !== 'none',
      pointer: getComputedStyle(image).pointerEvents, opacity: getComputedStyle(image).opacity };
  });
  equal(brand.title, 'Futasaku', `${label}: browser title uses the new name`);
  check(brand.loaded && Math.abs(brand.height-1.82*brand.menuHeight) < .15 && Math.abs(brand.top-brand.inkTop) < 2 && Number(brand.opacity) === .75,
    `${label}: kanji wordmark is readable and top-aligned with the menu lines (${JSON.stringify(brand)})`);
  equal(brand.color,brand.accentColor,`${label}: logo uses the live theme accent cream (${brand.accentColor})`);
  check(brand.right <= width && width-brand.right <= 12 && brand.pointer === 'none', `${label}: right logo fits and never captures input (${JSON.stringify(brand)})`);
  check(!brand.raceVisible, `${label}: progress bar consumes no pixels or layout space`);
  const meterAlignment = await page.evaluate(() => ['deck','discard'].map(id => {
    const pile = document.querySelector(`#${id} .pile-card`)!.getBoundingClientRect();
    const meter = document.querySelector(`#${id} .pile-meter`)!.getBoundingClientRect();
    return Math.abs((pile.left + pile.width / 2) - (meter.left + meter.width / 2));
  }));
  check(meterAlignment.every(gap => gap < .6), `${label}: each mechanical counter is centred under its visible card (${meterAlignment})`);
  const atmosphere = await page.evaluate(async () => {
    const grain = document.querySelector<HTMLElement>('#futa04-film-grain')!;
    const css = getComputedStyle(grain), box = grain.getBoundingClientRect();
    const rim = document.querySelector<SVGImageElement>('#futa04-map-rim')!;
    const image = new Image(); image.src = rim.getAttribute('href')!; await image.decode();
    const pixels = document.createElement('canvas'); pixels.width = image.naturalWidth; pixels.height = image.naturalHeight;
    const context = pixels.getContext('2d')!; context.drawImage(image,0,0);
    const ink = context.getImageData(0,0,pixels.width,pixels.height).data;
    let peak = 0; for (let i=3;i<ink.length;i+=4) peak = Math.max(peak,ink[i]!);
    const cells = [...document.querySelectorAll<SVGPathElement>('#board .hex-cell > .hex')].map(path => {
      const box = path.getBBox(); return { x: box.x+box.width/2, y: box.y+box.height/2 };
    });
    const distance = (a: {x:number;y:number}, b: {x:number;y:number}) => Math.hypot(a.x-b.x,a.y-b.y);
    const nearest = Math.min(...cells.flatMap((a,i)=>cells.slice(i+1).map(b=>distance(a,b))));
    const at = (x: number,y: number) => {
      const px = Math.floor((x-rim.x.baseVal.value)*pixels.width/rim.width.baseVal.value);
      const py = Math.floor((y-rim.y.baseVal.value)*pixels.height/rim.height.baseVal.value);
      return ink[(py*pixels.width+px)*4+3] ?? 255;
    };
    const cleanSeams = cells.every((a,i)=>cells.slice(i+1).every(b=>distance(a,b)>nearest*1.05 || at((a.x+b.x)/2,(a.y+b.y)/2)===0));
    const backdrop = getComputedStyle(document.querySelector('#futa04-board-backdrop')!);
    return { coverage: box.left === 0 && box.top === 0 && box.width === innerWidth && box.height === innerHeight,
      opacity: Number(css.opacity), pointer: css.pointerEvents, static: css.animationName === 'none' && css.filter === 'none',
      tile: css.backgroundSize, background: css.backgroundImage.startsWith('url("data:image/svg+xml'),
      darker: backdrop.display !== 'none' && Number(backdrop.opacity) === .235,
      loaded: image.complete && image.naturalWidth > 0, bounded: Math.max(image.naturalWidth,image.naturalHeight) <= 1024,
      behind: !!(rim.compareDocumentPosition(document.querySelector('#board .l-base')!) & Node.DOCUMENT_POSITION_FOLLOWING),
      rimStatic: !rim.hasAttribute('filter') && getComputedStyle(rim).pointerEvents === 'none' && rim.getAnimations().length === 0,
      restrained: peak > 0 && peak <= 32, cleanSeams };
  });
  const emptyLighting = await page.evaluate(() => {
    const occupied = new Set([...document.querySelectorAll('#board .tile[data-key]')].map(tile=>tile.getAttribute('data-key')));
    return [...document.querySelectorAll('#board .hex-cell')].every(cell => {
      const empty = cell.classList.contains('normal') && !occupied.has(cell.getAttribute('data-key'));
      return getComputedStyle(cell).filter === (empty ? 'brightness(1.15)' : 'none');
    });
  });
  check(emptyLighting, `${label}: only empty normal hexes are 15% brighter; owned, rock and gold rendering stays unchanged`);
  // The film grain is unchanged in KIND and strength - static, full coverage, never capturing input,
  // stronger in-match - but two expected values moved with it (owner, 2026-10-16, "always on top top
  // top layer"): it is now NORMAL blending and carries the same SVG noise the background used, so the
  // tile is 220px (the SVG's own size) and the source is a data:image/svg+xml, not the old 128px
  // canvas PNG. Soft-light was dropped on purpose: over these near-black surfaces it is invisible.
  // The grain is rasterised at the DISPLAY's own density: one tile is 1024 DEVICE pixels wide, so
  // `background-size` steps down as the pixel ratio rises (1024 / DPR). Accepting the ladder rather
  // than one literal is not a weakening - it is the actual requirement, and it is what stops the
  // source being upscaled into visible blocks on a retina screen (the chunky grain the owner
  // reported). ONE uniform opacity now, in and out of match (.085) - the owner removed the in-match
  // bump, so this reads the same value the base rule sets.
  check(atmosphere.coverage && atmosphere.opacity === .085 && atmosphere.pointer === 'none' && atmosphere.static
    && ['1024px 1024px', '512px 512px', '341.33px 341.33px'].includes(atmosphere.tile) && atmosphere.background,
    `${label}: deterministic static film grain covers all UI without blocking input`);
  check(atmosphere.darker && atmosphere.loaded && atmosphere.bounded && atmosphere.behind && atmosphere.rimStatic,
    `${label}: darker backdrop and bounded baked rim sit behind the unchanged tiles`);
  check(atmosphere.restrained && atmosphere.cleanSeams, `${label}: faint rim emits light only outside the map, never along internal seams`);
  const info = await page.evaluate(() => {
    const board = document.querySelector<SVGSVGElement>('#board')!;
    const wrap = document.querySelector<HTMLElement>('#board-wrap')!;
    const play = document.querySelector<HTMLElement>('#game > .play')!;
    const rail = document.querySelector<HTMLElement>('#futa04-information-rail')!;
    const hud = document.querySelector<HTMLElement>('#game > .hud')!;
    const cells = [...board.querySelectorAll<SVGGElement>('.hex-cell')];
    // The crystals have a soft halo; board fit is defined by the hex outlines,
    // not by decorative children extending their SVG group bounds.
    const boxes = cells.map(cell => cell.querySelector('.hex')!.getBoundingClientRect());
    const left = Math.min(...boxes.map(box => box.left)), top = Math.min(...boxes.map(box => box.top));
    const right = Math.max(...boxes.map(box => box.right)), bottom = Math.max(...boxes.map(box => box.bottom));
    return { keys: cells.map(cell => cell.getAttribute('data-key')).sort(), paths: cells.map(cell => [cell.getAttribute('data-key'), cell.querySelector('.hex')?.getAttribute('d')]),
      grid: { left, top, right, bottom, width: right-left, height: bottom-top }, board: board.getBoundingClientRect().toJSON(), wrap: wrap.getBoundingClientRect().toJSON(),
      rail: rail.getBoundingClientRect().toJSON(), play: play.getBoundingClientRect().toJSON(), hud: hud.getBoundingClientRect().toJSON(), skin: board.dataset.skin,
      homes: [...board.querySelectorAll('.landmark')].map(home => ({ key: home.getAttribute('data-key'), tree: home.classList.contains('lm-tree'), volcano: home.classList.contains('lm-volcano') })) };
  });
  equal(info.keys, Object.keys(before.board).sort(), `${label}: same 37 Classic coordinates`);
  equal(info.homes.map(home => home.key).sort(), ['-2,2', '2,-2'], `${label}: both homes keep their engine coordinates`);
  check(info.homes.some(home => home.tree) && info.homes.some(home => home.volcano), `${label}: current Forest and Volcano art remains`);
  check(info.rail.height <= 36, `${label}: no full-height instruction row (${info.rail.height}px)`);
  check(info.play.top <= info.hud.bottom + 37, `${label}: map follows the compact header (${info.play.top-info.hud.bottom}px gap)`);
  // Futa04 draws a full-bleed board under a slim overlay header instead of reserving a HUD row,
  // so the map legitimately reaches y=0. The retired check forced it below the HUD; assert the
  // complete grid stays inside the viewport instead.
  check(info.grid.left >= -1 && info.grid.right <= width+1 && info.grid.top >= -1 && info.grid.bottom <= height+1, `${label}: complete board stays within the viewport (${JSON.stringify(info.grid)})`);
  // At the shortest supported heights the fixed upright map is height-bound;
  // keep it substantial without rotating it to fill the width.
  if (width <= 600) check(info.grid.width >= width * (height < 700 ? .75 : .90), `${label}: upright phone grid remains substantial (${info.grid.width.toFixed(1)}px)`);
  const dock = await page.evaluate(() => {
    const cards = [...document.querySelectorAll<HTMLElement>('#hand .card')].map(card => card.getBoundingClientRect());
    const bottom = Math.max(...cards.map(card => card.bottom));
    const safe = parseFloat(getComputedStyle(document.querySelector('#safe-probe') ?? document.body).paddingBottom) || 0;
    return { bottom, safe, dock: document.querySelector('#dock')?.getBoundingClientRect().toJSON(),
      margin: getComputedStyle(document.querySelector('#board-wrap')!).marginLeft };
  });
  check(dock.bottom <= height+1 && height-dock.bottom <= 20+dock.safe,
    `${label}: cards sit low with a small safe bottom margin (${height-dock.bottom}px)`);
  measurements.push({ viewport: `${width}x${height}`, label, ...info });
  return info.paths;
}

async function controls(page: Page, label: string) {
  const blocked = await page.evaluate(() => {
    // The move row is hidden in Futa04; Skip/End Act now live in the smart cockpit's context slot.
    const selectors = ['#hud-menu', '#deck', '#discard', '#tool-undo', '#hand-sort', '#futa04-help-button', '#smart-context'];
    return selectors.flatMap(selector => [...document.querySelectorAll<HTMLElement>(selector)].flatMap(element => {
      if (element.hidden || !element.getClientRects().length || getComputedStyle(element).visibility === 'hidden') return [];
      const box = element.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) return [];
      const hit = document.elementFromPoint(box.x+box.width/2, box.y+box.height/2);
      return box.left < -1 || box.right > innerWidth+1 || box.top < -1 || box.bottom > innerHeight+1 || !hit || !(element === hit || element.contains(hit)) ? [`${selector}: ${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.width)}x${Math.round(box.height)} hit ${hit?.id ?? hit?.tagName}`] : [];
    }));
  });
  equal(blocked, [], `${label}: essential controls fit and receive taps`);
  check(await page.evaluate(() => {
    const dock = document.querySelector('#dock')!.getBoundingClientRect();
    // The visible cockpit controls (tool panel and Bloom recipe) must stay inside the dock.
    return [...document.querySelectorAll('#smart-panel, #futa04-box > #smart-bloom')].filter(el => el.getClientRects().length)
      .every(el => { const box = el.getBoundingClientRect(); return box.top >= dock.top-1 && box.bottom <= dock.bottom+1; });
  }), `${label}: cockpit controls never spill upward into the map`);
}

// Futa04 retired the floating map plate. guide.ts still builds #step-cue, but the information
// and smart-cockpit CSS keep it display:none; the cockpit "match computer" LED owns the step and
// main.ts exposes it as <html data-step>. Wait on that step plus the __severgrow busy() signal
// (the retired futa04-idle-ready class no longer exists), then prove the plate is gone and the LED
// stands in for it inside the cockpit.
async function cue(page: Page, phase: 'draw' | 'grow' | 'throw', label: string) {
  await page.waitForFunction(want => document.documentElement.dataset.step === want && !(window as any).__severgrow.busy(), phase, { timeout: 30000 });
  const result = await page.evaluate(() => {
    const plate = document.querySelector<HTMLElement>('#step-cue')!;
    const led = document.querySelector<HTMLElement>('#smart-led')!;
    const box = document.querySelector<HTMLElement>('#futa04-box')!;
    const r = led.getBoundingClientRect(), b = box.getBoundingClientRect();
    const css = getComputedStyle(plate);
    return { step: document.documentElement.dataset.step, plateRects: plate.getClientRects().length,
      plateHidden: css.display === 'none' || css.visibility === 'hidden' || Number(css.opacity) === 0,
      ledVisible: r.width > 0 && r.height > 0 && getComputedStyle(led).visibility !== 'hidden',
      ledInside: r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1 };
  });
  check(result.step === phase && result.plateHidden && result.plateRects === 0, `${label}: the retired floating ${phase} plate is gone`);
  check(result.ledVisible && result.ledInside, `${label}: the cockpit LED carries the ${phase} step and cannot cover the map`);
  if (phase === 'grow' && label.startsWith('1280x800') && !label.includes('inspection')) await pulseCheck(page,label);
}

// The retired plate's own breathe animation is gone. Futa04's live equivalents are the
// whole-playable-card pulse on a Grow turn (information.ts futa04-card-breathe) and the LED's
// one-shot attention pulse (smart-cockpit CSS), both suppressed by Reduce Motion.
async function pulseCheck(page: Page, label: string) {
  const before = await state(page);
  // The runner can request reduced motion at the OS/browser level. Explicitly test the
  // normal-motion mode, then restore the browser preference after testing the game toggle.
  const browserReduced = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const appReduced = await page.evaluate(() => document.documentElement.classList.contains('reduce-motion'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const card = await page.evaluate(() => {
    document.documentElement.classList.remove('reduce-motion');
    const node = document.querySelector('#hand .card.playable:not(.futa04-throw-picked)');
    return { pulse: node?.getAnimations().some(a => (a as CSSAnimation).animationName === 'futa04-card-breathe') ?? false,
      edge: node ? getComputedStyle(node).boxShadow : '', blob: getComputedStyle(document.querySelector('#hand')!, '::before').content };
  });
  // The LED re-shows the step word after a short quiet beat (display-machine.ts);
  // motion must stay enabled while that frame is emitted or the one-shot class is skipped.
  await page.waitForFunction(() => {
    const t = document.getElementById('smart-led-text')?.textContent?.trim();
    return t === 'GROW' || t === 'GROW!';
  }, undefined, { timeout: 12000 });
  const led = await page.evaluate(() => {
    const win = document.querySelector<HTMLElement>('#smart-led-window')!;
    const motion = win.classList.contains('led-pulse');
    document.documentElement.classList.add('reduce-motion');
    const name = getComputedStyle(win).animationName;
    return { motion, name };
  });
  // Restore the exact motion state this check started from before any later click.
  await page.evaluate(on => document.documentElement.classList.toggle('reduce-motion', on), appReduced);
  await page.emulateMedia({ reducedMotion: browserReduced ? 'reduce' : 'no-preference' });
  check(card.pulse && peakGlow(card.edge) >= .6 && reachOf(card.edge) >= 24 && card.blob === 'none',
    `${label}: whole playable-card pulse runs on a strongly lit card and the old hand blob is gone (${JSON.stringify(card)})`);
  check(led.motion && led.name === 'none',
    `${label}: the LED idle pulse runs with motion and is suppressed under Reduce Motion (${JSON.stringify(led)})`);
  equal(await state(page), before, `${label}: pulses cannot change game state`);
}

// The retired plate never shows. Futa04's live idle reminder is the LED re-showing the step word
// after ~2.5 quiet seconds (display-machine.ts scheduleIdle), usually with a bang (DRAW!).
async function idleTiming(page: Page, label: string) {
  const before = await state(page);
  await page.keyboard.press('Shift');
  const start = Date.now();
  await page.waitForTimeout(1400);
  check(await page.locator('#step-cue').evaluate(el => getComputedStyle(el).display === 'none'),
    `${label}: the retired plate stays hidden during the first 1.4 idle seconds`);
  const early = (await page.locator('#smart-led-text').innerText()).trim();
  check(early !== 'DRAW' && early !== 'DRAW!', `${label}: the LED shows no step hint during the first 1.4 idle seconds`);
  await page.waitForFunction(() => {
    const t = document.getElementById('smart-led-text')?.textContent?.trim();
    return t === 'DRAW' || t === 'DRAW!';
  }, undefined, { timeout: 12000 });
  check(Date.now()-start >= 2300, `${label}: the LED reminder waits about 2.5 seconds after interaction`);
  await page.keyboard.press('Shift');
  await page.waitForTimeout(160);
  const after = (await page.locator('#smart-led-text').innerText()).trim();
  // Sticky idle urgency (display-machine.ts, owner 2026-10-11 "LED dwell/urgency"): the re-prompt
  // keeps blinking until the player STARTS THE NEXT MOVE. A stray key is a fidget, and the machine
  // deliberately does not let it dismiss the prompt ("a fidget tap must not dismiss it"). The old
  // check asserted the opposite, so it now pins the real behaviour: the prompt survives the fidget
  // and the cockpit stays in its urgency state.
  check(after === 'DRAW' || after === 'DRAW!', `${label}: a fidget key never dismisses the sticky idle prompt (${after})`);
  check(await page.evaluate(() => document.documentElement.classList.contains('idle-urgency')),
    `${label}: the cockpit keeps its idle-urgency state until the next move`);
  equal(await state(page),before,`${label}: the idle timer changes no game state`);
}

async function fruitFlow(width: number, height: number) {
  const before = fruitPosition(NINE_CHAIN, [[0,4],[1,6],[2,5],[3,8]], 1);
  const action = legalActions(viewFor(before,0)).find(a => a.t === 'PlayFruit' && before.board[coordKey(a.target)]?.strength === 9);
  assert(action?.t === 'PlayFruit');
  const page = await browser.newPage({ viewport: { width,height }, hasTouch: width < 600, isMobile: width < 600 });
  try {
    await page.addInitScript(saved => {
      (window as any).__name = (f: unknown) => f;
      localStorage.setItem('main2:severgrow.save.v7', saved);
      localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({ coach:false,sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,speed:'skip',reduceMotion:true,autoSkip:false,confirmPolicy:'always' }));
      localStorage.setItem('main2:severgrow.tips.v1',JSON.stringify({fruit:true,fruitAny:true,strengthen:true}));
    },positionSave({state:before}));
    await page.goto(base);
    await resumeSavedGame(page); await idle(page);
    equal(await state(page),before,'Bomb: saved position resumes unchanged');
    const palette = await page.locator('#hand .card').evaluateAll(cards => cards.map(card => ({
      suit:card.className.match(/\bs[0-3]\b/)?.[0] ?? 'bomb', ink:getComputedStyle(card.querySelector('.c-num')!).color,
      background:getComputedStyle(card).backgroundColor, border:getComputedStyle(card,'::after').borderStyle,
      title:card.querySelector('.c-suit')?.getAttribute('title'), spark:!!card.querySelector('.c-fruit .bomb-spark'), simpleIndex:!card.querySelector('.c-idx .bomb-spark'), circles:card.querySelectorAll('.c-fruit svg circle').length,
      name:card.getAttribute('aria-label')
    })));
    for (const [suit,color] of [['s0','rgb(127, 207, 141)'],['s1','rgb(179, 137, 243)'],['s2','rgb(118, 168, 245)'],['s3','rgb(238, 125, 115)']]) {
      equal(palette.find(card=>card.suit===suit)?.ink,color,`Bomb/cards: ${suit} uses the approved palette exactly`);
    }
    check(palette.every(card=>card.background==='rgba(20, 21, 21, 0.88)'), 'Bomb/cards: all faces keep the same dark translucent background');
    const bomb=palette.find(card=>card.suit==='bomb')!;
    check(bomb.title==='Bomb' && bomb.name?.includes('Bomb') && bomb.circles===1 && bomb.spark && bomb.simpleIndex && bomb.border==='double','Bomb: round line icon, cream double frame and accessible name replace mushroom');
    check(!await page.locator('body').innerText().then(text=>/\bfruit(?:ed)?\b/i.test(text)),'Bomb: no obsolete visible name');
    const counts=await page.locator('.dock .pile-count').evaluateAll(nodes=>nodes.map(el=>({value:(el as HTMLElement).dataset.value,wheels:el.querySelectorAll('.pile-meter-window').length})));
    check(counts.every(c=>c.value?.length===2 && c.wheels===2),
      'Card counters: two mechanical digit windows retain actual counts');
    await page.keyboard.press('Tab');
    const focusCard=page.locator(`#hand [data-card="${action.card}"]`);
    await focusCard.focus();
    check(await focusCard.evaluate(el=>el.matches(':focus-visible') && getComputedStyle(el).outlineWidth==='2px'),'Card focus: keyboard selection has a clear separate outline');
    await page.locator('#hud-menu').focus();
    equal(await state(page),before,'Card focus and counter styling change no state');
    await evidence(page,`${width}x${height}-bomb-cards`);
    await tapCard(page,action.card);
    equal(await state(page),before,'Fruit: choosing the card alone does not spend it');
    await tapHex(page,coordKey(action.target),width < 600);
    equal(await state(page),apply(before,action),'Fruit: first valid target tap executes with Confirm=Always');
    await idle(page);
    check(!await page.locator('#confirm').isVisible() && await page.evaluate(() => !(window as any).__severgrow.pending()),'Fruit: no confirmation or second tap remains');
    await undo(page,before,'Fruit');
    await savedMatches(page,'Fruit after Undo');
  } finally { await page.close(); }
}

async function undo(page: Page, before: State, label: string) {
  await idle(page);
  check(await page.locator('#tool-undo').isEnabled(), `${label}: Undo is available immediately after the move settles`);
  // The same slot also stands in for "Replay their last turn" (renderHud sets mode='replay' and
  // swaps the icon + label). "Enabled" alone therefore does not mean "Undo": a tap here would
  // replay the opponent instead of taking the move back, and the state would rightly not change.
  check(await page.locator('#tool-undo').evaluate(el => el.dataset.mode !== 'replay'),
    `${label}: the slot offers Undo, not a replay of the opponent's turn`);
  await page.click('#tool-undo');
  equal(await state(page), before, `${label}: one Undo immediately restores the entire state`);
  await idle(page);
  equal(await page.locator('#hand [data-card]').evaluateAll(elements => elements.map(element => Number(element.getAttribute('data-card'))).sort((a,b) => a-b)), before.hands[0].map(card => card.id).sort((a,b) => a-b), `${label}: Undo visibly restores all hand cards`);
  const tiles = await page.locator('#board .l-tiles > .tile:not(.root)').evaluateAll(elements => elements.map(element => ({ key: element.getAttribute('data-key'), strength: Number(element.querySelector('.tile-num')?.textContent), owner: element.classList.contains('you') ? 0 : 1 })).sort((a,b) => a.key!.localeCompare(b.key!)));
  const expected = Object.entries(before.board).flatMap(([key,tile]) => tile && !tile.root ? [{ key, strength: tile.strength, owner: tile.owner }] : []).sort((a,b) => a.key.localeCompare(b.key));
  equal(tiles, expected, `${label}: Undo visibly restores both networks`);
  check(!await page.locator('#confirm').isVisible() && await page.evaluate(() => !(window as any).__severgrow.pending()), `${label}: Undo needs no confirmation`);
  await savedMatches(page, label);
}

async function endGrow(page: Page, before: State, label: string) {
  await page.keyboard.press('Escape');
  await controls(page, label);
  // Skip/End Act moved into the smart cockpit's context slot (same pattern as futa04-critical).
  await page.locator('#smart-context').click();
  if (await page.locator('#smart-selector').isVisible()) await page.locator('#smart-selector button[data-action^="skip:"]').first().click();
  equal(await state(page), apply(before, { t: 'EndAct' }), `${label}: real Skip/Throw advances the engine once`);
  await idle(page);
  await cue(page, 'throw', label);
}

async function finishTurn(page: Page, label: string) {
  const before = await state(page);
  const discard = legalActions(viewFor(before,0)).find(action => action.t === 'Discard');
  assert(discard?.t === 'Discard', `${label}: has a legal throw`);
  // The Throw dim is a 160ms CSS transition; let it settle before measuring.
  await page.waitForTimeout(220);
  const deck = await page.locator('#deck').evaluate(el => ({ opacity: Number(getComputedStyle(el).opacity), filter: getComputedStyle(el).filter }));
  check(deck.opacity < .55 && deck.filter.includes('grayscale'), `${label}: dimmed deck makes Throw visually distinct from Grow`);
  const throwLook = await page.evaluate(() => {
    const card = document.querySelector('#hand .card:not(.futa04-throw-picked)')!;
    const halo = document.querySelector('#discard .gd-halo')!;
    const ring = document.querySelector('#discard .gd-ring')!;
    return { cardFilter:getComputedStyle(card).filter, cardAnimation:getComputedStyle(card).animationName,
      edge:getComputedStyle(card).boxShadow, handBlob:getComputedStyle(document.querySelector('#hand')!, '::before').content,
      haloShadow:getComputedStyle(halo).boxShadow, haloAnimation:getComputedStyle(halo).animationName,
      ringAnimation:getComputedStyle(ring).animationName };
  });
  // The Throw step recedes the hand by opacity + the ember edge, NEVER by a filter: the whole hand
  // breathes on the same element (checked below), and a filter on an animating node re-rasterises
  // every card every frame. The check is deliberately the opposite of the old grayscale assertion.
  check(throwLook.cardFilter === 'none' && throwLook.edge.includes('222, 110, 83') && throwLook.handBlob === 'none' && throwLook.cardAnimation === 'none' &&
    throwLook.haloShadow !== 'none' && throwLook.haloAnimation === 'none' && throwLook.ringAnimation === 'none',
    `${label}: Throw keeps readable colour and a steady ember light on each card edge (${JSON.stringify(throwLook)})`);
  const throwPulse = await page.evaluate(() => {
    const root = document.documentElement;
    const reduced = root.classList.contains('reduce-motion');
    root.classList.remove('reduce-motion');
    const card = document.querySelector('#hand .card:not(.futa04-throw-picked)')!;
    const result = { card: getComputedStyle(card).animationName, light: getComputedStyle(card).boxShadow };
    root.classList.toggle('reduce-motion', reduced);
    return result;
  });
  // The ember edge colour is the current smart-cockpit rgba(190,68,47) red.
  check(throwPulse.card === 'futa04-card-breathe' && throwPulse.light.includes('190, 68, 47'),
    `${label}: Throw pulses the whole card while its edge light stays attached (${JSON.stringify(throwPulse)})`);
  let expected = apply(before, discard);
  const botActions: Action[] = [];
  while (expected.actor === 1 && expected.phase !== 'GAME_OVER') {
    const action = chooseLevelAction(viewFor(expected,1), 7, botSeed(expected.seed,7,expected.turnNumber,expected.history?.length ?? 0));
    botActions.push(action);
    expected = apply(expected, action);
    assert(botActions.length < 20, 'bounded opponent turn');
  }
  await page.evaluate(() => {
    (window as any).__futa04OpponentReadiness = null;
    const observer = new MutationObserver(() => {
      if (document.documentElement.dataset.step !== 'opp') return;
      const card = document.querySelector('#hand .card');
      const cue = document.querySelector('#step-cue')!;
      if (!card) return;
      const css = getComputedStyle(card);
      // The retired floating plate is always display:none; "no board message" now means it
      // renders no pixels instead of the old empty cue-text check.
      (window as any).__futa04OpponentReadiness = { opacity:Number(css.opacity),filter:css.filter,
        hidden:getComputedStyle(cue).display === 'none' || getComputedStyle(cue).visibility === 'hidden',
        pixels:cue.getClientRects().length };
      observer.disconnect();
    });
    observer.observe(document.documentElement,{ attributes:true,attributeFilter:['data-step'] });
  });
  const picked = page.locator(`#hand [data-card="${discard.card}"]`);
  await tapCard(page,discard.card);
  equal(await state(page),before,`${label}: first Throw tap never spends a card or advances the turn`);
  if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) {
    check(await picked.evaluate(el => getComputedStyle(el).touchAction === 'none'),
      `${label}: the mobile Throw card owns the swipe (touch-action none, no double-tap zoom)`);
  }
  const selection = await picked.evaluate(el => ({ selected:el.classList.contains('futa04-throw-picked'), filter:getComputedStyle(el).filter, transform:getComputedStyle(el).transform }));
  check(selection.selected && selection.filter === 'grayscale(1)' && selection.transform !== 'none',`${label}: Throw preview is enlarged and completely desaturated`);
  const other = legalActions(viewFor(before,0)).find(a => a.t === 'Discard' && a.card !== discard.card);
  if (other?.t === 'Discard') {
    await tapCard(page,other.card);
    equal(await state(page),before,`${label}: selecting another card changes the preview without throwing`);
    equal(await page.locator('#hand .futa04-throw-picked').getAttribute('data-card'),String(other.card),`${label}: only the new card is selected`);
    await tapCard(page,discard.card);
    equal(await state(page),before,`${label}: returning to the first card still only selects it`);
    // Owner rule (2026-10-25): the second tap on the picked card DESELECTS. It never throws.
    await tapCard(page,discard.card);
    equal(await state(page),before,`${label}: the second tap on the picked card deselects and never throws`);
    check((await page.locator('#hand .futa04-throw-picked').count()) === 0,`${label}: nothing stays picked after the second tap`);
    await tapCard(page,discard.card); // pick it again for the real throw
  }
  if (label.startsWith('360x640') && label.endsWith('turn 1')) await evidence(page,'360x640-throw-preview');
  // The throw is the tap on the Throw pile while the card is picked (never the card tap).
  await page.locator('#discard').click();
  await idle(page);
  if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) {
    check(await page.evaluate(() => Math.abs((visualViewport?.scale ?? 1) - 1) < .01),
      `${label}: confirming Throw keeps the mobile viewport at its normal scale`);
  }
  equal(await state(page), expected, `${label}: actual Volcano opponent turn matches every deterministic engine/bot action`);
  check(botActions.some(action => action.t === 'Draw') && botActions.some(action => action.t === 'EndAct'), `${label}: Volcano completed its real turn`);
  const opponent = await page.evaluate(() => (window as any).__futa04OpponentReadiness);
  check(opponent?.opacity <= .4 && opponent.filter.includes('grayscale') && opponent.filter.includes('brightness'),`${label}: actual opponent turn substantially darkens/desaturates the hand (${JSON.stringify(opponent)})`);
  check(opponent?.hidden && opponent.pixels === 0,`${label}: opponent turn renders no board message`);
  check(!await page.locator('#confirm').isVisible(), `${label}: Throw and opponent turn leave no confirmation`);
  await savedMatches(page, label);
  return botActions;
}

async function sproutFlow(width: number, height: number) {
  const label = `${width}x${height} Forest/Volcano`;
  const { page, touch, errors } = await open(width,height,219682080);
  try {
    const paths = await geometry(page,width,height,label);
    await controls(page,label);
    if (width === 360 || width === 1280) await idleTiming(page,label);
    await cue(page,'draw',label);
    const initial = await state(page);
    const meterMotion = width === 390 && height === 844;
    if (meterMotion) await page.evaluate(() => document.documentElement.classList.remove('reduce-motion'));
    await page.click('#deck');
    await idle(page);
    if (meterMotion) {
      const wheel = page.locator('#deck .pile-meter-drum').last();
      check(await wheel.count() > 0 && await wheel.evaluate(el => el.getAnimations().some(a => a.playState === 'running')),
        `${label}: drawing turns a mechanical number wheel`);
      const first = await wheel.evaluate(el => getComputedStyle(el).transform);
      await page.waitForTimeout(110);
      const second = await wheel.evaluate(el => getComputedStyle(el).transform);
      check(first !== second, `${label}: the number rolls smoothly across frames`);
      await page.evaluate(() => document.documentElement.classList.add('reduce-motion'));
    }
    const grown = await state(page);
    equal(grown, apply(initial,{ t:'Draw',from:'deck' }), `${label}: actual Draw preserves engine parity`);
    await page.waitForTimeout(200);
    await geometry(page,width,height,label+' after Draw');
    check(await page.locator('#smart-led-text').innerText() !== 'GROW', `${label}: Draw transitions without an immediate Grow prompt`);
    await cue(page,'grow',label);
    await evidence(page,`${width}x${height}-grow`);
    const action = legalActions(viewFor(grown,0)).find(action => action.t === 'Sprout');
    assert(action?.t === 'Sprout');
    // Fanned cards overlap; tap an exposed point instead of Playwright's covered centre.
    await tapCard(page,action.card);
    check(await page.evaluate(() => document.documentElement.classList.contains('futa04-move-active') || document.documentElement.classList.contains('gd-picked')),`${label}: cue suppression begins immediately with card selection`);
    await page.waitForTimeout(160);
    const hidden = await page.evaluate(() => {
      const plate = document.querySelector<HTMLElement>('#step-cue')!;
      const led = document.getElementById('smart-led-text');
      return plate.getClientRects().length === 0 && getComputedStyle(plate).display === 'none' && led?.textContent?.trim() !== 'GROW';
    });
    check(hidden, `${label}: Grow step hint stays suppressed once its card action begins`);
    const rock = Object.keys(grown.terrain).find(key => grown.terrain[key] === 'rock')!;
    await tapHex(page,rock,touch);
    equal(await state(page), grown, `${label}: invalid rock tap neither places nor spends a card`);
    // Invalid inspection may clear the selection; select the real card again before choosing a valid spot.
    await tapCard(page,action.card);
    await tapHex(page,coordKey(action.coord),touch);
    equal(await state(page), apply(grown,action), `${label}: first valid target tap immediately places the Sprout`);
    await idle(page);
    check(!await page.locator('#confirm').isVisible() && await page.evaluate(() => !(window as any).__severgrow.pending()), `${label}: Sprout has no Confirm or tap-again step`);
    check(await page.locator('#board .tile .mark-line, #board .tile .mark-ink').count() === 0, `${label}: numbered Forest tiles have no owner icon`);
    check(await page.locator(`#board .tile[data-key="${coordKey(action.coord)}"] .tile-num`).textContent() === String(grown.hands[0].find(card => card.id === action.card)!.rank), `${label}: Sprout strength is clearly rendered`);
    check(await page.locator('#board .l-veins > *').count() === 0 && await page.locator('#board .ghost-vein').count() === 0,
      `${label}: no permanent or preview connector artwork is rendered`);
    check(await page.locator(`#board .tile[data-key="${coordKey(action.coord)}"] .seed-stone[data-owner="0"] .seed-stone-art image`).count() === 1,
      `${label}: the actual strength uses the light physical stone artwork`);
    await page.waitForTimeout(520); // the placed tile's entry animation has finished
    const stonePlacement = await page.evaluate(key => {
      const stone = document.querySelector<SVGGElement>(`#board .tile[data-key="${key}"] .seed-stone`)!;
      const hexPath = document.querySelector<SVGPathElement>(`#board .hex-cell[data-key="${key}"] > .hex`)!;
      const hex = hexPath.getBoundingClientRect();
      const group = new DOMPoint(0, 0).matrixTransform(stone.getScreenCTM()!);
      return { dx: Math.abs(group.x - hex.left - hex.width / 2),
        dy: Math.abs(group.y - hex.top - hex.height / 2), transform: stone.getAttribute('transform') };
    }, coordKey(action.coord));
    // seedstone.ts draws the enlarged stone at scale(0.66) (was 0.6 when this check was written).
    check(stonePlacement.dx < 5 && stonePlacement.dy < 5 && stonePlacement.transform?.endsWith('scale(0.66)'),
      `${label}: the enlarged strength stone sits at the hex centre (${JSON.stringify(stonePlacement)})`);
    await savedMatches(page,label+' Sprout');
    await undo(page,grown,label+' Sprout');
    const illegalEmpty = Object.keys(grown.terrain).find(key => !grown.board[key] && grown.terrain[key] === 'normal' &&
      !legalActions(viewFor(grown,0)).some(move => move.t === 'Sprout' && coordKey(move.coord) === key));
    if (illegalEmpty) {
      await tapHex(page,illegalEmpty,touch);
      equal(await state(page),grown,`${label}: an illegal empty tile never places a card`);
      equal(await page.locator('#board .selected').count(),0,`${label}: an illegal empty tile is not selected`);
    }
    await tapHex(page,coordKey(action.coord),touch);
    equal(await state(page),grown,`${label}: legal empty-tile tap only previews a destination`);
    check(await page.locator('#board .selected').count()>0,`${label}: legal destination is visibly selected`);
    await tapCard(page,action.card);
    equal(await state(page),apply(grown,action),`${label}: tapping a card after a legal destination immediately places the Sprout`);
    await undo(page,grown,label+' board-first Sprout');
    equal(await page.locator('#board .hex-cell').evaluateAll(cells => cells.map(cell => [cell.getAttribute('data-key'),cell.querySelector('.hex')?.getAttribute('d')])), paths, `${label}: Draw, placement and Undo retain the board geometry`);
    await page.screenshot({ path: `${dir}/${width}x${height}-sprout-undo.png` });
    await endGrow(page,grown,label+' Skip');
    await undo(page,grown,label+' Skip');
    await endGrow(page,grown,label+' Skip replay');
    const allBotActions = [...await finishTurn(page,label+' turn 1')];
    for (let turn=2;turn<=3;turn++) {
      const before = await state(page);
      check(before.actor === 0 && before.phase === 'DRAW', `${label}: Forest receives turn ${turn}`);
      await page.click('#deck'); await idle(page);
      const act = await state(page);
      equal(act,apply(before,{ t:'Draw',from:'deck' }),`${label}: turn ${turn} real Draw`);
      await endGrow(page,act,`${label} turn ${turn} Skip`);
      allBotActions.push(...await finishTurn(page,`${label} turn ${turn}`));
    }
    check(allBotActions.some(action => action.t === 'Sprout' || action.t === 'Bloom'), `${label}: real Volcano grew its numbered network`);
    check(await page.locator('#board .tile.bot:not(.root)').count() > 0 && await page.locator('#board .tile .mark-line, #board .tile .mark-ink').count() === 0, `${label}: numbered Volcano tiles remain readable without owner icons`);
    check(await page.locator('#captions .caption, #captions .float, #cut-float .float, #board .amb-ember').count() === 0,
      `${label}: temporary move captions and rising fire are absent from this preview`);
    await page.waitForTimeout(200);
    await geometry(page,width,height,label+' after three turns');
    await controls(page,label+' after three turns');
    const resumed = await state(page);
    await page.evaluate(() => history.replaceState(null,'',location.pathname));
    await page.reload();
    // HTML names the game before the async branding chunk mounts its supplied logo.
    await page.locator('#logo svg').waitFor({ state: 'visible' });
    equal((await page.locator('#menu .title').textContent())?.trim(), 'Futasaku', `${label}: main screen uses the exact new name`);
    equal((await page.locator('#menu .title').innerText()).toLowerCase(), 'futasaku', `${label}: the visible wordmark has the new name, with its existing uppercase styling`);
    check(await page.locator('#logo svg').isVisible(), `${label}: supplied logo replaces the old menu mark`);
    check(await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.cssText = 'display:none;background:var(--c-accent)';
      document.body.append(probe);
      const accent = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return getComputedStyle(document.querySelector('#logo feFlood')!).floodColor === accent;
    }), `${label}: main-screen logo uses the live theme accent cream`);
    check(!/severor/i.test(await page.locator('body').innerText()), `${label}: old name is absent from visible copy`);
    check(!await page.locator('#terrarium').isVisible(), `${label}: old menu artwork does not obscure the new logo`);
    const manifest = await (await page.request.get(base+'manifest.webmanifest')).json();
    equal([manifest.name,manifest.short_name], ['Futasaku','Futasaku'], `${label}: installed-app name uses Futasaku`);
    await page.screenshot({ path: `${dir}/${width}x${height}-futasaku-menu.png` });
    await evidence(page,`${width}x${height}-futasaku-menu`);
    await resumeSavedGame(page); await idle(page);
    equal(await state(page),resumed,`${label}: reload resumes exact save after real turns`);
    const untouched = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => key === 'severgrow.save.v7' || key === 'test:severgrow.save.v7')));
    equal(untouched,{ 'severgrow.save.v7':'MAIN-POLISH-SENTINEL','test:severgrow.save.v7':'TEST-POLISH-SENTINEL' },`${label}: other-channel saves stay intact`);
    await page.screenshot({ path: `${dir}/${width}x${height}-three-turns.png` });
    equal(errors,[],`${label}: no browser errors`);
  } catch (error) {
    await page.screenshot({ path: `${dir}/${width}x${height}-turns-failed.png` }).catch(() => {});
    await evidence(page,`${width}x${height}-grow`).catch(() => {});
    throw error;
  } finally { await page.close(); }
}

async function bloomFlow(width: number, height: number) {
  const label = `${width}x${height} current art Bloom`;
  const { page, touch, errors } = await open(width,height,3,true);
  try {
    await geometry(page,width,height,label);
    await page.waitForTimeout(350);
    const drawPiles = await page.evaluate(() => {
      const piles = document.querySelector<HTMLElement>('#futa04-box > .piles')!;
      const first = document.querySelector<HTMLElement>('#hand .card')!.getBoundingClientRect();
      const deck = document.querySelector<HTMLElement>('#deck .pile-card')!.getBoundingClientRect();
      const meter = document.querySelector<HTMLElement>('#deck .pile-meter')!.getBoundingClientRect();
      const box = document.querySelector<HTMLElement>('#futa04-box')!.getBoundingClientRect();
      // The cockpit tools are now the smart panel (#futa04-actions is display:contents and reports
      // a 0×0 rect); measure the visible panel edge the piles must stay clear of.
      const tools = document.querySelector<HTMLElement>('#smart-panel')!.getBoundingClientRect();
      return { first: first.left, deck: deck.left, meter: meter.left, centreGap: Math.abs(deck.left + deck.width/2 - meter.left - meter.width/2), meterBottom: meter.bottom, boxBottom: box.bottom,
        right: piles.getBoundingClientRect().right,
        tools: tools.left, scale: deck.width / 50, shift: parseFloat(getComputedStyle(piles).getPropertyValue('--futa04-draw-shift')) || 0 };
    });
    check(drawPiles.scale >= 1.15 && drawPiles.centreGap < .6,
      `${label}: Draw smoothly enlarges the whole pile and its attached counter (${JSON.stringify(drawPiles)})`);
    if (width <= 600) check(drawPiles.shift > 0 && drawPiles.right <= drawPiles.tools - 6,
      `${label}: Draw piles move toward the hand without covering the cockpit tools (${JSON.stringify(drawPiles)})`);
    if (width <= 600) check(drawPiles.meterBottom >= drawPiles.boxBottom + 4 && drawPiles.meterBottom <= drawPiles.boxBottom + 12,
      `${label}: enlarged Draw piles sit just below the cockpit baseline (${JSON.stringify(drawPiles)})`);
    if (width === 390 && height === 844) await page.screenshot({ path: `${dir}/390x844-draw-piles.png` });
    await page.click('#deck'); await idle(page);
    const before = await state(page);
    await geometry(page,width,height,label+' after Draw');
    const keys = ['-2,1','-1,1','0,1'];
    const action = legalActions(viewFor(before,0)).find(action => action.t === 'Bloom' && action.cards.join(',') === '6,43,61' && action.hexes.map(coordKey).join('|') === keys.join('|'));
    assert(action?.t === 'Bloom', `${label}: seeded legal Bloom`);
    // The Bloom recipe moved from the hidden #moves row into the cockpit: #smart-bloom-button
    // selects a single recipe on one tap, or opens the #smart-bloom-selector drawer for several.
    const choicesToggle = page.locator('#smart-bloom-button');
    if (await choicesToggle.count() && await page.locator('#smart-bloom-selector button').count() > 1) {
      await choicesToggle.click();
      const menu = page.locator('#smart-bloom-selector');
      if (await menu.isVisible()) {
        const size = await page.evaluate(() => {
          const panel = document.querySelector<HTMLElement>('#smart-bloom-selector')!.getBoundingClientRect();
          const toggle = document.querySelector<HTMLElement>('#smart-bloom-button')!.getBoundingClientRect();
          const box = document.querySelector<HTMLElement>('#futa04-box')!.getBoundingClientRect();
          return { width: panel.width, boxWidth: box.width, left: panel.left, right: panel.right, boxLeft: box.left, boxRight: box.right, toggleCenter: toggle.left + toggle.width / 2 };
        });
        check(size.width <= size.boxWidth - 11 && size.left >= size.boxLeft - 1 && size.right <= size.boxRight + 1 &&
          Math.abs((size.left + size.width / 2) - size.toggleCenter) <= 60,
          `${label}: multiple Bloom choices open in a compact drawer near their control (${JSON.stringify(size)})`);
        if (width === 390 && height === 664) await page.screenshot({ path: `${dir}/390x664-bloom-menu-open.png` });
        await choicesToggle.click();
      }
    }
    if (width === 390 && height === 844) {
      await page.waitForFunction(() => document.documentElement.dataset.futa04Waiting === 'true');
      // The cockpit recipe keeps its gentle film-registration drift (smart-cockpit CSS
      // futa04-recipe-projector), which replaces the retired in-row combination breathe.
      const bloomPulse = await page.evaluate(() => {
        const root = document.documentElement, reduced = root.classList.contains('reduce-motion');
        root.classList.remove('reduce-motion');
        const icon = document.querySelector('#smart-bloom-button .futa04-combination');
        const name = icon ? getComputedStyle(icon).animationName : null;
        root.classList.toggle('reduce-motion', reduced);
        return name;
      });
      check(!!bloomPulse?.includes('futa04-recipe-projector'), `${label}: the cockpit Bloom recipe keeps its gentle drift animation`);
    }
    const kind = `bloom-3-${action.cards.join('.')}`;
    const pick = async () => {
      const source = page.locator(`#moves [data-kind="${kind}"]`);
      // Select the wanted recipe only when it is not already active: the smart Bloom button
      // executes the underlying kind button, which toggles off if pressed again.
      if (await source.getAttribute('aria-pressed') !== 'true') {
        await page.locator('#smart-bloom-button').click();
        const drawer = page.locator('#smart-bloom-selector');
        if (await drawer.isVisible()) {
          const ranks = action.cards.map(id => before.hands[0].find(card => card.id === id)!.rank).sort((a, b) => a - b);
          const picked = await page.evaluate(want => {
            const key = want.join(',');
            const match = [...document.querySelectorAll<HTMLButtonElement>('#smart-bloom-selector button')]
              .find(button => [...button.querySelectorAll('.c-num')].map(node => Number(node.textContent)).sort((a, b) => a - b).join(',') === key);
            match?.click();
            return !!match;
          }, ranks);
          assert(picked, `${label}: the wanted Bloom recipe is offered in the cockpit drawer`);
        }
      }
      await page.waitForTimeout(50);
    };
    if (width === 390 && height === 664) await evidence(page,'390x664-bloom-choices');
    await pick();
    check(await page.locator('#moves .futa04-skip').evaluate(button => !!button.querySelector('svg') && !button.textContent?.trim() && button.getAttribute('aria-label')?.startsWith('Skip')),`${label}: Bloom retains an accessible icon-only Skip button`);
    check(await page.locator('#moves .futa04-skip').isEnabled(),`${label}: subdued Skip remains usable`);
    // The lifted, selected cards carry `futa04-bloom-pick` (main.ts renderHand; the Bloom's own
    // colour, owner 2026-10-23). `futa04-bloom-card` is the IDLE hint for cards that could bloom,
    // and it is deliberately dropped once a recipe is selected, so counting it here measured the
    // hint, not the selection. Assert the selection AND that it is actually painted in aqua: the
    // lifted-card cream and the generic Grow green both used to win the cascade over this rule.
    const bloomHighlight = await page.evaluate(() => {
      const cards = [...document.querySelectorAll<HTMLElement>('#hand .futa04-bloom-pick')];
      const css = cards[0] ? getComputedStyle(cards[0]) : null;
      return {
        count: cards.length,
        borderWidth: css?.borderTopWidth ?? '',
        border: css?.borderTopColor ?? '',
        shadow: css?.boxShadow ?? '',
      };
    });
    equal(bloomHighlight.count, action.cards.length, `${label}: selected Bloom highlights exactly its cards`);
    // Owner, 2026-11-14: "never do the contour frame when selected". The bloom-pick rule in
    // player/information.ts keeps the border transparent and the aqua glow alone marks the pick
    // (this suite used to pin the RETIRED aqua border at rgb(143, 211, 201), i.e. the forbidden
    // contour). Assert the absence of a border AND the presence of the aqua halo, and that the
    // halo is not a zero-spread ring.
    const bloomHasNoLine = bloomHighlight.borderWidth === '0px' || bloomHighlight.border === 'rgba(0, 0, 0, 0)';
    check(bloomHasNoLine && !/0px 0px 0px/.test(bloomHighlight.shadow),
      `${label}: the selected cards have no border line and no zero-spread ring (${JSON.stringify(bloomHighlight)})`);
    check(bloomHighlight.shadow.includes('143, 211, 201'),
      `${label}: the selected cards glow the Bloom's aqua, never the Grow green (${JSON.stringify(bloomHighlight)})`);
    check(!/Bloom \d+ tiles|Skip sprout/.test(await page.locator('#moves').innerText()),`${label}: Bloom choices use combination icons rather than prose`);
    // The retired plate is gone; Futa04 shows the selected Bloom group on the LED after its
    // idle re-prompt ("BLOOM" / "BLOOM!" from phaseMessage when data-futa04-bloom is true).
    await page.waitForFunction(() => {
      const t = document.getElementById('smart-led-text')?.textContent?.trim();
      return t === 'BLOOM' || t === 'BLOOM!';
    }, undefined, { timeout: 12000 });
    check(['BLOOM','BLOOM!'].includes((await page.locator('#smart-led-text').textContent())?.trim() ?? ''),`${label}: idle Bloom uses only its short LED prompt`);
    check(!await page.locator('#step-cue').isVisible(),`${label}: idle Bloom keeps the retired plate hidden`);
    await controls(page,label+' selected Bloom');
    await evidence(page,`${width}x${height}-bloom-ready`);
    const cockpit = await page.evaluate(() => {
      const box = document.querySelector('#futa04-box')!.getBoundingClientRect();
      const bloom = document.querySelector('#smart-bloom-button')!.getBoundingClientRect();
      const panel = document.querySelector('#smart-panel')!.getBoundingClientRect();
      const piles = document.querySelector('#futa04-box > .piles')!.getBoundingClientRect();
      const faces = [...document.querySelectorAll('#futa04-box .pile-card')].map(el => el.getBoundingClientRect());
      const miniCards = [...document.querySelectorAll('#smart-bloom-button .futa04-mini-card')].map(el => el.getBoundingClientRect());
      const bloomStyle = getComputedStyle(document.querySelector('#smart-bloom-button')!);
      return { fits: bloom.left >= box.left && bloom.right <= box.right && bloom.top >= box.top && bloom.bottom <= box.bottom,
        separated: bloom.left >= piles.right - 1 && bloom.right <= panel.left + 1 && faces.every(face => face.right <= bloom.left),
        mini: miniCards.length > 0 && miniCards.every(face => face.width >= 16 && face.bottom <= panel.bottom + 1 && face.bottom >= panel.top - 1),
        frameFree: bloomStyle.borderWidth === '0px' && bloomStyle.boxShadow === 'none' && bloomStyle.backgroundImage === 'none',
        weak: [...document.querySelectorAll('#board .badge.weak')].some(el => getComputedStyle(el).display !== 'none') };
    });
    check(cockpit.fits && cockpit.separated && cockpit.mini && cockpit.frameFree && !cockpit.weak, `${label}: frameless Bloom recipe sits on the cockpit baseline, clear of piles/tools; no weak-link badges`);
    await tapHex(page,keys[0]!,touch);
    equal(await state(page),before,`${label}: starting a partial Bloom does not prematurely spend cards`);
    await tapHex(page,'-1,0',touch);
    equal(await state(page),before,`${label}: rock in an incomplete Bloom is rejected`);
    check(!await page.locator('#confirm').isVisible(),`${label}: incomplete/invalid Bloom has no confirmation`);
    await page.keyboard.press('Escape');
    equal(await state(page),before,`${label}: canceling the partial Bloom changes no game state`);
    await pick();
    if (touch) {
      for (const key of keys.slice(0,-1)) { await tapHex(page,key,true); equal(await state(page),before,`${label}: ${key} remains an incomplete placement`); }
      await tapHex(page,keys.at(-1)!,true);
    } else {
      const start = await hexCenter(page,keys[0]!), end = await hexCenter(page,keys.at(-1)!);
      await page.mouse.click(start.x,start.y);
      await page.mouse.click(end.x,end.y);
    }
    equal(await state(page),apply(before,action),`${label}: completed valid Bloom immediately commits once`);
    await idle(page);
    check(!await page.locator('#confirm').isVisible() && await page.evaluate(() => !(window as any).__severgrow.pending()),`${label}: completed Bloom has no Confirm or tap-again step`);
    check(await page.locator('#board .tile .mark-line, #board .tile .mark-ink').count() === 0,`${label}: numbered Bloom tiles have no owner icon`);
    await savedMatches(page,label);
    const placed = await state(page);
    const tapped = keys.at(-1)!;
    const reduced = await page.evaluate(()=>document.documentElement.classList.contains('reduce-motion'));
    await page.evaluate(()=>document.documentElement.classList.remove('reduce-motion'));
    await page.evaluate(() => {
      const proto = Element.prototype as Element & { __boinkOriginal?: typeof Element.prototype.animate; __boinkCount?: number };
      proto.__boinkOriginal = proto.animate;
      proto.__boinkCount = 0;
      proto.animate = function(frames, options) {
        if (this.matches(`#board .tile[data-key="${(window as any).__boinkKey}"]`) && typeof options === 'object' && options?.duration === 240)
          proto.__boinkCount!++;
        return proto.__boinkOriginal!.call(this, frames, options);
      };
    });
    await page.evaluate(key => { (window as any).__boinkKey = key; }, tapped);
    await tapHex(page,tapped,touch);
    const bounce = await page.evaluate(() => {
      const proto = Element.prototype as Element & { __boinkOriginal?: typeof Element.prototype.animate; __boinkCount?: number };
      const count = proto.__boinkCount ?? 0;
      if (proto.__boinkOriginal) proto.animate = proto.__boinkOriginal;
      delete proto.__boinkOriginal;
      delete proto.__boinkCount;
      delete (window as any).__boinkKey;
      return count > 0;
    });
    check(bounce,`${label}: occupied tile tap gives a brief boink`);
    check(!await page.locator('#tooltip').isVisible(),`${label}: tapping an occupied tile opens no explanation`);
    equal(await state(page),placed,`${label}: touching a tile changes no game state`);
    await page.waitForFunction(()=>!document.querySelector('#board .futa04-boink'),undefined,{timeout:2000});
    equal(await page.locator('#board .futa04-boink').count(),0,`${label}: boink returns completely to the original appearance`);
    await page.evaluate(reduced=>document.documentElement.classList.toggle('reduce-motion',reduced),reduced);
    await tapHex(page,tapped,touch);
    check(await page.locator(`#board .tile[data-key="${tapped}"]`).evaluate(el=>!el.getAnimations().some(a=>a.id==='futa04-boink')),
      `${label}: reduced motion suppresses the tile boink`);
    const empty = Object.entries(placed.board).find(([key,tile])=>!tile && placed.terrain[key]==='normal')?.[0];
    if (empty) await tapHex(page,empty,touch);
    check(!await page.locator('#tooltip').isVisible(),`${label}: empty tile tap also opens no explanation`);
    equal(await state(page),placed,`${label}: empty tile touch changes no state`);
    if (!touch) {
      await page.locator(`#board .hex-cell[data-key="${tapped}"]`).hover();
      check(!await page.locator('#tooltip').isVisible(),`${label}: hovering opens no explanation`);
      await page.mouse.move(width-4,4);
    }
    await cue(page,'grow',`${label}: after inspection`);
    await page.screenshot({ path: `${dir}/${width}x${height}-bloom.png` });
    await evidence(page,`${width}x${height}-bloom`);
    await undo(page,before,label);
    if (touch) {
      await pick();
      await tapHex(page,keys[0]!,true);
      equal(await state(page),before,`${label}: endpoint shortcut starts without spending cards`);
      check(await page.locator(`#board .target[data-key="${keys.at(-1)!}"]`).count() > 0,
        `${label}: the third Bloom tile is visibly tappable immediately after the first`);
      await tapHex(page,keys.at(-1)!,true);
      equal(await state(page),apply(before,action),`${label}: second endpoint infers and commits a legal Bloom`);
      await undo(page,before,label+' endpoints');
      await pick();
      const points = await Promise.all(keys.map(key => hexCenter(page,key)));
      const session = await cdp(page);
      await session.send('Input.dispatchTouchEvent',{ type:'touchStart',touchPoints:[{ ...points[0]!,id:1 }] });
      for (let i=1;i<points.length;i++) for (let step=1;step<=6;step++) {
        const from=points[i-1]!,to=points[i]!;
        await session.send('Input.dispatchTouchEvent',{ type:'touchMove',touchPoints:[{ x:from.x+(to.x-from.x)*step/6,y:from.y+(to.y-from.y)*step/6,id:1 }] });
      }
      equal(await state(page),before,`${label}: dragging preview spends nothing before release`);
      await session.send('Input.dispatchTouchEvent',{ type:'touchEnd',touchPoints:[] });
      equal(await state(page),apply(before,action),`${label}: touch drag completion commits immediately on release`);
      await undo(page,before,label+' drag');
    }
    await controls(page,label+' after Undo');
    equal(errors,[],`${label}: no browser errors`);
  } catch (error) {
    await page.screenshot({ path: `${dir}/${width}x${height}-bloom-failed.png` }).catch(() => {});
    await evidence(page,`${width}x${height}-bloom`).catch(() => {});
    throw error;
  } finally { await page.close(); }
}


async function drawGlow() {
  // Real save fixtures distinguish new combinations, existing combinations and duplicate faces.
  for (const [label, numbers, topFace, wanted] of [
    ['new run', [[0,4],[0,5],[2,9]], [0,6], true],
    ['unrelated card', [[0,4],[0,5],[0,6]], [3,9], false],
    ['duplicate face', [[0,4],[0,5],[0,6]], [0,4], false],
    ['extends an existing run', [[0,4],[0,5],[0,6]], [0,7], true],
  ] as const) {
    const game = fruitPosition(NINE_CHAIN, numbers.map(([s,r]) => [s,r]),0);
    const index = game.deck.findIndex(c => c.suit === topFace[0] && c.rank === topFace[1]);
    assert(index >= 0,'top card exists in fixture deck');
    const [top] = game.deck.splice(index,1);
    game.deck.push(...game.discard); game.discard=[top!]; game.phase='DRAW';
    const page = await browser.newPage({ viewport:{width:390,height:844},hasTouch:true,isMobile:true });
    try {
      await page.addInitScript(save => {
        (window as any).__name=(f:unknown)=>f;
        localStorage.setItem('main2:severgrow.save.v7',save);
        localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({coach:true,sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,reduceMotion:true,speed:'skip',autoSkip:false}));
      },positionSave({state:game}));
      await page.goto(base); await page.waitForFunction(() => !!(window as any).__severgrow);
      await resumeSavedGame(page); await idle(page);
      equal(await state(page),game,`${label}: exact real position resumes`);
      equal(await page.locator('#discard').evaluate(el=>el.classList.contains('futa04-bloom-draw')),wanted,`${label}: only a new Bloom combination changes the throw-pile highlight`);
      equal(await page.locator('#deck.coach-glow').count(),0,`${label}: no square Deck recommendation`);
      equal(await page.locator('.pile-label:visible').count(),0,`${label}: pile labels are hidden`);
      check((await page.locator('#discard').getAttribute('aria-label'))?.startsWith('Throw pile:'),`${label}: accessible pile name remains`);
      equal(await state(page),game,`${label}: highlighting changes no game state`);
    } finally { await page.close(); }
  }
}

async function bloomMenuFit() {
  const game = newGame(5);
  const board = fixture({ tiles: { '0,1': [1,7] } });
  const pool = [...game.hands[0], ...game.hands[1], ...game.deck];
  const faces = [[0,6],[1,6],[2,6],[3,6],[0,3],[0,4],[0,5]] as const;
  const hand = faces.map(([suit,rank]) => {
    const index = pool.findIndex(card => card.suit === suit && card.rank === rank);
    assert(index >= 0, `Bloom menu fixture has ${suit}/${rank}`);
    return pool.splice(index,1)[0]!;
  });
  const positioned: State = { ...game, board: board.board, terrain: board.terrain,
    hands: [hand, pool.slice(0,7)], deck: pool.slice(7), phase: 'ACT', turnPlayer: 0, actor: 0 };
  const page = await browser.newPage({viewport:{width:390,height:664},hasTouch:true,isMobile:true});
  try {
    await page.addInitScript(save => {
      (window as any).__name=(f:unknown)=>f;
      localStorage.setItem('main2:severgrow.save.v7',save);
      localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({coach:false,sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,reduceMotion:true,speed:'skip',autoSkip:false}));
    },positionSave({state:positioned}));
    await page.goto(base); await resumeSavedGame(page); await idle(page);
    equal(await state(page),positioned,'multiple Bloom choices fixture resumes exactly');
    const toggle = page.locator('#smart-bloom-button');
    check(await toggle.isVisible(),'multiple Bloom choices have a menu control');
    await toggle.click();
    const panel = page.locator('#smart-bloom-selector');
    const count = await panel.locator('button').count();
    check(count > 1,`Bloom fixture presents several choices (${count})`);
    const size = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('#smart-bloom-selector')!.getBoundingClientRect();
      const box = document.querySelector<HTMLElement>('#futa04-box')!.getBoundingClientRect();
      return {width:panel.width,boxWidth:box.width,left:panel.left,right:panel.right,boxLeft:box.left,boxRight:box.right};
    });
    check(size.width <= size.boxWidth + 1 && size.left >= size.boxLeft - 1 && size.right <= size.boxRight + 1,
      `multiple Bloom choices stay within cockpit side margins (${JSON.stringify(size)})`);
    await page.screenshot({path:`${dir}/390x664-bloom-menu-open.png`});
  } finally { await page.close(); }
}

async function goldFrameVisuals() {
  const game = newGame(5);
  const rich = Object.entries(game.terrain).filter(([,terrain]) => terrain === 'rich').map(([key]) => key);
  assert(rich.includes('0,0'),'gold fixture keeps its centre bonus hex');
  game.board['0,0'] = {owner:0,strength:6};
  const botKey = rich.find(key => key !== '0,0' && !game.board[key]);
  assert(botKey,'gold fixture has another available bonus hex');
  game.board[botKey] = {owner:1,strength:5};
  // Futasaku 0.4 ships the default skin; the V3 skin is a localhost-only art preview (main.ts
  // V3_MODE). This used to run each size twice, once under ?skin-preview=v3; the V3 pass is
  // skipped and the default-skin frame artwork is still checked at both sizes.
  for (const [width,height] of [[390,844],[1280,800]] as const) {
    const page = await browser.newPage({viewport:{width,height},hasTouch:width<600,isMobile:width<600});
    try {
      await page.addInitScript(save => {
        (window as any).__name=(f:unknown)=>f;
        localStorage.setItem('main2:severgrow.save.v7',save);
        localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({coach:false,sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,reduceMotion:true,speed:'skip'}));
      },positionSave({state:game}));
      await page.goto(base);
      await resumeSavedGame(page); await idle(page);
      equal(await state(page),game,`standard ${width}: frame art does not change the position`);
      const visual = await page.evaluate(async ({ atlasW, atlasH }) => {
        const rich = [...document.querySelectorAll<SVGGElement>('#board .hex-cell.rich')];
        const owned = [...document.querySelectorAll<SVGGElement>('#board .l-rich-frames .gold-frame.occupied')];
        const forest = document.querySelector<SVGGElement>('#board .l-rich-frames .gold-frame.occupied[data-key="0,0"]')!;
        const volcano = owned.find(frame=>frame!==forest)!;
        const art = forest.querySelector<SVGSVGElement>('.gold-frame-art')!;
        const source = document.querySelector<SVGImageElement>('#board .gold-frame image')!.getAttribute('href')!;
        const atlas = new Image(); atlas.src=source; await atlas.decode();
        const empty = document.querySelector<SVGGElement>('#board .l-rich-frames .gold-frame.empty')!;
        const centers = owned.map(frame => {
          const art = frame.querySelector<SVGSVGElement>('.gold-frame-art')!;
          const stone = [...document.querySelectorAll<SVGGElement>('#board .l-tiles .tile')]
            .find(tile=>tile.dataset.key===frame.dataset.key)!.querySelector<SVGGElement>('.seed-stone')!;
          const point = frame.ownerSVGElement!.createSVGPoint();
          point.x = Number(art.getAttribute('x')) + Number(art.getAttribute('width'))/2;
          point.y = Number(art.getAttribute('y')) + Number(art.getAttribute('height'))/2;
          const a = point.matrixTransform(frame.getScreenCTM()!);
          point.x = 0; point.y = 0;
          const b = point.matrixTransform(stone.getScreenCTM()!);
          return Math.hypot(a.x-b.x,a.y-b.y);
        });
        return {rich:rich.length,empty:document.querySelectorAll('#board .l-rich-frames .gold-frame.empty').length,
          hiddenUnderTile:!document.querySelector('#board .l-rich-frames .gold-frame.empty[data-key="0,0"]'),
          owners:owned.length,forest:!!forest,volcano:!!volcano,
          oldMarkers:document.querySelectorAll('#board .gold-crystals, #board .gold-crystal-bed, #board .gold-badge, #board .skin-gold').length,
          // NEW ORDER (owner, 2026-11-16: "every 'gold tile' is getting one of the gold tile frames"):
          // ONE frame layer, placed ABOVE every ground treatment — the tile art, the connected
          // territory contour, the planet skin's limb shade and the opaque rocks — and still below the
          // homes, so the canopy covers a rim exactly as it always did. (It used to sit under the
          // tiles; the contour and the rocks were above it, which is what dimmed and cut the rims the
          // owner reported.)
          goldAboveGround:['l-tiles','l-territory-contour','l-fa-rocks','l-planet-skin'].every(cls=>{
            const other=document.querySelector('#board .'+cls);
            return !other || !!(document.querySelector('#board .l-rich-frames')!.compareDocumentPosition(other)&Node.DOCUMENT_POSITION_PRECEDING);
          }),
          goldUnderHomes:!!(document.querySelector('#board .l-rich-frames')!.compareDocumentPosition(document.querySelector('#board .l-homes')!)&Node.DOCUMENT_POSITION_FOLLOWING),
          contourMasked:!!document.querySelector('#board .l-territory-contour')!.getAttribute('mask'),
          imageReady:atlas.naturalWidth===atlasW&&atlas.naturalHeight===atlasH,
          frameWidth:Number(art.getAttribute('width')),centers,
          strongerEmptyGlow:getComputedStyle(empty).filter!==getComputedStyle(forest).filter,
          variants:rich.map(cell=>Number(document.querySelector(`#board .l-rich-frames .gold-frame[data-key="${cell.dataset.key}"]`)!.getAttribute('data-variant'))),
          noInterception:owned.every(frame=>getComputedStyle(frame).pointerEvents==='none')};
      }, { atlasW: GOLD_ATLAS_SIZE.w, atlasH: GOLD_ATLAS_SIZE.h });
      check(visual.rich===rich.length && visual.empty===rich.length-2 && visual.hiddenUnderTile && visual.owners===2 &&
        visual.forest && visual.volcano && visual.oldMarkers===0 && visual.noInterception,
        `standard ${width}: frames mark empty and both occupied bonus tiles without old markers (${JSON.stringify(visual)})`);
      check(visual.goldAboveGround && visual.goldUnderHomes && visual.contourMasked && visual.imageReady
        && Math.abs(visual.frameWidth-goldFrameSize().width)<.01 &&
        visual.centers.every(distance=>distance<4) && visual.strongerEmptyGlow &&
        // A look is (design, 60-degree turn, mirror): 24 of them over the atlas's two designs, so the
        // frame's number is now bounded by the look vocabulary, not by the two atlas boxes. The
        // designs, the frame box and the rim are unchanged (checked just above and below).
        visual.variants.every(variant=>variant>=0 && variant<GOLD_LOOK_COUNT),
        `standard ${width}: the 5% trimmed deterministic rims sit above the ground, inside their hexes (${JSON.stringify(visual)})`);
      await page.screenshot({path:`${dir}/${width}x${height}-gold-frame-standard.png`});
      await page.reload(); await resumeSavedGame(page); await idle(page);
      const reloaded = await page.locator('#board .l-rich-frames .gold-frame').evaluateAll(frames=>frames.map(frame=>Number(frame.getAttribute('data-variant'))));
      equal(reloaded,visual.variants,`standard ${width}: frame variants survive reload`);
    } finally { await page.close(); }
  }
}

try {
  if (process.env.FUTA04_POLISH_ONLY === 'gold') {
    await goldFrameVisuals();
    console.log(`${checks} gold-frame checks passed`);
  } else if (process.env.FUTA04_POLISH_ONLY === 'alignment') {
    const safe = await open(390,844,219682080);
    try {
      await safe.page.addStyleTag({ content: '#game { padding-top:24px; padding-bottom:34px; } #safe-probe { padding-top:24px; padding-bottom:34px; } html.futa04-branding .game > .hud { top:24px; }' });
      await safe.page.setViewportSize({ width:390,height:843 });
      await safe.page.waitForTimeout(250);
      await geometry(safe.page,390,843,'phone with notch/home indicator');
      console.log(`${checks} safe-area alignment checks passed`);
    } finally { await safe.page.close(); }
  } else {
  await drawGlow();
  await bloomMenuFit();
  await goldFrameVisuals();
  console.log('Futasaku 0.4 ships the default skin; the V3-skin variants of the Bloom and gold-frame checks are skipped (main.ts V3_MODE is a localhost-only art preview).');
  for (const [, [width,height]] of presets.entries()) {
    if (filter && !filter.includes(`${width}x${height}`)) continue;
    for (const [name,run] of [['turns',()=>sproutFlow(width,height)],['Bloom',()=>bloomFlow(width,height)]] as const) {
      try { await run(); console.log(`${width}x${height} ${name}: passed`); }
      catch (error) { const failure=`${width}x${height} ${name}: ${error instanceof Error ? error.message : String(error)}`; failures.push(failure); console.error(failure); }
    }
  }
  await fruitFlow(390,844);
  await fruitFlow(1280,800);
  const safe = await open(390,844,219682080);
  try {
    const before = await state(safe.page);
    // Model an iPhone notch/home indicator; the existing screen and inset probe agree.
    await safe.page.addStyleTag({ content: '#game { padding-top:24px; padding-bottom:34px; } #safe-probe { padding-top:24px; padding-bottom:34px; } html.futa04-branding .game > .hud { top:24px; }' });
    await safe.page.setViewportSize({ width:390,height:843 });
    await safe.page.waitForTimeout(250);
    await geometry(safe.page,390,843,'phone with notch/home indicator');
    await controls(safe.page,'phone with notch/home indicator');
    const bottom = await safe.page.locator('#hand .card').evaluateAll(cards => Math.max(...cards.map(card=>card.getBoundingClientRect().bottom)));
    check(bottom <= 843-34-2, 'lower hand keeps a clear margin above the home indicator');
    equal(await state(safe.page),before,'safe-area resizing changes no game state');
  } finally { await safe.page.close(); }
  writeFileSync(`${dir}/report.json`,JSON.stringify({ checks,failures,measurements,evidence:[...evidenceWritten] },null,2));
  equal(failures,[],`board/turn polish failures; evidence ${dir}/report.json`);
  console.log(`${checks} board/turn polish checks passed; screenshots and geometry: ${dir}`);
  }
} finally { await browser.close(); server?.httpServer.close(); }
