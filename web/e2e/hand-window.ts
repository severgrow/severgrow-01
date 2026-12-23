// THE MATCH WINDOW ON A PHONE (owner, 2026-12-22: "Chat icon replaced with a planet button and the menu
// of chat planet as we have on desktop ... On mobile it takes over the whole cockpit area and cards ...
// making the board in game a bit smaller in smooth zoom out. When window is closed the board smoothly
// zooms back in ... Must work in blitz too - so the slightly smaller board still shows moves of opponent").
// Two real players against the whole server in memory (server/src/index.ts), the built page at /test/.
//   FUTA_DIST=<futa05 build made for http://127.0.0.1:65530> node --import tsx web/e2e/hand-window.ts
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';
import type { Page } from 'playwright-core';
import { DuelClient } from '../../server/src/client.js';
import { startServer } from '../../server/src/index.js';
import { openMenuEntry } from './helpers/menu-nav.js';
import { productFixture } from './helpers/product-fixture.js';

const ENGINE = process.env.PW_ENGINE === 'webkit' ? 'webkit' : 'chromium';
const SHOTS = process.env.SHOTS_DIR ?? 'docs/screens/hand-window';
mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, note = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); };

const say = console.log;
console.log = () => undefined; // the server's request lines
const api = await startServer({ port: 65530 });
const log = (s: string) => { say(s); };
console.log = (...a: unknown[]) => { const s = String(a[0]); if (/^(PASS|FAIL|\s|hand)/.test(s)) log(s); };
const fixture = await productFixture();
const browser = await (ENGINE === 'webkit' ? webkit.launch() : chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? chromium.executablePath(), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }));
const errors: string[] = [];
const client = new DuelClient({ baseUrl: 'http://127.0.0.1:65530/functions/v1/duel', fetch: (u, i) => fetch(u, i) });

type Guest = { token: string; player: { id: string; displayName: string | null } };
const seat = async (g: Guest, matchId: string, size: { width: number; height: number }, path = '/test/'): Promise<Page> => {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, ...(ENGINE === 'webkit' ? {} : { isMobile: true }) });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { if (!/access control checks/.test(String(e))) errors.push(String(e)); });
  await p.addInitScript(({ id, name, token, match }) => {
    (window as unknown as Record<string, unknown>).__name = (f: unknown) => f;
    for (const at of ['futa05:', 'futa05-test:']) {
      localStorage.setItem(`${at}severgrow.duel.identity.v1`, JSON.stringify({ token, playerId: id, displayName: name, kind: 'guest' }));
      localStorage.setItem(`${at}severgrow.duel.starterRevealed.v1.${match}`, '1');
      localStorage.setItem(`${at}severgrow.duel.firstCard.v1`, '1');
      localStorage.setItem(`${at}severgrow.install-prompt.v1`, JSON.stringify({ never: true }));
      localStorage.setItem(`${at}severgrow.settings.v1`, JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, speed: 'normal', autoSkip: false }));
    }
  }, { id: g.player.id, name: g.player.displayName, token: g.token, match: matchId });
  await p.goto(fixture.origin + path);
  await openMenuEntry(p, 'menu-online', { timeout: 40_000 });
  await p.waitForSelector('#online-hub:not([hidden])', { timeout: 25_000 });
  if (await p.locator('#online-first-ok').isVisible()) await p.click('#online-first-ok');
  if (await p.locator('#online-matches-panel').isHidden().catch(() => false)) await p.click('#online-matches-toggle');
  await p.locator(`#online-matches li[data-match-id="${matchId}"]`).click();
  await p.waitForSelector('#match-chat-toggle', { state: 'attached', timeout: 25_000 });
  await p.waitForFunction('!window.__severgrow.busy()', null, { timeout: 20_000 });
  await p.waitForFunction(() => { const a = document.getElementById('game')?.dataset.arrival; return !a || a === 'landed'; }, null, { timeout: 20_000 });
  await p.waitForTimeout(900);
  return p;
};
const newMatch = async (): Promise<{ id: string; a: Guest; b: Guest }> => {
  const a = await client.createGuest() as Guest, b = await client.createGuest() as Guest;
  const made = await client.createMatch(a.token);
  await client.joinMatch(b.token, made.match.inviteCode);
  return { id: made.match.matchId, a, b };
};
type Look = {
  state: string | null; win: { top: number; bottom: number; left: number; right: number; opacity: number } | null; board: { top: number; bottom: number; width: number };
  dock: { top: number; opacity: number; inert: boolean }; view: string; live: string; pane: string | null; head: number;
};
const look = (p: Page): Promise<Look> => p.evaluate(() => {
  const w = document.getElementById('desk-window')!, r = w.getBoundingClientRect(), s = document.getElementById('board')!;
  const o = s.querySelector('.planet-outline')!.getBoundingClientRect(), d = document.getElementById('dock')!;
  return {
    state: document.documentElement.dataset.handWindow ?? null,
    win: w.hidden || !r.height ? null : { top: r.top, bottom: r.bottom, left: r.left, right: r.right, opacity: +getComputedStyle(w).opacity },
    board: { top: o.top, bottom: o.bottom, width: o.width },
    dock: { top: d.getBoundingClientRect().top, opacity: +getComputedStyle(d).opacity, inert: d.hasAttribute('inert') },
    view: s.getAttribute('viewBox')!, live: w.querySelector('.hw-live')?.textContent ?? '',
    pane: document.documentElement.dataset.deskPane ?? null,
    head: Math.max(...['hud-rail', 'hud-brand'].map((id) => document.getElementById(id)?.getBoundingClientRect().bottom ?? 0)),
  };
});
/** Still: three painted frames in a row with nothing moving and nothing out of its place. Counting the
 *  page's own frames, not only time: a loaded machine can start a move later than any fixed wait. */
const settle = async (p: Page) => {
  await p.waitForTimeout(500);
  await p.evaluate(() => { delete (window as unknown as { __still?: unknown }).__still; });
  await p.waitForFunction(() => {
    const w = window as unknown as { __still?: { at: string; n: number } };
    const els = ['desk-window', 'board', 'dock'].map((id) => document.getElementById(id)!);
    const moving = els.some((e) => e.getAnimations().some((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity));
    const at = els.map((e) => { const r = e.getBoundingClientRect(); return `${r.top},${r.height},${getComputedStyle(e).opacity}`; }).join(' ');
    w.__still = !moving && w.__still?.at === at ? { at, n: w.__still.n + 1 } : { at, n: 0 };
    return w.__still.n >= 3;
  }, null, { timeout: 8000 }).catch(() => undefined);
  await p.waitForTimeout(80);
};
/** The window has been told to go (a tap can reach a loaded page late); then the table is still. */
const shut = async (p: Page) => {
  await p.waitForFunction(() => document.documentElement.dataset.handWindow === 'shut', null, { timeout: 8000 }).catch(() => undefined);
  await settle(p);
};
/** Press the Planet key; the window may wait for the Planet's flight to land first (it remembers the press). */
const press = async (p: Page) => {
  await tap(p, '#match-chat-toggle');
  await p.waitForFunction(() => document.documentElement.dataset.handWindow === 'open', null, { timeout: 15_000 }).catch(() => undefined);
  await settle(p);
};
const myTurn = (p: Page) => p.evaluate(() => !!(window as unknown as { __severgrow: { online(): { myTurn: boolean } | null } }).__severgrow.online()?.myTurn);
const tap = async (p: Page, sel: string) => { await p.locator(sel).first().tap(); };
const phase = (p: Page) => p.evaluate(() => (window as unknown as { __severgrow: { state(): { phase: string } | null } }).__severgrow.state()?.phase ?? '');
const until = async (f: () => Promise<boolean>, ms = 15_000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 80)); } return false; };
/** A whole turn with one Grow, through the page's own keys. */
const playTurn = async (p: Page) => {
  await until(async () => (await phase(p)) === 'DRAW');
  await p.waitForFunction('!window.__severgrow.busy()');
  await p.locator('#deck').click({ force: true });
  await until(async () => (await phase(p)) === 'ACT');
  await p.waitForFunction('!window.__severgrow.busy()');
  const grow = await p.evaluate(() => {
    const g = (window as unknown as { __severgrow: { legal(): { t: string; card: number; coord: { q: number; r: number } }[] } }).__severgrow.legal().find((a) => a.t === 'Sprout');
    return g ? { card: g.card, key: `${g.coord.q},${g.coord.r}` } : null;
  });
  if (grow) {
    await p.locator(`#hand [data-card="${grow.card}"]`).click({ force: true });
    await p.waitForTimeout(250);
    const at = await p.evaluate((key) => { const e = document.querySelector(`#board [data-key="${key}"]`); const r = e?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; }, grow.key);
    if (at) await p.touchscreen.tap(at.x, at.y);
    await p.waitForTimeout(900);
  }
  for (let i = 0; i < 5 && (await phase(p)) === 'ACT'; i++) {
    // Cards still in hand (a Bloom's choice, a tap the board did not take) are put down first.
    await p.evaluate(() => { const k = document.querySelector<HTMLButtonElement>('#smart-context'); if (k && k.dataset.action !== 'skip' && document.querySelector('#hand .sel, #hand [aria-pressed="true"]')) k.click(); });
    await p.waitForTimeout(200);
    await p.evaluate(() => { const b = document.querySelector<HTMLButtonElement>('#moves .end, #moves .futa04-skip, .futa04-skip, .end'); if (b && !b.disabled) b.click(); });
    await until(async () => (await phase(p)) !== 'ACT', 2500);
  }
  for (let i = 0; i < 5 && (await phase(p)) === 'DISCARD'; i++) {
    const card = await p.evaluate(() => (window as unknown as { __severgrow: { legal(): { t: string; card: number }[] } }).__severgrow.legal().find((a) => a.t === 'Discard')?.card ?? null);
    if (card === null) break;
    await p.locator(`#hand [data-card="${card}"]`).click({ force: true }).catch(() => undefined);
    await p.locator('#discard').click({ force: true });
    await until(async () => (await phase(p)) !== 'DISCARD', 2500);
  }
  return until(async () => !(await myTurn(p)), 8000);
};

try {
  const m = await newMatch();
  const [pa, pb] = await Promise.all([seat(m.a, m.id, { width: 390, height: 844 }), seat(m.b, m.id, { width: 390, height: 844 })]);
  const aFirst = await myTurn(pa);
  const [waiter, mover] = aFirst ? [pb, pa] : [pa, pb];

  // ---- the key
  const key = await waiter.evaluate(() => {
    const k = document.getElementById('match-chat-toggle')!;
    const on = (s: string) => getComputedStyle(k.querySelector(s)!).display !== 'none';
    return { planet: on('.mc-planet'), bubble: on('.mc-bubble'), label: k.getAttribute('aria-label'), size: k.getBoundingClientRect().width };
  });
  check('the chat key is the Planet key', key.planet && !key.bubble && /^Planet and chat/.test(key.label ?? '') && key.size >= 44, JSON.stringify(key));
  const rest = await look(waiter);
  check('nothing is up before it is pressed', rest.state === 'shut' && !rest.win && rest.dock.opacity === 1);
  await waiter.screenshot({ path: `${SHOTS}/${ENGINE}-1-key.png` });

  // ---- it opens
  await press(waiter);
  const up = await look(waiter);
  await waiter.screenshot({ path: `${SHOTS}/${ENGINE}-2-chat.png` });
  check('it takes the whole cockpit and the cards, and a little more', !!up.win && up.win.top < rest.dock.top && up.win.bottom >= 844 - 10 && up.win.left === 8 && up.win.right === 382, JSON.stringify(up.win));
  check('the cockpit under it has gone, and cannot be pressed', up.dock.opacity === 0 && up.dock.inert);
  check('the board steps back a little: whole, and clear of the header and the window', up.board.width < rest.board.width * 0.93 && up.board.width > rest.board.width * 0.7 && up.board.top >= up.head - 1 && up.board.bottom <= up.win!.top, `${(up.board.width / rest.board.width).toFixed(3)}, ${up.board.top.toFixed(0)}-${up.board.bottom.toFixed(0)} of ${up.head.toFixed(0)}-${up.win!.top}`);
  check('it opens on the chat, with no keyboard called up', up.pane === 'chat' && await waiter.evaluate(() => document.activeElement?.tagName !== 'INPUT'));
  check('its head says whose turn it is and the score', /Their turn/.test(up.live) && /\d+ – \d+/.test(up.live), up.live);
  const keys = await waiter.evaluate(() => [...document.querySelectorAll('#desk-window .dw-head button')].map((b) => ({ n: b.getAttribute('aria-label'), w: Math.round(b.getBoundingClientRect().width), r: b.getBoundingClientRect().right })));
  check('its keys are the desktop window\'s, and a way out, all a full touch wide', keys.map((k) => k.n).join('|') === 'Match chat|The Planet|Global chat|Back to the board' && keys.every((k) => k.w >= 44 && k.r <= 382), JSON.stringify(keys));
  const chips = await waiter.evaluate(() => [...document.querySelectorAll('.match-chat-phrases button')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent, h: r.height, l: r.left, r: r.right }; }));
  check('a few words are one tap away', chips.length >= 3 && chips.every((c) => c.h >= 44) && chips[0]!.l >= 8, JSON.stringify(chips));
  await waiter.waitForFunction(() => !(document.querySelector('.match-chat-phrases button') as HTMLButtonElement).disabled);
  await tap(waiter, '.match-chat-phrases button');
  check('and one tap says them', await until(async () => (await waiter.locator('.match-chat-line').count()) === 1));

  // ---- the opponent moves while it is up
  const before = await waiter.evaluate(() => JSON.stringify((window as unknown as { __severgrow: { state(): { board: unknown } } }).__severgrow.state().board));
  check('hand: the opponent plays a turn', await playTurn(mover), await phase(mover));
  if (failed) await mover.screenshot({ path: `${SHOTS}/${ENGINE}-mover.png` });
  const seen = await until(async () => (await waiter.evaluate(() => JSON.stringify((window as unknown as { __severgrow: { state(): { board: unknown } } }).__severgrow.state().board))) !== before && await myTurn(waiter), 20_000);
  check('the opponent\'s move lands on the smaller board', seen);
  await waiter.waitForFunction('!window.__severgrow.busy()');
  await settle(waiter);
  const turned = await look(waiter);
  await waiter.screenshot({ path: `${SHOTS}/${ENGINE}-3-your-turn.png` });
  check('the head says it is yours now; the window waits for you', turned.state === 'open' && /Your turn/.test(turned.live), turned.live);
  check('the map kept its frame: only the step is smaller', Math.abs(turned.board.width - up.board.width) < 1, `${turned.board.width} / ${up.board.width}`);

  // ---- the panes
  await tap(waiter, '#dw-key-planet');
  await waiter.waitForTimeout(2500);
  await waiter.screenshot({ path: `${SHOTS}/${ENGINE}-4-planet.png` });
  check('the Planet turns in the hand', await waiter.evaluate(() => { const c = document.querySelector('#dw-pane-planet canvas'); return !!c && c.getBoundingClientRect().height > 150; }));
  await tap(waiter, '#dw-key-world');
  await settle(waiter);
  await waiter.screenshot({ path: `${SHOTS}/${ENGINE}-5-world.png` });
  check('the global chat has its line', await waiter.locator('#dw-pane-world #world-chat-input').isVisible());

  // ---- a tap on the board brings it near, and is not a move
  const was = await waiter.evaluate(() => JSON.stringify((window as unknown as { __severgrow: { state(): unknown } }).__severgrow.state()));
  await waiter.touchscreen.tap(195, 260);
  await shut(waiter);
  const down = await look(waiter);
  await waiter.screenshot({ path: `${SHOTS}/${ENGINE}-6-back.png` });
  check('a tap on the board brings it back, exactly where it was', down.state === 'shut' && !down.win && down.dock.opacity === 1 && !down.dock.inert && Math.abs(down.board.width - rest.board.width) < 1 && Math.abs(down.board.top - rest.board.top) < 1, `${down.board.width.toFixed(1)}@${down.board.top.toFixed(1)} / ${rest.board.width.toFixed(1)}@${rest.board.top.toFixed(1)}`);
  check('and that tap was no move', was === await waiter.evaluate(() => JSON.stringify((window as unknown as { __severgrow: { state(): unknown } }).__severgrow.state())));
  check('nothing is left on the board', await waiter.evaluate(() => { const s = document.getElementById('board')!.style; return !s.scale && !s.willChange && !s.transformOrigin && !s.transition; }));
  check('it re-opens where you left it', (await press(waiter), (await look(waiter)).pane === 'world'));
  await tap(waiter, '.hw-close');
  await shut(waiter);
  check('its own key closes it', (await look(waiter)).state === 'shut');

  // ---- the keyboard: the board stays in sight above it
  await press(waiter);
  await waiter.evaluate(() => {
    Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => 480 });
    window.visualViewport!.dispatchEvent(new Event('resize'));
  });
  await settle(waiter);
  const typing = await look(waiter);
  await waiter.screenshot({ path: `${SHOTS}/${ENGINE}-7-typing.png` });
  check('over a keyboard the window sits on it and the whole board is still seen', typing.win!.bottom <= 480 && typing.board.bottom <= typing.win!.top && typing.board.top >= typing.head - 1 && typing.board.width > 150, JSON.stringify([typing.win, typing.board]));
  const s0 = await waiter.evaluate(() => { const i = document.querySelector('#dw-pane-world #world-chat-input')!.getBoundingClientRect(); return [i.bottom, i.height]; });
  check('and its message line is whole', s0[0]! <= typing.win!.bottom - 6 && s0[1]! >= 44, s0.join());
  await waiter.evaluate(() => { delete (window.visualViewport as unknown as Record<string, unknown>).height; window.visualViewport!.dispatchEvent(new Event('resize')); });
  await settle(waiter);
  await waiter.keyboard.press('Escape');
  await shut(waiter);
  const after = await look(waiter);
  check('the keyboard gone and the window shut, the table is as it was', after.state === 'shut' && Math.abs(after.board.width - rest.board.width) < 1 && Math.abs(after.dock.top - rest.dock.top) < 1);

  // ---- Blitz
  await playTurn(waiter);
  const pill = (p: Page) => p.evaluate(() => document.querySelector<HTMLElement>('[data-live="pill"]')?.dataset.state ?? '');
  await until(async () => (await pill(pa)) === 'ready', 20_000);
  await pa.locator('[data-live="pill"]').click();
  await pa.locator('[data-live="confirm-send"]').click();
  await pb.locator('[data-live="accept"]').click({ timeout: 20_000 });
  const live = await until(async () => await pa.evaluate(() => document.documentElement.classList.contains('blitz-match')) && await pb.evaluate(() => document.documentElement.classList.contains('blitz-match')));
  check('hand: a Blitz duel begins', live);
  await pa.waitForTimeout(2500);
  const [waits, moves] = (await myTurn(pa)) ? [pb, pa] : [pa, pb];
  await press(waits);
  const t0 = await waits.locator('.hw-time').textContent();
  await waits.waitForTimeout(1600);
  const t1 = await waits.locator('.hw-time').textContent();
  await waits.screenshot({ path: `${SHOTS}/${ENGINE}-8-blitz.png` });
  check('in Blitz the time runs in the head', /^\d:\d\d$/.test(t0 ?? '') && t0 !== t1, `${t0} then ${t1}`);
  await playTurn(moves);
  check('a Blitz move lands while it is up, and the turn comes to you', await until(async () => /Your turn/.test((await look(waits)).live), 20_000));
  await tap(waits, '.hw-close');
  await shut(waits);
  const near = (await look(waits)).dock.opacity;
  const played = await playTurn(waits);
  if (!played) await waits.screenshot({ path: `${SHOTS}/${ENGINE}-stuck.png` });
  check('and you can play at once', near === 1 && played, `cockpit ${near}, ${await phase(waits)}, ${await waits.evaluate(() => document.documentElement.dataset.step)}`);
  await pa.context().close(); await pb.context().close();

  // ---- the sizes, and who does not have it
  for (const [w, h] of [[320, 568], [375, 667], [430, 932]] as const) {
    const n = await newMatch();
    const p = await seat(n.a, n.id, { width: w, height: h });
    const r = await look(p);
    await press(p);
    const o = await look(p);
    await p.screenshot({ path: `${SHOTS}/${ENGINE}-${w}.png` });
    const fits = await p.evaluate(() => { const hd = document.querySelector('#desk-window .dw-head')!; return hd.scrollWidth <= hd.clientWidth && [...hd.children].filter((c) => c.getBoundingClientRect().width).every((c, i, all) => i === 0 || c.getBoundingClientRect().left >= all[i - 1]!.getBoundingClientRect().right - 0.5); });
    check(`${w}x${h}: board, window and head all fit`, !!o.win && o.board.bottom <= o.win.top && o.board.top >= o.head - 1 && o.win.top <= r.dock.top && o.win.bottom - o.win.top >= 280 && fits, JSON.stringify([o.win, o.board, o.head]));
    await p.context().close();
  }
  const wide = await newMatch();
  const plain = await seat(wide.a, wide.id, { width: 390, height: 844 }, '/');
  check('off /test/ the chat key is the chat key', await plain.evaluate(() => document.documentElement.dataset.handWindow === undefined && getComputedStyle(document.querySelector('#match-chat-toggle .mc-planet')!).display === 'none'));
  await plain.context().close();
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('no crash', false, String((e as Error).stack ?? e).slice(0, 600));
} finally {
  await browser.close();
  await fixture.close();
  await api.close();
}
console.log(failed ? `hand-window: ${failed} FAILED` : 'hand-window: all passed');
process.exit(failed ? 1 : 0);
