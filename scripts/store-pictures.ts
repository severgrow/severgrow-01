// The stores' pictures, taken from the game itself (docs/publish/STORE-LISTING.md, "Pictures"):
//   FUTA_DIST=<a futa05 build> PW_CHROMIUM=<chromium> node --import tsx scripts/store-pictures.ts <folder>
// Real screens of a real build at the exact sizes the stores ask for: no frames, no slogans, nothing painted on.
// The land on the Planet is invented here (made-up names, no server): no player's name is ever in a picture.
// Env: SIZES=iphone-6.9in,… and SHOTS=menu,… take some of them; ROUTE=/ takes the live address's switches.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { WORLD_VERSION, seenWorld } from '../server/src/world.js';
import { botSeed, chooseLevelAction } from '../src/bots/levels.js';
import { apply, newMatch, viewFor } from '../src/engine/index.js';
import type { State } from '../src/engine/index.js';
import { positionSave } from '../web/e2e/position.js';
import { resumeSavedGame } from '../web/e2e/helpers/menu-nav.js';
import { productFixture } from '../web/e2e/helpers/product-fixture.js';

const SIZES: Record<string, readonly [w: number, h: number, dpr: number]> = {
  'iphone-6.9in-1320x2868': [440, 956, 3],
  'iphone-6.5in-1284x2778': [428, 926, 3],
  'ipad-13in-2064x2752': [1032, 1376, 2],
  'android-phone-1080x1920': [405, 720, 1080 / 405],
};
const out = process.argv[2];
if (!out) throw new Error('say which folder the pictures go to');
mkdirSync(out, { recursive: true });
const only = (v: string | undefined) => (name: string) => !v || v.split(',').some((x) => name.startsWith(x));
const wantSize = only(process.env.SIZES), wantShot = only(process.env.SHOTS);
const ROUTE = process.env.ROUTE ?? '/test/', NS = ROUTE === '/' ? 'futa05:' : 'futa05-test:';

// ---- the positions: real games between two good bots, played to the moment worth showing ----
const tiles = (s: State, p: number) => Object.values(s.board).filter((t) => t && t.owner === p).length;
const seek = (good: (s: State) => boolean, from: number): State => {
  for (let g = from; g < from + 600; g++) {
    let s = newMatch(g);
    while (s.phase !== 'GAME_OVER') {
      if (good(s)) return s;
      s = apply(s, chooseLevelAction(viewFor(s, s.actor), s.actor === 0 ? 7 : 4, botSeed(s.seed, 8, s.turnNumber, s.history?.length ?? 0)));
    }
  }
  throw new Error('no such position');
};
const match = seek((s) => s.actor === 0 && s.phase === 'ACT' && tiles(s, 0) >= 8 && tiles(s, 1) >= 7 && tiles(s, 0) + tiles(s, 1) <= 17, 40);
// One move from a win, with land to show for it.
const last = seek((s) => s.actor === 0 && s.phase !== 'DRAW' && tiles(s, 0) >= 12 && apply(s, chooseLevelAction(viewFor(s, 0), 7, botSeed(s.seed, 8, s.turnNumber, s.history?.length ?? 0))).result?.winner === 0, 900);
const winning = chooseLevelAction(viewFor(last, 0), 7, botSeed(last.seed, 8, last.turnNumber, last.history?.length ?? 0));
const late = seek((s) => s.actor === 0 && s.phase === 'ACT' && tiles(s, 0) >= 11 && tiles(s, 1) >= 9, 300);

// ---- a Planet with land on it: seven countries, each in one skin ----
const ME = '11111111-1111-4111-8111-111111111111';
const lands: readonly [at: readonly [number, number], n: number, skin: string, name: string][] = [
  [[0, 0], 19, 'forest', 'You'], [[6, -4], 15, 'water', 'Tide'], [[-6, 1], 14, 'ash', 'Ember'], [[1, 5], 12, 'sakura', 'Hana'],
  [[-3, -5], 11, 'dune', 'Mirage'], [[5, 2], 10, 'toxic', 'Moss'], [[-7, 7], 9, 'cap', 'Cap'], [[2, -8], 8, 'void', 'Nox'],
];
const taken = new Set<string>();
const claims = lands.flatMap(([[q, r], n, skin, ownerName], who) => {
  const near: [number, number, number][] = [];
  for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) near.push([a, b, Math.max(Math.abs(a), Math.abs(b), Math.abs(a + b)) + ((a * 7 + b * 13 + who * 5) % 5 + 5) % 5 * 0.12]);
  return near.sort((x, y) => x[2] - y[2]).map(([a, b]) => `${q + a},${r + b}`).filter((id) => !taken.has(id)).slice(0, n).map((cellId, i) => {
    taken.add(cellId);
    return { cellId, ownerId: who ? `22222222-2222-4222-8222-${String(who).padStart(12, '0')}` : ME, ownerName, ownerLevel: 3 + who, ownerTag: '', colour: 'hsl(40 30% 60%)', claimedAt: i, skin };
  });
});
const world = { version: WORLD_VERSION, revision: 1, cost: 100, challengeStake: 0, cells: seenWorld([...taken]), claims, disputes: [] };

const fixture = await productFixture({ offlineApiPort: Number(process.env.PORT0 ?? 65470) });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const open = async ([width, height, deviceScaleFactor]: readonly [number, number, number], o: { save?: string; skin?: string; theirs?: string; still?: boolean; account?: boolean }): Promise<Page> => {
  const p = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor, hasTouch: true, isMobile: true })).newPage();
  p.setDefaultTimeout(60_000);
  p.on('pageerror', (e) => { console.error('page error:', e.message); process.exitCode = 1; });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await p.route(/\/(v1|auth\/v1)\//, (r) => {
    const path = new URL(r.request().url()).pathname;
    const json = /\/world$/.test(path) ? { ok: true, world }
      : path.endsWith('/auth/methods') ? { ok: true, email: true }
      : path.endsWith('/auth/v1/settings') ? { external: { google: true, email: true } }
      : null;
    return r.fulfill(json ? { json, headers: cors } : { status: 404, json: {}, headers: cors });
  });
  await p.addInitScript({ content: 'window.__name = (x) => x;' });
  await p.addInitScript((a: { ns: string; me: string; world: unknown; save: string | null; skin: string; theirs: string; still: boolean; account: boolean }) => {
    const set = (k: string, v: unknown) => localStorage.setItem(a.ns + k, typeof v === 'string' ? v : JSON.stringify(v));
    set('severgrow.unlocks.v1', 'all');
    set('severgrow.planet.seen.v1', '1');
    set('severgrow.install-prompt.v1', { never: true });
    set('severgrow.settings.v1', { soundOn: true, soundChosenAt: 4102444800000, music: false, reduceMotion: a.still });
    set('futasaku.world.last.v1', a.world);
    if (a.save) set('severgrow.save.v7', a.save);
    if (a.account) {
      set('severgrow.duel.identity.v1', { token: 't'.repeat(43), playerId: a.me, displayName: 'You', kind: 'account' });
      set('futasaku.account.v1', { provider: 'email', email: 'you@example.invalid', playerId: a.me });
      set('severgrow.board-skin.v1', { mine: a.skin, theirs: a.theirs, mineGame: a.skin, theirsGame: a.theirs });
    }
  }, { ns: NS, me: ME, world, save: o.save ?? null, skin: o.skin ?? 'forest', theirs: o.theirs ?? 'ash', still: o.still ?? false, account: o.account ?? false });
  await p.goto(fixture.origin + ROUTE);
  await p.waitForFunction('window.__severgrow?.ready()');
  await p.waitForTimeout(1200);
  return p;
};
const inMatch = async (size: readonly [number, number, number], state: State, skin?: string, theirs?: string) => {
  const p = await open(size, { save: positionSave({ state }), account: !!skin, ...(skin ? { skin } : {}), ...(theirs ? { theirs } : {}) });
  await resumeSavedGame(p);
  await p.waitForFunction('!window.__severgrow.busy()');
  await p.waitForTimeout(Number(process.env.REST_MS ?? 2600));
  return p;
};

const SHOTS: Record<string, (size: readonly [number, number, number]) => Promise<Page>> = {
  '1-menu': (size) => open(size, {}),
  '2-match': (size) => inMatch(size, match),
  '3-planet': async (size) => {
    const p = await open(size, { account: true });
    await p.tap('#menu-world');
    await p.waitForSelector('#online-world-grid');
    await p.waitForTimeout(6000);
    return p;
  },
  '4-late': (size) => inMatch(size, late, 'water', 'dune'),
  '5-win': async (size) => {
    const p = await inMatch(size, last, 'forest', 'ash');
    await p.evaluate((move) => (window as unknown as { __severgrow: { playFor(a: unknown, who: number): void } }).__severgrow.playFor(move, 0), winning);
    await p.waitForFunction("document.documentElement.classList.contains('win-scene-up')");
    await p.waitForTimeout(Number(process.env.WIN_MS ?? 3200));
    return p;
  },
};
// Google Play's banner (1024 × 500): the same Planet, close, on the right; the two marks on the left. No words.
if (wantSize('play-feature-graphic-1024x500')) {
  const p = await SHOTS['3-planet']!([1032, 1376, 2]);
  const planet = (await p.locator('#online-world-grid canvas').first().screenshot()).toString('base64');
  // The menu's own two marks, lifted off the menu with nothing behind them.
  const menu = await open([1032, 1376, 2], {});
  await menu.addStyleTag({ content: '*{visibility:hidden!important;}html,body{background:none!important}#logo,#logo *,.title{visibility:visible!important}' });
  await menu.waitForTimeout(600);
  const mark = async (at: string) => (await menu.locator(at).screenshot({ omitBackground: true })).toString('base64');
  const [kanji, word] = [await mark('#logo'), await mark('h1.title')];
  const b = await (await browser.newContext({ viewport: { width: 1024, height: 500 } })).newPage();
  await b.setContent(`<style>body{margin:0;width:1024px;height:500px;overflow:hidden;background:#0b0d0d;position:relative}
    #land{position:absolute;width:1080px;left:236px;top:-505px;-webkit-mask-image:radial-gradient(circle at 50% 50%,#000 38%,transparent 60%)}
    #dark{position:absolute;inset:0;background:linear-gradient(90deg,#0b0d0d 24%,rgb(11 13 13 / .82) 42%,transparent 66%)}
    .m{position:absolute;left:64px;width:400px}</style><img id="land" src="data:image/png;base64,${planet}"><div id="dark"></div>
    <img class="m" style="top:128px" src="data:image/png;base64,${kanji}"><img class="m" style="top:292px" src="data:image/png;base64,${word}">`);
  await b.waitForTimeout(500);
  const path = join(out, 'play-feature-graphic-1024x500.png');
  await b.screenshot({ path });
  console.log(path);
}
for (const [size, box] of Object.entries(SIZES)) {
  if (!wantSize(size)) continue;
  for (const [shot, take] of Object.entries(SHOTS)) {
    if (!wantShot(shot.slice(2))) continue;
    // On a tablet the result card is a phone's column by the owner's rule: too small a picture for a shop window.
    if (shot === '5-win' && size.startsWith('ipad')) continue;
    const p = await take(box);
    const path = join(out, `${size}-${shot}.png`);
    await p.screenshot({ path });
    console.log(path);
    await p.context().close();
  }
}
await browser.close();
await fixture.close();
