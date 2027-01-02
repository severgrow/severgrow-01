// RANKED on the page (owner, 2026-12-27: "Yes, on test"; docs/game/RANKED.md). Two real players against the whole
// server in memory (server/src/index.ts) and the built page at /test/: the key opens after five online games, two
// searches become one live game on both screens, the result card names what it did, and nothing runs once closed.
//   FUTA_DIST=<futa05 build made for http://127.0.0.1:65530> node --import tsx web/e2e/ranked.ts      (PW_ENGINE=webkit)
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';
import type { Page } from 'playwright-core';
import { DuelClient } from '../../server/src/client.js';
import { startServer } from '../../server/src/index.js';
import { MemoryStorage } from '../../server/src/storage/memory.js';
import { playedBefore } from './helpers/played-before.js';
import { productFixture } from './helpers/product-fixture.js';

const ENGINE = process.env.PW_ENGINE === 'webkit' ? 'webkit' : 'chromium';
const SHOTS = process.env.SHOTS_DIR ?? 'docs/screens/ranked';
mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const say = console.log;
const check = (name: string, ok: boolean, note = '') => { if (!ok) failed++; say(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); };
console.log = () => undefined; // the server's request lines

// Ranked needs accounts, and an account needs Google or a mail: here every new player simply is one, but for one guest.
let kind: 'account' | 'guest' = 'account';
const insert = MemoryStorage.prototype.createPlayer;
MemoryStorage.prototype.createPlayer = function (p, ...rest) { return insert.call(this, { ...p, kind }, ...rest); };
const api = await startServer({ port: 65530 });
const fixture = await productFixture();
const browser = await (ENGINE === 'webkit' ? webkit.launch() : chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? chromium.executablePath(), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }));
const errors: string[] = [];
const client = new DuelClient({ baseUrl: 'http://127.0.0.1:65530/functions/v1/duel', fetch: (u, i) => fetch(u, i) });
type Guest = { token: string; player: { id: string; displayName: string | null } };
const player = async (): Promise<Guest> => await client.createGuest() as Guest;
/** `n` online games finished: made, joined and given up at once. */
const played = async (g: Guest, n: number) => {
  for (let i = 0; i < n; i++) {
    const other = await player(), made = await client.createMatch(g.token);
    await client.joinMatch(other.token, made.match.inviteCode);
    await client.resign(other.token, made.match.matchId);
  }
};
/** A whole ranked game won by `g`, without a page. */
const rankedGame = async (g: Guest, other: Guest) => {
  const ask = (who: Guest) => fetch('http://127.0.0.1:65530/v1/ranked/search', { method: 'POST', headers: { authorization: `Bearer ${who.token}`, 'content-type': 'application/json' }, body: '{}' }).then((r) => r.json()) as Promise<{ state: string; matchId?: string }>;
  for (let i = 0; i < 16; i++) {
    await ask(other);
    const r = await ask(g);
    if (r.matchId) { await client.resign(other.token, r.matchId); return; }
    await new Promise((done) => setTimeout(done, 1000));
  }
  throw new Error('no ranked game');
};
const asked: { player: string; path: string; at: number }[] = [];
const open = async (g: Guest, who: 'account' | 'guest' = 'account', size = { width: 390, height: 844 }, path = '/test/'): Promise<Page> => {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, ...(ENGINE === 'webkit' ? {} : { isMobile: true }) });
  await playedBefore(ctx);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { if (!/access control checks/.test(String(e))) errors.push(String(e)); });
  p.on('request', (r) => { if (r.url().includes('/v1/ranked/') && r.method() !== 'OPTIONS') asked.push({ player: g.player.id, path: `${r.method()} ${new URL(r.url()).pathname.replace(/^.*\/v1\/ranked/, '')}`, at: Date.now() }); });
  await p.addInitScript(({ id, name, token, who }) => {
    (window as unknown as Record<string, unknown>).__name = (f: unknown) => f;
    for (const at of ['futa05:', 'futa05-test:']) {
      localStorage.setItem(`${at}severgrow.duel.identity.v1`, JSON.stringify({ token, playerId: id, displayName: name, kind: who }));
      localStorage.setItem(`${at}severgrow.duel.firstCard.v1`, '1');
      localStorage.setItem(`${at}severgrow.install-prompt.v1`, JSON.stringify({ never: true }));
      localStorage.setItem(`${at}severgrow.settings.v1`, JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, speed: 'normal', autoSkip: false }));
    }
  }, { id: g.player.id, name: g.player.displayName, token: g.token, who });
  await p.goto(fixture.origin + path);
  await p.waitForFunction('window.__severgrow?.ready()', null, { timeout: 30_000 });
  return p;
};
const shown = (p: Page, id: string) => p.locator(`#${id}`).isVisible();
const text = (p: Page, id: string) => p.evaluate((i) => document.getElementById(i)?.textContent ?? '', id);
const play = async (p: Page) => { await p.tap('#menu-play'); await p.waitForSelector('#play-menu:not([hidden])'); await p.waitForTimeout(500); };
const openRanked = async (p: Page) => { await p.tap('#menu-ranked'); await p.waitForSelector('#ranked-window'); await p.waitForTimeout(500); };
const mine = (g: Guest, path?: string) => asked.filter((a) => a.player === g.player.id && (!path || a.path === path)).length;
const matchOf = (p: Page) => p.evaluate(() => (window as unknown as { __severgrow: { online: () => { matchId: string } | null } }).__severgrow.online()?.matchId ?? null);

try {
  // ---- before it opens
  const four = await player();
  await played(four, 4);
  const early = await open(four);
  await play(early);
  await early.waitForTimeout(1500);
  check('after four online games there is no Ranked key, and no word about one', !(await shown(early, 'menu-ranked')) && !/ranked/i.test(await early.evaluate(() => (document.getElementById('play-menu') as HTMLElement).innerText)));
  await early.context().close();

  // ---- five games: the key is there
  const [a, b] = [await player(), await player()];
  await played(a, 5);
  await played(b, 5);
  const pa = await open(a), pb = await open(b);
  await pa.waitForFunction(() => /:5$/.test(localStorage.getItem('severgrow.ranked.online.v1') ?? ''), null, { timeout: 15_000 });
  await pb.waitForFunction(() => /:5$/.test(localStorage.getItem('severgrow.ranked.online.v1') ?? ''), null, { timeout: 15_000 });
  await play(pa);
  check('after five it is there, right under Play online', await shown(pa, 'menu-ranked') && await pa.evaluate(() => document.getElementById('menu-online')!.nextElementSibling!.id === 'menu-ranked'));
  await pa.screenshot({ path: `${SHOTS}/${ENGINE}-play.png` });
  await openRanked(pa);
  await pa.waitForFunction(() => /^5 games/.test(document.getElementById('ranked-line')?.textContent ?? ''));
  check('a newcomer sees how far the first rank is', await text(pa, 'ranked-line') === '5 games until your rank');
  await pa.screenshot({ path: `${SHOTS}/${ENGINE}-new.png` });
  const fits = await pa.evaluate(() => { const r = document.getElementById('ranked-window')!.getBoundingClientRect(); return r.left >= 8 && r.right <= innerWidth - 8 && r.top >= 0 && r.bottom <= innerHeight && [...document.querySelectorAll<HTMLElement>('#ranked-window button')].filter((k) => !k.hidden).every((k) => k.getBoundingClientRect().height >= 44); });
  check('the window fits, every key is 44 px or more', fits);

  const tall = await pa.evaluate(() => document.getElementById('ranked-window')!.offsetHeight);

  // ---- closing it leaves the search, and nothing runs afterwards
  await pa.tap('#ranked-key');
  await pa.waitForFunction(() => /^Looking for a player 0:0[1-9]/.test(document.getElementById('ranked-line')?.textContent ?? ''));
  check('the window keeps its size', (await pa.evaluate(() => document.getElementById('ranked-window')!.offsetHeight)) === tall);
  check('it says it is looking, and the key is Stop', await text(pa, 'ranked-key') === 'Stop');
  await pa.screenshot({ path: `${SHOTS}/${ENGINE}-looking.png` });
  await pa.waitForTimeout(3500);
// (Counted against its own clock: 3.5 s of waiting took a busy machine 7.7 s, and four asks in that time are right: CI 165101571145.)
  const asks = asked.filter((x) => x.player === a.player.id && x.path === 'POST /search').map((x) => x.at), gaps = asks.slice(1).map((at, i) => at - asks[i]!), since = Date.now() - asks[0]!;
  check('it asks every three seconds', asks.length >= 2 && asks.length <= Math.floor(since / 3000) + 1 && gaps.every((g) => g >= 2500), `${asks.length} in ${since} ms, gaps ${gaps.join(' ')}`);
  await pa.tap('#ranked-window .win-close');
  await pa.waitForFunction(() => !document.getElementById('ranked-screen'));
  await pa.waitForTimeout(300);
  const after = mine(a);
  check('the cross leaves the search', mine(a, 'POST /stop') === 1);
  await play(pb).catch(() => undefined);
  await openRanked(pb);
  await pb.tap('#ranked-key');
  await pb.waitForTimeout(4000);
  check('somebody who searches now is alone', /^Looking/.test(await text(pb, 'ranked-line')));
  check('and the closed window asks nothing more', mine(a) === after, `${mine(a) - after}`);

  // ---- two searches, one live game on both screens
  await openRanked(pa);
  await pa.tap('#ranked-key');
  await Promise.all([pa, pb].map((p) => p.waitForSelector('#game:not([hidden])', { timeout: 25_000 })));
  await Promise.all([pa, pb].map((p) => p.waitForFunction('!!window.__severgrow.online()?.matchId', null, { timeout: 25_000 })));
  const [ma, mb] = [await matchOf(pa), await matchOf(pb)];
  check('both land in the same game', !!ma && ma === mb, `${ma} ${mb}`);
  check('the windows are gone', !(await pa.locator('#ranked-screen').count()) && !(await pb.locator('#ranked-screen').count()));
  await pa.waitForFunction('!window.__severgrow.busy()', null, { timeout: 20_000 });
  const now = await fetch(`http://127.0.0.1:65530/v1/matches/${ma}/live`, { headers: { authorization: `Bearer ${a.token}` } }).then((r) => r.json()) as { live: { live: boolean; status: string; limitMs: number } };
  check('a live game with 30 seconds a turn', now.live.live && now.live.status === 'active' && now.live.limitMs === 30_000, JSON.stringify(now.live).slice(0, 120));
  await pa.waitForTimeout(1200);
  await pa.screenshot({ path: `${SHOTS}/${ENGINE}-game.png` });

  // ---- the result card says what it did
  await client.resign(b.token, ma!);
  await Promise.all([pa, pb].map((p) => p.waitForSelector('#gameover:not([hidden])', { timeout: 25_000 })));
  await Promise.all([pa, pb].map((p) => p.waitForFunction(() => /ranked/i.test(document.getElementById('go-context')?.textContent ?? ''), null, { timeout: 15_000 })));
  check('both cards say how far the first rank is', await text(pa, 'go-context') === 'Ranked: 4 to go' && await text(pb, 'go-context') === 'Ranked: 4 to go', `${await text(pa, 'go-context')} / ${await text(pb, 'go-context')}`);
  check('and it stays on one line', await pa.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('go-context')!); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size === 1; }));
  await pa.waitForTimeout(1500);
  check('nothing lies over the result', await pa.evaluate(() => { const r = document.getElementById('go-title')!.getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('#gameover'); }));
  await pa.screenshot({ path: `${SHOTS}/${ENGINE}-card.png` });
  await pa.context().close();
  await pb.context().close();

  // ---- with a rank: its number on a tile, and a card that says where it went
  const [c, d] = [await player(), await player()];
  for (let i = 0; i < 5; i++) await rankedGame(c, await player());
  await played(d, 5);
  const pc = await open(c), pd = await open(d);
  await play(pc); await openRanked(pc);
  await pc.waitForFunction(() => document.getElementById('ranked-line')?.textContent === 'Your rank');
  const rank = await pc.evaluate(() => document.querySelector('#ranked-window .rk-mark text')?.textContent ?? '');
  check('five wins later the rank is on a tile', /^[1-9]$/.test(rank), rank);
  await pc.screenshot({ path: `${SHOTS}/${ENGINE}-rank.png` });
  await play(pd); await openRanked(pd);
  await pd.tap('#ranked-key'); await pc.tap('#ranked-key');
  await Promise.all([pc, pd].map((p) => p.waitForFunction('!!window.__severgrow.online()?.matchId', null, { timeout: 40_000 })));
  await client.resign(d.token, (await matchOf(pc))!);
  await pc.waitForFunction(() => /^rank/i.test(document.getElementById('go-context')?.textContent ?? ''), null, { timeout: 25_000 });
  check('its card names the rank', /^Rank [1-9](, (up|down) from [1-9])?$/.test(await text(pc, 'go-context')), await text(pc, 'go-context'));
  await pc.waitForTimeout(1500);
  await pc.screenshot({ path: `${SHOTS}/${ENGINE}-rank-card.png` });
  await pc.context().close();
  await pd.context().close();

  // ---- a guest, the smallest phone, a phone on its side, a laptop
  kind = 'guest';
  const g = await player();
  await played(g, 5);
  const pg = await open(g, 'guest', { width: 320, height: 568 });
  await pg.waitForFunction(() => /:5$/.test(localStorage.getItem('severgrow.ranked.online.v1') ?? ''), null, { timeout: 15_000 });
  await play(pg);
  await openRanked(pg);
  check('a guest is asked to sign in', await text(pg, 'ranked-line') === 'Ranked needs an account' && await text(pg, 'ranked-key') === 'Sign in');
  await pg.screenshot({ path: `${SHOTS}/${ENGINE}-guest-320.png` });
  await pg.setViewportSize({ width: 568, height: 320 });
  await pg.waitForTimeout(300);
  check('on its side it still fits', await pg.evaluate(() => { const r = document.getElementById('ranked-window')!.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  await pg.keyboard.press('Escape');
  check('Escape closes it and the key has the focus again', !(await pg.locator('#ranked-screen').count()) && await pg.evaluate(() => document.activeElement?.id === 'menu-ranked'));
  await pg.context().close();

  // ---- the live address
  const plain = await open(a, 'account', { width: 390, height: 844 }, '/');
  const before = asked.length;
  await play(plain);
  await plain.waitForTimeout(1500);
  check('off /test/ there is no Ranked and no request for it', !(await plain.locator('#menu-ranked').count()) && asked.length === before);
  await plain.context().close();
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('no crash', false, String((e as Error).stack ?? e).slice(0, 700));
} finally {
  await browser.close();
  await fixture.close();
  await api.close();
}
say(failed ? `ranked ${ENGINE}: ${failed} FAILED` : `ranked ${ENGINE}: all passed`);
process.exit(failed ? 1 : 0);
