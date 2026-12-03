// THE STORE PICTURES: the screenshots the App Store and Google Play ask for, and Google Play's
// 1024x500 "feature graphic", taken from THE APP's own build of the game (docs/NATIVE-APPS.md).
//
//   PW_CHROMIUM=/path/to/chromium node --import tsx web/e2e/store-shots.ts
//   OUT=/some/folder ...          # where the pictures go (default docs/screens/store/, git-ignored)
//   STORE_DIST=/some/folder ...   # where the app build goes (default: a temporary folder, removed)
//   STORE_ONLY=iphone ...         # one set only (iphone | android)
//   STORE_SEED=8080 STORE_TURN=15 # the match that is played and the turn the match picture shows
//   STORE_PLANET_DISC=0.7 ...     # how far The Planet is pulled back (globe radius / window width)
//   STORE_SKIP_MATCH=1 ...        # working on this script: leave the two slow pictures out (fails the run)
//
// WHAT IT WRITES
//   iphone-<n>-<name>.png    430x932 at 3x = 1290x2796  (App Store, 6.7" iPhone)
//   android-<n>-<name>.png   360x640 at 3x = 1080x1920  (Google Play refuses a long side over twice
//                                                        the short one, so the iPhone size cannot be reused)
//     1-menu     the main menu, signed in
//     2-match    a Practice match against the computer, mid-game, on the player's turn
//     3-planet   The Planet (the shared globe), pulled back until its curve shows
//     4-result   the Result sheet of that same match, played to its end and won
//     5-online   Play online, with "Your matches" open
//   play-feature-1024x500.png   the emblem and the word FUTASAKU on the game's dark ground
// No device frame, no status bar, no alpha channel (both stores refuse transparency).
//
// WHY THE APP BUILD. The website build says "Open Beta" on the menu; the app build says
// "Version <n>". A store picture must not say "beta", so this builds CHANNEL=futa05 NATIVE_APP=1
// exactly as scripts/native-build.mjs does, into its OWN folder (never web/dist or web/dist-native).
//
// NOTHING REAL IS CONTACTED. The build is pointed at an in-process server with memory storage,
// composed the way server/src/index.ts composes its own memory server, and at a local stand-in for
// the sign-in service that answers one question ("which sign-in methods are on?"). Every request
// the pages make is watched; one that leaves this machine is refused and fails the run.
//
// WHAT IS STAGED, so the report can say so plainly. The pictures show the real interface over LOCAL
// SAMPLE DATA: a signed-in player called "Hana" with a few tiles and Seeds, a planet grown by a
// handful of guests with the server's own generated names, and three open duels. The match is real
// play: the computer is the game's own Easy opponent on a fixed seed, and the player's moves are
// chosen by the game's own strongest bot and entered through the page's test hook, the way
// web/e2e/og-image.ts plays its opening. Nothing is drawn over a picture and no style is injected.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { viewFor } from '../../src/engine/index.js';
import type { Action, State } from '../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../src/bots/levels.js';
import { FEEDBACK } from '../../src/strings.js';
import { MemoryIdentityLinkStore } from '../../server/src/accounts/accounts.js';
import { memoryCountryStore } from '../../server/src/accounts/country.js';
import { accountsRouterNode } from '../../server/src/accounts/node.js';
import { memoryChatStore } from '../../server/src/chat/memory.js';
import { createChatRouter } from '../../server/src/chat/router.js';
import { createTerritoryChatRouter, memoryTerritoryChatStore } from '../../server/src/chat/territory.js';
import { DEFAULT_SERVER_CONFIG } from '../../server/src/config.js';
import { MemoryFeedbackStore, chainRouters } from '../../server/src/feedback/feedback.js';
import { feedbackRouterNode } from '../../server/src/feedback/node.js';
import { createHttpServer } from '../../server/src/http.js';
import { MemoryLiveStore } from '../../server/src/live/memory.js';
import { createLiveRuntime } from '../../server/src/live/runtime.js';
import { MemoryWorldEconomyStore } from '../../server/src/seeds/memory.js';
import { createWorldEconomyRouter } from '../../server/src/seeds/router.js';
import { WorldEconomyService } from '../../server/src/seeds/service.js';
import { MatchService } from '../../server/src/service.js';
import { MemoryStorage } from '../../server/src/storage/memory.js';
import { achievementsCount, createStreakRouter } from '../../server/src/streaks/router.js';
import { memoryBlitzResults, memoryStreakStore } from '../../server/src/streaks/store.js';
import { WORLD_CELL_IDS } from '../../server/src/world.js';
import { ESBUILD_SHIM } from './helpers/esbuild-keep-names.js';
import { openMenuEntry } from './helpers/menu-nav.js';
import { decodePng } from './helpers/png.js';
import { serveStaticDist } from './helpers/preview-port.js';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const OUT = resolve(process.env.OUT ?? join(REPO, 'docs/screens/store'));
const CHROME = process.env.PW_CHROMIUM ?? chromium.executablePath();
/** The channel prefix `web/src/channel.ts` adds for the futa05 build (the app is that build). */
const PREFIX = 'futa05:';
const SEED = Number(process.env.STORE_SEED ?? 8080);
const SHOT_TURN = Number(process.env.STORE_TURN ?? 15);
/** The computer's level in the match: 3 is the Practice menu's Easy tier. */
const BOT_LEVEL = 3;
/** The bot that chooses the PLAYER's moves (the top of the 1-9 ladder). */
const PLAYER_BOT = 9;
/** The staged player. Account names are at most 8 characters (server/src/display-name.ts). */
const PLAYER_NAME = 'Hana';
const SEEDS_LEFT = 340;
/** The Planet picture: the globe's radius as a share of its window's width (over .5 = wider than it). */
const PLANET_DISC = Number(process.env.STORE_PLANET_DISC ?? 0.7);

const DEVICES = [
  // 6.7" iPhone: the size App Store Connect asks for first.
  { tag: 'iphone', width: 430, height: 932, scale: 3 },
  // 9:16, inside Google Play's "long side at most twice the short side".
  { tag: 'android', width: 360, height: 640, scale: 3 },
] as const;
type Device = (typeof DEVICES)[number];
const only = process.env.STORE_ONLY;
/** For a quick look at the other pictures while working on this script: the two matches take minutes. */
const SKIP_MATCH = process.env.STORE_SKIP_MATCH === '1';
const devices = DEVICES.filter((d) => !only || d.tag === only);
if (devices.length === 0) throw new Error(`STORE_ONLY=${only}: use "iphone" or "android"`);

const FEATURE = { name: 'play-feature-1024x500.png', width: 1024, height: 500 };
const EMBLEM_HEIGHT = 190;
/** The game's first ground and the icon ground (scripts/build-native-icons.mjs), and the menu's cream. */
const GROUND = '#0e0f10';
const SOIL = '#18191a';
const INK = '#efe5cb';

let failed = 0;
const check = (name: string, ok: boolean, note = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};

// ---------------------------------------------------------------------------- the build folder

/**
 * Vite EMPTIES its output folder, so this never builds into a folder it does not recognise: the two
 * the owner's own builds use are refused outright, and any other folder must be empty, missing or a
 * previous build (it has an index.html).
 */
const ownDist = !process.env.STORE_DIST;
const DIST = ownDist ? mkdtempSync(join(tmpdir(), 'futasaku-store-')) : resolve(process.env.STORE_DIST!);
for (const taken of ['web/dist', 'web/dist-native']) {
  if (DIST === resolve(REPO, taken)) throw new Error(`STORE_DIST must not be ${taken}: that folder belongs to another build.`);
}
if (existsSync(DIST) && readdirSync(DIST).length > 0 && !existsSync(join(DIST, 'index.html'))) {
  throw new Error(`STORE_DIST=${DIST} holds files that are not a build of the game; refusing to empty it.`);
}
mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------------------- the local server

// The same parts, in the same order, as the memory server in server/src/index.ts (without the admin
// dashboard). The account router is given an EMPTY environment, so it has no sign-in provider to call.
const config = { ...DEFAULT_SERVER_CONFIG, corsOrigins: ['*'] };
const storage = new MemoryStorage();
const live = createLiveRuntime({ storage, live: new MemoryLiveStore(storage), server: config });
const feedback = new MemoryFeedbackStore();
const links = new MemoryIdentityLinkStore((p, k, n) => storage.revokeTokensOfPlayer(p, k, n));
const store = new MemoryWorldEconomyStore(live.storage);
const economy = new WorldEconomyService(store, live.storage, () => Date.now(), { resumeSecret: 'store-shots-local-only' });
const streaks = memoryStreakStore({ blitzResults: memoryBlitzResults(live.storage) });
const country = memoryCountryStore();
const achievementsOf = achievementsCount(live.storage, economy);
const service = new MatchService({ storage: live.storage, config, economy, streaks, country });
const apiServer = createHttpServer({
  service,
  config,
  live: chainRouters(
    live.router(service),
    createChatRouter({ service, storage: live.storage, store: memoryChatStore(storage, feedback) }),
    createTerritoryChatRouter({ service, storage: live.storage, store: memoryTerritoryChatStore(storage) }),
    createWorldEconomyRouter({ economy, authenticate: (t) => service.authenticate(t), worldReadsPerIpPerHour: config.rateLimits.worldPerIpPerHour }),
    createStreakRouter({ authenticate: (t) => service.authenticate(t), now: () => service.serverNow(), achievementsOf, store: streaks }),
    await feedbackRouterNode(storage, service, null, feedback),
    await accountsRouterNode(storage, service, null, {}, links, country),
  ),
  country,
  card: { achievementsOf, onlineBlitzBest: async (id) => (await streaks.onlineBlitz(id, service.serverNow())).best },
});
await new Promise<void>((done) => apiServer.listen(0, '127.0.0.1', done));
const apiBase = `http://127.0.0.1:${(apiServer.address() as AddressInfo).port}`;

// The stand-in for the sign-in service. The app has accounts (its menu shows LOG IN or the player's
// name), and a build only switches them on when it can ask which methods exist; this answers that
// one question and nothing else. The realtime socket is turned away at once, so the page falls back
// to its own polling instead of waiting on a connection that will never open.
const authServer = createServer((req, res) => {
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': req.headers['access-control-request-headers'] ?? 'apikey,authorization,content-type',
    'content-type': 'application/json',
  };
  if (req.method === 'OPTIONS') { res.writeHead(204, headers); res.end(); return; }
  if ((req.url ?? '').startsWith('/auth/v1/settings')) { res.writeHead(200, headers); res.end(JSON.stringify({ external: { email: true, google: true } })); return; }
  res.writeHead(404, headers);
  res.end('{}');
});
authServer.on('upgrade', (_request, socket) => {
  socket.end('HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
});
await new Promise<void>((done) => authServer.listen(0, '127.0.0.1', done));
const authBase = `http://127.0.0.1:${(authServer.address() as AddressInfo).port}`;
console.log(`local game server on ${apiBase}; local sign-in stand-in on ${authBase}`);

// ---------------------------------------------------------------------------- the app build

await new Promise<void>((done, fail) => {
  const child = spawn(process.execPath, ['./node_modules/vite/bin/vite.js', 'build', '--config', 'web/vite.config.ts', '--outDir', DIST], {
    cwd: REPO,
    env: {
      ...process.env,
      CHANNEL: 'futa05',
      NATIVE_APP: '1',
      VITE_ACCOUNTS: 'on',
      VITE_DUEL_API_URL: apiBase,
      VITE_SUPABASE_URL: authBase,
      VITE_SUPABASE_ANON_KEY: 'local-e2e-anon-key',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let err = '';
  child.stderr.on('data', (chunk) => (err += String(chunk)));
  child.on('exit', (code) => (code === 0 ? done() : fail(new Error(`the app build failed: ${err}`))));
});
{
  // The same facts scripts/native-build.mjs checks about its own output.
  const html = readFileSync(join(DIST, 'index.html'), 'utf8');
  const scripts = readdirSync(join(DIST, 'assets')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(DIST, 'assets', f), 'utf8'));
  check('the build is the app build: the shell code is in the bundle', scripts.some((s) => s.includes('appUrlOpen')));
  check('the build is the app build: no service worker ships', !existsSync(join(DIST, 'sw.js')) && !existsSync(join(DIST, 'futa04-sw.js')));
  check('the built menu line says "Version", not "Open Beta"', html.includes(FEEDBACK.appNote(FEEDBACK.betaVersion)) && !/open beta/i.test(html), FEEDBACK.appNote(FEEDBACK.betaVersion));
}
const { server: webServer, origin } = await serveStaticDist(DIST);

// ---------------------------------------------------------------------------- the sample data

/** A small seeded generator, so the planet is the same picture on every run. */
const rng = (() => {
  let a = 0x51ed270b;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();
const NEIGHBOURS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] as const;
const grown = new Set<string>();
/** One holding: it starts on `start` and grows a tile at a time onto free land beside itself. */
const holding = (start: string, size: number): string[] => {
  const cells: string[] = [];
  const add = (id: string) => { cells.push(id); grown.add(id); };
  if (WORLD_CELL_IDS.has(start) && !grown.has(start)) add(start);
  while (cells.length > 0 && cells.length < size) {
    const edge = new Set<string>();
    for (const id of cells) {
      const [q, r] = id.split(',').map(Number) as [number, number];
      for (const [dq, dr] of NEIGHBOURS) {
        const next = `${q + dq},${r + dr}`;
        if (WORLD_CELL_IDS.has(next) && !grown.has(next)) edge.add(next);
      }
    }
    if (edge.size === 0) break;
    add([...edge].sort()[Math.floor(rng() * edge.size)]!);
  }
  return cells;
};

type Guest = Awaited<ReturnType<MatchService['createGuest']>>;
/** Where each holding starts, how big it is and which of the twenty palette colours it wears. */
const HOLDINGS: readonly (readonly [start: string, size: number, colourId: number])[] = [
  ['-1,0', 12, 8], // the player's own
  ['4,-3', 14, 14], ['-5,3', 11, 1], ['2,3', 9, 5], ['-4,-3', 10, 17], ['6,-7', 8, 10], ['-7,7', 9, 3],
  ['7,0', 7, 0], ['-2,6', 6, 12], ['1,-6', 9, 18], ['-8,-1', 7, 6], ['4,-9', 5, 16], ['-6,9', 6, 11],
  ['0,3', 4, 19], ['-3,-6', 5, 4],
];

const stage = async (): Promise<{ me: Guest; tiles: number; init: Record<string, string> }> => {
  const now = Date.now();
  // The player: a guest made by the real service, upgraded to an account and named, as a sign-in does.
  const me = await service.createGuest();
  await service.upgradePlayer(await service.authenticate(me.token), PLAYER_NAME);
  await service.renameMe(await service.authenticate(me.token), PLAYER_NAME);
  const owners: Guest[] = [me];
  for (let i = 1; i < HOLDINGS.length; i++) owners.push(await service.createGuest());
  let tiles = 0;
  for (const [i, owner] of owners.entries()) {
    const [start, size, colourId] = HOLDINGS[i]!;
    const cells = holding(start, size);
    if (i === 0) tiles = cells.length;
    // Seeds are granted for exactly the tiles grown (and the player's change), then spent by `claim`.
    await store.adminAdjustSeeds({ playerId: owner.player.id, delta: cells.length * 100 + (i === 0 ? SEEDS_LEFT : 0), reason: 'store pictures', actorId: 'store-shots', requestId: `fund-${i}`, now });
    for (const [j, cell] of cells.entries()) {
      const result = await store.claim(owner.player.id, cell, `grow-${i}-${j}`, now - (cells.length - j) * 3_600_000);
      if (!result.ok) throw new Error(`could not grow ${cell}: ${result.code}`);
    }
    await store.setColourChoice(owner.player.id, colourId, now);
  }
  await store.acknowledgeInvitation(me.player.id);
  // Three open duels against guests, so "Your matches" has rows.
  const mine = await service.authenticate(me.token);
  for (let i = 0; i < 3; i++) {
    const rival = await service.authenticate((await service.createGuest()).token);
    const [creator, joiner] = i === 1 ? [rival, mine] : [mine, rival];
    const created = await service.createMatch(creator);
    await service.joinMatch(joiner, created.match.inviteCode);
  }
  return {
    me,
    tiles,
    init: {
      'severgrow.duel.identity.v1': JSON.stringify({ token: me.token, playerId: me.player.id, displayName: PLAYER_NAME, kind: 'account' }),
      'futasaku.account.v1': JSON.stringify({ provider: 'email', email: null, playerId: me.player.id }),
      // Only the computer's level is set; everything else is the game's own default.
      'severgrow.settings.v1': JSON.stringify({ level: BOT_LEVEL }),
    },
  };
};
const staged = await stage();

// ---------------------------------------------------------------------------- the pages

type Hook = {
  ready?: () => boolean;
  state: () => State | null;
  busy: () => boolean;
  playFor: (action: Action, who: 0 | 1) => unknown;
  planet: () => null | {
    ready: boolean; mode: string; flying: boolean; fallback: boolean; tiles: boolean; pendingFrame: boolean;
    frame: { x: number; y: number; width: number; height: number };
    disc: { x: number; y: number; r: number };
  };
};
const hook = 'window.__severgrow';

/** What the pages asked for that was not on this machine, and what they reported as broken. */
const outside: string[] = [];
const pageProblems: string[] = [];
const local = (url: string): boolean => /^(data:|blob:|about:)/.test(url) || /^(https?|wss?):\/\/127\.0\.0\.1[:/]/.test(url);

const openDevice = async (browser: Browser, device: Device): Promise<{ context: BrowserContext; page: Page }> => {
  const context = await browser.newContext({
    viewport: { width: device.width, height: device.height },
    deviceScaleFactor: device.scale,
    isMobile: true,
    hasTouch: true,
  });
  // Refuse anything that would leave this machine (nothing should; the check at the end says so).
  await context.route((url) => !local(url.href), (route) => { outside.push(route.request().url()); return route.abort(); });
  await context.addInitScript(ESBUILD_SHIM);
  await context.addInitScript(({ prefix, init }) => {
    // Once per tab: later navigations must keep what the game itself has saved since.
    if (sessionStorage.getItem('store-shots')) return;
    sessionStorage.setItem('store-shots', '1');
    localStorage.clear();
    for (const [key, value] of Object.entries(init)) localStorage.setItem(prefix + key, value);
  }, { prefix: PREFIX, init: staged.init });
  const page = await context.newPage();
  page.on('websocket', (socket) => { if (!local(socket.url())) outside.push(socket.url()); });
  page.on('pageerror', (error) => pageProblems.push(`[${device.tag}] ${error.message}`));
  page.on('console', (message) => {
    // The one expected complaint: the realtime socket, which the local stand-in turns away.
    if (message.type() === 'error' && !/WebSocket connection to 'ws:\/\/127\.0\.0\.1/.test(message.text())) pageProblems.push(`[${device.tag}] console: ${message.text().slice(0, 240)}`);
  });
  page.on('response', (response) => { if (response.status() >= 400) pageProblems.push(`[${device.tag}] HTTP ${response.status()} ${response.url().slice(0, 160)}`); });
  return { context, page };
};

/** The words a player can read on the page right now (hidden screens are not part of `innerText`). */
const shownWords = (page: Page): Promise<string> => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
const UNWANTED = /\bbeta\b|offline|could ?n[o']t|unable to|failed|\berror\b|reconnect|no connection|something went wrong|try again later/i;

/** Read the pixel size and colour type off a PNG's own header. */
const pngHeader = (file: string): { width: number; height: number; depth: number; colour: number } | null => {
  const head = readFileSync(file).subarray(0, 33);
  if (head.length < 33 || head.readUInt32BE(0) !== 0x89504e47 || head.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20), depth: head[24]!, colour: head[25]! };
};
const written: { file: string; width: number; height: number; shows: string }[] = [];
const verifyPng = (label: string, file: string, width: number, height: number, shows: string): void => {
  const header = existsSync(file) ? pngHeader(file) : null;
  check(`${label} is a PNG of exactly ${width}x${height}`, !!header && header.width === width && header.height === height, header ? `${header.width}x${header.height}` : 'missing');
  // Colour type 2 is plain RGB; 6 would carry an alpha channel, which both stores refuse.
  check(`${label} has no alpha channel`, !!header && header.depth === 8 && header.colour === 2, header ? `colour type ${header.colour}` : 'missing');
  if (header) written.push({ file, width: header.width, height: header.height, shows });
};

/** Wait for the fonts and every shown picture, let the screen settle, and read it for unwanted words. */
const settle = async (page: Page, device: Device, name: string, settleMs: number): Promise<void> => {
  await page.evaluate('document.fonts.ready');
  await page.waitForFunction(() => [...document.images].every((img) => img.complete || !img.getClientRects().length), undefined, { timeout: 15_000 }).catch(() => undefined);
  if (settleMs > 0) await page.waitForTimeout(settleMs);
  const words = await shownWords(page);
  const bad = UNWANTED.exec(words);
  check(`[${device.tag}] ${name} shows no "beta", error or offline wording`, !bad, bad ? `"${words.slice(Math.max(0, bad.index - 40), bad.index + 60)}"` : '');
};
const fileFor = (device: Device, name: string): string => join(OUT, `${device.tag}-${name}.png`);
/** Settle the screen and take the picture. */
const shoot = async (page: Page, device: Device, name: string, shows: string, settleMs = 900): Promise<void> => {
  await settle(page, device, name, settleMs);
  await page.screenshot({ path: fileFor(device, name) });
  verifyPng(`[${device.tag}] ${name}`, fileFor(device, name), device.width * device.scale, device.height * device.scale, shows);
};

/**
 * True when the display's window, in this picture, is lit in green AND in red: the score, and only
 * the score ("YOUR TURN" is all green, "DRAW!" all amber, a blink is dark).
 */
const ledShowsScore = (png: Buffer, box: { x: number; y: number; width: number; height: number }, scale: number): boolean => {
  const bitmap = decodePng(png);
  let green = 0;
  let red = 0;
  for (let y = Math.floor(box.y * scale); y < Math.min(bitmap.height, Math.ceil((box.y + box.height) * scale)); y++) {
    for (let x = Math.floor(box.x * scale); x < Math.min(bitmap.width, Math.ceil((box.x + box.width) * scale)); x++) {
      const [r, g, b] = bitmap.rgba(x, y);
      if (g > 140 && g - r > 40 && g - b > 40) green++;
      else if (r > 170 && r - g > 70 && r - b > 70) red++;
    }
  }
  return green >= 40 && red >= 40;
};

const boot = async (page: Page): Promise<void> => {
  await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(`${hook} && ${hook}.ready && ${hook}.ready() === true`, undefined, { timeout: 40_000 });
  await page.waitForSelector('#menu:not([hidden])', { timeout: 40_000 });
};

// ---- 1. the main menu ----
const menuShot = async (page: Page, device: Device): Promise<void> => {
  await boot(page);
  // The menu is finished when the planet behind it is drawn and the server's answers have arrived:
  // the player's name on the account key, their Seeds and their tiles on The Planet's key.
  const want = { name: PLAYER_NAME.toLowerCase(), seeds: String(SEEDS_LEFT), tiles: String(staged.tiles) };
  const seen = () => page.evaluate(() => {
    const planet = (window as unknown as { __severgrow: Hook }).__severgrow.planet();
    const text = (id: string) => (document.getElementById(id)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    return { planet: !!planet && planet.ready && !planet.flying && !planet.pendingFrame, name: text('menu-login').toLowerCase(), seeds: text('menu-world-seeds-value'), tiles: text('menu-world-tiles-value') };
  });
  let now = await seen();
  for (let i = 0; i < 160 && !(now.planet && now.name.includes(want.name) && now.seeds === want.seeds && now.tiles === want.tiles); i++) {
    await page.waitForTimeout(250);
    now = await seen();
  }
  check(`[${device.tag}] the menu shows the staged account: name, Seeds and tiles, over a drawn planet`,
    now.planet && now.name.includes(want.name) && now.seeds === want.seeds && now.tiles === want.tiles, JSON.stringify(now));
  const menu = await page.evaluate(() => ({
    line: (document.getElementById('menu-beta')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
    keys: [...document.querySelectorAll<HTMLElement>('#menu .menu-buttons .btn')].filter((b) => b.getClientRects().length > 0).map((b) => b.id),
    fallback: (window as unknown as { __severgrow: Hook }).__severgrow.planet()?.fallback ?? true,
  }));
  check(`[${device.tag}] the menu line reads "Version", never "beta"`, /^version \d/i.test(menu.line) && !/beta/i.test(menu.line), menu.line);
  check(`[${device.tag}] the menu shows PLAY, The Planet, the player's key and Settings`, ['menu-play', 'menu-world', 'menu-login', 'menu-settings'].every((id) => menu.keys.includes(id)), menu.keys.join(' | '));
  check(`[${device.tag}] the planet is drawn by WebGL, not its plain fallback`, menu.fallback === false);
  await shoot(page, device, '1-menu', `Main menu, signed in as ${PLAYER_NAME}: wordmark over the planet, "Version ${FEEDBACK.betaVersion}", PLAY, The Planet (Seeds and tiles), the player's key and Settings.`, 2500);
};

// ---- 3. The Planet ----
const planetShot = async (page: Page, device: Device): Promise<void> => {
  await page.click('#menu-world');
  await page.waitForSelector('#online-world-screen:not([hidden])', { timeout: 30_000 });
  // Opening flies in from space to the player's own land; wait for the flight to land.
  await page.waitForFunction(`(() => { const p = ${hook}.planet(); return !!p && p.ready && p.tiles && p.mode === 'world' && !p.flying; })()`, undefined, { timeout: 40_000 });
  await page.waitForTimeout(800);
  // Pull back (a wheel here; two fingers on a phone) until the globe's curve is in the window: the
  // disc a little wider than the window, so it reads as a planet and the tiles stay legible.
  type Planet = NonNullable<ReturnType<Hook['planet']>>;
  const snapshot = async (): Promise<Planet> => (await page.evaluate(`${hook}.planet()`)) as Planet;
  let after = await snapshot();
  const targetRadius = after.frame.width * PLANET_DISC;
  await page.mouse.move(after.frame.x + after.frame.width / 2, after.frame.y + after.frame.height / 2);
  // planet.ts: zoom *= exp(-pixels * .0018), and the disc's radius is proportional to the zoom. One
  // wheel step at a time, each measured: a step sent while a frame is still being drawn can be lost.
  for (let i = 0; i < 6 && Math.abs(after.disc.r - targetRadius) > targetRadius * 0.02; i++) {
    // The wheel's distance is given in device pixels and arrives divided by the screen's scale.
    await page.mouse.wheel(0, (Math.log(after.disc.r / targetRadius) / 0.0018) * device.scale);
    await page.waitForTimeout(900);
    await page.waitForFunction(`(() => { const p = ${hook}.planet(); return !!p && !p.flying && !p.pendingFrame; })()`, undefined, { timeout: 20_000 }).catch(() => undefined);
    after = await snapshot();
  }
  await page.waitForTimeout(1200);
  const header = await page.evaluate(() => (document.getElementById('online-world-screen') as HTMLElement).innerText.replace(/\s+/g, ' ').trim());
  check(`[${device.tag}] The Planet is open on the globe, pulled back to show its curve`, after.mode === 'world' && after.fallback === false && Math.abs(after.disc.r - targetRadius) < targetRadius * 0.08, `disc radius ${Math.round(after.disc.r)} of a ${Math.round(after.frame.width)} wide window`);
  check(`[${device.tag}] The Planet names the player and their Seeds`, header.includes(PLAYER_NAME) && header.includes(String(SEEDS_LEFT)), header.slice(0, 80));
  await shoot(page, device, '3-planet', `The Planet: the shared globe pulled back to show its curve, with ${HOLDINGS.length} staged holdings in the palette's colours (${PLAYER_NAME}'s is the light green one), her level and Seeds in the header.`, 600);
  await page.click('#online-world-back');
  await page.waitForSelector('#menu:not([hidden])', { timeout: 20_000 });
  await page.waitForTimeout(600);
};

// ---- 5. Play online ----
const onlineShot = async (page: Page, device: Device): Promise<void> => {
  await openMenuEntry(page, 'menu-online');
  await page.waitForSelector('#online-hub:not([hidden])', { timeout: 30_000 });
  if (await page.locator('#online-first-ok').isVisible().catch(() => false)) await page.click('#online-first-ok');
  if (await page.locator('#online-matches-panel').isHidden().catch(() => false)) await page.click('#online-matches-toggle');
  await page.waitForFunction(() => document.querySelectorAll('#online-matches li[data-match-id]').length === 3, undefined, { timeout: 30_000 });
  const hub = await page.evaluate(() => (document.getElementById('online-hub') as HTMLElement).innerText.replace(/\s+/g, ' ').trim());
  check(`[${device.tag}] Play online lists the three staged duels`, /create a duel/i.test(hub) && /find opponent/i.test(hub) && /join with a code/i.test(hub) && /your turn/i.test(hub), hub.slice(0, 120));
  await shoot(page, device, '5-online', 'Play online: Create a duel, Find opponent, Join with a code, and "Your matches (3)" open on three staged duels against guests (one is the player\'s turn).', 1500);
};

// ---- 2. the match, and 4. its result ----
const matchShots = async (page: Page, device: Device): Promise<void> => {
  // `?seed=` starts a Practice match on that seed at the saved level (web/src/main.ts).
  await page.goto(`${origin}/?seed=${SEED}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#game:not([hidden])', { timeout: 40_000 });
  await page.waitForFunction(`!!(${hook} && ${hook}.state() && !${hook}.busy() && document.getElementById('starter-lottery').hidden)`, undefined, { timeout: 40_000 });
  let moves = 0;
  let shot = false;
  let tries = 0;
  let last: State | null = null;
  for (let guard = 0; guard < 1200; guard++) {
    await page.waitForFunction(`!!(${hook} && !${hook}.busy() && (${hook}.state().actor === 0 || ${hook}.state().phase === 'GAME_OVER'))`, undefined, { timeout: 90_000 });
    const state = (await page.evaluate(`${hook}.state()`)) as State;
    last = state;
    if (state.phase === 'GAME_OVER') break;
    if (!shot && tries < 4 && state.phase === 'DRAW' && state.turnNumber >= SHOT_TURN) {
      tries++;
      const tiles = Object.values(state.board as Record<string, { owner?: number } | null>);
      const held = [0, 1].map((who) => tiles.filter((tile) => tile?.owner === who).length);
      const hand = await page.locator('#hand .card').count();
      if (tries === 1) {
        check(`[${device.tag}] the match is mid-game: both players hold tiles and there are cards in hand`, held[0]! >= 4 && held[1]! >= 4 && hand >= 5, `turn ${state.turnNumber}, tiles ${held.join(' v ')}, ${hand} cards, ${state.deck.length} left in the pile`);
        await settle(page, device, '2-match', 0);
      }
      // THE DISPLAY beside the hand never rests: on the player's turn it shows the score, scrolls
      // "YOUR TURN", shows the score again for about two seconds, then blinks "DRAW!". A still that
      // catches the scroll or the blink reads as a broken display, so the picture is taken in that
      // second score window, and then READ BACK: the score is the only thing the display draws in
      // green and red together. A picture that missed it is thrown away and the next turn is tried.
      const inTime = await page.waitForFunction(() => !!document.getElementById('smart-led-cells')?.classList.contains('scrolling'), undefined, { timeout: 15_000, polling: 50 })
        .then(() => page.waitForFunction(() => document.getElementById('smart-panel')?.dataset.ledMode === 'score'
          && /^\d+:\d+$/.test(document.getElementById('smart-led-text')?.textContent ?? '')
          && !document.getElementById('smart-led-cells')?.classList.contains('scrolling'), undefined, { timeout: 15_000, polling: 50 }))
        .then(() => true, () => false);
      if (inTime) {
        await page.waitForTimeout(350); // the display's own cross-fade between two messages
        const score = await page.evaluate(() => document.getElementById('smart-led-text')?.textContent ?? '');
        const box = await page.locator('#smart-led-window').boundingBox();
        const picture = await page.screenshot();
        if (box && ledShowsScore(picture, box, device.scale)) {
          shot = true;
          writeFileSync(fileFor(device, '2-match'), picture);
          check(`[${device.tag}] the display in the match picture shows the score`, true, `${score}, turn ${state.turnNumber}`);
          verifyPng(`[${device.tag}] 2-match`, fileFor(device, '2-match'), device.width * device.scale, device.height * device.scale,
            `A Practice match against the computer, turn ${state.turnNumber}, the player's turn: ${held[0]} tiles against ${held[1]}, the display showing the score ${score}, the draw and throw piles and ${hand} cards in hand.`);
        }
      }
    }
    const action = chooseLevelAction(viewFor(state, 0), PLAYER_BOT, botSeed(SEED, PLAYER_BOT, state.turnNumber, moves++));
    const played = await page.evaluate((a) => Boolean((window as unknown as { __severgrow: Hook }).__severgrow.playFor(a, 0)), action);
    if (!played) await page.waitForTimeout(400);
    await page.waitForTimeout(120);
  }
  check(`[${device.tag}] the match picture was taken`, shot, shot ? '' : tries === 0 ? `the match ended before turn ${SHOT_TURN}` : `the display never showed the score in ${tries} tries`);
  const result = last?.result ?? null;
  check(`[${device.tag}] the match was played to its end and the player won`, last?.phase === 'GAME_OVER' && result?.winner === 0, JSON.stringify(result));
  if (last?.phase !== 'GAME_OVER' || result?.winner !== 0) return;
  // The finish card, then its own Result sheet (the key a player taps for the match in numbers).
  await page.waitForSelector('#go-rematch', { state: 'visible', timeout: 40_000 });
  await page.waitForTimeout(3500);
  await page.click('#go-result');
  await page.waitForSelector('#go-result-pane', { state: 'visible', timeout: 20_000 });
  const sheet = await page.evaluate(() => (document.getElementById('go-result-pane') as HTMLElement).innerText.replace(/\s+/g, ' ').trim());
  check(`[${device.tag}] the Result sheet says the player won, with the score`, /you won/i.test(sheet) && sheet.includes(String(result.scores[0])) && sheet.includes(String(result.scores[1])), sheet.slice(0, 90));
  await shoot(page, device, '4-result', `The Result sheet of the same match, played to its end: "You won" ${result.scores[0]} to ${result.scores[1]}, the final board in miniature and the match's three numbers, with Share and Replay keys.`, 2200);
};

// ---------------------------------------------------------------------------- the feature graphic

/** The style of the menu's own FUTASAKU title, read from the running app so the graphic matches it. */
type Wordmark = { family: string; weight: string; spacingEm: number };
const readWordmark = (page: Page): Promise<Wordmark> => page.evaluate(() => {
  const style = getComputedStyle(document.querySelector('#menu .title')!);
  const size = parseFloat(style.fontSize) || 1;
  return { family: style.fontFamily, weight: style.fontWeight, spacingEm: (parseFloat(style.letterSpacing) || 0) / size };
});

const featureGraphic = async (browser: Browser, wordmark: Wordmark): Promise<void> => {
  const dataUri = (buffer: Buffer, mime: string) => `data:${mime};base64,${buffer.toString('base64')}`;
  // The emblem is one vector file with one fill; it is tinted with the menu's cream, as the icons are.
  // It is drawn inline (not as an <img>) so the page can crop it to its own outline below.
  const emblem = readFileSync(join(REPO, 'web/public/brand/hex-emblem.svg'), 'utf8').replace(/^<\?xml[^>]*\?>\s*/, '').replace(/#FCEED2/gi, INK);
  const fontFile = readdirSync(join(DIST, 'assets')).find((name) => /^besley-wght.*\.woff2$/.test(name));
  check('the build carries the wordmark font (Besley)', !!fontFile, fontFile ?? 'not found');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>FUTASAKU</title><style>
    ${fontFile ? `@font-face { font-family:'Besley'; src:url(${dataUri(readFileSync(join(DIST, 'assets', fontFile)), 'font/woff2')}) format('woff2'); font-weight:400 900; font-display:block; }` : ''}
    html, body { margin:0; width:${FEATURE.width}px; height:${FEATURE.height}px; overflow:hidden; background:${GROUND}; }
    /* The icon's soil rising softly out of the game's first ground, centred behind the lockup. */
    body { background:radial-gradient(ellipse 62% 78% at 50% 50%, ${SOIL} 0%, ${GROUND} 100%); display:flex; align-items:center; justify-content:center; gap:44px; }
    svg { display:block; flex:none; height:${EMBLEM_HEIGHT}px; }
    /* The last letter's own spacing is taken back, so the lockup is centred on what is drawn. */
    h1 { margin:0 ${-wordmark.spacingEm}em 0 0; font-family:${wordmark.family}; font-weight:${wordmark.weight}; font-size:76px; line-height:1; letter-spacing:${wordmark.spacingEm}em; color:${INK}; white-space:nowrap; }
  </style></head><body>${emblem}<h1>FUTASAKU</h1></body></html>`;
  const context = await browser.newContext({ viewport: { width: FEATURE.width, height: FEATURE.height }, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate('document.fonts.ready');
    // The file leaves air around the hex; cut the picture to the drawing, so the lockup is centred
    // on what is seen (scripts/build-native-icons.mjs crops the emblem to its outline the same way).
    await page.evaluate((height) => {
      const svg = document.querySelector('svg')!;
      const box = svg.getBBox();
      svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
      svg.style.width = `${(height * box.width) / box.height}px`;
    }, EMBLEM_HEIGHT);
    await page.waitForTimeout(300);
    // Play crops the edges on some surfaces: the lockup must sit well inside the picture.
    const box = await page.evaluate(() => {
      const rects = [document.querySelector('svg')!, document.querySelector('h1')!].map((el) => el.getBoundingClientRect());
      return { left: Math.min(...rects.map((r) => r.left)), right: Math.max(...rects.map((r) => r.right)), top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)) };
    });
    const margin = Math.min(box.left, FEATURE.width - box.right, box.top, FEATURE.height - box.bottom);
    check('the feature graphic keeps its emblem and word away from the edges', margin >= 60, `nearest edge ${Math.round(margin)}px`);
    check('the feature graphic\'s word is set in the wordmark font', await page.evaluate(() => document.fonts.check('76px Besley')));
    const file = join(OUT, FEATURE.name);
    await page.screenshot({ path: file });
    verifyPng('the feature graphic', file, FEATURE.width, FEATURE.height, `Google Play feature graphic: the cream hex emblem and the word FUTASAKU in the menu's own typeface, on the game's dark ground (${GROUND} / ${SOIL}).`);
  } finally {
    await context.close();
  }
};

// ---------------------------------------------------------------------------- run

// Software WebGL on every machine, so the planet is the same picture with or without a graphics card.
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const open: { device: Device; context: BrowserContext; page: Page }[] = [];
  let wordmark: Wordmark | null = null;
  // The menu, The Planet and Play online first, one device at a time: they all show the same account.
  for (const device of devices) {
    const { context, page } = await openDevice(browser, device);
    open.push({ device, context, page });
    const step = async (name: string, run: () => Promise<void>) => {
      try { await run(); } catch (error) { check(`[${device.tag}] ${name} could be staged`, false, String(error).split('\n')[0]!.slice(0, 200)); }
    };
    await step('the main menu', async () => { await menuShot(page, device); wordmark ??= await readWordmark(page); });
    await step('The Planet', () => planetShot(page, device));
    await step('Play online', () => onlineShot(page, device));
  }
  // Then the matches, side by side: each is a full game at the game's own pace (about two minutes).
  if (!SKIP_MATCH) await Promise.all(open.map(async ({ device, page }) => {
    try { await matchShots(page, device); } catch (error) { check(`[${device.tag}] the match could be staged`, false, String(error).split('\n')[0]!.slice(0, 200)); }
  }));
  for (const { context } of open) await context.close();
  await featureGraphic(browser, wordmark ?? { family: 'Besley, Georgia, serif', weight: '800', spacingEm: 0.04 });
} finally {
  await browser.close().catch(() => undefined);
  webServer.close();
  await new Promise<void>((done) => apiServer.close(() => done()));
  await new Promise<void>((done) => authServer.close(() => done()));
  if (ownDist) rmSync(DIST, { recursive: true, force: true });
}

check('the pages asked for nothing outside this machine', outside.length === 0, outside.slice(0, 3).join(' | '));
check('the pages reported no errors', pageProblems.length === 0, pageProblems.slice(0, 4).join(' | '));
const expected = devices.length * (SKIP_MATCH ? 3 : 5) + 1;
check(`all ${expected} pictures were written`, written.length === expected, `${written.length} written`);
if (SKIP_MATCH) check('the match and result pictures were taken', false, 'STORE_SKIP_MATCH=1 left them out');

console.log(`\nStore pictures in ${OUT}`);
for (const picture of written) console.log(`  ${picture.file.slice(OUT.length + 1)}  ${picture.width}x${picture.height}  ${picture.shows}`);
if (failed) {
  console.error(`\n${failed} store-picture check(s) failed`);
  process.exit(1);
}
console.log('\nAll store-picture checks passed. Look at every picture before it is uploaded.');
// Live-duel timers on the local server may still be pending; the work is done.
process.exit(0);
