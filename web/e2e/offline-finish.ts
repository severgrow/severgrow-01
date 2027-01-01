// THE GAME ON A PLANE (owner, 2026-12-24: "I was testing the game offline while on airplane --- music cuts off
// after a match or when closing the game weirdly ... end of game screens are broken and act weird").
//
// The real build behind a real https server and its real offline worker: opened once with a connection, then
// the connection goes, then a match is played to its end and every key of the result is used.
//   1. a guest who loses, no connection: the card stays, the music plays on, the board is the real painted one,
//      the replay opens and closes, another match starts, the menu comes back. The page never loads again.
//   2. a player with an account and Seeds who wins: the final board at once, never a Planet that cannot load;
//      the same on a connection that leads nowhere (the browser believes it is online).
//   3. a device that was never given the replay's code: the card still stays, and the replay is not offered.
//   4. leaving the game: the sound fades out, it is not cut in the middle of a wave; coming back it returns.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { launchIphoneEngine } from './helpers/iphone-engine.js';
import { chooseBotAction } from '../../src/bots/versions.js';
import { apply, coordKey, legalActions, newGame, viewFor } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { SETTINGS_PREFIXES } from './helpers/settings-seed.js';
import { positionSave } from './position.js';

const root = resolve(process.env.FUTA_DIST ?? 'web/dist'), ROUTE = process.env.ROUTE ?? '/test/';
const shots = resolve('docs/screens/offline-finish'); mkdirSync(shots, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, detail: unknown = ''): void => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${typeof detail === 'string' ? detail : JSON.stringify(detail)})`}`); };

// ---------- a site of its own, whose connection can be taken away ----------
const keys = mkdtempSync(join(tmpdir(), 'plane-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', join(keys, 'k.pem'), '-out', join(keys, 'c.pem')], { stdio: 'ignore' });
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' };
let line: 'on' | 'off' | 'dead' = 'on';
const sockets = new Set<Duplex>();
const server = createServer({ key: readFileSync(join(keys, 'k.pem')), cert: readFileSync(join(keys, 'c.pem')) }, (req, res) => {
  if (line === 'off') { req.socket.destroy(); return; }
  if (line === 'dead') return; // taken, and never answered
  const path = new URL(req.url ?? '/', 'https://x').pathname.replace(/^\/test\//, '/');
  const file = resolve(root, path.endsWith('/') ? 'index.html' : `.${path}`);
  if (!file.startsWith(root + sep) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); res.end(readFileSync(file));
});
server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const origin = `https://localhost:${(server.address() as AddressInfo).port}`;

// ---------- the two matches, one move from their end ----------
const coach = { step: 99, taught: [], known: [], choice: 0, summaryDone: true };
const base = newGame(23), land = { ...base.board }, terrain = { ...base.terrain };
for (const [i, key] of ['-1,1', '0,0', '1,0', '2,0', '2,-1', '3,-2', '3,-3', '2,-3', '1,-2', '0,1', '0,2', '-1,2', '-2,1', '-2,0'].entries())
  if (key in land && !land[key]) { land[key] = { owner: 0, strength: 2 + i % 7 }; terrain[key] = 'normal'; }
land['1,-1'] = null; terrain['1,-1'] = 'normal';
const WIN = positionSave({ state: { ...base, board: land, terrain, phase: 'ACT', actor: 0, turnPlayer: 0, hands: [[{ id: 1200, suit: 1, rank: 9 }], base.hands[1]], history: [] }, coach } as never);
const lost = newGame(3107);
const LOSS = positionSave({ state: { ...lost, board: { ...lost.board, ...Object.fromEntries(['0,0', '1,-1', '0,-1', '1,-2'].map((k) => [k, { owner: 1, strength: 6 }])) }, deck: [], phase: 'ACT', actor: 0, turnPlayer: 0, history: [] }, coach, level: 7 } as never);

const args = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-certificate-errors', '--autoplay-policy=no-user-gesture-required'];
// The iPhone engine cannot be taken offline here (it then refuses to open any page, worker or not): its site stops
// answering all the same, and the page is told what a phone in flight mode would tell it.
const IOS = process.env.PW_ENGINE === 'webkit';
const browser = IOS ? await launchIphoneEngine() : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args });
const hook = '__severgrow';
/** The build's file that holds the replay. */
const replayCode = readdirSync(join(root, 'assets')).find((n) => n.endsWith('.js') && readFileSync(join(root, 'assets', n), 'utf8').includes('futasaku-replay-style'))!;

/** A phone that opened the game with a connection, and lost it. `without`: files it never got. */
const boarded = async (o: { save: string; account?: boolean; air: 'off' | 'dead'; without?: string }) => {
  line = 'on';
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, ignoreHTTPSErrors: true });
  await context.addInitScript(({ save, account, prefixes }) => {
    const w = window as any; w.__name = (f: unknown) => f;
    for (const x of prefixes) {
      if (sessionStorage.getItem('seeded')) break;
      localStorage.setItem(`${x}severgrow.settings.v1`, JSON.stringify({ sound: true, soundOn: true, soundChosenAt: 4102444800000, music: true, coach: false, vibration: false }));
      localStorage.setItem(`${x}severgrow.install-prompt.v1`, JSON.stringify({ games: 0, shown: true, never: true }));
      localStorage.setItem(`${x}severgrow.save.v7`, save);
      if (account) { localStorage.setItem(`${x}severgrow.seeds.balance.v1`, '5000'); localStorage.setItem(`${x}severgrow.duel.identity.v1`, JSON.stringify({ token: 'mock', playerId: '11111111-1111-4111-8111-111111111111', displayName: 'Cedar', kind: 'account' })); }
    }
    sessionStorage.setItem('seeded', '1');
    // What leaves for the loudspeaker, listened to beside it (the last second of it).
    const connect = AudioNode.prototype.connect as any;
    AudioNode.prototype.connect = function (this: AudioNode, to: any, ...rest: any[]) {
      if (to === this.context.destination && this.context instanceof AudioContext) { const a = this.context.createAnalyser(); a.fftSize = 32768; connect.call(this, a); w.__heard = a; }
      return connect.call(this, to, ...rest);
    } as any;
  }, { save: o.save, account: !!o.account, prefixes: [...SETTINGS_PREFIXES] });
  const p = await context.newPage(); const loads: string[] = [], errors: string[] = [];
  // The iPhone engine reports every request that finds no connection as an error of the page. Those are the point here.
  p.on('pageerror', (e) => { if (!(IOS && /access control checks|Load failed|cannot load https?:/i.test(String(e)))) errors.push(String(e).slice(0, 160)); });
  p.on('crash', () => { died = true; });
  // The game's server is never real here; on the dead line it does not even refuse.
  await context.route(/127\.0\.0\.1:65530/, (r) => (line === 'dead' ? undefined : r.abort()));
  const ready = () => p.waitForFunction(`window.${hook}?.ready?.()`, undefined, { timeout: 60_000 });
  await p.goto(origin + ROUTE); await ready();
  // On the ground: the worker is asked for the whole game a while after the page opened, and gets it.
  let whole = false;
  for (const until = Date.now() + 60_000; !whole && Date.now() < until; await p.waitForTimeout(500))
    whole = await p.evaluate(async () => !!(await caches.match(new URL('./offline.json', location.href).href)));
  if (o.without) await p.evaluate(async (gone) => { for (const k of await caches.keys()) { const c = await caches.open(k); for (const r of await c.keys()) if (r.url.endsWith(gone)) await c.delete(r); } }, o.without);
  line = o.air; if (o.air === 'off') await (IOS ? context.addInitScript(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }); }) : context.setOffline(true)); for (const s of sockets) s.destroy();
  // (Not until 'load': on a dead line a tab icon nobody needs may never settle.)
  await p.goto(origin + ROUTE, { waitUntil: 'commit' }); await ready(); await p.mouse.click(4, 400); await resumeSavedGame(p);
  await p.waitForFunction((h) => { const g = (window as any)[h]; return g.state() && !g.busy() && g.state().actor === 0; }, hook, { timeout: 60_000 });
  // A real load, not the step in the page's own history that the replay makes for the Back gesture.
  p.on('domcontentloaded', () => loads.push(p.url().replace(origin, '')));
  return { context, p, whole, loads, errors };
};
const finish = async (p: Page, win: boolean): Promise<void> => {
  for (let i = 0; i < 14; i++) {
    await p.waitForFunction((h) => { const g = (window as any)[h]; return !g.busy() && (g.state().actor === 0 || g.state().phase === 'GAME_OVER'); }, hook, { timeout: 60_000 });
    const s = await p.evaluate((h) => (window as any)[h].state(), hook) as State;
    if (s.phase === 'GAME_OVER') return;
    const a = win ? legalActions(viewFor(s, 0)).find((x) => x.t === 'Sprout' && coordKey(x.coord) === '1,-1') : chooseBotAction(viewFor(s, 0), 3, 7 + i);
    if (win && (!a || apply(s, a).result?.winner !== 0)) throw Error('the position must be won by one legal Grow');
    await p.evaluate(({ h, a }) => (window as any)[h].playFor(a, 0), { h: hook, a });
  }
};
const card = (p: Page) => p.evaluate(() => {
  const on = (id: string) => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const board = document.getElementById('go-boardview-board');
  return { card: on('gameover'), title: document.getElementById('go-title')?.textContent ?? '', planet: on('go-world'), board: on('go-boardview'), painted: board?.dataset.land === 'here', replay: on('go-replay'),
    words: /could not load|went wrong|unavailable/i.exec(document.getElementById('gameover')?.innerText ?? '')?.[0] ?? '' };
});
/** The loudest of the last tenth of a second, and whether the engine runs. */
const heard = (p: Page) => p.evaluate(() => { const a = (window as any).__heard as AnalyserNode | undefined; if (!a) return { on: false, loud: 0 }; const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return { on: a.context.state === 'running', loud: Math.max(...d.map(Math.abs)) }; });

// THE LINUX COPY OF THE IPHONE ENGINE SOMETIMES LOSES THE PAGE'S PROCESS in a won match on /test/ (2 of 78 on
// 2026-12-24; 0 of 90 at the root address, 0 of 90 on the live build). One of the test-only looks sets it off, which
// one is open (docs/PERFORMANCE-RELIABILITY-2026-11.md). A match whose process died is played once more and says so;
// a second death fails, and no other failure is ever repeated.
let died = false;
const match = async (play: () => Promise<void>): Promise<void> => {
  died = false; const before = failed;
  try { await play(); } catch (e) { if (!IOS || !died) throw e; console.log('the engine\'s process died; this match once more'); died = false; failed = before; await play(); }
};
/** For a person to look at, never a check: on a dead line the iPhone engine may wait for a page that never finishes loading. */
const picture = (p: Page, path: string) => p.screenshot({ path, timeout: 8000 }).then(() => undefined, () => undefined);
const only = process.env.ONLY; // 'win' or 'loss', by hand
try {
  if (only !== 'win') await match(async () => {
    const { context, p, whole, loads, errors } = await boarded({ save: LOSS, air: 'off' });
    check('the whole game is on the phone a while after it opened', whole);
    await finish(p, false); await p.waitForSelector('#gameover:not([hidden])', { timeout: 60_000 }); await p.waitForTimeout(5000);
    const c = await card(p); await picture(p, `${shots}/loss.png`);
    check('[a loss, no connection] the result stays: the page is not loaded again', c.card && loads.length === 0, { ...c, loads });
    if (ROUTE === '/test/') check('[a loss, no connection] its board is the painted one', c.board && c.painted, c);
    // The music has rests: listen until it is heard, for at most 8 s (as below); the bar is the same.
    let h = await heard(p); for (let i = 0; i < 16 && !(h.on && h.loud > 0.0005); i++) { await p.waitForTimeout(500); h = await heard(p); }
    check('[a loss, no connection] the sound engine still plays', h.on && h.loud > 0.0005, h);
    await p.locator('#go-replay').tap(); const replay = await p.waitForSelector('#replay:not([hidden])', { timeout: 10_000 }).then(() => true, () => false);
    await p.waitForTimeout(1000); await picture(p, `${shots}/replay.png`);
    check('[a loss, no connection] WATCH REPLAY opens', replay && loads.length === 0, loads);
    await p.keyboard.press('Escape'); await p.waitForFunction(() => { const r = document.getElementById('replay'); return !r || r.hidden || !r.getClientRects().length; }, undefined, { timeout: 8000 }).catch(() => undefined);
    await p.locator('#go-menu').tap(); const menu = await p.waitForFunction(() => { const m = document.getElementById('menu'); return !!m && !m.hidden && m.getClientRects().length > 0; }, undefined, { timeout: 15_000 }).then(() => true, () => false);
    await p.waitForTimeout(1500); check('[a loss, no connection] BACK TO MENU goes to the menu, on the same page', menu && loads.length === 0, loads);

    // ---- leaving the game: a fade, not a cut ----
    const loud = await p.waitForFunction(() => { const a = (window as any).__heard as AnalyserNode; const d = new Float32Array(2048); a.getFloatTimeDomainData(d); return a.context.state === 'running' && Math.max(...d.map(Math.abs)) > 0.004; }, undefined, { timeout: 40_000 }).then(() => true, () => false);
    const cut = await p.evaluate(async () => {
      const a = (window as any).__heard as AnalyserNode, d = new Float32Array(a.fftSize);
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      const t = performance.now(); while (a.context.state === 'running' && performance.now() - t < 3000) await new Promise((r) => setTimeout(r, 10));
      a.getFloatTimeDomainData(d);
      const top = (from: number, to: number) => Math.max(...d.subarray(from, to).map(Math.abs));
      return { asleep: a.context.state === 'suspended', before: top(d.length - 16384, d.length - 8192), last: top(d.length - 256, d.length) };
    });
    check('leaving the game: the music plays until then, and has faded to nothing when the engine stops', loud && cut.asleep && cut.before > 0.002 && cut.last < cut.before * 0.05, cut);
    await p.evaluate(() => { delete (document as any).hidden; delete (document as any).visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
    // the music has rests: it is listened to until it is heard, not at one instant
    let back = await heard(p); for (let i = 0; i < 16 && !(back.on && back.loud > 0.002); i++) { await p.waitForTimeout(500); back = await heard(p); }
    check('and coming back brings it back', back.on && back.loud > 0.002, back);
    check('[a loss, no connection] no page errors', errors.length === 0, errors);
    await context.close();
  });
  for (const air of only === 'loss' ? [] : ['off', 'dead'] as const) await match(async () => {
    const tag = air === 'off' ? '[a win with Seeds, no connection]' : '[a win with Seeds, a connection that leads nowhere]';
    const { context, p, loads, errors } = await boarded({ save: WIN, account: true, air });
    await finish(p, true); await p.waitForSelector('#gameover:not([hidden])', { timeout: 60_000 });
    // Known offline: at once. Nowhere: the balance's wait (3.5 s), then the world's (4 s).
    if (air === 'off') await p.waitForTimeout(1500);
    else await p.waitForFunction(() => { const e = document.getElementById('go-boardview'); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; }, undefined, { timeout: 15_000 }).catch(() => undefined);
    const c = await card(p);
    check(`${tag} the final board, not a Planet that cannot load`, c.card && c.board && !c.planet && !c.words, c);
    await p.waitForTimeout(4000); const later = await card(p); await picture(p, `${shots}/win-${air}.png`);
    check(`${tag} and it stays`, later.card && later.board && !later.planet && loads.length === 0, { ...later, loads });
    if (ROUTE === '/test/') check(`${tag} the painted one`, later.painted, later);
    check(`${tag} no page errors`, errors.length === 0, errors);
    await context.close();
  });
  if (only !== 'win') await match(async () => {
    const { context, p, loads, errors } = await boarded({ save: LOSS, air: 'off', without: replayCode });
    await finish(p, false); await p.waitForSelector('#gameover:not([hidden])', { timeout: 60_000 }); await p.waitForTimeout(4000);
    const c = await card(p);
    check('[a phone that never got the replay] the result stays all the same', c.card && loads.length === 0, { ...c, loads });
    check('[a phone that never got the replay] and it is not offered', !c.replay, c);
    check('[a phone that never got the replay] no page errors', errors.length === 0, errors);
    await context.close();
  });
} finally { await browser.close(); for (const s of sockets) s.destroy(); server.close(); }
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
