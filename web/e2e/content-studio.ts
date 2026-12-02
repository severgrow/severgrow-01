// CONTENT STUDIO — the browser suite: open to everyone, the page, a real export.
//
//   node --import tsx web/e2e/content-studio.ts        (PW_CHROMIUM=<chromium> if Playwright's own is missing)
//
// The page is served by its own Vite config, exactly as `npm run studio:dev` serves it. A small
// stand-in for the admin API stands where the real server would, so the suite can prove the page
// never asks it anything on the way in.
import assert from 'node:assert/strict';
import { createServer as createHttp } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import type { Browser } from 'playwright-core';
import { createServer } from 'vite';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OWNER = 'owner-token-0123456789abcdef';

let checks = 0;
const check = (value: unknown, name: string): void => {
  assert(value, name);
  checks++;
};

// the admin API's session route, and nothing else
const api = createHttp((req, res) => {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', 'authorization, accept, content-type, x-futasaku-client-version');
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  res.setHeader('content-type', 'application/json');
  if (!req.url?.startsWith('/v1/admin/session')) {
    res.statusCode = 404;
    res.end('{"ok":false}');
    return;
  }
  if (req.headers.authorization === `Bearer ${OWNER}`) res.end(JSON.stringify({ ok: true, admin: { id: 'a1', displayName: 'RYK', tag: 'RYK#0001' }, rulesVersion: 'x', limits: {}, serverNow: 0 }));
  else {
    res.statusCode = 403;
    res.end('{"ok":false,"error":{"code":"FORBIDDEN","message":"not an admin"}}');
  }
});
await new Promise<void>((done) => api.listen(0, '127.0.0.1', done));
process.env.VITE_DUEL_API_URL = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;

const server = await createServer({ configFile: `${ROOT}web/vite.studio.config.ts`, server: { port: 0, host: '127.0.0.1', allowedHosts: true }, logLevel: 'error' });
await server.listen();
const port = (server.httpServer?.address() as AddressInfo).port;

const launch = async (): Promise<Browser> => {
  const args = ['--no-sandbox', '--host-resolver-rules=MAP studio.test 127.0.0.1', '--unsafely-treat-insecure-origin-as-secure=http://studio.test:' + port];
  const tries = [process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : null, {}, { executablePath: '/opt/pw-browsers/chromium' }].filter((x): x is Record<string, string> => !!x);
  let last: unknown;
  for (const options of tries) {
    try {
      return await chromium.launch({ headless: true, args, ...options });
    } catch (err) {
      last = err;
    }
  }
  throw last;
};
const browser = await launch();

type Door = { ready: boolean; run: (spec: unknown) => Promise<{ name: string; frames: number; durationMs: number; sound: string; lufs: number | null; peakDb: number | null; checks: { ok: boolean; label: string }[]; kit: { caption: string; links: { tiktok: string } } }>; size: (n: string) => number; read: (n: string, o: number, l: number) => string };

try {
  // ---- OPEN TO EVERYONE (owner, 2026-12-02: "make it everyone can access it, no admin needed").
  // A real host name, a browser that has never signed in anywhere: the studio simply opens.
  const fresh = await browser.newContext();
  const visitor = await fresh.newPage();
  const requested: string[] = [];
  visitor.on('request', (r) => requested.push(r.url()));
  await visitor.goto(`http://studio.test:${port}/`);
  await visitor.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
  check(await visitor.locator('#studio').isVisible(), 'a visitor with no sign-in gets the studio');
  check((await visitor.locator('#studio-boot').count()) === 0, 'and no message asking who they are');
  check(!/Signed in|admin/i.test((await visitor.textContent('.st-sub')) ?? ''), 'the page does not talk about signing in');
  check(!requested.some((u) => u.includes('/v1/admin/')), 'opening the page asks the admin server nothing');
  check((await visitor.locator('meta[name="robots"]').getAttribute('content'))?.includes('noindex'), 'the page is still hidden from search engines');
  await visitor.click('.st-tab:nth-child(2)');
  check((await visitor.getByText('Fill in visits from the admin page').count()) === 0, 'without an admin sign-in the visits button is not offered');
  check(!requested.some((u) => u.includes('/v1/admin/')), 'and the planner asks the admin server nothing either');

  // a device that does hold the admin sign-in gets the one extra, and only pressing it asks the server
  await visitor.evaluate((t) => localStorage.setItem('futasaku.admin.token.v1', t), OWNER);
  await visitor.reload();
  await visitor.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
  await visitor.click('.st-tab:nth-child(2)');
  check((await visitor.getByText('Fill in visits from the admin page').count()) === 1, 'with an admin sign-in on the device the visits button is offered');
  check(!requested.some((u) => u.includes('/v1/admin/')), 'but nothing is asked until it is pressed');
  await fresh.close();

  // ---- THE PAGE (local preview) ---------------------------------------------------------------
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
  await page.click('.st-controls .st-btn.primary');
  await page.waitForFunction(() => document.querySelectorAll('.st-card.ready').length >= 7, null, { timeout: 180_000 });
  check((await page.locator('.st-card').count()) === 7, 'Generate makes a week of seven clips');
  const labels = await page.locator('.st-card-label').allTextContents();
  check(labels.filter((l) => /Spot the Move/.test(l)).length === 3 && labels.some((l) => /Satisfying Flip/.test(l)) && labels.some((l) => /Comeback/.test(l)) && labels.some((l) => /How to Play/.test(l)) && labels.some((l) => /Two Turns/.test(l)), 'the week is the planned rotation');
  check(!labels.join(' ').toLowerCase().includes('puzzle'), 'the page never says "puzzle"');
  await page.waitForTimeout(600);
  const painted = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('.st-card.ready canvas')!;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
    return seen.size;
  });
  check(painted > 200, `a preview is a real picture (${painted} colours sampled)`);

  await page.click('.st-card.ready canvas');
  await page.waitForSelector('.st-detail-title');
  check((await page.locator('.st-hooks .st-btn').count()) >= 2, 'the detail view offers two or three hooks');
  const hookBefore = await page.locator('.st-hooks .st-btn.on').textContent();
  await page.locator('.st-hooks .st-btn:not(.on)').first().click();
  await page.waitForFunction((was) => document.querySelector('.st-hooks .st-btn.on')?.textContent !== was, hookBefore);
  check((await page.locator('.st-checks li.ok').count()) >= 5 && (await page.locator('.st-checks li.bad').count()) === 0, 'the pre-flight check is all clear');
  const kit = await page.locator('.st-kit-label').allTextContents();
  for (const row of ['Caption', 'Hashtags', 'Pinned first comment', 'Title for Shorts', 'Link for TikTok', 'Link for YouTube Shorts', 'Link for Instagram Reels']) check(kit.includes(row), `post kit: ${row}`);
  const link = await page.locator('.st-kit-row', { hasText: 'Link for TikTok' }).locator('p').textContent();
  check(/^https:\/\/futasaku\.com\/\?from=tiktok&c=[a-z]\d{3}$/.test(link ?? ''), `the tracked link is well formed (${link})`);
  await page.click('.st-close');
  await page.click('.st-tab:nth-child(2)');
  check(/at least 3 posts/.test((await page.textContent('.st-recommend')) ?? ''), 'the planner says what to log first');
  check(/saved in this browser on this device only/.test((await page.textContent('.st-view:not([hidden])')) ?? ''), 'the planner says where the log is kept');

  // ---- EVERY FORMAT LOOPS, to the pixel -----------------------------------------------------
  const seams = await page.evaluate(async (root) => {
    const R = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/render.ts`);
    const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
    const P = await import(/* @vite-ignore */ `/@fs${root}src/studio/planner.ts`);
    const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
    const out: { format: string; worst: number }[] = [];
    for (const format of S.FORMATS) {
      const script = S.buildScript(format, P.momentsFor(format, lib.moments, new Set(), 0), { number: 1 });
      const art = await R.loadArt(script, 900);
      // (no named helper in here: the test runner's name-keeping wrapper does not exist in the page)
      const shots: Uint8ClampedArray[] = [];
      for (const t of [0, script.durationMs - 1000 / 30, script.durationMs - 1000 / 60]) {
        const c = document.createElement('canvas');
        c.width = 540;
        c.height = 960;
        const g = c.getContext('2d')!;
        g.scale(0.5, 0.5);
        R.drawFrame(g, script, art, t);
        shots.push(g.getImageData(0, 0, 540, 960).data);
      }
      let worst = 0;
      for (const last of shots.slice(1)) for (let i = 0; i < last.length; i++) worst = Math.max(worst, Math.abs(shots[0]![i]! - last[i]!));
      out.push({ format, worst });
    }
    return out;
  }, ROOT);
  // ---- THE GLOW BEHIND THE BOARD IS SMOOTH (owner: "it was cut to square rather than smooth.
  // Bring it back but blur it nicely into whatever's around")
  const field = await page.evaluate(async (root) => {
    const R = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/render.ts`);
    const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
    const P = await import(/* @vite-ignore */ `/@fs${root}src/studio/planner.ts`);
    const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
    const script = S.buildScript('spot', P.momentsFor('spot', lib.moments, new Set(), 0), { number: 1 });
    const art = await R.loadArt(script, 900);
    const c = document.createElement('canvas');
    c.width = 1080;
    c.height = 1920;
    const g = c.getContext('2d')!;
    R.drawFrame(g, script, art, 0);
    // the middle brightness of each 16 px patch along a line (the stars are a few pixels; the field is the rest)
    const lines: Record<string, number[]> = { downTheLeftEdge: [], downTheRightEdge: [], acrossUnderTheBoard: [] };
    for (const [name, x0, y0, dx, dy, n] of [['downTheLeftEdge', 16, 240, 0, 16, 100], ['downTheRightEdge', 1048, 240, 0, 16, 100], ['acrossUnderTheBoard', 0, S.BOARD_FOOT + 10, 16, 0, 67]] as const) {
      for (let k = 0; k < n; k++) {
        const d = g.getImageData(x0 + dx * k, y0 + dy * k, 16, 16).data;
        const lum: number[] = [];
        for (let i = 0; i < d.length; i += 4) lum.push((d[i]! + d[i + 1]! + d[i + 2]!) / 3);
        lum.sort((a, b) => a - b);
        lines[name]!.push(lum[128]!);
      }
    }
    // the far corner, by its middle value per channel (single pixels carry the film grain now)
    const far = g.getImageData(0, 0, 24, 24).data;
    const corner = [0, 1, 2].map((ch) => {
      const values: number[] = [];
      for (let i = ch; i < far.length; i += 4) values.push(far[i]!);
      return values.sort((p, q) => p - q)[values.length >> 1]!;
    });
    // THE FILM GRAIN, on its own: the same frame painted with and without it, and how much
    // neighbouring pixels of the difference vary (so the picture underneath does not matter)
    const spread: Record<string, number> = {};
    const endAt = script.endCard.from + 900;
    // (no named helper in here: the test runner's name-keeping wrapper does not exist in the page)
    const shots: CanvasRenderingContext2D[] = [];
    for (const [time, film] of [[0, 1], [0, 0], [endAt, 1], [endAt, 0], [endAt + 600, 0]] as const) {
      const made = document.createElement('canvas');
      made.width = 1080;
      made.height = 1920;
      const ctx = made.getContext('2d')!;
      R.drawFrame(ctx, script, art, time, { film });
      shots.push(ctx);
    }
    const start = [shots[0]!, shots[1]!] as const;
    const card = [shots[2]!, shots[3]!] as const;
    for (const [name, pair, x, y] of [['onTheBackground', start, 8, 8], ['onTheBoard', start, 500, 900], ['underTheCards', start, 500, 1820], ['onTheEndCard', card, 8, 8], ['onThePlanet', card, 500, 1250], ['underTheFoot', card, 500, 1560]] as const) {
      const a = pair[0].getImageData(x, y, 60, 60).data;
      const b = pair[1].getImageData(x, y, 60, 60).data;
      let sum = 0;
      let sq = 0;
      let n = 0;
      for (let row = 0; row < 60; row++) {
        for (let col = 1; col < 59; col++) {
          const i = (row * 60 + col) * 4;
          const diff = a[i]! - b[i]! - (a[i - 4]! - b[i - 4]! + a[i + 4]! - b[i + 4]!) / 2;
          sum += diff;
          sq += diff * diff;
          n++;
        }
      }
      spread[name] = Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2));
    }
    // THE PLANET BEHIND THE END CARD: colour on the disc, dark space beside it, and it turns
    const later = shots[4]!;
    const disc = card[1].getImageData(140, 400, 800, 800).data;
    const disc2 = later.getImageData(140, 400, 800, 800).data;
    let coloured = 0;
    let moved = 0;
    for (let i = 0; i < disc.length; i += 4 * 7) {
      if (Math.max(disc[i]!, disc[i + 1]!, disc[i + 2]!) - Math.min(disc[i]!, disc[i + 1]!, disc[i + 2]!) >= 18) coloured++;
      if (Math.abs(disc[i]! - disc2[i]!) + Math.abs(disc[i + 1]! - disc2[i + 1]!) + Math.abs(disc[i + 2]! - disc2[i + 2]!) >= 24) moved++;
    }
    const sky = card[1].getImageData(4, 1700, 60, 60).data;
    let skyLight = 0;
    for (let i = 0; i < sky.length; i += 4) skyLight += (sky[i]! + sky[i + 1]! + sky[i + 2]!) / 3;
    const planetSeen = { hasPlanet: !!art.planet, coloured: coloured / (disc.length / 28), moved: moved / (disc.length / 28), sky: skyLight / (sky.length / 4) };
    // THE FOOT OF THE END CARD: where its ink is (bright pixels), row by row and side by side
    // (letters, not stars: a row or a column counts as ink only where several bright pixels meet)
    const footInk = card[0].getImageData(0, 1320, 1080, 600).data;
    const rows = new Array<number>(600).fill(0);
    const cols = new Array<number>(1080).fill(0);
    let weight = 0;
    let moment = 0;
    for (let row = 0; row < 600; row++) {
      for (let col = 0; col < 1080; col++) {
        const i = (row * 1080 + col) * 4;
        if ((footInk[i]! + footInk[i + 1]! + footInk[i + 2]!) / 3 < 150) continue;
        rows[row] = rows[row]! + 1;
        cols[col] = cols[col]! + 1;
      }
    }
    const inked = rows.map((n, row) => (n >= 12 ? row + 1320 : -1)).filter((row) => row >= 0);
    const inkedCols = cols.map((n, col) => (n >= 4 ? col : -1)).filter((col) => col >= 0);
    for (const col of inkedCols) {
      weight += cols[col]!;
      moment += cols[col]! * col;
    }
    const inkTop = inked[0] ?? -1;
    const inkBottom = inked.at(-1) ?? -1;
    const inkLeft = inkedCols[0] ?? 1080;
    const inkRight = inkedCols.at(-1) ?? 0;
    return { lines, corner, spread, planetSeen, foot: S.BOARD_FOOT, endFoot: { inkTop, inkBottom, inkLeft, inkRight, centre: weight ? moment / weight : 0, weight }, safe: S.SAFE, column: S.TEXT_COLUMN };
  }, ROOT);
  for (const [name, line] of Object.entries(field.lines)) {
    let step = 0;
    for (let i = 1; i < line.length; i++) step = Math.max(step, Math.abs(line[i]! - line[i - 1]!));
    check(step <= 2.5, `${name}: the light changes by a hair from patch to patch, never in a step (biggest change ${step.toFixed(1)} levels)`);
  }
  const left = field.lines.downTheLeftEdge!;
  const right = field.lines.downTheRightEdge!;
  const under = field.lines.acrossUnderTheBoard!;
  check(Math.max(...left) - Math.min(...left) >= 3, `the glow is there: the edge of the frame is lighter beside the board than far from it (${Math.min(...left).toFixed(1)} to ${Math.max(...left).toFixed(1)})`);
  check(Math.max(...under) - under[0]! >= 10, `and brightest close under the board (${under[0]!.toFixed(1)} at the edge, ${Math.max(...under).toFixed(1)} under the board)`);
  check(left.every((v, i) => Math.abs(v - right[i]!) <= 1.5), 'it is the same on the left as on the right');
  check(field.corner.every((v, i) => Math.abs(v! - [10, 10, 11][i]!) <= 5), `far from the board the frame is still the game's near-black (${field.corner.join(',')})`);
  // THE GAME'S FILM GRAIN IS ON TOP OF EVERYTHING (owner, 2026-12-02), the end card included
  for (const [name, value] of Object.entries(field.spread)) check(value >= 0.5 && value <= 6, `${name}: the film grain is there, and fine (pixel-to-pixel spread ${value.toFixed(2)} levels)`);
  const spreads = Object.values(field.spread);
  check(Math.max(...spreads) / Math.min(...spreads) <= 1.6, `and it is the same strength everywhere (${spreads.map((v) => v.toFixed(2)).join(', ')})`);

  // THE FOOT OF THE END CARD (owner, 2026-12-02): the Open Beta lines, at the bottom, on the centre line
  const ef = field.endFoot;
  check(ef.weight > 1500, `the end card has its line at the foot (${ef.weight} lit pixels between ${ef.inkTop} and ${ef.inkBottom})`);
  // THE PLANET BEHIND THE END CARD (owner, 2026-12-02), drawn by the game's own renderer
  const seen = field.planetSeen;
  check(seen.hasPlanet, 'the end card has the game\'s planet behind it');
  check(seen.coloured >= 0.12, `the planet is a busy one: ${(seen.coloured * 100).toFixed(0)}% of the disc is coloured land`);
  check(seen.moved >= 0.02, `and it turns (${(seen.moved * 100).toFixed(1)}% of the disc changes in 0.6 s)`);
  check(seen.sky <= 40, `with dark space around it (brightness ${seen.sky.toFixed(1)} in the corner)`);
  check(ef.inkBottom <= field.safe.bottom && ef.inkBottom >= field.safe.bottom - 70, `the last line stands just above the platform's caption (${ef.inkBottom} of ${field.safe.bottom})`);
  check(ef.inkLeft >= field.column.left && ef.inkRight <= field.column.right, `inside the column words keep to (${ef.inkLeft} to ${ef.inkRight})`);
  check(Math.abs(ef.centre - 540) <= 10, `and centred on the frame (ink centred at ${ef.centre.toFixed(1)})`);

  for (const seam of seams) check(seam.worst === 0, `${seam.format}: the last frame is the first frame, pixel for pixel (worst difference ${seam.worst})`);
  check(seams.length === 10, 'all ten formats were checked for their loop');

  // ---- SHARE TO TIKTOK (owner: "so I can post straight away without downloading") -----------
  // A phone-sized page whose browser has a share sheet (stood in for here: the test machine has none).
  const phone = await browser.newContext({ viewport: { width: 420, height: 880 } });
  await phone.grantPermissions(['clipboard-read', 'clipboard-write']);
  const sp = await phone.newPage();
  // (as text: the test runner's name-keeping wrapper does not exist in the page)
  await sp.addInitScript(`
    window.__shared = [];
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: function (d) { return !!(d && d.files && d.files.length); } });
    Object.defineProperty(navigator, 'share', { configurable: true, value: function (d) {
      window.__shared.push({ keys: Object.keys(d), n: d.files.length, name: d.files[0].name, type: d.files[0].type, size: d.files[0].size });
      return Promise.resolve();
    } });
  `);
  await sp.goto(`http://localhost:${port}/`);
  await sp.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
  await sp.selectOption('select[aria-label="Format"]', 'flip');
  await sp.selectOption('select[aria-label="How many"]', '1');
  await sp.click('.st-controls .st-btn.primary');
  await sp.waitForFunction(() => document.querySelectorAll('.st-card.ready').length >= 1, null, { timeout: 120_000 });
  await sp.click('.st-card.ready canvas');
  await sp.waitForSelector('.st-share');
  check((await sp.textContent('.st-share')) === 'Share to TikTok', 'the detail view has a Share to TikTok button');
  check(await sp.locator('.st-sharebar').evaluate((el) => getComputedStyle(el).position === 'sticky'), 'on a phone the share bar stays at the foot of the screen');
  await sp.click('.st-share');
  await sp.waitForFunction(() => document.querySelector('.st-share')?.textContent === 'Share now', null, { timeout: 180_000 }).catch(async (err: unknown) => {
    throw new Error(`the video was never ready to share (page says: ${await sp.textContent('.st-status')}): ${String(err)}`);
  });
  check((await sp.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared.length)) === 0, 'the first tap only makes the video');
  await sp.click('.st-share');
  await sp.waitForFunction(() => (window as unknown as { __shared: unknown[] }).__shared.length === 1, null, { timeout: 20_000 });
  const shared = await sp.evaluate(() => (window as unknown as { __shared: { keys: string[]; n: number; name: string; type: string; size: number }[] }).__shared[0]!);
  check(shared.n === 1 && /^f\d{3}\.mp4$/.test(shared.name) && shared.type === 'video/mp4' && shared.size > 500_000, `the second tap hands the share sheet one real MP4 (${shared.name}, ${shared.size} bytes)`);
  check(shared.keys.join() === 'files', 'and nothing but the video, so every app in the sheet accepts it');
  await sp.waitForFunction(() => /Logged as posted on TikTok/.test(document.querySelector('.st-sharebar')?.textContent ?? ''), null, { timeout: 10_000 });
  check(/#futasaku/.test(await sp.evaluate(() => navigator.clipboard.readText())), 'the caption and hashtags are on the clipboard');
  const log = await sp.evaluate(() => JSON.parse(localStorage['futasaku.studio.v1'] ?? '{}') as { posts?: { clipId: string; platform: string }[] });
  check(log.posts?.length === 1 && log.posts[0]!.platform === 'tiktok' && log.posts[0]!.clipId + '.mp4' === shared.name, 'the clip is logged as posted on TikTok today');
  await phone.close();

  // a computer whose browser has no share sheet for files: the video is saved, the caption copied,
  // and TikTok's own upload page opened (the page is never loaded here: the test stays offline)
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await desk.grantPermissions(['clipboard-read', 'clipboard-write']);
  const asked: string[] = [];
  await desk.route(/tiktok\.com/, (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  const dp = await desk.newPage();
  await dp.goto(`http://localhost:${port}/`);
  await dp.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
  await dp.selectOption('select[aria-label="Format"]', 'flip');
  await dp.selectOption('select[aria-label="How many"]', '1');
  await dp.click('.st-controls .st-btn.primary');
  await dp.waitForFunction(() => document.querySelectorAll('.st-card.ready').length >= 1, null, { timeout: 120_000 });
  await dp.click('.st-card.ready canvas');
  await dp.waitForSelector('.st-share');
  await dp.click('.st-share');
  await dp.waitForFunction(() => document.querySelector('.st-share')?.textContent === 'Post on TikTok', null, { timeout: 180_000 });
  const [, saved] = await Promise.all([dp.waitForEvent('popup'), dp.waitForEvent('download'), dp.click('.st-share')]);
  await dp.waitForFunction(() => /upload page is open/.test(document.querySelector('.st-status')?.textContent ?? ''), null, { timeout: 10_000 });
  check(asked.some((u) => u.startsWith('https://www.tiktok.com/upload')), `without a share sheet, TikTok's upload page is opened in a new tab (${asked[0] ?? 'nothing asked'})`);
  check(/^f\d{3}\.mp4$/.test(saved.suggestedFilename()), `and the video is saved for it (${saved.suggestedFilename()})`);
  check(/#futasaku/.test(await dp.evaluate(() => navigator.clipboard.readText())), 'with the caption on the clipboard');
  await desk.close();

  // ---- A REAL EXPORT, through the same door the command line uses ---------------------------
  const made = await page.evaluate(async () => {
    const studio = (window as unknown as { __studio: Door & { plan: (n: number, s: unknown, d: string) => { clips: { format: string; momentIds: string[]; number: number; hookVariant: number }[] } } }).__studio;
    const clip = studio.plan(7, null, '2026-12-02').clips.find((c) => c.format === 'flip')!;
    const out = await studio.run({ ...clip, fps: 30 });
    const head = atob(studio.read(`${out.name}.mp4`, 0, 12));
    return { ...out, head, size: studio.size(`${out.name}.mp4`), cover: atob(studio.read(`${out.name}.jpg`, 0, 3)).charCodeAt(0) };
  });
  check(made.head.slice(4, 8) === 'ftyp', 'the export is an MP4 file');
  check(made.frames === Math.round((made.durationMs / 1000) * 30), `every frame was encoded (${made.frames})`);
  check(made.size > 500_000, `the file has real video in it (${made.size} bytes)`);
  check(made.cover === 0xff, 'the cover is a JPEG');
  check(made.sound !== 'none' && made.lufs !== null && Math.abs(made.lufs + 14) <= 1.5 && made.peakDb !== null && made.peakDb <= -1.4, `the sound is at the social level without clipping (${made.lufs} LUFS, peak ${made.peakDb} dB)`);
  check(made.checks.every((c) => c.ok), 'the exported clip passes its own pre-flight check');
  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  console.log(`content-studio: ${checks} checks passed`);
} finally {
  await browser.close();
  await server.close();
  api.close();
}
