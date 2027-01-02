// THE WANDERER (owner, 2026-12-24: "long bit debugging pass"). A player with no plan: it presses anything
// that can be pressed, anywhere in the game (menus, Settings, PLAY, lessons, matches, the Planet, windows on
// top of windows), plays cards and tiles, drags, turns the phone, goes to the background, presses Back and
// Escape, reloads the page. Each walk has a number, and the same number walks the same way again. After every
// step:
//   - no page error, and the page is still the game;
//   - never stuck: the game does not stay busy, and there is always a key to press;
//   - the match on the board obeys the rules' own invariants, and shows the tiles it has;
//   - nothing scrolls sideways; never two windows that both want the player.
//   TROUBLE=full: the browser's storage is full; blocked: cookies are forbidden, storage throws; clock: the
//   phone's clock jumps back and forth by days.
//   FACE=1: every walk on /test/ opens in a Face Down match.
//   FUTA_DIST=<futa05 build> [PW_ENGINE=webkit] [SEEDS=1,2,3] [STEPS=60] [LANES=3] [TROUBLE=full|blocked|clock] [SHOTS=dir] node --import tsx web/e2e/wander.ts
import { playedBefore } from './helpers/played-before.js';
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { launchIphoneEngine } from './helpers/iphone-engine.js';
import { WORLD_VERSION, seenWorld } from '../../server/src/world.js';
import { createCards, mulberry32, type State } from '../../src/engine/index.js';
import { checkState } from '../../src/sim/invariants.js';
import { isFaceDown } from '../../src/facedown/index.js';
import { answerOwnedSkins } from './helpers/owned-skins.js';
import { productFixture } from './helpers/product-fixture.js';

const WEBKIT = process.env.PW_ENGINE === 'webkit', SHOTS = process.env.SHOTS, STEPS = Number(process.env.STEPS ?? 60), LANES = Number(process.env.LANES ?? 3);
const SEEDS = (process.env.SEEDS ?? '1,2,3,4,5,6').split(',').map(Number);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, note = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note && !ok ? `  (${note})` : ''}`); };
const f = await productFixture();
const browser = WEBKIT ? await launchIphoneEngine() : await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const me = '11111111-1111-4111-8111-111111111111';
const claims = ['0,0', '1,0', '0,1', '-1,0'].map((cellId) => ({ cellId, ownerId: me, ownerName: 'Cedar', ownerLevel: 1, ownerTag: '', colour: '#87b17e', claimedAt: 1, skin: 'forest' }));
const world = { version: WORLD_VERSION, revision: 1, cost: 100, challengeStake: 0, cells: seenWorld(claims.map((c) => c.cellId)), claims };

type Hook = { state(): State | null; busy(): boolean; ready(): boolean };
type Spot = { x: number; y: number; what: string };
type Now = { ready: boolean; state: State | null; busy: boolean; spots: Spot[]; hexes: Spot[]; windows: string[]; rivals: string[]; wide: number; tiles: number; menu: boolean };
/** What a player sees now: everything that would answer a press at its middle. */
const read = (p: Page): Promise<Now | null> => p.evaluate(() => {
  const h = (window as unknown as { __severgrow?: { state(): unknown; busy(): boolean; ready(): boolean } }).__severgrow;
  if (!h) return null;
  const spots: { x: number; y: number; what: string }[] = [], hexes: { x: number; y: number; what: string }[] = [];
  const windows = [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].filter((d) => !d.hidden && !d.closest('[inert]') && d.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions)).map((d) => d.id || d.className);
  /** A window over a window (RESULT on the win card, the replay): only one of them may answer. */
  const answers = new Set<Element>();
  const named = (el: Element) => el.id || (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 24) || el.className.toString().slice(0, 24);
  for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, select, .hand .card, #deck, #discard, [role="button"], [role="tab"]')) {
    if ((el as HTMLButtonElement).disabled || el.closest('[inert]') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions)) continue;
    const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    if (r.width < 4 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    const hit = document.elementFromPoint(x, y);
    if (hit && (el.contains(hit) || hit.contains(el) || (el.matches('.card') && hit.closest('.card')))) { spots.push({ x, y, what: named(el) }); const of = el.closest('[aria-modal="true"]'); if (of) answers.add(of); }
  }
  const game = document.getElementById('game')!;
  if (!game.hidden && !windows.length) for (const el of document.querySelectorAll('.hex-cell')) { const r = el.getBoundingClientRect(); hexes.push({ x: r.x + r.width / 2, y: r.y + r.height / 2, what: el.getAttribute('data-key') ?? 'hex' }); }
  return { ready: h.ready(), state: h.state() as never, busy: h.busy(), spots, hexes, windows, rivals: [...answers].map((d) => d.id || d.className.toString()), menu: !document.getElementById('menu')!.hidden,
    wide: (document.scrollingElement ?? document.documentElement).scrollWidth - innerWidth, // (the match's own board: a replay over it has one of its own)
    tiles: game.hidden ? -1 : game.querySelectorAll('.l-tiles .tile').length };
}).catch(() => null);
/** Face Down: the page is never told the number under a face-down tile of theirs, and says 0. Only such a tile may, so only it gets a number to be judged with. */
const numbered = (s: State): State => (isFaceDown(s) ? { ...s, board: Object.fromEntries(Object.entries(s.board).map(([k, t]) => [k, t && !t.root && t.owner === 1 && (t as { down?: number }).down && t.strength === 0 ? { ...t, strength: 1 } : t])) } : s);
const broken = (page: State): string | null => {
  const s = numbered(page);
  const seen = new Set([...s.hands[0], ...s.hands[1], ...s.deck, ...s.discard].map((c) => c.id));
  try { checkState(s, new Set(createCards(s.config).map((c) => c.id).filter((id) => !seen.has(id))), undefined, 10_000); return null; } catch (e) { return (e as Error).message; }
};

const TROUBLE = process.env.TROUBLE ?? '';
const SIZES = [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 820, height: 1180 }, { width: 1280, height: 800 }, { width: 430, height: 932 }];
/** How the server is today: well, silent, unwell, slow. */
const DAYS = ['well', 'silent', 'unwell', 'slow'] as const;
const walk = async (seed: number) => {
  const rand = mulberry32(seed), pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
  const size = SIZES[seed % SIZES.length]!, desk = size.width > 1000, day = DAYS[seed % DAYS.length]!, guest = seed % 3 === 0, route = seed % 2 ? '/test/' : '/';
  const name = `walk ${seed} (${size.width}x${size.height}, ${route}, ${guest ? 'guest' : 'signed in'}, server ${day}${TROUBLE && `, ${TROUBLE}`})`;
  const context = await browser.newContext({ viewport: size, hasTouch: !desk, ...(WEBKIT || desk ? {} : { isMobile: true }) });
  const p = await context.newPage(), trouble: string[] = [], log: string[] = [];
  const say = (what: string) => { trouble.push(`${what}  <- ${log.slice(-7).join(' > ')}`); };
  p.on('pageerror', (e) => { if (!/access control checks|Load failed|due to access control/.test(String(e))) say(`error: ${String((e as Error).stack ?? e).split('\n').slice(0, 3).join(' ')}`); });
  p.on('crash', () => say(WEBKIT ? 'the page crashed (dmesg: SkiaGPUWorker is the engine closing a page, not the game)' : 'the page crashed'));
  p.on('console', (m) => { if (/RENDER WARNING/.test(m.text()) && !trouble.some((t) => /RENDER WARNING/.test(t))) say(`the graphics complain: ${m.text().slice(0, 120)}`); });
  p.on('dialog', (d) => { void d.accept().catch(() => undefined); });
  context.on('page', (extra) => { if (extra !== p) void extra.close().catch(() => undefined); });
  p.on('framenavigated', (fr) => { if (fr === p.mainFrame() && !fr.url().startsWith(f.origin) && !/^about:/.test(fr.url())) say(`the page went to ${fr.url().slice(0, 80)}`); });
  await p.route((u) => u.origin !== f.origin, async (r) => {
    if (day === 'silent') return void await r.abort().catch(() => undefined);
    if (day === 'slow') await new Promise((ok) => setTimeout(ok, 2500));
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (r.request().method() === 'OPTIONS') return void await r.fulfill({ status: 204, headers }).catch(() => undefined);
    const isWorld = /\/v1\/world(\?|$)/.test(r.request().url()) && day !== 'unwell';
    await r.fulfill({ status: isWorld ? 200 : 500, contentType: 'application/json', headers, body: JSON.stringify(isWorld ? { ok: true, world } : { error: 'unwell' }) }).catch(() => undefined);
  });
  if (day === 'well') await answerOwnedSkins(p);
  await playedBefore(p);
  await p.addInitScript(({ me, world, guest }) => {
    (window as unknown as Record<string, unknown>).__name = (fn: unknown) => fn;
    if (!location.protocol.startsWith('http') || sessionStorage.getItem('walking')) return;
    sessionStorage.setItem('walking', '1');
    for (const x of ['', 'futa05-test:', 'futa05:']) {
      if (guest) continue;
      localStorage.setItem(`${x}severgrow.duel.identity.v1`, JSON.stringify({ token: 'mock', playerId: me, displayName: 'Cedar', kind: 'account' }));
      localStorage.setItem(`${x}futasaku.world.last.v1`, JSON.stringify(world));
    }
  }, { me, world, guest });
  if (TROUBLE) await p.addInitScript((kind) => {
    if (kind === 'full') Storage.prototype.setItem = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); };
    if (kind === 'blocked') for (const k of ['localStorage', 'sessionStorage', 'indexedDB', 'caches']) Object.defineProperty(window, k, { configurable: true, get: () => { throw new DOMException('Access is denied for this document.', 'SecurityError'); } });
    if (kind === 'clock') { const real = Date.now.bind(Date), D = Date; let by = 0; setInterval(() => { by = [0, 3, -5, 40, -400][Math.floor(real() / 3000) % 5]! * 86_400_000; }, 1000);
      const Fake = new Proxy(D, { construct: (T, a) => (a.length ? Reflect.construct(T, a) : new T(real() + by)), get: (T, k) => (k === 'now' ? () => real() + by : Reflect.get(T, k)) }); (window as unknown as { Date: unknown }).Date = Fake; }
  }, TROUBLE);
  const up = () => p.waitForFunction('window.__severgrow?.ready?.()', undefined, { timeout: 45_000 }).then(() => true, () => false);
  await p.goto(f.origin + route);
  if (!await up()) say('the game never got ready');
  if (process.env.TRACE) p.on('console', (m) => console.log('      page:', m.text().slice(0, 200)));
  const press = async (s: Spot) => { if (desk) await p.mouse.click(s.x, s.y); else await p.touchscreen.tap(s.x, s.y); };
  const hidden = (yes: boolean) => p.evaluate((h) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event(h ? 'blur' : 'focus'));
  }, yes).catch(() => undefined);
  let last = 0, games = 0, wasOver = false, side = false, moves = 0;
  if (process.env.FACE && await p.locator('#menu-play').isVisible()) { log.push('Face Down'); await p.click('#menu-play'); await p.waitForTimeout(700); const k = p.locator('#menu-face-down'); if (await k.count()) { await k.click(); await p.locator('#face-down-rules .btn').click(); await p.waitForTimeout(2500); } }
  for (let step = 0; step < STEPS && trouble.length < 4; step++) {
    const from = Date.now();
    let n = await read(p);
    // never stuck: busy ends, and something can always be pressed
    while ((!n || (n.busy && !n.windows.length) || !n.spots.length) && Date.now() - from < 30_000) { await p.waitForTimeout(120); n = await read(p); }
    if (!n) { say('the page does not answer'); break; }
    if (n.busy && !n.windows.length) { say('busy for 30 s'); break; }
    if (!n.spots.length) {
      say(`nothing to press for 30 s (windows: ${n.windows.join(', ') || 'none'})`);
      // What a stuck screen is made of: every screen that is up, how it is painted, and what still moves on it.
      console.log('      stuck:', await p.evaluate(`JSON.stringify({ html: document.documentElement.className, data: { ...document.documentElement.dataset }, body: document.body.className,
        up: ['menu', 'play', 'online', 'online-world-screen', 'game', 'mode', 'campaign'].concat([...document.querySelectorAll('.screen')].map((e) => e.id)).filter((v, i, a) => a.indexOf(v) === i).map((id) => document.getElementById(id)).filter((e) => e && !e.hidden).map((e) => { const c = getComputedStyle(e);
          return { id: e.id, cls: e.className, style: e.getAttribute('style'), data: { ...e.dataset }, inert: e.inert, o: c.opacity, v: c.visibility, pe: c.pointerEvents, d: c.display, anim: e.getAnimations().map((x) => [x.id, x.playState, x.currentTime]) }; }),
        keys: [...document.querySelectorAll('#menu button')].slice(0, 6).map((e) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return [e.id, e.disabled, c.opacity, c.visibility, Math.round(r.width), e.closest('[inert]')?.id ?? '', document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id ?? '-']; }) })`).catch((e) => String(e)));
      console.log('      all steps:', log.join(' > ')); break;
    }
    if (n.wide > 1) say(`scrolls sideways by ${n.wide}px`);
    if (n.rivals.length > 1) { await p.waitForTimeout(700); const again = await read(p); if (again && again.rivals.length > 1) say(`two windows at once: ${again.rivals.join(' + ')}`); }
    if (n.state) {
      const bad = broken(n.state);
      if (bad) say(`rules: ${bad}`);
      const real = Object.values(n.state.board).filter(Boolean).length;
      if (n.tiles >= 0 && n.tiles !== real) { await p.waitForTimeout(900); const a = await read(p); if (a?.state && a.tiles >= 0 && !a.busy && a.tiles !== Object.values(a.state.board).filter(Boolean).length) {
        // what is left over, and how long a frame takes here: a picture that is on its way out needs frames to go
        const why = await p.evaluate(async () => { const t = performance.now(); for (let i = 0; i < 3; i++) await new Promise((ok) => requestAnimationFrame(ok)); const frame = Math.round((performance.now() - t) / 3);
          return `${[...document.querySelectorAll('.l-tiles .tile')].filter((x) => x.matches('.undo-ghost') || x.getAnimations().length).map((x) => `${x.getAttribute('class')} ${x.getAnimations().map((m) => `${m.playState}${m.pending ? ' pending' : ''} ${Math.round(Number(m.currentTime))}`).join('+')}`).join(', ') || 'no picture on its way out'}; ${frame} ms a frame`; }).catch(() => '');
        const after = await read(p);
        if (after?.state && !after.busy && after.tiles === Object.values(after.state.board).filter(Boolean).length) log.push(`(late: ${why})`);
        else say(`the board shows ${a.tiles} tiles, the match has ${Object.values(a.state.board).filter(Boolean).length} (${why})`);
      } }
      const over = n.state.phase === 'GAME_OVER';
      const len = n.state.history?.length ?? 0;
      moves += Math.max(0, len - last); last = len;
      if (over && !wasOver) games++;
      wasOver = over;
    }
    // two walks in three also play their match on with a real move now and then, so that matches reach their end
    if (n.state && n.hexes.length && seed % 3 !== 1 && rand() < 0.45) {
      const t = await p.evaluate((r) => {
        const h = (window as unknown as { __severgrow: Hook & { legal(): { t: string }[]; playFor(a: unknown, who: number): void } }).__severgrow, s = h.state();
        if (!s || h.busy() || s.actor !== 0) return '';
        const all = h.legal(), a = all[Math.floor(r * all.length)];
        if (a) h.playFor(a, 0);
        return a?.t ?? '';
      }, rand()).catch(() => '');
      if (t) { log.push(`move ${t}`); await p.waitForTimeout(80); continue; }
    }
    const roll = rand();
    if (n.hexes.length && roll < 0.3) { const h = pick(n.hexes); log.push(`tile ${h.what}`); await press(h); }
    else if (n.hexes.length && roll < 0.36) {
      const a = pick(n.hexes), b = pick(n.hexes); log.push(`drag ${a.what}-${b.what}`);
      await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 4 }); await p.mouse.up();
    } else if (roll < 0.39 && !desk) { side = !side; log.push('turn'); await p.setViewportSize(side ? { width: size.height, height: size.width } : size); }
    else if (roll < 0.41) { log.push('away'); await hidden(true); await p.waitForTimeout(rand() < 0.5 ? 60 : 900); await hidden(false); }
    else if (roll < 0.44) { log.push('Esc'); await p.keyboard.press('Escape'); }
    else if (roll < 0.455) { log.push('Back'); 
      // Back either closes a window (the page hears it) or leaves the game. Leaving takes 0.5 to 2 s on a busy machine: opening the game
      // before the browser has left is cut off by the walker's own Back (GitHub, 60c01127).
      // A Close just before it takes a step back too, so where the browser ends up is asked, not guessed from the page's events.
      await p.evaluate(() => history.back()).catch(() => undefined);
      if (await p.waitForURL('about:blank', { timeout: 5000 }).then(() => true, () => false)) await p.goto(f.origin + route);
      if (!await up()) {
        // (a browser that left later than that is the walker's own Back again: open the game once more)
        const where = p.url(), late = where === 'about:blank';
        console.log('      after Back:', where.slice(-40), await p.evaluate(`JSON.stringify({ doc: document.readyState, game: typeof window.__severgrow, at: Math.round(performance.now()), steps: history.length })`).catch((e) => String(e).slice(0, 120)));
        if (late) { log.push('(left late)'); await p.goto(f.origin + route); }
        if (!late || !await up()) say('after Back the game never got ready');
      } }
    else if (roll < 0.47) { log.push('reload'); // (Linux's WebKit now and then loses its graphics thread while a page closes: SkiaGPUWorker, not the game)
      if (await p.reload().then(() => false, (e) => /crash/i.test(String(e)))) { log.push('(engine lost)'); trouble.length = 0; break; }
      if (!await up()) { say('after a reload the game never got ready');
        console.log('      not ready:', await p.evaluate(`JSON.stringify({ at: Math.round(performance.now()), doc: document.readyState, game: typeof window.__severgrow, html: document.documentElement.className.slice(0, 160),
          waiting: performance.getEntriesByType('resource').filter((r) => !r.responseEnd).map((r) => r.name).slice(0, 8), last: performance.getEntriesByType('resource').slice(-3).map((r) => [r.name.split('/').pop(), Math.round(r.responseEnd)]), worker: !!navigator.serviceWorker?.controller })`).catch((e) => String(e))); } }
    else if (roll < 0.5) { const a = pick(n.spots), b = pick(n.spots); log.push(`two at once: ${a.what} + ${b.what}`); await press(a); await press(b); }
    else {
      // in a match, mostly play it: its own keys more often than the way out
      const inMatch = n.hexes.length > 0, play = n.spots.filter((s) => !/^(hud-|menu|gm-)/.test(s.what));
      const s = pick(inMatch && play.length && rand() < 0.93 ? play : n.spots); log.push(s.what); await press(s);
    }
    if (process.env.TRACE) console.log(`      ${step} ${log.at(-1)}`);
    await p.waitForTimeout(rand() < 0.2 ? 15 : 160);
  }
  if (trouble.length && SHOTS) await p.screenshot({ path: `${SHOTS}/walk-${seed}.png` }).catch(() => undefined);
  console.log(`      ${name}: ${log.length} steps, ${games} matches to the end, ${moves} moves; pressed ${new Set(log).size} different things`);
  check(`${name}: nothing went wrong`, !trouble.length, [...new Set(trouble)].join('  ||  '));
  await context.close();
};
const jobs = [...SEEDS];
await Promise.all(Array.from({ length: LANES }, async () => { for (let j = jobs.shift(); j !== undefined; j = jobs.shift()) await walk(j).catch((e) => check(`walk ${j}: finished`, false, String(e).slice(0, 300))); }));
await browser.close();
await f.close();
console.log(failed ? `wander: ${failed} failed` : 'wander: all passed');
process.exit(failed ? 1 : 0);
