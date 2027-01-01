// "Continue with Google" in a real browser, end to end, against a local API and a FAKE Supabase Auth
// (never the real project, never real Google). The fake plays Google + Supabase: /authorize jumps
// straight back with a code, /token checks the PKCE verifier for real, /user says who a token is.
// The API checks tokens through the real supabaseAuthProvider over HTTP, exactly as in production.
//
//   PW_CHROMIUM=/opt/pw-browsers/chromium-1194/chrome-linux/chrome npx tsx web/e2e/accounts-google.ts
//   SHOTS=1 ... also writes docs/screens/accounts/*.png
import { playedBefore } from './helpers/played-before.js';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium, webkit } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
import { preview } from 'vite';
import { DEFAULT_SERVER_CONFIG } from '../../server/src/config.js';
import { createHttpServer } from '../../server/src/http.js';
import { MatchService } from '../../server/src/service.js';
import { MemoryWorldEconomyStore } from '../../server/src/seeds/memory.js';
import { chainRouters } from '../../server/src/feedback/feedback.js';
import { createWorldEconomyRouter } from '../../server/src/seeds/router.js';
import { WorldEconomyService } from '../../server/src/seeds/service.js';
import { MemoryStorage } from '../../server/src/storage/memory.js';
import { MemoryIdentityLinkStore, createAccountsRouter, supabaseAuthProvider } from '../../server/src/accounts/accounts.js';
import { memoryErase } from '../../server/src/accounts/erase-memory.js';
import { playerTag } from '../../src/player-tag.js';
import { CHROME } from './helpers/local-duel.js';
import { openMenuEntry, waitMenuEntry } from './helpers/menu-nav.js';
import { expandYourMatches } from './helpers/lobby-matches.js';
import { buildPage } from './helpers/build-page.js';

const PORT = 4243;
const SHOTS = process.env.SHOTS === '1';
const CALLBACK_ONLY = process.env.GOOGLE_CALLBACK_ONLY === '1';
let failed = 0;
const check = (name: string, ok: boolean, note = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};
const waitFor = async (cond: () => Promise<boolean> | boolean, timeout = 15_000): Promise<boolean> => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      if (await cond()) return true;
    } catch {
      /* navigating */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

// ---- the fake Supabase Auth (+ "Google") ----
const fake = {
  googleOn: true,
  /** Who "picks their Google account" on the next /authorize; 'cancel' sends back an error. */
  nextUser: 'alice' as string,
  codes: new Map<string, { challenge: string; user: string }>(),
  tokens: new Map<string, string>(),
  deleted: [] as string[],
  logouts: 0,
};
const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const authServer = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'apikey, authorization, content-type', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS' };
  const json = (status: number, body: unknown) => {
    res.writeHead(status, { ...cors, 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.method === 'OPTIONS') return void (res.writeHead(204, cors), res.end());
  if (url.pathname === '/auth/v1/settings') return json(200, { external: { google: fake.googleOn, email: true } });
  if (url.pathname === '/auth/v1/authorize') {
    const back = new URL(url.searchParams.get('redirect_to') ?? '');
    if (url.searchParams.get('provider') !== 'google' || url.searchParams.get('code_challenge_method') !== 's256') return json(400, {});
    if (fake.nextUser === 'cancel') {
      back.searchParams.set('error', 'access_denied');
      back.searchParams.set('error_description', 'The user cancelled');
    } else {
      const code = randomUUID();
      fake.codes.set(code, { challenge: url.searchParams.get('code_challenge') ?? '', user: fake.nextUser });
      back.searchParams.set('code', code);
    }
    res.writeHead(302, { location: back.toString() });
    return void res.end();
  }
  let body = '';
  req.on('data', (c) => (body += String(c)));
  req.on('end', () => {
    if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'pkce') {
      const { auth_code, code_verifier } = JSON.parse(body || '{}') as { auth_code?: string; code_verifier?: string };
      const entry = fake.codes.get(auth_code ?? '');
      fake.codes.delete(auth_code ?? '');
      if (!entry || b64url(createHash('sha256').update(code_verifier ?? '').digest()) !== entry.challenge) return json(400, { error: 'invalid_grant' });
      const access = `fake-access-${randomUUID()}`;
      fake.tokens.set(access, entry.user);
      return json(200, { access_token: access, refresh_token: 'r', user: { email: `${entry.user}@gmail.com` } });
    }
    if (url.pathname === '/auth/v1/user') {
      const who = fake.tokens.get((req.headers.authorization ?? '').replace(/^Bearer /, ''));
      return who ? json(200, { id: `uid-${who}`, email: `${who}@gmail.com`, app_metadata: { provider: 'google', providers: ['google'] } }) : json(401, {});
    }
    if (url.pathname === '/auth/v1/logout') {
      fake.logouts += 1;
      return void (res.writeHead(204, cors), res.end());
    }
    const del = /^\/auth\/v1\/admin\/users\/(.+)$/.exec(url.pathname);
    if (del && req.method === 'DELETE') {
      fake.deleted.push(decodeURIComponent(del[1]!));
      return json(200, {});
    }
    json(404, {});
  });
});
await new Promise<void>((r) => authServer.listen(0, '127.0.0.1', r));
const authBase = `http://127.0.0.1:${(authServer.address() as AddressInfo).port}`;

// ---- the API, with the real Supabase provider pointed at the fake ----
const storage = new MemoryStorage();
const config = { ...DEFAULT_SERVER_CONFIG, corsOrigin: '*' };
const service = new MatchService({ storage, config });
const links = new MemoryIdentityLinkStore((p, k, n) => storage.revokeTokensOfPlayer(p, k, n));
const accounts = createAccountsRouter({
  links,
  storage,
  auth: supabaseAuthProvider({ url: authBase, anonKey: 'local-anon', serviceRoleKey: 'sb_secret_local' }),
  emailEnabled: CALLBACK_ONLY,
  authenticate: (t) => service.authenticate(t),
  now: () => Date.now(),
  erase: memoryErase(storage, links, () => Date.now()),
});
// The Planet's map, so a guest can pick a tile (sign in to grow, below).
const economy = new WorldEconomyService(new MemoryWorldEconomyStore(storage), storage);
const apiServer = createHttpServer({ service, config, live: chainRouters(accounts, createWorldEconomyRouter({ economy, authenticate: (t) => service.authenticate(t) })) });
await new Promise<void>((resolve) => apiServer.listen(0, '127.0.0.1', resolve));
const apiBase = `http://127.0.0.1:${(apiServer.address() as AddressInfo).port}`;

await buildPage({ CHANNEL: 'futa05', VITE_DUEL_API_URL: apiBase, VITE_SUPABASE_URL: authBase, VITE_SUPABASE_ANON_KEY: 'local-anon', VITE_ACCOUNTS: 'on' });
const previewServer = await preview({ configFile: 'web/vite.config.ts', preview: { host: '127.0.0.1', port: PORT, strictPort: true }, logLevel: 'error' });
const origin = `http://127.0.0.1:${PORT}`;
const browser = process.env.GOOGLE_WEBKIT === '1' ? await webkit.launch() : await chromium.launch({ executablePath: process.env.CI ? chromium.executablePath() : CHROME,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); // the Planet needs WebGL on a machine with no GPU
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  mkdirSync('docs/screens/accounts', { recursive: true });
  await page.screenshot({ path: `docs/screens/accounts/${name}.png` });
};

type Identity = { token: string; playerId: string; displayName: string; kind: string };
const identity = async (page: Page): Promise<Identity | null> =>
  (await page.evaluate(`(() => { try { return JSON.parse(localStorage.getItem('severgrow.duel.identity.v1')); } catch { return null; } })()`)) as Identity | null;

const device = async (b: Browser, w = 390, h = 844) => {
  const context = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 700, isMobile: w < 700 });
  await playedBefore(context);
  const page = await context.newPage();
  await page.goto(`${origin}/`);
  await waitMenuEntry(page, 'menu-online', { timeout: 40_000 });
  return { context, page };
};
const dismissFirstCard = async (page: Page) => {
  const ok = page.locator('#online-first-ok');
  if (await ok.isVisible().catch(() => false)) await ok.click();
};
const hubOpen = (page: Page) => waitFor(() => page.locator('#online-hub').isVisible(), 20_000);
const createDuel = async (page: Page): Promise<string> => {
  await page.click('#online-create');
  await page.waitForSelector('#online-waiting:not([hidden])', { timeout: 25_000 });
  const code = ((await page.locator('#online-invite-code').textContent()) ?? '').trim();
  await page.click('#online-waiting-back');
  await hubOpen(page);
  return code;
};
const listText = async (page: Page) => {
  await expandYourMatches(page);
  return ((await page.locator('#online-matches').innerText().catch(() => '')) ?? '').trim();
};

try {
  {
    // The timing part runs in a browser WITHOUT the software-globe switch, as it did until 2026-12-22: on GitHub
    // sign-in started at 0.4-0.7 s before the switch came in and at 2-6 s since.
    const plain = process.env.GOOGLE_WEBKIT === '1' ? browser : await chromium.launch({ executablePath: process.env.CI ? chromium.executablePath() : CHROME });
    const d = await device(plain, 1100, 800);
    fake.nextUser = 'callback-timing';
    const callbackDocuments: string[] = [];
    const started: string[] = [];
    let result: Record<string, unknown> | null = null;
    let openToken!: () => void;
    const tokenGate = new Promise<void>(resolve => { openToken = resolve; });
    d.page.on('request', request => {
      const url = new URL(request.url());
      if (request.isNavigationRequest() && url.origin === origin) callbackDocuments.push(url.pathname);
      if (callbackDocuments.length && (url.pathname === '/v1/health' || url.pathname === '/auth/v1/token')) started.push(url.pathname);
      if (url.pathname === '/v1/auth/google/metrics') result = request.postDataJSON() as Record<string, unknown>;
    });
    await d.page.route('**/auth/v1/token?**', async route => { await tokenGate; await route.continue(); });
    await openMenuEntry(d.page, 'menu-online');
    // Wait for the welcome itself: measured the instant the menu key was tapped, it had not opened yet
    // on one CI run (both keys absent, no colours read), which failed the check below by a race.
    await d.page.locator('[data-acct="welcome-guest"]').waitFor({ state: 'visible', timeout: 15_000 });
    // THE FIRST WELCOME'S ONE EMPHASIS (owner, 2026-11-20): Play as guest is the primary key.
    const welcomeKeys = await d.page.evaluate(`(() => {
      const guest = document.querySelector('[data-acct="welcome-guest"]');
      const google = document.querySelector('[data-acct="welcome-google"]');
      const style = guest ? getComputedStyle(guest) : null;
      return {
        guestPrimary: !!guest?.classList.contains('primary'),
        guestFill: style?.backgroundColor ?? '',
        guestInk: style?.color ?? '',
        googlePrimary: !!google?.classList.contains('primary'),
      };
    })()`) as { guestPrimary: boolean; guestFill: string; guestInk: string; googlePrimary: boolean };
    check('welcome: Play as guest is the primary key', welcomeKeys.guestPrimary && !welcomeKeys.googlePrimary && welcomeKeys.guestFill !== 'rgba(0, 0, 0, 0)',
      JSON.stringify(welcomeKeys));
    await d.page.locator('[data-acct="welcome-google"]').click();
    try {
      check('callback: signing in replaces SIGN IN while token exchange is pending', await waitFor(async () =>
        /signing in/i.test((await d.page.locator('#menu-login').textContent({ timeout: 1000 })) ?? ''), 15_000)); // (the trip there and back is in this time; the token is held until the label has been seen)
      // The ORDER is what is checked; how soon it starts is in the printed timings (`startedMs`).
      const parallel = await waitFor(() => started.includes('/v1/health') && started.includes('/auth/v1/token'), 15_000);
      check('callback: wake starts before token exchange', parallel && started.indexOf('/v1/health') < started.indexOf('/auth/v1/token'), started.join(' → '));
    } finally { openToken(); }
    check('callback: the account key updates in the same document', await waitFor(async () => (await identity(d.page))?.kind === 'account' &&
      !/log in|sign in|signing in/i.test((await d.page.locator('#menu-login').textContent()) ?? ''), 6000));
    check('callback: no second game boot', callbackDocuments.length === 1, `${callbackDocuments.length} documents`);
    // A new account may ask for its nickname (a required sheet, so the scrim blocks the game until
    // it is answered). Complete it the way a player would, then verify the new identity reaches the
    // surfaces that read the same storage: Profile and the Planet's always-on line.
    const nickname = d.page.locator('#acct-nickname input');
    d.page.on('dialog', () => undefined);
    if (await waitFor(() => nickname.isVisible(), 2500)) {
      await nickname.fill('ShellCheck');
      await d.page.locator('[data-acct="nickname-save"]').click();
      await waitFor(async () => !(await d.page.locator('#acct-nickname').isVisible()), 5000);
    }
    const signed = (await identity(d.page))!;
    await waitFor(async () => !(await d.page.locator('.acct-scrim:visible').count()), 5000);
    // Signing in from PLAY ONLINE continues to the online hub. On a slow runner the hub can open just
    // after a one-shot look, which then skipped Back and waited 30 s on a menu key the hub had hidden
    // (CI, 4 of 25 runs since 2026-12-03). Let the screen settle first: go Back whenever the hub shows,
    // and go on only once the menu key has stayed visible, with no hub, for a whole second.
    const hub = d.page.locator('#online-hub'), menuKey = d.page.locator('#menu-login');
    let menuSince = 0;
    await waitFor(async () => {
      if (await hub.isVisible().catch(() => false)) {
        menuSince = 0;
        await d.page.click('#online-back', { timeout: 2000 }).catch(() => undefined);
        return false;
      }
      if (!(await menuKey.isVisible().catch(() => false))) { menuSince = 0; return false; }
      menuSince ||= Date.now();
      return Date.now() - menuSince >= 1000;
    }, 15_000);
    await d.page.click('#menu-login');
    const profileOpen = await waitFor(() => d.page.locator('#sheet-profile:not([hidden])').isVisible(), 5000);
    const profileName = profileOpen ? ((await d.page.locator('#profile-name').textContent()) ?? '').trim() : '';
    check('callback: Profile opens as the new identity', profileOpen && profileName === signed.displayName, `${profileName} / ${signed.displayName}`);
    await d.page.keyboard.press('Escape');
    await waitFor(async () => !(await d.page.locator('#sheet-profile').isVisible()), 5000);
    await openMenuEntry(d.page, 'menu-world');
    const planet = await waitFor(async () => {
      const line = ((await d.page.locator('#online-world-wallet').textContent().catch(() => '')) ?? '').trim();
      return line.includes(signed.displayName ?? '');
    }, 12_000);
    check('callback: the Planet line names the new identity', planet, ((await d.page.locator('#online-world-wallet').textContent().catch(() => '')) ?? '').trim());
    await d.page.click('#online-world-back').catch(() => undefined);
    const elapsed = await d.page.evaluate(() => performance.getEntriesByName('futasaku:google:success')[0]?.startTime ?? null);
    check('callback: the browser records completion timing', elapsed !== null, elapsed === null ? '' : `${Math.round(elapsed)} ms`);
    check('callback: publishes stage timings without account fields', await waitFor(() => result?.stage === 'success' &&
      Object.keys(result).sort().join(',') === 'handoverMs,stage,startedMs,tokenMs,totalMs', 2000), JSON.stringify(result));
    await d.context.close();
    if (plain !== browser) await plain.close();
  }

  // ---- H. THE HOME SCREEN APP SIGNS IN LIKE ANY BROWSER (owner, 2026-11-21) ----
  // CHANGED FROM: 'Home Screen app: guidance explains signing in with Safari' and 'Home Screen app:
  // Google retry is hidden inside the isolated app'. Those pinned a REFUSAL added on 2026-11-20 on
  // an assumption that iOS could not finish Google in a standalone app. The owner showed that live
  // — which has no such check — signs in fine from the Home Screen, so those checks asserted our own
  // regression. This now proves what he asked for: the tap STARTS Google inside the Home Screen app,
  // the callback lands back in the app, and the app ends up signed in with nothing left over.
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await playedBefore(context);
    const page = await context.newPage();
    fake.nextUser = 'homescreen-alice';
    const navigations: string[] = [];
    // Every step of the trip, printed only when it fails: which page was asked for, answered, dropped, left.
    const trace: string[] = [], from = Date.now();
    const note = (what: string, address = '') => trace.push(`${Date.now() - from} ${what} ${address.replace(/[?].*/, (q) => q.slice(0, 12))}`.trim());
    page.on('response', (response) => { if (response.request().isNavigationRequest()) note(`answered ${response.status()}`, response.url()); });
    page.on('requestfailed', (request) => { if (request.isNavigationRequest()) note(`dropped (${request.failure()?.errorText ?? ''})`, request.url()); });
    page.on('framenavigated', (frame) => note('arrived', frame.url()));
    page.on('pageerror', (error) => note(`error ${String(error).slice(0, 120)}`));
    page.on('request', (request) => {
      if (!request.isNavigationRequest()) return;
      note('asked', request.url());
      const url = new URL(request.url());
      if (url.pathname === '/auth/v1/authorize' || url.searchParams.has('code')) navigations.push(url.pathname);
    });
    await page.goto(`${origin}/`);
    await openMenuEntry(page, 'menu-online');
    await page.locator('[data-acct="welcome-google"]').click();
    const startedInside = await waitFor(() => navigations.includes('/auth/v1/authorize'), 10_000);
    check('Home Screen app: Continue with Google STARTS the flow (no Safari refusal)', startedInside, navigations.join(' → ') || 'no navigation');
    check('Home Screen app: the Safari guidance is never shown', !(await page.locator('#acct-google-return').isVisible()));
    const signed = await waitFor(async () => (await identity(page))?.kind === 'account', 25_000);
    // The SAME identity shape any browser sign-in writes: token, player id, name, kind.
    const me = signed ? await identity(page) : null;
    check('Home Screen app: signed in, in the app itself', signed && me !== null && me.token.length > 0 &&
      me.playerId.length > 0 && typeof me.displayName === 'string', me ? `${me.playerId} · ${me.kind}` : `no identity; ${trace.join(' | ')} | now ${String(await page.evaluate('location.pathname + " " + document.readyState + " leaving=" + document.documentElement.hasAttribute("data-leaving") + " return=" + document.documentElement.dataset.googleReturn').catch(String))}`);
    check('Home Screen app: the callback did not leave ?code= in the address', !((await page.evaluate('location.search')) as string).includes('code'));
    check('Home Screen app: the menu key names the player, not SIGN IN', await waitFor(async () => {
      const key = page.locator('#menu-login');
      return !(await key.isVisible().catch(() => false)) || !/log in|sign in|signing in/i.test((await key.innerText().catch(() => '')) ?? '');
    }, 10_000));
    // The nickname step is the same one every first sign-in asks; answer it like a player would.
    if (await waitFor(() => page.locator('#acct-nickname input').isVisible(), 5000)) {
      await page.locator('#acct-nickname input').fill('HomeScreen');
      await page.locator('[data-acct="nickname-save"]').click();
      check('Home Screen app: the nickname step saves like any sign-in', await waitFor(async () =>
        !(await page.locator('#acct-nickname').isVisible()), 5000));
    }
    const known = me ? await service.authenticate(me.token).catch(() => null) : null;
    check('Home Screen app: the server knows this account', known?.kind === 'account', known?.kind ?? 'no identity');
    await context.close();
    if (CALLBACK_ONLY) {
      // Email is the other way into a Home Screen app, and it must keep opening in place.
      const emailContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await emailContext.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
      await playedBefore(emailContext);
      const emailPage = await emailContext.newPage();
      await emailPage.goto(`${origin}/`);
      await openMenuEntry(emailPage, 'menu-online');
      await waitFor(() => emailPage.locator('#acct-welcome').isVisible(), 5000);
      await emailPage.locator('#acct-welcome [data-acct="online-email"]').click();
      check('Home Screen app: email still opens inside the app', await waitFor(() => emailPage.locator('#acct-email').isVisible(), 3000));
      await emailContext.close();
    }
  }
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await playedBefore(context);
    const page = await context.newPage();
    fake.nextUser = 'retry-callback';
    // Serve the failed return as a fresh browser document. The recovery UI is the milestone;
    // unrelated assets can still be loading after WebKit has already rendered the retry.
    await page.goto(`${origin}/?code=missing-verifier`, { waitUntil: 'commit' });
    const retry = page.locator('[data-acct="google-return-retry"]');
    const visible = await waitFor(() => retry.isVisible(), 5000);
    check('callback without pending sign-in: visible recovery', visible);
    if (visible) {
      // Failed twice on GitHub's iPhone engine (22 and 27 Dec), never here: the note says where the page was by then.
      const went: string[] = [], t = Date.now(), at = () => ((Date.now() - t) / 1000).toFixed(1);
      page.on('request', (r) => { if (r.isNavigationRequest()) went.push(`${at()} s asks ${new URL(r.url()).pathname}`); });
      page.on('framenavigated', (fr) => { if (fr === page.mainFrame()) went.push(`${at()} s at ${new URL(fr.url()).pathname}`); });
      await retry.click();
      const tapped = at(), signed = await waitFor(async () => (await identity(page))?.kind === 'account', 14_000);
      // 27 Dec: Google's answer came back within 0.4 s and the page never used it. Not seen in 40 tries here, so a
      // failure also says what that page was doing: loaded or not, its return stage's words, its sign-in records.
      const stuck = signed ? '' : await page.evaluate(`JSON.stringify({ code: location.search.slice(0, 6), state: document.readyState, booted: !!window.__severgrow, parts: performance.getEntriesByType('resource').length, kept: Object.keys(localStorage), says: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 160) })`).catch((e) => `no answer from the page: ${String(e).slice(0, 80)}`);
      check('callback retry starts a new sign-in', signed, `tap done after ${tapped} s; ${went.join(', ') || 'no page asked for'}${stuck ? `; ${stuck}` : ''}`); // the iPhone engine can drop the page: the game opens Google again after 5 s
    }
    await context.close();
  }

  // ---- 5b. FIRST TRY ALWAYS WORKS (owner, 2026-11-11: "sometimes when logging through Google it's
  // not logged in straight away and I need to log in second time"). Two ways the first try was lost:
  //   (a) our server's hand-over fails once (a cold start): the page retries it by itself;
  //   (b) the page reloads in the middle of the hand-over (an app update swapping in its new files):
  //       the reloaded page resumes the sign-in instead of forgetting it.
  //   (c) the browser drops the page it was opening: still here, the game opens Google once more.
  {
    const d = await device(browser);
    await openMenuEntry(d.page, 'menu-online');
    await waitFor(() => d.page.locator('#acct-welcome').isVisible());
    fake.nextUser = 'dropped-trip';
    let trips = 0;
    await d.page.route('**/auth/v1/authorize**', (route) => { trips += 1; return trips === 1 ? route.abort('aborted') : route.continue(); });
    await d.page.click('[data-acct="welcome-google"]');
    const signed = await waitFor(async () => { try { return (await identity(d.page))?.kind === 'account'; } catch { return false; } }, 20_000);
    check('first try (the trip to Google is dropped): signed in without a second tap', signed, `${trips} trips`);
    await d.context.close();
  }
  //   (d) Google is slow to answer, and the browser reports the loads it cancelled on the way out as failed: the
  //       stale-build rescue must not reload the page over the trip.
  {
    const d = await device(browser);
    await openMenuEntry(d.page, 'menu-online');
    await waitFor(() => d.page.locator('#acct-welcome').isVisible());
    fake.nextUser = 'slow-google';
    let trips = 0, reloads = 0;
    d.page.on('request', (r) => { if (r.isNavigationRequest() && r.url().includes('_fresh=')) reloads += 1; });
    await d.page.route('**/auth/v1/authorize**', async (route) => { trips += 1; await new Promise((r) => setTimeout(r, 2500)); await route.continue().catch(() => undefined); });
    await d.page.evaluate(() => {
      const key = document.querySelector<HTMLElement>('[data-acct="welcome-google"]')!;
      key.click();
      setTimeout(() => window.dispatchEvent(new Event('vite:preloadError', { cancelable: true })), 300);
    });
    const signed = await waitFor(async () => { try { return (await identity(d.page))?.kind === 'account'; } catch { return false; } }, 20_000);
    check('first try (Google is slow and a cancelled load is reported): signed in without a second tap', signed && reloads === 0, `${trips} trips, ${reloads} reloads`);
    await d.context.close();
  }
  // SIGN IN TO GROW comes back to the Planet, not to the menu (the new player's walk, 2026-12-22).
  {
    const d = await device(browser);
    fake.nextUser = 'from-the-planet';
    await waitFor(async () => (await identity(d.page)) !== null);
    await d.page.click('#menu-world');
    const grow = d.page.locator('.world-key[data-action="signin"]');
    // The globe flies in first; a tap on open land then offers the sign-in.
    const asked = await waitFor(async () => {
      if (await grow.isVisible()) return true;
      const box = await d.page.locator('#online-world-screen').boundingBox();
      if (box) await d.page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.55);
      await d.page.waitForTimeout(700);
      return grow.isVisible();
    }, 25_000);
    check('Planet: a guest who picks a tile is asked to sign in', asked);
    if (asked) await grow.click();
    // With email sign-in on, the same key opens the window that offers both; Google is one tap further.
    const windowGoogle = d.page.locator('#acct-email [data-acct="email-google"]');
    if (CALLBACK_ONLY && await waitFor(() => windowGoogle.isVisible(), 5000)) await windowGoogle.click();
    const signed = await waitFor(async () => { try { return (await identity(d.page))?.kind === 'account'; } catch { return false; } }, 20_000);
    // A new account chooses its name first; the way back follows it.
    if (await waitFor(() => d.page.locator('#acct-nickname input').isVisible(), 8000)) {
      await d.page.locator('#acct-nickname input').fill('PlanetName');
      await d.page.locator('[data-acct="nickname-save"]').click();
    }
    check('Planet: after Google the player is back on the Planet', signed && await waitFor(() => d.page.locator('#online-world-screen').isVisible(), 12_000));
    check('Planet: the tile picked before the sign-in is chosen again', await waitFor(async () =>
      await d.page.locator('#online-world-selection').isVisible() && !(await grow.isVisible()), 10_000),
      await d.page.locator('#online-world-selection').innerText().catch(() => ''));
    await d.context.close();
  }
  for (const how of ['server fails once', 'reload mid-hand-over'] as const) {
    const d = await device(browser);
    await openMenuEntry(d.page, 'menu-online');
    await waitFor(() => d.page.locator('#acct-welcome').isVisible());
    await d.page.click('[data-acct="welcome-guest"]');
    await hubOpen(d.page);
    await dismissFirstCard(d.page);
    await waitFor(async () => (await identity(d.page)) !== null);
    fake.nextUser = how === 'server fails once' ? 'bob' : 'carol';
    let calls = 0;
    await d.page.route('**/v1/auth/google', async (route) => {
      calls += 1;
      if (calls === 1) {
        if (how === 'server fails once') {
          await new Promise(resolve => setTimeout(resolve, 700));
          return route.fulfill({ status: 503, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":false}' });
        }
        const reloaded = d.page.waitForNavigation({ waitUntil: 'commit', timeout: 8000 });
        await d.page.evaluate('setTimeout(() => location.reload(), 0)');
        await reloaded;
        await route.abort().catch(() => undefined);
        return;
      }
      return route.continue();
    });
    await d.page.click('[data-acct="hub-google"]');
    const signed = await waitFor(async () => (await identity(d.page))?.kind === 'account', 25_000);
    // On a failure say what the player saw: a run in CI (2026-12-21) made no hand-over at all
    // (the engine had dropped Google's page: accounts/leaving.ts).
    const seen = signed ? '' : ` ${await d.page.evaluate(`JSON.stringify({ onLine: navigator.onLine, hub: document.getElementById('acct-hub')?.textContent, url: location.href })`)}`;
    check(`first try (${how}): signed in without a second tap`, signed, `${calls} hand-over call(s)${seen}`);
    check(`first try (${how}): the menu key no longer says SIGN IN`, await waitFor(async () => {
      const key = d.page.locator('#menu-login');
      return !(await key.isVisible().catch(() => false)) || !/log in|sign in/i.test((await key.innerText().catch(() => '')) ?? '');
    }, 10_000));
    const elapsed = await d.page.evaluate(() => performance.getEntriesByName('futasaku:google:success')[0]?.startTime ?? null);
    check(`first try (${how}): completion recorded`, elapsed !== null, elapsed === null ? '' : `${Math.round(elapsed)} ms`);
    await d.context.close();
  }

  // ---- 5c. A PATIENT HAND-OVER (owner, 2026-11-20, on /test/): after signing out, "Continue with
  // Google" showed the "Google sign-in did not finish" sheet. The game-API hand-over had a 3 s
  // deadline and ONE retry, so a slow answer (a cold isolate) or a short burst of 503s failed a
  // sign-in whose server was merely busy. These cases assert what the PLAYER gets, not the request:
  //   * a hand-over that takes 3.5 s (past the old 3 s deadline) must still sign the player in;
  //   * two 503s then success must sign in (the old code retried exactly once, so it did not);
  //   * one 503 then success — the case the old single retry covered — must keep signing in;
  //   * a server that never answers must SAY SO, not use the vague "did not finish" line.
  {
    type HandOver = (call: number) => 'pass' | 'slow' | '503' | 'abort';
    const cases: { name: string; user: string; plan: HandOver; signsIn: boolean }[] = [
      { name: 'a hand-over that takes 3.5 s', user: 'handover-slow', plan: () => 'slow', signsIn: true },
      { name: 'two 503s then success', user: 'handover-503s', plan: (n) => (n <= 2 ? '503' : 'pass'), signsIn: true },
      { name: 'one 503 then success', user: 'handover-503', plan: (n) => (n === 1 ? '503' : 'pass'), signsIn: true },
      { name: 'no answer at all', user: 'handover-silent', plan: () => 'abort', signsIn: false },
    ];
    for (const one of cases) {
      const d = await device(browser);
      await openMenuEntry(d.page, 'menu-online');
      await waitFor(() => d.page.locator('#acct-welcome').isVisible());
      await d.page.click('[data-acct="welcome-guest"]');
      await hubOpen(d.page);
      await dismissFirstCard(d.page);
      await waitFor(async () => (await identity(d.page)) !== null);
      fake.nextUser = one.user;
      let calls = 0;
      let stage = '';
      d.page.on('request', (request) => {
        if (new URL(request.url()).pathname !== '/v1/auth/google/metrics') return;
        stage = String((request.postDataJSON() as { stage?: unknown } | null)?.stage ?? '');
      });
      await d.page.route('**/v1/auth/google', async (route) => {
        calls += 1;
        const how = one.plan(calls);
        if (how === 'abort') return route.abort().catch(() => undefined);
        // CORS headers, as in production: a cross-origin 503 without them is a status 0, not a 503.
        if (how === '503') return route.fulfill({ status: 503, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":false}' }).catch(() => undefined);
        // A slow server is slow on EVERY attempt: a cold isolate does not warm up between them.
        if (how === 'slow') await new Promise((resolve) => setTimeout(resolve, 3500));
        return route.continue().catch(() => undefined);
      });
      // 27 Dec, once on GitHub's iPhone engine: "expired" with no hand-over call. The note names every page asked for and reached.
      const went: string[] = [], t = Date.now(), at = () => ((Date.now() - t) / 1000).toFixed(1);
      const seen = (u: string) => { const url = new URL(u); return url.pathname + (url.searchParams.has('code') ? '?code' : ''); };
      d.page.on('request', (r) => { if (r.isNavigationRequest() || /\/token$/.test(new URL(r.url()).pathname)) went.push(`${at()} asks ${seen(r.url())}`); });
      d.page.on('framenavigated', (fr) => { if (fr === d.page.mainFrame()) went.push(`${at()} at ${seen(fr.url())}`); });
      await d.page.click('[data-acct="hub-google"]');
      const sheet = d.page.locator('#acct-google-return');
      const settled = await waitFor(async () => (await identity(d.page))?.kind === 'account' || await sheet.isVisible(), 40_000);
      const text = (await sheet.isVisible().catch(() => false))
        ? ((await sheet.innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim() : '';
      const signed = ((await identity(d.page))?.kind === 'account' ? await identity(d.page) : null);
      const note = `stage ${stage || '(none)'}, ${calls} hand-over call(s)${text ? `, sheet: "${text}"` : ''}; ${went.join(', ')}`;
      check(`patient hand-over (${one.name}): ${one.signsIn ? 'the player is signed in' : 'the sheet says the server did not answer'}`,
        settled && (one.signsIn ? signed !== null : /did not answer/i.test(text)), note);
      if (one.signsIn) {
        // SIGNED IN, not merely "no sheet": the server accepts the token and the menu key is live.
        const me = signed ? await service.authenticate(signed.token).catch(() => null) : null;
        check(`patient hand-over (${one.name}): the server knows this account`, me?.kind === 'account', me?.kind ?? 'no identity');
        check(`patient hand-over (${one.name}): the menu key no longer says SIGN IN`, await waitFor(async () => {
          const key = d.page.locator('#menu-login');
          return !(await key.isVisible().catch(() => false)) || !/log in|sign in/i.test((await key.innerText().catch(() => '')) ?? '');
        }, 10_000));
      } else {
        check(`patient hand-over (${one.name}): it is not the vague "did not finish" line`, settled && !/did not finish/i.test(text), note);
      }
      await d.context.close();
    }
  }

  // ---- 5d. A FIRST TRIP THAT IS LOST, AND ITS NOTE WITH IT (GitHub's iPhone engine, 31 Dec, twice in one day): Google was
  // opened again after 5 s, as it should be, but the note "a sign-in is under way" had been used up, so the player came
  // back from Google to "expired". The second trip carries its own note now (accounts/mount.ts).
  {
    const d = await device(browser);
    fake.nextUser = 'lost-trip';
    let trips = 0, lost = false;
    d.page.on('console', (m) => { if (m.text() === 'the first note is lost') lost = true; });
    await d.page.route('**/auth/v1/authorize**', (route) => (++trips === 1 ? route.fulfill({ status: 204 }) : route.continue())); // the first: the page stays where it was
    await openMenuEntry(d.page, 'menu-online');
    // a second after the first note is written, it is gone
    await d.page.evaluate(`(() => { const KEY = 'futasaku.auth.pending.v1', set = Storage.prototype.setItem; let armed = true;
      Storage.prototype.setItem = function (k, v) { set.call(this, k, v); if (!armed || !String(k).includes(KEY)) return; armed = false;
        setTimeout(() => { localStorage.removeItem(KEY); if (localStorage.getItem(KEY) === null) console.log('the first note is lost'); }, 1000); }; })()`);
    await d.page.locator('[data-acct="welcome-google"]').click();
    const signed = await waitFor(async () => (await identity(d.page))?.kind === 'account', 30_000);
    const sheet = d.page.locator('#acct-google-return');
    check('a lost first trip: the second one signs in', signed && trips === 2 && lost, `${trips} trips, note ${lost ? 'lost' : 'not lost'}${await sheet.isVisible().catch(() => false) ? `, sheet: ${(await sheet.innerText()).replace(/\s+/g, ' ')}` : ''}`);
    await d.context.close();
  }

  if (!CALLBACK_ONLY) {

  // ---- 1. a new player: the welcome, then guest play ----
  const d1 = await device(browser);
  await waitFor(() => d1.page.evaluate("document.body.classList.contains('acct-on')") as Promise<boolean>);
  await openMenuEntry(d1.page, 'menu-online');
  check('first Play online shows the welcome (Google or guest)', await waitFor(() => d1.page.locator('#acct-welcome').isVisible()));
  check('the hub is NOT opened behind it (nothing forced)', !(await d1.page.locator('#online-hub').isVisible()));
  // The touch target is the button's LAYOUT size (offsetHeight). The sheet is still finishing its
  // entrance scale when this runs, so a transformed box measured 43.99px for a 44px button (2026-11-22).
  // Hidden buttons (Email or Google when that sign-in is not configured) are not targets at all.
  const welcomeBox = (await d1.page.evaluate(`(() => { const r = document.getElementById('acct-welcome').getBoundingClientRect(); return { fits: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, box: [Math.round(r.left), Math.round(r.right), Math.round(r.bottom), innerWidth, innerHeight], small: [...document.querySelectorAll('#acct-welcome button')].filter(b => !b.hidden && b.getClientRects().length > 0 && b.offsetHeight < 44).map(b => (b.id || b.className) + ':' + b.offsetHeight) }; })()`)) as { fits: boolean; box: number[]; small: string[] };
  check('the welcome fits a phone, every button at least 44px', welcomeBox.fits && welcomeBox.small.length === 0, `box ${welcomeBox.box.join(',')} · under 44px: ${welcomeBox.small.join(' ') || 'none'}`);
  await shot(d1.page, 'welcome-390x844');
  await d1.page.click('[data-acct="welcome-guest"]');
  check('"Play as guest" opens the online hub', await hubOpen(d1.page));
  await dismissFirstCard(d1.page);
  check('the hub offers Google to a guest', await waitFor(() => d1.page.locator('#acct-hub').isVisible()));
  const invite = await createDuel(d1.page);
  const guest1 = (await identity(d1.page))!;
  check('the guest has an identity and a match', guest1?.kind === 'guest' && invite.length > 0);
  // A friend joins, so the list shows an opponent with a name tag.
  const friend = await service.createGuest();
  await service.joinMatch(await service.authenticate(friend.token), invite);
  await d1.page.click('#online-back');
  await openMenuEntry(d1.page, 'menu-online');
  check('the welcome is shown only once', await hubOpen(d1.page) && !(await d1.page.locator('#acct-welcome').isVisible()));
  // YOUR MATCHES IS A GRID (owner, 2026-11-11): the name cell holds the opponent's NAME only, so it
  // never wraps or cuts; the #TAG lives on their profile. This used to require "Name #TAG" here.
  const friendShown = friend.player.displayName ?? "(no name)";
  const shownList = await waitFor(async () => (await listText(d1.page)).includes(friendShown));
  check('the match list shows the opponent by name', shownList, shownList ? friendShown : `${friendShown} not in: ${(await listText(d1.page)).replace(/\s+/g, ' ').slice(0, 200)}`);
  await shot(d1.page, 'hub-guest-390x844');

  // ---- 2. the guest signs in: same player, same matches ----
  fake.nextUser = 'alice';
  await d1.page.click('[data-acct="hub-google"]');
  check('after Google, the game says signed in', await waitFor(async () => (await d1.page.locator('.acct-toast').innerText().catch(() => '')).includes('Signed in'), 25_000));
  check('the new account chooses a name before opening Play online', !(await d1.page.locator('#online-hub').isVisible()));
  const nickSave = d1.page.locator('[data-acct="nickname-save"]');
  check('the first sign-in asks for a nickname, once', await waitFor(() => nickSave.isVisible(), 10_000));
  check('a new account cannot skip naming itself', !(await d1.page.locator('[data-acct="nickname-skip"]').isVisible()));
  const nickInput = d1.page.locator('#acct-nickname input.acct-input');
  check('the name box starts empty (the guest name is not offered)', (await nickInput.inputValue()) === '');
  await nickInput.fill('Alice');
  await nickSave.click();
  check('saving closes the nickname step', await waitFor(async () => !(await nickSave.isVisible()), 10_000));
  check('it returns to Play online after saving', await hubOpen(d1.page));
  const acct1 = (await identity(d1.page))!;
  check('the account carries the chosen name', acct1.displayName === 'Alice', acct1.displayName);
  check('SAME player id after signing in (upgraded in place)', acct1.playerId === guest1.playerId && acct1.kind === 'account');
  check('the match is still there', await waitFor(async () => (await listText(d1.page)).includes(friendShown)));
  check('the guest line is gone for a signed-in player', !(await d1.page.locator('#acct-hub').isVisible()));
  check('the address bar has no ?code= left in it', !((await d1.page.evaluate('location.search')) as string).includes('code'));
  check('the Supabase session was closed after the hand-over', fake.logouts >= 1);
  await shot(d1.page, 'signed-in-hub-390x844');
  await d1.page.click('#online-back');
  await d1.page.click('#menu-settings');
  const myName = `${acct1.displayName} #${playerTag(acct1.playerId)}`;
  check('Settings shows "You are Name #TAG" and the Google email', await waitFor(async () => {
    const t = await d1.page.locator('#acct-settings').innerText();
    return t.includes(myName) && t.includes('alice@gmail.com');
  }), myName);
  await d1.page.locator('#acct-settings').scrollIntoViewIfNeeded();
  await shot(d1.page, 'settings-signed-in-390x844');

  // ---- 3. another phone: the same Google brings back the exact player and matches ----
  const d2 = await device(browser, 360, 640);
  await openMenuEntry(d2.page, 'menu-online');
  await waitFor(() => d2.page.locator('#acct-welcome').isVisible());
  await shot(d2.page, 'welcome-360x640');
  fake.nextUser = 'alice';
  await d2.page.click('[data-acct="welcome-google"]');
  check('phone 2: welcome back', await waitFor(async () => (await d2.page.locator('.acct-toast').innerText().catch(() => '')).includes('Welcome back'), 25_000));
  check('phone 2: lands in Play online', await hubOpen(d2.page));
  await dismissFirstCard(d2.page);
  const acct2 = (await identity(d2.page))!;
  check('phone 2: the SAME player as phone 1', acct2.playerId === guest1.playerId);
  check('phone 2: the same match is in the list', await waitFor(async () => (await listText(d2.page)).includes(friendShown)));

  // ---- 4. a phone that already played as someone else switches; nothing is merged ----
  const d3 = await device(browser);
  await openMenuEntry(d3.page, 'menu-online');
  await waitFor(() => d3.page.locator('#acct-welcome').isVisible());
  await d3.page.click('[data-acct="welcome-guest"]');
  await hubOpen(d3.page);
  await dismissFirstCard(d3.page);
  await createDuel(d3.page);
  const guest3 = (await identity(d3.page))!;
  fake.nextUser = 'alice';
  await d3.page.click('[data-acct="hub-google"]');
  check('phone 3: says the guest games were not moved', await waitFor(async () => (await d3.page.locator('.acct-toast').innerText().catch(() => '')).includes('were not moved'), 25_000));
  const acct3 = (await identity(d3.page))!;
  check('phone 3: now alice, and the other guest still exists untouched', acct3.playerId === guest1.playerId && (await service.authenticate(guest3.token)).kind === 'guest');

  // ---- 5. a cancelled Google sign-in changes nothing ----
  const d4 = await device(browser);
  await openMenuEntry(d4.page, 'menu-online');
  await waitFor(() => d4.page.locator('#acct-welcome').isVisible());
  await d4.page.click('[data-acct="welcome-guest"]');
  await hubOpen(d4.page);
  await dismissFirstCard(d4.page);
  await waitFor(async () => (await identity(d4.page)) !== null);
  const guest4 = (await identity(d4.page))!;
  fake.nextUser = 'cancel';
  await d4.page.click('[data-acct="hub-google"]');
  // Since 2026-11-20 the message is on the Google sign-in sheet (accounts/mount.ts showRecovery),
  // with its own Try again, not in a toast that disappears.
  check('cancelled: an honest "did not finish" message', await waitFor(async () => (await d4.page.locator('#acct-google-return').innerText().catch(() => '')).includes('did not finish'), 25_000));
  check('cancelled: still the same guest, no error left in the address', (await identity(d4.page))?.playerId === guest4.playerId && !((await d4.page.evaluate('location.search')) as string).includes('error'));
  await shot(d4.page, 'cancelled-390x844');

  // ---- 6. sign out on phone 3, then delete the account from phone 1 ----
  await d3.page.click('#online-back');
  await d3.page.click('#menu-settings');
  await d3.page.click('[data-acct="sign-out"]');
  await d3.page.click('[data-acct="confirm-yes"]');
  await waitMenuEntry(d3.page, 'menu-online', { timeout: 40_000 });
  check('signed out: this phone forgot the account', (await identity(d3.page)) === null);
  await openMenuEntry(d3.page, 'menu-online');
  check('signed out: the welcome offers Google again', await waitFor(() => d3.page.locator('#acct-welcome').isVisible()));

  // Since the official launch (owner 2026-12-14) Delete my account ERASES the player: every device is
  // signed out, this one too, and the phone starts again as a new guest. Before, this phone kept
  // playing as the same guest; these checks pinned that and were rewritten with the owner's change.
  const rejected = async (token: string) => service.authenticate(token).then(() => false, () => true);
  await d1.page.click('[data-acct="delete"]');
  check('delete asks first, and says what happens', await waitFor(async () => (await d1.page.locator('#acct-confirm').innerText()).includes('signed out')));
  await shot(d1.page, 'delete-confirm-390x844');
  await d1.page.click('[data-acct="confirm-yes"]');
  check('deleted: a clear message after the restart', await waitFor(async () => (await d1.page.locator('.acct-toast').innerText().catch(() => '')).includes('starts again as a new guest'), 25_000));
  check('deleted: the Supabase user (the email) is deleted too', fake.deleted.includes('uid-alice'));
  check('deleted: this phone forgot the player', (await identity(d1.page))?.playerId !== guest1.playerId);
  check('deleted: no token of the player works, this phone\'s included', (await rejected(acct1.token)) && (await rejected(acct2.token)));
  check('deleted: the player is now "Deleted" in its opponents\' history', (await storage.playerById(guest1.playerId))?.displayName === 'Deleted');
  await d1.page.click('#menu-settings');
  check('deleted: Settings offers Google again', await waitFor(() => d1.page.locator('[data-acct="settings-google"]').isVisible()));

  // A guest deletes their data too (Delete my data): the cancelled-sign-in phone is still a guest.
  await d4.page.goto(`${origin}/`);
  await waitMenuEntry(d4.page, 'menu-online', { timeout: 40_000 });
  await d4.page.click('#menu-settings');
  check('guest: Settings offers Delete my data', await waitFor(() => d4.page.locator('[data-acct="delete-data"]').isVisible()));
  await d4.page.click('[data-acct="delete-data"]');
  check('guest: it asks first', await waitFor(async () => (await d4.page.locator('#acct-confirm').innerText()).includes('new guest')));
  await d4.page.click('[data-acct="confirm-yes"]');
  check('guest: deleted, with a clear message', await waitFor(async () => (await d4.page.locator('.acct-toast').innerText().catch(() => '')).includes('starts again as a new guest'), 25_000));
  check('guest: the old guest is erased and its token is dead', (await rejected(guest4.token)) && (await storage.playerById(guest4.playerId))?.displayName === 'Deleted');

  // ---- 7. the privacy policy ----
  await d1.page.goto(`${origin}/#privacy`);
  check('futasaku.com/#privacy opens the policy', await waitFor(() => d1.page.locator('#acct-privacy').isVisible(), 20_000));
  const pFits = (await d1.page.evaluate(`(() => { const r = document.getElementById('acct-privacy').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; })()`)) as boolean;
  check('the policy fits the screen', pFits);
  await d1.page.evaluate("document.querySelector('.acct-toast')?.setAttribute('hidden', '')");
  await shot(d1.page, 'privacy-390x844');
  await d1.page.click('[data-acct="privacy-close"]');
  check('closing it clears #privacy', await waitFor(async () => !(await d1.page.locator('#acct-privacy').isVisible()) && !(await d1.page.evaluate('location.hash'))));

  // ---- 8. Google not switched on in Supabase yet: nothing about accounts shows ----
  fake.googleOn = false;
  const d5 = await device(browser);
  await openMenuEntry(d5.page, 'menu-online');
  check('Google off: Play online goes straight to the hub', await hubOpen(d5.page));
  check('Google off: no welcome, no Google button anywhere', !(await d5.page.locator('#acct-welcome').isVisible()) && (await d5.page.locator('.acct-google:visible').count()) === 0);
  for (const d of [d1, d2, d3, d4, d5]) await d.context.close();
  }
} finally {
  await browser.close().catch(() => undefined);
  await previewServer.close().catch(() => undefined);
  await new Promise<void>((resolve) => apiServer.close(() => resolve()));
  await new Promise<void>((resolve) => authServer.close(() => resolve()));
}
console.log(`\n${failed === 0 ? 'ALL PASS' : `${failed} FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
