// TURN THE PHONE, AND TURN IT BACK (owner, 2026-12-24: "rotate and rotate back screens"). At /test/, on
// a phone and a tablet, in both engines, for every screen a player can be on:
//   - upright, on its side, upright again: the screen is exactly what it was, key by key, to a pixel;
//   - turned twice in a hurry (before anything has settled) ends in the same place;
//   - on its side it is the layout a phone opened on its side gets, whatever came before;
//   - either way up nothing scrolls sideways, and every key is on the glass and can be pressed.
//   FUTA_DIST=<futa05 build> [PW_ENGINE=webkit] [SIZES=390x844 or 820x1180 (rotation-tablet.ts)] [ONLY=match] [SHOTS=dir] node --import tsx web/e2e/rotation.ts
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { launchIphoneEngine } from './helpers/iphone-engine.js';
import { WORLD_VERSION, seenWorld } from '../../server/src/world.js';
import { newGame, type State } from '../../src/engine/index.js';
import { answerOwnedSkins } from './helpers/owned-skins.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { productFixture } from './helpers/product-fixture.js';
import { playedBefore } from './helpers/played-before.js';
import { positionSave } from './position.js';

const WEBKIT = process.env.PW_ENGINE === 'webkit', SHOTS = process.env.SHOTS, ONLY = process.env.ONLY?.split(',');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, note = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note && !ok ? `  (${note})` : ''}`); };
const f = await productFixture();
const browser = WEBKIT ? await launchIphoneEngine() : await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const base = newGame(3107);
const saved = (land: Record<string, { owner: 0 | 1; strength: number }>, over: Partial<State> = {}) => positionSave({
  state: { ...base, board: { ...base.board, ...land }, phase: 'ACT', actor: 0, turnPlayer: 0, history: [], ...over },
  coach: { step: 99, taught: [], known: [], choice: 0, summaryDone: true },
} as unknown as Parameters<typeof positionSave>[0]);
const MATCH = saved({ '0,1': { owner: 0, strength: 5 }, '0,0': { owner: 0, strength: 3 }, '1,-2': { owner: 1, strength: 6 } });
const LOSS = saved(Object.fromEntries(['0,0', '1,-1', '0,-1', '1,-2'].map((k) => [k, { owner: 1 as const, strength: 6 }])), { deck: [] });
const me = '11111111-1111-4111-8111-111111111111';
const claims = ['0,0', '1,0', '0,1', '-1,0'].map((cellId) => ({ cellId, ownerId: me, ownerName: 'Cedar', ownerLevel: 1, ownerTag: '', colour: '#87b17e', claimedAt: 1, skin: 'forest' }));
const world = { version: WORLD_VERSION, revision: 1, cost: 100, challengeStake: 0, cells: seenWorld(claims.map((c) => c.cellId)), claims };

type Size = { width: number; height: number };
type Box = [number, number, number, number];
type Look = { boxes: Record<string, Box>; wide: number; off: string[]; covered: string[] };
const turned = (s: Size): Size => ({ width: s.height, height: s.width });

/** Everything a finger or an eye would miss: keys, titles, windows, cards, the board. */
const look = (p: Page): Promise<Look> => p.evaluate(() => {
  const W = innerWidth, H = innerHeight, boxes: Record<string, [number, number, number, number]> = {}, off: string[] = [], covered: string[] = [], seen: Record<string, number> = {};
  // what breathes at rest (the hand, a home) is read at one point of its breath
  for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().iterations === Infinity) a.currentTime = 0;
  const inScroller = (el: Element) => { for (let e = el.parentElement; e; e = e.parentElement) { const o = getComputedStyle(e); if (/auto|scroll/.test(o.overflowY + o.overflowX) && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)) return true; } return false; };
  // with a window open, only its own keys answer
  const over = [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].filter((d) => !d.hidden && d.getClientRects().length).pop();
  const round = (n: number) => Math.round(n * 10) / 10;
  const put = (key: string, r: DOMRect) => { boxes[key] = [round(r.x), round(r.y), round(r.width), round(r.height)]; };
  // the result card covers the finished match completely: the match behind it is nobody's business
  const end = document.getElementById('gameover'), done = end && !end.hidden ? end : null;
  for (const el of (done ?? document).querySelectorAll<HTMLElement>('button, a[href], input, h1, h2, h3, [role="dialog"], #dock, #board-wrap, #hud-rail, #hud-brand, .card, .planet-canvas, .led-face, #desk-window')) {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions)) continue;
    // the menu's globe fades away behind PLAY at the speed of the machine's graphics: only the page in front counts
    if (el.matches('.planet-canvas') && ((over && !over.contains(el)) || !document.getElementById('play-menu')?.hidden)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const name = el.id || `${el.tagName.toLowerCase()}.${(typeof el.className === 'string' ? el.className : '').split(' ')[0]}`, n = (seen[name] = (seen[name] ?? 0) + 1), key = n > 1 ? `${name}#${n}` : name;
    // a card breathes, tilts and dips: its seat in the hand and the angle it is held at are what count
    if (el.matches('.hand .card')) {
      const o = (el.offsetParent ?? document.body).getBoundingClientRect();
      boxes[key] = [round(o.x + el.offsetLeft), round(o.y + el.offsetTop), el.offsetWidth, round(parseFloat(el.style.getPropertyValue('--rot')) || 0)];
      continue;
    }
    put(key, r);
    if (!/^(BUTTON|A|INPUT)$/.test(el.tagName) || el.closest('[inert]') || (el as HTMLButtonElement).disabled || inScroller(el) || (over && !over.contains(el))) continue;
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    if (r.x < -1 || r.y < -1 || r.right > W + 1 || r.bottom > H + 1) off.push(`${key} ${r.x.toFixed(0)},${r.y.toFixed(0)} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
    else { const hit = document.elementFromPoint(x, y); if (hit && !el.contains(hit) && !hit.contains(el) && !(hit.closest('.card') && el.matches('.card')) && !(hit.closest('[role="dialog"]') && !el.closest('[role="dialog"]')) && getComputedStyle(el).pointerEvents !== 'none') covered.push(`${key} under ${hit.id || `${hit.tagName.toLowerCase()}.${hit.getAttribute('class') ?? ''}`.slice(0, 40)}`); }
  }
  const o = document.querySelector('#board .planet-outline'), g = document.getElementById('game');
  if (o && g && !g.hidden && !done) put('the planet on the board', o.getBoundingClientRect());
  return { boxes, wide: (document.scrollingElement ?? document.documentElement).scrollWidth - W, off, covered };
});
const differ = (a: Look, b: Look, by = 1.05): string[] => {
  const out: string[] = [];
  for (const k of new Set([...Object.keys(a.boxes), ...Object.keys(b.boxes)])) {
    const x = a.boxes[k], y = b.boxes[k];
    if (!x || !y) out.push(`${k} ${x ? 'is gone' : 'is new'}`);
    else if (x.some((v, i) => Math.abs(v - y[i]!) > by)) out.push(`${k} ${x.join(' ')} -> ${y.join(' ')}`);
  }
  return out;
};
/** The screen once it has stopped moving: two looks alike, a quarter of a second apart. */
const settled = async (p: Page): Promise<Look> => {
  await p.waitForTimeout(350);
  // the page has been told its size (a slow machine's WebKit tells it late: nothing can follow before that)
  const size = p.viewportSize()!;
  await p.waitForFunction((want) => (window as unknown as { __told: string }).__told === want, `${size.width}x${size.height}`, { timeout: 8000, polling: 50 }).catch(() => undefined);
  // the flight from the Planet has landed, and the layout is the one this size asks for
  await p.waitForFunction(() => { const a = document.getElementById('game')?.dataset.arrival; return !document.querySelector('.descent') && (!a || a === 'landed'); }, undefined, { timeout: 8000, polling: 100 }).catch(() => undefined);
  await p.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().endTime) < 20_000), undefined, { timeout: 6000, polling: 100 }).catch(() => undefined);
  // the same three times running: a slow machine may still owe a frame
  const moving = () => p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().endTime) < 20_000).length);
  let last = await look(p), same = 0;
  for (let i = 0; i < 48; i++) {
    await p.waitForTimeout(250);
    // Two looks with no frame between them are one look: a starved WebKit held a window at 99.7% and called it at rest.
    await p.evaluate(() => Promise.race([new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))), new Promise((ok) => setTimeout(ok, 3000))]));
    // Linux's WebKit sometimes offers no frame for ten seconds and more: a window then stands at 98.5% of its size
    // and never arrives. Rest is where its motion ENDS, so after six seconds the motion is put there.
    if (i === 24) await p.evaluate(() => { for (const a of document.getAnimations()) if (a.playState === 'running' && Number(a.effect?.getComputedTiming().endTime) < 20_000) a.finish(); });
    const now = await look(p);
    // (a slow machine can stand still half-way through a window's opening: that is not rest)
    same = differ(last, now, 0.3).length || await moving() ? 0 : same + 1;
    if (same === 2) return now;
    last = now;
  }
  return last;
};

/** `mid`: what is on the move when the phone turns: how to set it off, and when to turn (ms after). `go` is where it ends. */
type Screen = { name: string; save?: unknown; guest?: boolean; path?: string; go: (p: Page) => Promise<void>; mid?: { off: (p: Page) => Promise<void>; at: number[] } };
const tap = async (p: Page, sel: string) => { await p.locator(sel).first().click({ timeout: 45_000 }); };
const match = async (p: Page) => {
  await resumeSavedGame(p);
  await p.waitForFunction(() => { const h = (window as unknown as { __severgrow: { state(): State | null; busy(): boolean } }).__severgrow, a = document.getElementById('game')?.dataset.arrival; return !!h.state() && !h.busy() && (!a || a === 'landed'); }, undefined, { timeout: 25_000, polling: 100 });
};
const planet = async (p: Page) => {
  await tap(p, '#menu-world');
  await p.waitForSelector('#online-world-screen:not([hidden])', { timeout: 20_000 });
  await p.waitForFunction(() => document.getElementById('online-world-screen')!.querySelector<HTMLElement>('.planet-canvas')?.dataset.planetReady === 'true', undefined, { timeout: 25_000 });
};
const play = async (p: Page) => { await tap(p, '#menu-play'); await p.waitForSelector('#menu-campaign:visible'); };
/** The opening ritual of a match with a fixed deal (/test/?seed=): it is on the screen when this returns. */
const practice = async (p: Page) => { await p.waitForFunction(() => !!document.getElementById('starter-lottery') && !document.getElementById('starter-lottery')!.hidden, undefined, { timeout: 20_000, polling: 30 }); };
const started = (p: Page) => p.waitForFunction(() => { const h = (window as unknown as { __severgrow: { state(): State | null; busy(): boolean } }).__severgrow, s = h.state(); return !!s && !h.busy() && s.actor === 0 && document.getElementById('starter-lottery')!.hidden; }, undefined, { timeout: 40_000, polling: 100 });
const SCREENS: Screen[] = [
  { name: 'menu', go: async () => undefined },
  { name: 'play', go: play },
  { name: 'levels', go: async (p) => { await p.evaluate(() => (document.getElementById('menu-tutorial') as HTMLElement).click()); } },
  { name: 'settings', go: (p) => tap(p, '#menu-settings') },
  { name: 'match', save: MATCH, go: match },
  { name: 'card', save: MATCH, go: async (p) => { await match(p); await p.locator('.hand .card').first().click({ force: true }); } },
  { name: 'paused', save: MATCH, go: async (p) => { await match(p); await tap(p, '#hud-menu'); await p.waitForSelector('#sheet-menu:not([hidden])'); } },
  { name: 'match-settings', save: MATCH, go: async (p) => { await match(p); await tap(p, '#hud-menu'); await tap(p, '#gm-settings'); } },
  { name: 'intel', save: MATCH, go: async (p) => { await match(p); await tap(p, '#futa04-help-button'); } },
  { name: 'result', save: LOSS, go: async (p) => {
    await match(p);
    for (const t of ['EndAct', 'Discard']) {
      await p.waitForFunction((k) => (window as unknown as { __severgrow: { legal(): { t: string }[] } }).__severgrow.legal().some((a) => a.t === k), t, { timeout: 15_000 });
      await p.evaluate((k) => { const h = (window as unknown as { __severgrow: { legal(): { t: string }[]; playFor(a: unknown, who: number): void } }).__severgrow; h.playFor(h.legal().find((a) => a.t === k), 0); }, t);
    }
    await p.waitForSelector('#gameover:not([hidden])', { timeout: 45_000 });
    await p.waitForTimeout(4000);
  } },
  // turned while something is moving: the flight into a match, PLAY and Settings opening, the opening ritual
  { name: 'flight', save: MATCH, go: match, mid: { off: (p) => resumeSavedGame(p), at: [150, 500, 900, 1300] } },
  { name: 'play-opening', go: play, mid: { off: (p) => tap(p, '#menu-play'), at: [60, 200] } },
  { name: 'settings-opening', go: (p) => tap(p, '#menu-settings'), mid: { off: (p) => tap(p, '#menu-settings'), at: [60, 200] } },
  { name: 'ritual', path: '?seed=4242', go: async (p) => { await practice(p); await started(p); }, mid: { off: practice, at: [400, 1500, 2800] } },
  { name: 'planet', go: planet },
  { name: 'planet-keys', go: async (p) => { await planet(p); await tap(p, '#online-world-menu'); } },
  { name: 'planet-ranking', go: async (p) => { await planet(p); await tap(p, '#online-world-menu'); await tap(p, '#world-key-ranking'); } },
  { name: 'planet-chat', go: async (p) => { await planet(p); await tap(p, '#online-world-menu'); await tap(p, '#online-world-chat'); } },
  { name: 'lesson', guest: true, go: async (p) => { await p.waitForFunction(() => !!document.querySelector('#menu-campaign, #welcome')); await play(p); await tap(p, '#menu-campaign'); await p.waitForFunction(() => { const h = (window as unknown as { __severgrow: { state(): State | null; busy(): boolean } }).__severgrow; return !!h.state() && !h.busy(); }, undefined, { timeout: 25_000 }); await p.waitForTimeout(2500); } },
  { name: 'online', go: async (p) => { await play(p); await tap(p, '#menu-online'); await p.waitForSelector('#online-hub:not([hidden])', { timeout: 20_000 }); } },
  { name: 'profile', go: async (p) => { await p.evaluate(() => (document.getElementById('menu-profile') ?? document.querySelector<HTMLElement>('[data-opens="sheet-profile"]'))?.click()); await p.waitForTimeout(600); } },
];

const errors: string[] = [];
const open = async (s: Screen, size: Size, go = s.go) => {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, ...(WEBKIT ? {} : { isMobile: true }) });
  const p = await context.newPage();
  // WebKit once lost the help window's page by itself (CI 159593338933, not repeated in 11 runs here): say what it was.
  p.on('crash', () => console.log(`      the browser's own page process died: ${s.name} at ${size.width}x${size.height}`));
  p.on('pageerror', (e) => { if (!/access control checks/.test(String(e))) errors.push(`${s.name}: ${String(e)}`); });
  await p.route(/\/v1\/world(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, world }) }));
  await answerOwnedSkins(p);
  await playedBefore(p);
  await p.addInitScript(({ me, world, save, guest }) => {
    (window as unknown as Record<string, unknown>).__name = (fn: unknown) => fn;
    (window as unknown as Record<string, unknown>).__told = `${innerWidth}x${innerHeight}`;
    addEventListener('resize', () => setTimeout(() => { (window as unknown as Record<string, unknown>).__told = `${innerWidth}x${innerHeight}`; }), { passive: true });
    for (const x of ['', 'futa05-test:', 'futa05:']) {
      localStorage.setItem(`${x}severgrow.settings.v1`, JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, vibration: false }));
      if (!guest) localStorage.setItem(`${x}severgrow.duel.identity.v1`, JSON.stringify({ token: 'mock', playerId: me, displayName: 'Cedar', kind: 'account' }));
      localStorage.setItem(`${x}severgrow.install-prompt.v1`, JSON.stringify({ never: true }));
      localStorage.setItem(`${x}futasaku.world.last.v1`, JSON.stringify(world));
      if (save) localStorage.setItem(`${x}severgrow.save.v7`, typeof save === 'string' ? save : JSON.stringify(save));
    }
  }, { me, world, save: s.save ?? null, guest: !!s.guest });
  // A window that should be open and is not (Settings from the pause menu, CI 159698845162): what the page was told.
  await p.addInitScript(() => { const w = window as unknown as { __taps: string[] }; w.__taps = [];
    for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'popstate', 'keydown']) addEventListener(t, (e) => { const on = e.target as Element | null; w.__taps.push(`${Math.round(performance.now())} ${t} ${on?.closest?.('button')?.id || on?.id || ''}${e.isTrusted ? '' : ' (page)'}`); if (w.__taps.length > 40) w.__taps.shift(); }, true); });
  await p.goto(f.origin + '/test/' + (s.path ?? ''));
  await p.waitForFunction('window.__severgrow?.ready?.()', undefined, { timeout: 40_000 });
  if (s.path) { await go(p); return { context, p }; }
  await p.waitForTimeout(700);
  // signed in: the Sign in key is only there until the page has said so
  if (!s.guest) await p.waitForFunction(() => { const k = document.getElementById('menu-login'); return !k || k.hidden || !k.getClientRects().length; }, undefined, { timeout: 8000 }).catch(() => undefined);
  await go(p);
  return { context, p };
};
const pick = (b: Record<string, Box>) => Object.fromEntries(Object.entries(b).filter(([k]) => /^(the planet on the board|dock|smart-panel|button\.cam-arrow)/.test(k)));
const fine = (name: string, l: Look) => {
  check(`${name}: nothing scrolls sideways`, l.wide <= 1, `${l.wide}px`);
  check(`${name}: every key is on the glass`, !l.off.length, l.off.slice(0, 4).join('; '));
  check(`${name}: no key lies under something else`, !l.covered.length, l.covered.slice(0, 4).join('; '));
};

const sizes = (process.env.SIZES ?? '390x844').split(',').map((s) => { const [width, height] = s.split('x').map(Number) as [number, number]; return { width, height }; });
const jobs = sizes.flatMap((size) => SCREENS.filter((s) => !ONLY || ONLY.includes(s.name)).map((s) => ({ size, s })));
/** Turned while it moves: it ends where a phone held that way from the start ends. */
const midway = async (name: string, size: Size, s: Screen, mid: NonNullable<Screen['mid']>) => {
  const side = turned(size);
  try {
    const end = await open(s, side), want = await settled(end.p);
    await end.context.close();
    for (const at of mid.at) {
      const { context, p } = await open(s, size, mid.off);
      await p.waitForTimeout(at);
      await p.setViewportSize(side);
      if (s.save || s.path) await started(p);
      const got = await settled(p), off = differ(want, got);
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/${s.name}-${size.width}-${at}.png` });
      check(`${name}: turned ${at} ms in, it ends in the same place`, !off.length, `${off.length} differ: ${off.slice(0, 5).join('; ')}`);
      fine(`${name} turned ${at} ms in`, got);
      await context.close();
    }
  } catch (e) { check(`${name}: reached`, false, String(e).split('\n').slice(0, 3).join(' ')); }
};
const one = async ({ size, s }: (typeof jobs)[number]) => {
  const name = `${size.width}x${size.height} ${s.name}`, side = turned(size);
  if (s.mid) return void await midway(name, size, s, s.mid);
  try {
    const { context, p } = await open(s, size);
    const shot = async (what: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${s.name}-${size.width}-${what}.png` }); };
    const up = await settled(p);
    await shot('1-up');
    await p.setViewportSize(side);
    // the turn has reached the page (WebKit may tell it late), then two frames
    await p.waitForFunction((want) => (window as unknown as { __told: string }).__told === want && (document.getElementById('game')!.hidden || document.documentElement.dataset.layout !== 'stack' || innerHeight > 600), `${side.width}x${side.height}`, { timeout: 8000, polling: 30 }).catch(() => undefined);
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(0)))));
    const early = await look(p);
    const over = await settled(p);
    if (over.boxes['the planet on the board']) {
      const late = differ({ ...early, boxes: pick(early.boxes) }, { ...over, boxes: pick(over.boxes) });
      check(`${name}: turned, the board and the cockpit are in place at once`, !late.length, late.join('; '));
    }
    await shot('2-side');
    await p.setViewportSize(size);
    const back = await settled(p);
    await shot('3-back');
    const lost = differ(up, back);
    check(`${name}: turned and turned back, it is what it was`, !lost.length, `${lost.length} differ: ${lost.slice(0, 5).join('; ')}`);
    await p.setViewportSize(side);
    await p.waitForTimeout(90);
    await p.setViewportSize(size);
    await p.waitForTimeout(140);
    await p.setViewportSize(side);
    await p.waitForTimeout(60);
    await p.setViewportSize(size);
    const quick = differ(up, await settled(p));
    check(`${name}: turned twice in a hurry, it is what it was`, !quick.length, `${quick.length} differ: ${quick.slice(0, 5).join('; ')}`);
    fine(name, up);
    fine(`${name} on its side`, over);
    await context.close();
    const fresh = await open(s, side), there = differ(await settled(fresh.p), over);
    if (SHOTS) await fresh.p.screenshot({ path: `${SHOTS}/${s.name}-${size.width}-4-fresh.png` });
    if (there.some((d) => / is gone$/.test(d))) console.log(`      ${name}: open now: ${await fresh.p.evaluate(() => `${[...document.querySelectorAll('.sheet:not([hidden])')].map((e) => `${e.id} ${(e as HTMLElement).dataset.ixState ?? ''}`).join(', ') || 'no window'}; taps: ${(window as unknown as { __taps: string[] }).__taps.join(' | ')}`)}`);
    check(`${name}: on its side it is what a phone opened on its side shows`, !there.length, `${there.length} differ: ${there.slice(0, 5).join('; ')}`);
    await fresh.context.close();
  } catch (e) { check(`${name}: reached`, false, String(e).split('\n').slice(0, 3).join(' ')); }
};
/** The match window's globe takes a new size also while it is flying in (it kept the old one until 2026-12-24:
 *  126 px of planet in a 298 px window, for the rest of the match). */
const globeInTheWindow = async (size: Size) => {
  const name = `${size.width}x${size.height} the match window's globe`;
  try {
    const { context, p } = await open({ name: 'window', save: MATCH, go: match }, size);
    await p.locator('#hud-desk').click();
    await p.waitForFunction(() => document.querySelector<HTMLElement>('#desk-window .planet-canvas')?.dataset.planetReady === 'true', undefined, { timeout: 20_000, polling: 30 });
    const box = () => p.evaluate(() => ['.planet-canvas', '.go-world-surface'].map((s) => Math.round(document.querySelector(`#desk-window ${s}`)!.getBoundingClientRect().height)));
    const before = await box();
    // A rule, not the window's own variable: the game measures its window again when the table settles, and wrote over it.
    await p.addStyleTag({ content: `#desk-window { height: ${await p.evaluate(() => document.getElementById('desk-window')!.getBoundingClientRect().height - 80)}px !important; }` });
    await p.waitForTimeout(4000);
    const [globe, window_] = await box() as [number, number];
    check(`${name}: a window that changes size while the globe flies in keeps a globe of its own size`, window_ < before[1]! - 60 && Math.abs(globe - window_) <= 1, `globe ${globe}, window ${window_}, before ${before.join('/')}`);
    await context.close();
  } catch (e) { check(`${name}: reached`, false, String(e).split('\n').slice(0, 3).join(' ')); }
};
/** A device so slow that the turn reaches the camera late: the board glides to its new place instead of being there, and the
 *  last settling look at the table falls into that glide. The cockpit and the board were then placed from a board still on
 *  its way, and stayed there (44 px too far right: CI 165074958404). The page's clock is moved, so no machine's speed decides. */
const slowTurn = async (size: Size) => {
  const name = `${size.width}x${size.height} turned on a slow device`, side = turned(size), lesson = SCREENS.find((s) => s.name === 'lesson')!;
  try {
    const fresh = await open(lesson, side), want = await settled(fresh.p);
    await fresh.context.close();
    const { context, p } = await open(lesson, size);
    await settled(p);
    await p.evaluate(() => {
      const w = window as unknown as { setTimeout: (f: () => void, ms?: number, ...a: unknown[]) => number; __glide: number };
      const now = performance.now.bind(performance), later = window.setTimeout.bind(window), frame = window.requestAnimationFrame.bind(window), set = Element.prototype.setAttribute;
      // (after the stall the clock runs five times slower: the glide lasts a second and a half)
      let stalled = 0; w.__glide = 0;
      const clock = (t: number) => stalled ? stalled + 2000 + (t - stalled) / 5 : t;
      performance.now = () => clock(now());
      window.requestAnimationFrame = (f) => frame((t) => f(clock(t)));
      // the turn: every settling look (80 to 1200 ms) comes at once, in the middle of the glide
      w.setTimeout = (f, ms, ...a) => later(f, [80, 250, 600, 1200].includes(ms ?? 0) ? 300 : ms, ...a);
      // (setting the table for the first time takes the device two seconds)
      const put = CSSStyleDeclaration.prototype.setProperty;
      CSSStyleDeclaration.prototype.setProperty = function (n: string, v: string | null, q?: string) { put.call(this, n, v, q); if (n === '--quad-board-x') stalled ||= now(); };
      Element.prototype.setAttribute = function (n: string, v: string) { set.call(this, n, v); if (n === 'viewBox' && this.id === 'board') w.__glide++; };
    });
    await p.setViewportSize(side);
    const got = await settled(p), off = differ({ ...want, boxes: pick(want.boxes) }, { ...got, boxes: pick(got.boxes) });
    check(`${name}: the board glides (it is the case this is about)`, await p.evaluate(() => (window as unknown as { __glide: number }).__glide) > 4);
    check(`${name}: the table is set round the board where it came to rest`, !off.length, `${off.length} differ: ${off.slice(0, 4).join('; ')}`);
    await context.close();
  } catch (e) { check(`${name}: reached`, false, String(e).split('\n').slice(0, 3).join(' ')); }
};
if (!ONLY || ONLY.includes('slow')) for (const s of sizes.filter((s) => s.width >= 700)) await slowTurn(s);
if (!ONLY || ONLY.includes('window')) for (const s of sizes.filter((s) => s.width >= 700)) await globeInTheWindow(turned(s));
await Promise.all((WEBKIT || sizes.some((s) => s.width >= 700) ? [0, 1] : [0, 1, 2]).map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await one(j); }));
check('no page errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '));
await browser.close();
await f.close();
console.log(failed ? `rotation: ${failed} failed` : 'rotation: all passed');
process.exit(failed ? 1 : 0);
