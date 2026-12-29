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
import type { Browser, Page } from 'playwright-core';
import { ESBUILD_SHIM, installEsbuildShim } from './helpers/esbuild-keep-names.js';
import { createServer } from 'vite';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

// THE STUDIO'S CHOICES ARE THE GAME'S KEYS (owner, 2026-12-09: "reusing systems, buttons, dark glass
// etc from the actual game"): each choice is a radiogroup of keys, not a dropdown, and the ones under
// "More options" open that panel first, as a person would.
const group = (label: string): string => `[role="radiogroup"][aria-label="${label}"]`;
// THE FINAL PAGE (owner, 2026-12-09: "there's too much text ... make 'generate clips' be the first
// visible thing"): the choices are folded away under "Change", so the suite opens them as a person would.
const openRecipe = async (p: Page): Promise<void> => {
  if (await p.locator('.st-recipe').isHidden()) await p.click('.st-change-key');
};
const choose = async (p: Page, label: string, value: string): Promise<void> => {
  await openRecipe(p);
  const key = p.locator(`${group(label)} [data-value="${value}"]`);
  if (!(await key.isVisible())) await p.locator('.st-recipe .st-more:not(.st-fold) > summary').first().click();
  await key.click();
};
// Only the clips near the screen are made; the rest wait for a scroll. So the suite scrolls.
const allReady = async (p: Page, n: number, timeout = 240_000): Promise<void> => {
  const end = Date.now() + timeout;
  for (;;) {
    const made = await p.evaluate(() => {
      document.querySelector('.st-card:not(.ready)')?.scrollIntoView({ block: 'center' });
      return document.querySelectorAll('.st-card.ready').length;
    });
    if (made >= n) break;
    if (Date.now() > end) throw new Error(`only ${made} of ${n} previews were ever ready`);
    await p.waitForTimeout(250);
  }
  await p.evaluate(() => window.scrollTo(0, 0));
};
// An opened clip loads first (its art, its frames, its sound), then plays.
const clipReady = (p: Page): Promise<unknown> =>
  p.waitForFunction(() => (window as unknown as { __studio: { page: () => { clip: { ready: boolean } } } }).__studio.page().clip.ready, null, { timeout: 240_000 });
// The clip's panel keeps its tools folded; each opens with a tap on its name.
const openFold = async (p: Page, id: string): Promise<void> => {
  const fold = p.locator(`.st-detail details[data-fold="${id}"]`);
  if (!(await fold.evaluate((d) => (d as HTMLDetailsElement).open))) await fold.locator('> summary').click();
};
const chosen = (p: Page, label: string): Promise<string | null> => p.locator(`${group(label)} .on`).getAttribute('data-value');
const offered = (p: Page, label: string): Promise<string[]> =>
  p.locator(`${group(label)} [data-value]`).evaluateAll((keys) => keys.map((k) => k.getAttribute('title') ?? k.textContent ?? ''));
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
  // (the two swiftshader flags give the planet its WebGL on a machine with no GPU, as in the game's own suites)
  const args = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP studio.test 127.0.0.1', '--unsafely-treat-insecure-origin-as-secure=http://studio.test:' + port];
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
// EVERY PRESS OF GENERATE IS ROLLED (owner, 2026-12-11: "they always should be random"). This suite
// FIXES the roll, so every run sees the same deals: the page reads `window.__studioRoll` and rolls
// from that number. The block "A NEW DEAL ON EVERY PRESS" opens its pages through `freeContext`,
// which leaves the page to roll for itself, and checks the chance itself.
const SUITE_ROLL = 20261211;
const freeContext = browser.newContext.bind(browser);
{
  const plainPage = browser.newPage.bind(browser);
  const fixRoll = `window.__studioRoll = ${SUITE_ROLL};`;
  (browser as unknown as { newContext: typeof freeContext }).newContext = async (o) => {
    const c = await freeContext(o);
    await c.addInitScript(fixRoll);
    return c;
  };
  (browser as unknown as { newPage: typeof plainPage }).newPage = async (o) => {
    const pg = await plainPage(o);
    await pg.addInitScript(fixRoll);
    return pg;
  };
}
// THE BROWSER MUST BE ABLE TO MAKE THE VIDEO. Google Chrome can; the Chromium that Playwright
// downloads cannot encode H.264, and then every export check below would fail for a reason that has
// nothing to do with the studio. Say so at once, in plain words.
{
  const probe = await browser.newPage();
  await probe.goto(`http://localhost:${port}/`);
  const h264 = await probe.evaluate(async () => {
    if (typeof VideoEncoder === 'undefined') return false;
    try {
      return (await VideoEncoder.isConfigSupported({ codec: 'avc1.640028', width: 1080, height: 1920, bitrate: 12_000_000, framerate: 30 })).supported === true;
    } catch {
      return false;
    }
  });
  await probe.close();
  if (!h264) {
    await browser.close();
    await server.close();
    api.close();
    throw new Error(`this browser (${browser.version()}) cannot encode H.264 video, so the studio suite cannot run in it: set PW_CHROMIUM to Google Chrome`);
  }
}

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
  check(!/Signed in|admin/i.test((await visitor.textContent('.st-head')) ?? ''), 'the page does not talk about signing in');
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
  await page.click('.st-generate');
  await allReady(page, 7);
  check((await page.locator('.st-card').count()) === 7, 'Generate makes a week of seven clips');
  const labels = await page.locator('.st-card-label').allTextContents();
  // OWNER CHANGED THE RULE (2026-12-11, "they always should be random"): the week was three Spot the
  // Move clips, a flip, a comeback, the explainer and a story, in that order. One of the three is now
  // a wild card (any other kind) and the order is shuffled on every press.
  check(labels.filter((l) => /Spot the Move/.test(l)).length >= 2 && labels.some((l) => /Satisfying Flip/.test(l)) && labels.some((l) => /Comeback/.test(l)) && labels.filter((l) => /How to Play/.test(l)).length === 1 && labels.some((l) => /Two Turns|Three Turns/.test(l)), `the week is two puzzles or more, a flip, a comeback, one explainer and a story, with one wild card (${labels.join(' | ')})`);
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
  await clipReady(page);
  check((await page.locator('.st-hooks .st-btn').count()) >= 2, 'the detail view offers two or three hooks');
  const hookBefore = await page.locator('.st-hooks .st-btn.on').textContent();
  await page.locator('.st-hooks .st-btn:not(.on)').first().click();
  await page.waitForFunction((was) => document.querySelector('.st-hooks .st-btn.on')?.textContent !== was, hookBefore);
  check((await page.locator('.st-checks li.ok').count()) >= 5 && (await page.locator('.st-checks li.bad').count()) === 0, 'the pre-flight check is all clear');
  const kit = await page.locator('.st-kit-label').allTextContents();
  // EACH APP HAS ITS OWN WORDS (owner, 2026-12-06, clip idea 2)
  for (const row of ['For TikTok: caption + hashtags', 'For TikTok: pinned first comment', 'For Instagram: caption + hashtags', 'For Shorts: title', 'For Shorts: description', 'Caption alone', 'Hashtags alone', 'Profile link for TikTok', 'Profile link for Instagram Reels', "This clip's own link for TikTok", "This clip's own link for YouTube Shorts", "This clip's own link for Instagram Reels"]) check(kit.includes(row), `post kit: ${row}`);
  const kitText = async (label: string): Promise<string> => (await page.locator('.st-kit-row', { has: page.locator('.st-kit-label', { hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) }).locator('p').textContent()) ?? '';
  const link = await kitText("This clip's own link for TikTok");
  check(/^https:\/\/futasaku\.com\/\?from=tiktok&c=[a-z]\d{3}$/.test(link), `the tracked link is well formed (${link})`);
  const forIg = await kitText('For Instagram: caption + hashtags');
  const forTt = await kitText('For TikTok: caption + hashtags');
  const forYt = await kitText('For Shorts: description');
  check(/link in bio/i.test(forIg) && !/futasaku\.com/.test(forIg), 'Instagram\'s words send people to the link in bio and carry no address (a caption link cannot be tapped there)');
  check(/futasaku\.com/.test(forYt) && forTt !== forIg && forTt !== forYt, 'TikTok, Instagram and Shorts each get words of their own');
  check((await kitText('Profile link for Instagram Reels')) === 'https://futasaku.com/?from=ig', 'the profile link for Instagram counts its visits');

  // THE COVER PICTURE (owner, 2026-12-06, clip idea 1): seen in the panel, saved from it
  check((await page.locator('.st-checks li.ok', { hasText: 'Cover made for the profile grid' }).count()) === 1, 'the pre-flight check holds the cover to the profile grid');
  await clipReady(page);
  await openFold(page, 'cover');
  await page.getByRole('button', { name: 'Show the cover' }).click();
  // The next frame paints it, and on a slow machine that frame is late (2026-12-29, GitHub: 400 ms on, the clip was
  // still there): so the picture is read until the clip's own display has gone, for up to 15 seconds.
  const readCover = () => page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('.st-big')!;
    const g = c.getContext('2d')!;
    const k = c.width / 1080;
    // (the clip's display is lit from y 156; a cover's begins at 290, inside what the grid keeps)
    // (no named helper in here: the page does not have the test runner's function wrapper)
    const [above, hook, series, mark, below] = [[0, 0, 1080, 236], [134, 290, 812, 216], [54, 1540, 276, 88], [750, 1540, 276, 88], [0, 1684, 1080, 236]].map(([x, y, w, h]) => {
      const d = g.getImageData(Math.round(x! * k), Math.round(y! * k), Math.round(w! * k), Math.round(h! * k)).data;
      let lit = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i]! > 150) lit++;
      return lit;
    });
    return { above: above!, hook: hook!, series: series!, mark: mark!, below: below! };
  });
  let coverPixels = await readCover();
  for (const end = Date.now() + 15_000; coverPixels.above >= 40 && Date.now() < end;) { await page.waitForTimeout(200); coverPixels = await readCover(); }
  check(coverPixels.hook > 300 && coverPixels.series > 60 && coverPixels.mark > 60, `the cover preview shows the hook, the number and the mark (${JSON.stringify(coverPixels)})`);
  check(coverPixels.above < 40 && coverPixels.below < 40, `and nothing lit above or below what a profile grid keeps (${coverPixels.above}, ${coverPixels.below})`);
  const [coverFile] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), (async () => {
    // (the picture is made when the panel's full-size art is in; until then the button says so)
    for (let i = 0; i < 40; i++) {
      await page.locator('.st-cover-save').click();
      if (!/still being drawn/.test((await page.locator('.st-share-line').textContent()) ?? '')) return;
      await page.waitForTimeout(500);
    }
  })()]);
  check(/^[a-z]\d{3}-cover\.jpg$/.test(coverFile.suggestedFilename()), `"Save cover picture" saves it (${coverFile.suggestedFilename()})`);
  await page.getByRole('button', { name: 'Show the clip' }).click();
  await page.click('.st-close');
  await page.click('.st-tab:nth-child(2)');
  check(/at least 3 posts/.test((await page.textContent('.st-recommend')) ?? ''), 'the planner says what to log first');
  check(/Hook lines: each format tries/.test((await page.textContent('.st-hook-line')) ?? ''), 'and how it will learn which opening lines win');
  check(/saved in this browser on this device only/.test((await page.textContent('.st-view:not([hidden])')) ?? ''), 'the planner says where the log is kept');

  // ---- EVERY FORMAT LOOPS, to the pixel -----------------------------------------------------
  const seams = await page.evaluate(async (root) => {
    const R = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/render.ts`);
    const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
    const P = await import(/* @vite-ignore */ `/@fs${root}src/studio/planner.ts`);
    const V = await import(/* @vite-ignore */ `/@fs${root}src/studio/speed.ts`);
    const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
    const out: { format: string; worst: number }[] = [];
    for (const format of S.FORMATS) {
      const script = S.buildScript(format, P.momentsFor(format, lib.moments, new Set(), 0), { number: 1 });
      const art = await R.loadArt(script, 900);
      // (no named helper in here: the test runner's name-keeping wrapper does not exist in the page)
      const shots: Uint8ClampedArray[] = [];
      // (the last frame at the usual speed, at 30 and 60 frames a second, and at every other speed offered)
      const lastAt = V.SPEEDS.filter((sp: { value: number }) => sp.value !== 1).map((sp: { value: number }) => V.frameTime(script, sp.value, 30, V.frameCount(script, sp.value, 30) - 1)) as number[];
      for (const t of [0, script.durationMs - 1000 / 30, script.durationMs - 1000 / 60, ...lastAt]) {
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
  // THE ROWS OF INK ON AN END CARD: every run of scan lines that holds bright letters or dots, with
  // its top, bottom, left and right. (Given to the page as text: a function written here would be
  // wrapped by the test runner in a helper the page does not have.)
  await page.evaluate(`window.__inkRows = function (ctx) {
    var px = ctx.getImageData(0, 0, 1080, 1920).data, rows = [], open = null;
    for (var y = 0; y < 1920; y++) {
      var n = 0, x0 = 1080, x1 = -1;
      for (var x = 0; x < 1080; x++) { var i = (y * 1080 + x) * 4; if (px[i] > 190 && px[i + 1] > 150) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; } }
      if (n >= 6) { if (!open) open = { top: y, left: x0, right: x1, bottom: y }; open.bottom = y; open.left = Math.min(open.left, x0); open.right = Math.max(open.right, x1); }
      else if (open) { rows.push(open); open = null; }
    }
    var merged = [];
    rows.forEach(function (r) { var last = merged[merged.length - 1]; if (last && r.top - last.bottom < 14) { last.bottom = r.bottom; last.left = Math.min(last.left, r.left); last.right = Math.max(last.right, r.right); } else merged.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right }); });
    return merged.filter(function (r) { return r.bottom - r.top > 12; });
  }`);
  type InkRow = { top: number; bottom: number; left: number; right: number };

  // ---- THE GLOW BEHIND THE BOARD IS SMOOTH (owner: "it was cut to square rather than smooth.
  // Bring it back but blur it nicely into whatever's around")
  const field = await page.evaluate(async (root) => {
    const R = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/render.ts`);
    const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
    const P = await import(/* @vite-ignore */ `/@fs${root}src/studio/planner.ts`);
    const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
    // (the plain end card: a won game's own ending is looked at further down)
    // THE PICTURE IS MEASURED ON ONE FIXED CLIP. These checks read light, ink and grain at fixed
    // places of the frame, and what is under those places is part of the measure (the grain is
    // weaker over a different tile). It was "the first puzzle of the library"; the library was
    // rebuilt on 2026-12-11, so the same puzzle is now named.
    const fixedPuzzle = (lib.moments as { id: string }[]).find((m) => m.id === 'm992a818e');
    if (!fixedPuzzle) throw new Error('the puzzle the picture checks measure (m992a818e) is no longer in the library');
    void P;
    const script = S.buildScript('spot', [fixedPuzzle], { number: 1, planetEnding: false });
    const art = await R.loadArt(script, 900);
    const c = document.createElement('canvas');
    c.width = 1080;
    c.height = 1920;
    const g = c.getContext('2d')!;
    R.drawFrame(g, script, art, 0);
    // the middle brightness of each 16 px patch along a line (the stars are a few pixels; the field is the rest)
    // (the board now reaches almost to the frame's sides, so the two upright lines are the frame's outermost 16 px)
    const lines: Record<string, number[]> = { downTheLeftEdge: [], downTheRightEdge: [], acrossAboveTheDisplay: [] };
    for (const [name, x0, y0, dx, dy, n] of [['downTheLeftEdge', 0, 240, 0, 16, 100], ['downTheRightEdge', 1064, 240, 0, 16, 100], ['acrossAboveTheDisplay', 0, S.LAYOUT.slots.mark.y + S.LAYOUT.slots.mark.h + 8, 16, 0, 67]] as const) {
      for (let k = 0; k < n; k++) {
        const d = g.getImageData(x0 + dx * k, y0 + dy * k, 16, 16).data;
        const lum: number[] = [];
        for (let i = 0; i < d.length; i += 4) lum.push((d[i]! + d[i + 1]! + d[i + 2]!) / 3);
        lum.sort((a, b) => a - b);
        lines[name]!.push(lum[128]!);
      }
    }
    // THE PAGE (owner, 2026-12-03): the mark in the middle of the band above the display, the address
    // in the middle of the same band under the cards; the rim lit only while the player can move;
    // the cards that can Bloom lit before they are played. Measured on the frame, without the grain.
    const plain = document.createElement('canvas');
    plain.width = 1080;
    plain.height = 1920;
    const pg = plain.getContext('2d')!;
    const page: { ink: Record<string, { left: number; right: number; top: number; bottom: number }>; rim: number[]; aqua: number[] } = { ink: {}, rim: [], aqua: [] };
    const afterMove = script.shots[0]!.steps[0]!.settle + 700;
    const edges: Uint8ClampedArray[] = [];
    for (const [i, time] of [0, afterMove].entries()) {
      R.drawFrame(pg, script, art, time, { film: 0 });
      if (i === 0) {
        for (const [name, top] of [['mark', 0], ['name', 1920 - S.BAND]] as const) {
          const d = pg.getImageData(0, top, 1080, S.BAND).data;
          const box = { left: 1080, right: 0, top: 1920, bottom: 0 };
          for (let y = 0; y < S.BAND; y++) {
            for (let x = 0; x < 1080; x++) {
              const at = (y * 1080 + x) * 4;
              if (Math.min(d[at]!, d[at + 1]!, d[at + 2]!) < 170) continue;
              box.left = Math.min(box.left, x);
              box.right = Math.max(box.right, x);
              box.top = Math.min(box.top, y + top);
              box.bottom = Math.max(box.bottom, y + top);
            }
          }
          page.ink[name] = box;
        }
      }
      // the rim, where the board's lowest edge crosses the centre line (the line itself is a hair
      // inside the board's box)
      edges.push(pg.getImageData(500, S.BOARD_FOOT - 60, 80, 70).data);
      // the Bloom's aqua light, in the air just above the cards
      const air = pg.getImageData(S.COLUMN.left, S.LAYOUT.slots.hand.y - 36, S.COLUMN.width, 30).data;
      let aqua = 0;
      for (let at = 0; at < air.length; at += 4) if (air[at + 1]! >= 70 && air[at + 1]! - air[at]! >= 18 && air[at + 2]! - air[at]! >= 10) aqua++;
      page.aqua.push(aqua);
    }
    // the rim's pixel that changes most between the two: how bright it is lit, and at rest
    let drop = -1;
    for (let at = 0; at < edges[0]!.length; at += 4) {
      const lit = (edges[0]![at]! + edges[0]![at + 1]! + edges[0]![at + 2]!) / 3;
      const rest = (edges[1]![at]! + edges[1]![at + 1]! + edges[1]![at + 2]!) / 3;
      if (lit - rest <= drop) continue;
      drop = lit - rest;
      page.rim = [lit, rest];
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
    const disc = card[1].getImageData(140, 560, 800, 800).data;
    const disc2 = later.getImageData(140, 560, 800, 800).data;
    let coloured = 0;
    let moved = 0;
    for (let i = 0; i < disc.length; i += 4 * 7) {
      if (Math.max(disc[i]!, disc[i + 1]!, disc[i + 2]!) - Math.min(disc[i]!, disc[i + 1]!, disc[i + 2]!) >= 18) coloured++;
      if (Math.abs(disc[i]! - disc2[i]!) + Math.abs(disc[i + 1]! - disc2[i + 1]!) + Math.abs(disc[i + 2]! - disc2[i + 2]!) >= 24) moved++;
    }
    const sky = card[1].getImageData(4, 1700, 60, 60).data;
    let skyLight = 0;
    for (let i = 0; i < sky.length; i += 4) skyLight += (sky[i]! + sky[i + 1]! + sky[i + 2]!) / 3;
    // HOW QUIET IT IS: a part of the disc no word stands on (under the line), on the card, and the
    // same part of the planet as the game's renderer draws it at full light
    const PL = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/planet.ts`);
    const full = document.createElement('canvas');
    full.width = 1080;
    full.height = 1920;
    const fg = full.getContext('2d')!;
    fg.fillStyle = '#000';
    fg.fillRect(0, 0, 1080, 1920);
    if (art.planet) art.planet.paint(fg, { q: art.planet.menuQ(900), zoom: PL.MENU_ZOOM, alpha: 1, mine: false, drift: 900 });
    const quiet: number[] = [];
    for (const ctx of [card[1], fg]) {
      const d = ctx.getImageData(290, 1265, 150, 130).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += (d[i]! + d[i + 1]! + d[i + 2]!) / 3;
      quiet.push(sum / (d.length / 4));
    }
    const planetSeen = { hasPlanet: !!art.planet, coloured: coloured / (disc.length / 28), moved: moved / (disc.length / 28), sky: skyLight / (sky.length / 4), light: quiet[0]!, fullLight: quiet[1]! };
    // THE WORDS OF THE END CARD: every row of ink on it, measured
    const rows = (window as unknown as { __inkRows: (ctx: CanvasRenderingContext2D) => InkRow[] }).__inkRows(card[1]);
    // WHERE THE PLANET'S DISC IS: the planet alone at full light, by its land (the halo is far dimmer)
    const whole = fg.getImageData(0, 0, 1080, 1920).data;
    let discTop = 1920;
    let discBottom = 0;
    let discLeft = 1080;
    let discRight = 0;
    for (let y = 0; y < 1920; y += 2) {
      let n = 0;
      for (let x = 0; x < 1080; x += 2) {
        const i = (y * 1080 + x) * 4;
        if (Math.max(whole[i]!, whole[i + 1]!, whole[i + 2]!) < 60) continue;
        n++;
        if (n >= 12) {
          discLeft = Math.min(discLeft, x);
          discRight = Math.max(discRight, x);
        }
      }
      if (n >= 12) {
        discTop = Math.min(discTop, y);
        discBottom = Math.max(discBottom, y);
      }
    }
    return { lines, corner, spread, planetSeen, rows, disc: { top: discTop, bottom: discBottom, left: discLeft, right: discRight }, model: PL.PLANET_DISC as { cx: number; cy: number; radius: number }, column: S.TEXT_COLUMN, boardMiddle: S.LAYOUT.board.cy as number, page, band: S.BAND as number };
  }, ROOT);
  for (const [name, line] of Object.entries(field.lines)) {
    let step = 0;
    for (let i = 1; i < line.length; i++) step = Math.max(step, Math.abs(line[i]! - line[i - 1]!));
    check(step <= 2.5, `${name}: the light changes by a hair from patch to patch, never in a step (biggest change ${step.toFixed(1)} levels)`);
  }
  const left = field.lines.downTheLeftEdge!;
  const right = field.lines.downTheRightEdge!;

  check(Math.max(...left) - Math.min(...left) >= 3, `the glow is there: the edge of the frame is lighter beside the board than far from it (${Math.min(...left).toFixed(1)} to ${Math.max(...left).toFixed(1)})`);
  // (the cards now stand straight under the board, so the glow is read beside it: the 16 px patches run from y = 240)
  const brightestAt = 240 + 16 * left.indexOf(Math.max(...left));
  check(Math.abs(brightestAt - field.boardMiddle) <= 260, `and brightest beside the board's own middle (at y = ${brightestAt}; the board's middle is ${field.boardMiddle})`);
  check(left.every((v, i) => Math.abs(v - right[i]!) <= 1.5), 'it is the same on the left as on the right');
  check(field.corner.every((v, i) => Math.abs(v! - [10, 10, 11][i]!) <= 5), `far from the board the frame is still the game's near-black (${field.corner.join(',')})`);
  // THE PAGE (owner, 2026-12-03)
  const markInk = field.page.ink.mark!;
  const nameInk = field.page.ink.name!;
  check(Math.abs((markInk.left + markInk.right) / 2 - 540) <= 2 && Math.abs((markInk.top + markInk.bottom) / 2 - field.band / 2) <= 2, `the mark is in the very middle of the band above the display (its ink is centred at ${((markInk.left + markInk.right) / 2).toFixed(1)}, ${((markInk.top + markInk.bottom) / 2).toFixed(1)}; the band's middle is 540, ${field.band / 2})`);
  check(Math.abs((nameInk.left + nameInk.right) / 2 - 540) <= 2 && Math.abs((nameInk.top + nameInk.bottom) / 2 - (1920 - field.band / 2)) <= 2, `the address is in the very middle of the same band under the cards (centred at ${((nameInk.left + nameInk.right) / 2).toFixed(1)}, ${((nameInk.top + nameInk.bottom) / 2).toFixed(1)}; the band's middle is 540, ${1920 - field.band / 2})`);
  check(nameInk.bottom - nameInk.top + 1 >= 36 && nameInk.bottom - nameInk.top + 1 <= 42, `and its capitals are a bit bigger than they were (${nameInk.bottom - nameInk.top + 1} px; they were 30)`);
  check(markInk.top === 1920 - 1 - nameInk.bottom || Math.abs(markInk.top + markInk.bottom - (1920 - nameInk.top + 1920 - nameInk.bottom)) <= 4 + Math.abs((markInk.bottom - markInk.top) - (nameInk.bottom - nameInk.top)), 'the page is symmetric: the mark is as far from the top as the address is from the bottom, by their middles');
  check(field.page.rim[0]! >= 150 && field.page.rim[1]! <= field.page.rim[0]! * 0.5, `the board's rim is lit while the player can move and a quiet trace once they have (brightness ${field.page.rim[0]!.toFixed(0)}, then ${field.page.rim[1]!.toFixed(0)})`);
  check(field.page.aqua[0]! >= 60 && field.page.aqua[1]! === 0, `the cards that can Bloom wear the Bloom's light before the move, and nothing does after it (${field.page.aqua[0]} pixels of it, then ${field.page.aqua[1]})`);

  // THE GAME'S FILM GRAIN IS ON TOP OF EVERYTHING (owner, 2026-12-02), the end card included
  for (const [name, value] of Object.entries(field.spread)) check(value >= 0.5 && value <= 6, `${name}: the film grain is there, and fine (pixel-to-pixel spread ${value.toFixed(2)} levels)`);
  const spreads = Object.values(field.spread);
  check(Math.max(...spreads) / Math.min(...spreads) <= 1.6, `and it is the same strength everywhere (${spreads.map((v) => v.toFixed(2)).join(', ')})`);

  // THE PLANET BEHIND THE END CARD (owner, 2026-12-02), drawn by the game's own renderer
  const seen = field.planetSeen;
  check(seen.hasPlanet, 'the end card has the game\'s planet behind it');
  check(seen.coloured >= 0.12, `the planet is a busy one: ${(seen.coloured * 100).toFixed(0)}% of the disc is coloured land`);
  // owner, 2026-12-02: "lower opacity than your screenshots, so it's a bit quieter"
  check(seen.fullLight >= 40 && seen.light <= seen.fullLight * 0.6 && seen.light >= seen.fullLight * 0.25, `and a quiet one, so the words lead: ${((seen.light / seen.fullLight) * 100).toFixed(0)}% as bright as the planet itself (${seen.light.toFixed(1)} of ${seen.fullLight.toFixed(1)})`);
  check(seen.moved >= 0.02, `and it turns (${(seen.moved * 100).toFixed(1)}% of the disc changes in 0.6 s)`);
  check(seen.sky <= 40, `with dark space around it (brightness ${seen.sky.toFixed(1)} in the corner)`);
  // THE END SCREEN IS ONE DESIGNED COLUMN (owner, 2026-12-03: "always nicely spaced out and aligned
  // and look very designed"; "group kanji logo, futasaku.com and small board big decisions, have it
  // centered in the planet, and then make the planet be in the centre of the screen vertically too,
  // and then open beta sign up now is centered vertically too in the space that's left under the
  // planet"). Five rows of ink: the mark, FUTASAKU.COM, the line's two rows, the foot.
  const rows = field.rows;
  check(rows.length === 5, `the end card is five rows of ink: mark, address, two rows of the line, foot (${rows.length})`);
  if (rows.length === 5) {
    const [mark, site, lineA, lineB, foot] = rows as [InkRow, InkRow, InkRow, InkRow, InkRow];
    const wide = (r: InkRow): number => r.right - r.left + 1;
    const mid = (r: InkRow): number => (r.left + r.right + 1) / 2;
    const flush = [mark, site, lineB, foot];
    check(flush.every((r) => Math.abs(wide(r) - field.column.width) <= 4), `ONE WIDTH: the mark, the address, the line's longer row and the foot are each as wide as the column, ${field.column.width} px (${flush.map(wide).join(', ')})`);
    check(Math.max(...flush.map((r) => r.left)) - Math.min(...flush.map((r) => r.left)) <= 3 && Math.max(...flush.map((r) => r.right)) - Math.min(...flush.map((r) => r.right)) <= 3, `so the block has two straight edges (left ${flush.map((r) => r.left).join(', ')}; right ${flush.map((r) => r.right).join(', ')})`);
    check(rows.every((r) => Math.abs(mid(r) - 540) <= 2), `every row is on the centre line (${rows.map((r) => mid(r).toFixed(1)).join(', ')})`);
    const gaps = [site.top - mark.bottom - 1, lineA.top - site.bottom - 1, lineB.top - lineA.bottom - 1];
    check(Math.max(...gaps) - Math.min(...gaps) <= 3 && gaps[0]! >= 40 && gaps[0]! <= 56, `ONE GAP: the same air between the mark, the address and each row of the line (${gaps.join(', ')} px)`);
    check(wide(lineA) < wide(lineB) && wide(site) > 700, 'the address is as wide as words may safely be, and the line\'s shorter row sits centred over its longer one');
    // ONE MIDDLE: the planet in the middle of the frame, the block in the middle of the planet
    const d = field.disc;
    // (the planet is lit from one side, so its lit land does not reach every edge of the disc alike)
    const m = field.model;
    check(Math.abs((d.top + d.bottom) / 2 - 960) <= 8 && Math.abs((d.left + d.right) / 2 - 540) <= 40, `the planet is in the middle of the screen (its lit land runs ${d.top} to ${d.bottom}, middle ${((d.top + d.bottom) / 2).toFixed(0)} of 960, and ${d.left} to ${d.right} across)`);
    check(m.cy === 960 && m.cx === 540 && Math.abs(d.bottom - (m.cy + m.radius)) <= 24 && Math.abs(d.top - (m.cy - m.radius)) <= 24, `where the painter believes it is (a disc of radius ${m.radius} about ${m.cx}, ${m.cy})`);
    const blockMid = (mark.top + lineB.bottom + 1) / 2;
    check(Math.abs(blockMid - (d.top + d.bottom) / 2) <= 8 && Math.abs(blockMid - 960) <= 4, `the mark, the address and the line are one group in the middle of the planet (the group's middle is at ${blockMid.toFixed(0)})`);
    check(mark.top > d.top + 40 && lineB.bottom < d.bottom - 40 && mark.left > d.left && mark.right < d.right, 'and the whole group stands on the planet');
    // the foot: one line, in the middle of the space left under the planet
    const space = (m.cy + m.radius + 1920) / 2;
    const footMid = (foot.top + foot.bottom + 1) / 2;
    check(foot.bottom - foot.top <= 44, `the foot is one line of letters with no hairline over it (${foot.bottom - foot.top} px tall)`);
    check(foot.top > m.cy + m.radius + 60 && Math.abs(footMid - space) <= 6, `and it stands in the middle of the space under the planet (its middle is at ${footMid.toFixed(0)}; the space runs ${m.cy + m.radius} to 1920, middle ${space.toFixed(0)})`);
  }

  // ---- A WON GAME'S TILE GOES TO THE PLANET (owner, 2026-12-02: "the board slowly transforms into a
  // tile and flies to the planet being placed there. And then the planet becomes the background")
  const won = await page.evaluate(async (root) => {
    const R = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/render.ts`);
    const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
    const P = await import(/* @vite-ignore */ `/@fs${root}src/studio/planner.ts`);
    const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
    const script = S.buildScript('comeback', P.momentsFor('comeback', lib.moments, new Set(), 0, { won: true }), { number: 1 });
    const art = await R.loadArt(script, 900);
    const e = script.endCard;
    const w = e.win as { gather: number; land: number; pullFrom: number; pullTo: number; words: number } | undefined;
    if (!w || !art.planet) return null;
    // (no named helper in here: see above) one list of pictures, each the frame at a time, without grain
    const times = { before: e.from - 40, early: e.from + w.gather * 0.12, melted: e.from + w.gather * 0.7, gathered: e.from + w.gather - 20, landed: e.from + w.land + 230, card: e.from + w.words + 1300, first: 0, last: script.durationMs - 1000 / 30 };
    const shots: Record<string, CanvasRenderingContext2D> = {};
    for (const [name, time, planet] of [...Object.entries(times).map(([k, v]) => [k, v, true] as const), ['gatheredAlone', times.gathered, false] as const, ['beforeAlone', times.before, false] as const, ['earlyAlone', times.early, false] as const, ['meltedAlone', times.melted, false] as const]) {
      const made = document.createElement('canvas');
      made.width = 1080;
      made.height = 1920;
      const ctx = made.getContext('2d')!;
      R.drawFrame(ctx, script, planet ? art : { ...art, planet: null }, time, { film: 0 });
      shots[name] = ctx;
    }
    // WHERE THE BOARD IS: with no planet behind it, everything lit in the board's band is the board
    const boxes: Record<string, { left: number; right: number; top: number; bottom: number }> = {};
    // HOW STRAIGHT ITS LEFT EDGE IS: down the middle third of its height, where a tile's edge is one
    // straight upright line and the board's own edge steps in and out with its hexes
    const wander: Record<string, number> = {};
    for (const name of ['beforeAlone', 'earlyAlone', 'meltedAlone', 'gatheredAlone']) {
      const d = shots[name]!.getImageData(0, 380, 1080, 1000).data;
      const box = { left: 1080, right: 0, top: 1920, bottom: 0 };
      const rows = new Array<number>(1000).fill(0);
      const cols = new Array<number>(1080).fill(0);
      for (let row = 0; row < 1000; row++) {
        for (let col = 0; col < 1080; col++) {
          const i = (row * 1080 + col) * 4;
          if (Math.max(d[i]!, d[i + 1]!, d[i + 2]!) < 70) continue;
          rows[row] = rows[row]! + 1;
          cols[col] = cols[col]! + 1;
        }
      }
      for (let row = 0; row < 1000; row++) if (rows[row]! >= 6) { box.top = Math.min(box.top, row + 380); box.bottom = Math.max(box.bottom, row + 380); }
      for (let col = 0; col < 1080; col++) if (cols[col]! >= 6) { box.left = Math.min(box.left, col); box.right = Math.max(box.right, col); }
      boxes[name] = box;
      const third = (box.bottom - box.top) / 3;
      let least = 1080;
      let most = 0;
      for (let row = Math.round(box.top + third * 1.1) - 380; row < Math.round(box.bottom - third * 1.1) - 380; row++) {
        let first = -1;
        let run = 0;
        for (let col = 0; col < 1080 && first < 0; col++) {
          const i = (row * 1080 + col) * 4;
          run = Math.max(d[i]!, d[i + 1]!, d[i + 2]!) >= 70 ? run + 1 : 0;
          // (two lit pixels in a row: the tile's bright rim is a hairline, and the picture just inside
          // it can be dark, so a longer run would skip the edge and find something further in)
          if (run >= 2) first = col - 1;
        }
        if (first < 0) continue;
        least = Math.min(least, first);
        most = Math.max(most, first);
      }
      wander[name] = most - least;
    }
    // HOW MUCH OF A PICTURE IS COLOURED LAND, and how bright it is
    const seen: Record<string, { coloured: number; light: number; corner: number }> = {};
    for (const name of ['gathered', 'landed', 'card']) {
      const d = shots[name]!.getImageData(0, 0, 1080, 1920).data;
      let coloured = 0;
      let light = 0;
      let n = 0;
      for (let i = 0; i < d.length; i += 4 * 11) {
        if (Math.max(d[i]!, d[i + 1]!, d[i + 2]!) - Math.min(d[i]!, d[i + 1]!, d[i + 2]!) >= 18) coloured++;
        light += (d[i]! + d[i + 1]! + d[i + 2]!) / 3;
        n++;
      }
      const far = shots[name]!.getImageData(4, 1700, 60, 60).data;
      let corner = 0;
      for (let i = 0; i < far.length; i += 4) corner += (far[i]! + far[i + 1]! + far[i + 2]!) / 3;
      seen[name] = { coloured: coloured / n, light: light / n, corner: corner / (far.length / 4) };
    }
    // THE TILE IS THEN ON THE PLANET: the planet itself, seen as it is at the landing, without the
    // player's tile and with it. They differ where the tile is and nowhere far from it.
    const P2 = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/planet.ts`);
    const pair: Uint8ClampedArray[] = [];
    for (const mine of [false, true]) {
      const made = document.createElement('canvas');
      made.width = 1080;
      made.height = 1920;
      const ctx = made.getContext('2d')!;
      art.planet.paint(ctx, { q: art.planet.landQ, zoom: art.planet.zoomFor(R.LANDING_TILE_PX), alpha: 1, mine, pulse: 0, drift: 0 });
      pair.push(ctx.getImageData(0, 0, 1080, 1920).data);
    }
    const disc = P2.PLANET_DISC as { cx: number; cy: number };
    let nearChanged = 0;
    let nearAll = 0;
    let farChanged = 0;
    let farAll = 0;
    for (let y = 0; y < 1920; y += 3) {
      for (let x = 0; x < 1080; x += 3) {
        const i = (y * 1080 + x) * 4;
        const far = Math.hypot(x - disc.cx, y - disc.cy);
        const changed = Math.abs(pair[0]![i]! - pair[1]![i]!) + Math.abs(pair[0]![i + 1]! - pair[1]![i + 1]!) + Math.abs(pair[0]![i + 2]! - pair[1]![i + 2]!) >= 30;
        if (far <= R.LANDING_TILE_PX * 0.42) { nearAll++; if (changed) nearChanged++; }
        else if (far >= R.LANDING_TILE_PX * 2.2) { farAll++; if (changed) farChanged++; }
      }
    }
    // the words on the card: its rows of ink
    const rows = (window as unknown as { __inkRows: (ctx: CanvasRenderingContext2D) => InkRow[] }).__inkRows(shots.card!);
    // THE PLAYER'S TILE IS STILL LIT on the whole planet: light of its own green under the line
    const cap = shots.card!.getImageData(390, 1270, 300, 180).data;
    let litTile = 0;
    for (let i = 0; i < cap.length; i += 4) if (cap[i + 1]! >= 150 && cap[i + 1]! - cap[i + 2]! >= 30 && cap[i + 1]! >= cap[i]!) litTile++;
    // and the clip still loops: its last frame is its first, to the pixel
    const a = shots.first!.getImageData(0, 0, 1080, 1920).data;
    const b = shots.last!.getImageData(0, 0, 1080, 1920).data;
    let worst = 0;
    for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i]! - b[i]!));
    return { boxes, wander, seen, tile: { near: nearChanged / nearAll, far: farChanged / farAll }, rows, litTile, worst, durationMs: script.durationMs, win: w, gathered: R.LANDING_TILE_PX };
  }, ROOT);
  check(!!won, 'a won Comeback clip ends on the planet');
  if (won) {
    const b0 = won.boxes.beforeAlone!;
    const b1 = won.boxes.gatheredAlone!;
    check(b0.right - b0.left >= 640, `before the ending the board is the board (${b0.right - b0.left} px wide)`);
    check(b1.right - b1.left <= 300 && b1.right - b1.left >= 200 && b1.bottom - b1.top <= 330 && b1.bottom - b1.top >= 230, `it gathers into one small six-sided tile (${b1.right - b1.left} by ${b1.bottom - b1.top} px)`);
    check(Math.abs((b1.left + b1.right) / 2 - 540) <= 8, `on the centre line (centred at ${((b1.left + b1.right) / 2).toFixed(0)})`);
    check(won.win.gather >= 1000, `slowly: it takes ${(won.win.gather / 1000).toFixed(2)} s to become a tile`);
    // owner, 2026-12-03: "make the transition from hex edges edge of the board into a smooth edges of the tile ... look great"
    check(won.wander.beforeAlone! >= 12 && won.wander.earlyAlone! >= 10, `the board's own edge is jagged: its left side steps in and out by ${won.wander.beforeAlone} px, and still by ${won.wander.earlyAlone} px as the ending begins`);
    check(won.wander.meltedAlone! <= 4 && won.wander.gatheredAlone! <= 4, `and it melts into the tile's straight edge well before the tile flies (${won.wander.meltedAlone} px at seven tenths of the way, ${won.wander.gatheredAlone} px at the end)`);
    const melted = won.boxes.meltedAlone!;
    check(melted.right - melted.left > b1.right - b1.left && melted.right - melted.left < b0.right - b0.left, `while it is still drawing itself together (${melted.right - melted.left} px wide then)`);
    check(won.seen.landed!.coloured >= 0.45, `when it lands the planet is close: ${(won.seen.landed!.coloured * 100).toFixed(0)}% of the frame is land`);
    check(won.tile.near >= 0.6 && won.tile.far <= 0.01, `the tile is then on the planet, in its place and nowhere else (${(won.tile.near * 100).toFixed(0)}% of the tile changed, ${(won.tile.far * 100).toFixed(2)}% far from it)`);
    check(won.seen.card!.corner <= 40 && won.seen.card!.coloured >= 0.05 && won.seen.card!.coloured < won.seen.landed!.coloured * 0.6, `then the view pulls back to the whole planet in dark space (${(won.seen.card!.coloured * 100).toFixed(0)}% of the frame is land)`);
    check(won.seen.card!.light <= won.seen.landed!.light * 0.55, `which is quieter behind the words (brightness ${won.seen.card!.light.toFixed(1)}, from ${won.seen.landed!.light.toFixed(1)} at the landing)`);
    check(won.rows.length === 5 && won.rows.filter((r) => Math.abs(r.right - r.left + 1 - 756) <= 4).length === 4, `and the card's words stand over it, the same five rows in the same column (${won.rows.length} rows)`);
    check(won.litTile >= 40, `with the player's tile still lit on it, under the words (${won.litTile} pixels of its light)`);
    check(won.worst === 0, `the clip still loops: its last frame is its first, pixel for pixel (worst difference ${won.worst})`);
    check(won.durationMs <= 24_000, `and it is ${(won.durationMs / 1000).toFixed(1)} s long, inside the format's length`);
  }

  // ---- A LOST GAME'S TILE IS TAKEN ON THE PLANET (owner, 2026-12-03: "when clip is lost, still make
  // the transition into the planet background in end screen smooth - and make it loose a tile rather
  // than grow ... reusing what we have, but make it loosing the tile on the planet")
  const lost = await page.evaluate(async (root) => {
    const R = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/render.ts`);
    const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
    const M = await import(/* @vite-ignore */ `/@fs${root}src/studio/moments.ts`);
    const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
    let script: { endCard: { from: number; win?: { gather: number; land: number; pullFrom: number; pullTo: number; words: number; lost?: boolean } }; durationMs: number } | null = null;
    for (const m of lib.moments as { story?: { kind: string } }[]) {
      if (!m.story) continue;
      const made = S.buildScript(M.storyTurns(m.story.kind) === 3 ? 'saga' : 'story', [m], { number: 1 });
      if (!made.endCard.win?.lost) continue;
      script = made;
      break;
    }
    if (!script) return null;
    const art = await R.loadArt(script, 900);
    const w = script.endCard.win!;
    if (!art.planet) return null;
    const from = script.endCard.from;
    const times = { coming: from + w.land - 420, taken: from + w.land + 240, gone: from + w.land + 1000, card: from + w.words + 1300, first: 0, last: script.durationMs - 1000 / 30 };
    const data: Record<string, Uint8ClampedArray> = {};
    for (const [name, time] of Object.entries(times)) {
      const made = document.createElement('canvas');
      made.width = 1080;
      made.height = 1920;
      const ctx = made.getContext('2d')!;
      R.drawFrame(ctx, script, art, time, { film: 0 });
      data[name] = ctx.getImageData(0, 0, 1080, 1920).data;
    }
    // the player's own light (its green), and the other side's red, counted over the whole frame
    const light: Record<string, number> = {};
    const red: Record<string, number> = {};
    for (const name of ['coming', 'taken', 'gone', 'card']) {
      const d = data[name]!;
      let g = 0;
      let r = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 1]! >= 170 && d[i + 1]! - d[i + 2]! >= 40 && d[i + 1]! - d[i]! >= 10) g++;
        if (d[i]! >= 170 && d[i + 1]! <= 110 && d[i + 2]! <= 100) r++;
      }
      light[name] = g;
      red[name] = r;
    }
    // the planet itself at the landing: with the player's tile, and with it taken
    const pair: Uint8ClampedArray[] = [];
    for (const taken of [false, true]) {
      const made = document.createElement('canvas');
      made.width = 1080;
      made.height = 1920;
      const ctx = made.getContext('2d')!;
      art.planet.paint(ctx, { q: art.planet.landQ, zoom: art.planet.zoomFor(R.LANDING_TILE_PX), alpha: 1, mine: !taken, taken, pulse: 0, drift: 0 });
      pair.push(ctx.getImageData(0, 0, 1080, 1920).data);
    }
    let nearChanged = 0;
    let nearAll = 0;
    let farChanged = 0;
    let farAll = 0;
    for (let y = 0; y < 1920; y += 3) {
      for (let x = 0; x < 1080; x += 3) {
        const i = (y * 1080 + x) * 4;
        const far = Math.hypot(x - 540, y - 960);
        const changed = Math.abs(pair[0]![i]! - pair[1]![i]!) + Math.abs(pair[0]![i + 1]! - pair[1]![i + 1]!) + Math.abs(pair[0]![i + 2]! - pair[1]![i + 2]!) >= 30;
        if (far <= R.LANDING_TILE_PX * 0.42) { nearAll++; if (changed) nearChanged++; }
        else if (far >= R.LANDING_TILE_PX * 2.2) { farAll++; if (changed) farChanged++; }
      }
    }
    let worst = 0;
    for (let i = 0; i < data.first!.length; i++) worst = Math.max(worst, Math.abs(data.first![i]! - data.last![i]!));
    return { light, red, tile: { near: nearChanged / nearAll, far: farChanged / farAll }, worst };
  }, ROOT);
  check(!!lost, 'a lost story ends on the planet too');
  if (lost) {
    check(lost.light.coming! >= 200, `as the view comes down, the player's tile is on the planet, lit (${lost.light.coming} pixels of its light)`);
    check(lost.red.taken! >= 60 && lost.light.taken! === 0, `the other tile lands on it: its light is out and one ring goes out in the other side's red (${lost.red.taken} red pixels, ${lost.light.taken} of the player's light)`);
    check(lost.tile.near >= 0.6 && lost.tile.far <= 0.01, `the tile is then the neighbouring land's, in its place and nowhere else (${(lost.tile.near * 100).toFixed(0)}% of the tile changed, ${(lost.tile.far * 100).toFixed(2)}% far from it)`);
    check(lost.red.gone! === 0 && lost.light.gone! === 0 && lost.red.card! === 0 && lost.light.card! === 0, `then nothing of it is left: no ring, no light, on the way back or behind the words (${lost.red.gone}, ${lost.light.gone}, ${lost.red.card}, ${lost.light.card})`);
    check(lost.worst === 0, `and the clip still loops: its last frame is its first, pixel for pixel (worst difference ${lost.worst})`);
  }

  // ---- EASY TO MAKE MORE OF THEM: "Won games first", and one tap to change a clip's ending
  const wp = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await wp.goto(`http://localhost:${port}/`);
  await wp.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
  // owner, 2026-12-03: "a filter that will narrow clips down to most exciting ones, so there's no wack
  // weak moves on it -- unless they're followed by a game changing move in either way"
  check(await wp.getByLabel('Exciting moves only').isChecked(), '"Exciting moves only" is there, and on from the start');
  const thrill = await wp.evaluate(async (root) => {
    const X = await import(/* @vite-ignore */ `/@fs${root}src/studio/excitement.ts`);
    const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
    const door = (window as unknown as { __studio: { plan: (n: number, saved: unknown, day: string, o: { exciting?: boolean }) => { clips: { format: string; momentIds: string[] }[] } } }).__studio;
    const out: Record<string, { clips: number; weak: number }> = {};
    const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
    let before = 0;
    for (const f of ['story', 'saga', 'howto']) for (const m of (lib.retired ?? []) as { id: string }[]) if (S.fits(f, [m]) === null && !X.exciting(m, f)) before++;
    out.before = { clips: 0, weak: before };
    for (const [name, exciting] of [['on', true], ['off', false]] as const) {
      const plan = door.plan(14, null, '2026-12-03', { exciting });
      let weak = 0;
      for (const clip of plan.clips) for (const id of clip.momentIds) if (!X.exciting((lib.moments as { id: string }[]).find((m) => m.id === id), clip.format)) weak++;
      out[name] = { clips: plan.clips.length, weak };
    }
    return out;
  }, ROOT);
  check(thrill.on!.clips >= 12 && thrill.on!.weak === 0, `with it on, a two-week plan has ${thrill.on!.clips} clips and none of them shows a weak move left hanging (${thrill.on!.weak})`);
  // OWNER CHANGED THE RULE (2026-12-11: "more exciting, more extreme"): the library now keeps the
  // exciting moments first and holds enough of them, so a plan has no weak move left to take out
  // even with the filter off. This used to say "with it off the same plan would hold some". That the
  // filter removes real moments is shown on those of the library before (saved apart as `retired`).
  check(thrill.off!.weak === 0, `with it off the plan holds ${thrill.off!.weak} such clips too: the library itself keeps none now`);
  check(thrill.before!.weak >= 10, `and the filter still takes something out: ${thrill.before!.weak} of the moments retired from the library before would not pass it`);
  await openRecipe(wp);
  await wp.getByLabel('Won games first').check();
  await choose(wp, 'How many', '7');
  await wp.click('.st-generate');
  await allReady(wp, 7);
  // (the card says "won"; the open clip's own line says where it ends)
  const wonLabels = (await wp.locator('.st-card-label').allTextContents()).filter((l) => /· won/.test(l));
  check(wonLabels.length >= 4, `with "Won games first" a week has ${wonLabels.length} clips that end on the planet`);
  await wp.locator('.st-card.ready', { hasText: '· won' }).first().locator('canvas').click();
  await wp.waitForSelector('.st-detail-title');
  await clipReady(wp);
  check(/ends on the planet/.test((await wp.textContent('.st-side-facts')) ?? ''), 'the open clip says in one line that it ends on the planet');
  const toggle = wp.getByRole('button', { name: /^Ending: / });
  check((await toggle.textContent()) === 'Ending: tile to the planet', 'a won clip says how it ends');
  await toggle.click();
  await wp.waitForFunction(() => !/ends on the planet/.test(document.querySelector('.st-side-facts')?.textContent ?? ''), null, { timeout: 60_000 });
  check((await wp.getByRole('button', { name: /^Ending: / }).textContent()) === 'Ending: plain card', 'one tap gives it the plain card instead');
  await wp.getByRole('button', { name: /^Ending: / }).click();
  await wp.waitForFunction(() => /ends on the planet/.test(document.querySelector('.st-side-facts')?.textContent ?? ''), null, { timeout: 60_000 });
  check(true, 'and one more puts the planet ending back');
  // ---- THE SPEED OF A CLIP (owner, 2026-12-03: "to be able to control the speed")
  const speedButton = wp.getByRole('button', { name: /^Speed: / });
  check((await speedButton.textContent()) === 'Speed: Normal speed', 'a clip plays at the usual speed until told otherwise');
  const lengthLine = async (): Promise<string> => (await wp.locator('.st-checks li', { hasText: /^. Between/ }).textContent()) ?? '';
  const usual = Number(/([\d.]+) s(?:\.| at)/.exec(await lengthLine())?.[1]);
  await speedButton.click();
  check((await wp.getByRole('button', { name: /^Speed: / }).textContent()) === 'Speed: Faster (1.25×)', 'one tap steps to the next speed');
  const faster = await lengthLine();
  check(/at 1\.25× speed/.test(faster) && Math.abs(Number(/([\d.]+) s(?:\.| at)/.exec(faster)?.[1]) - usual / 1.25) <= 0.11, `and the pre-flight check gives the clip's length at that speed (${faster.trim()}; it was ${usual} s)`);
  check((await wp.locator('.st-checks li.bad').count()) === 0, 'which is still all clear');
  check((await chosen(wp, 'Speed')) === '1.25', 'the same speed is set for every clip, in the row of options too');
  await wp.click('.st-close');
  check((await offered(wp, 'Speed')).join(' | ') === 'Slower (0.75×) | Normal speed | Faster (1.25×) | Fastest (1.5×)', 'the page offers four speeds');
  await choose(wp, 'Speed', '1');
  // ---- CLIPS OF ONE, TWO OR THREE MOVES (owner, 2026-12-03: "an option in studio to generate 1, 2 or 3 moves clips")
  check((await offered(wp, 'Moves in a clip')).join(' | ') === 'Any number of moves | 1 move | 2 moves | 3 moves', 'the page asks how many moves a clip shows');
  await openRecipe(wp);
  await wp.getByLabel('Won games first').uncheck();
  for (const [moves, name] of [['3', 'Three Turns'], ['2', 'Two Turns']] as const) {
    await choose(wp, 'Moves in a clip', moves);
    await choose(wp, 'How many', '3');
    await wp.click('.st-generate');
    await wp.waitForFunction((want) => {
      const made = [...document.querySelectorAll('.st-card-label')].map((l) => l.textContent ?? '');
      return made.length === 3 && made.every((l) => l.includes(want)) && document.querySelectorAll('.st-card.ready').length === 3;
    }, name, { timeout: 180_000 });
    check(true, `"${moves} moves" makes every clip a ${name} clip`);
  }
  await choose(wp, 'Moves in a clip', '1');
  await choose(wp, 'How many', '7');
  await wp.click('.st-generate');
  await allReady(wp, 7);
  const oneMove = await wp.locator('.st-card-label').allTextContents();
  check(oneMove.length === 7 && !oneMove.some((l) => /Two Turns|Three Turns/.test(l)), `"1 move" makes a mixed week with no Two Turns or Three Turns clip (${oneMove.length} clips)`);
  await choose(wp, 'Format', 'spot');
  check((await wp.locator(group('Moves in a clip')).getAttribute('aria-disabled')) === 'true', 'and where one format is chosen, the format says how many moves it is');
  await wp.close();

  for (const seam of seams) check(seam.worst === 0, `${seam.format}: the last frame is the first frame, pixel for pixel, at every speed (worst difference ${seam.worst})`);
  check(seams.length === 10, 'all ten formats were checked for their loop');

  // ---- SHARE TO TIKTOK OR INSTAGRAM (owner: "so I can post straight away without downloading";
  // 2026-12-06: "taping export mp4 or share to TikTok doesn't do anything. We also need an instagram
  // button") -----------------------------------------------------------------------------------------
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
  await choose(sp, 'Format', 'flip');
  await choose(sp, 'How many', '1');
  await sp.click('.st-generate');
  await sp.waitForFunction(() => document.querySelectorAll('.st-card.ready').length >= 1, null, { timeout: 120_000 });
  await sp.click('.st-card.ready canvas');
  await sp.waitForSelector('.st-share');
  check((await sp.textContent('.st-share[data-target="tiktok"]')) === 'Share to TikTok', 'the detail view has a Share to TikTok button');
  check((await sp.textContent('.st-share[data-target="ig"]')) === 'Share to Instagram', 'and a Share to Instagram button beside it');
  check(await sp.locator('.st-sharebar').evaluate((el) => getComputedStyle(el).position === 'sticky'), 'on a phone the share bar stays at the foot of the screen');
  await sp.click('.st-share[data-target="tiktok"]');
  // THE BUG THE OWNER MET: the first tap's work used to be reported behind the open panel. Within
  // seconds the tapped button and the panel's own line say the video is being made, and the line is
  // on screen, not covered.
  await sp.waitForFunction(() => /Making the video/.test(document.querySelector('.st-share[data-target="tiktok"]')?.textContent ?? ''), null, { timeout: 20_000 });
  const lineSeen = await sp.locator('.st-share-line').evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { text: el.textContent ?? '', visible: r.height > 0 && r.bottom <= innerHeight && r.top >= 0 && !!hit && (hit === el || el.contains(hit)) };
  });
  check(lineSeen.visible && /Making the video/.test(lineSeen.text), `the first tap shows its progress at once, in the panel, on screen ("${lineSeen.text}")`);
  await sp.waitForFunction(() => document.querySelector('.st-share[data-target="tiktok"]')?.textContent === 'Share now: TikTok', null, { timeout: 900_000 }).catch(async (err: unknown) => {
    throw new Error(`the video was never ready to share (panel says: ${await sp.textContent('.st-share-line')}): ${String(err)}`);
  });
  check((await sp.textContent('.st-share[data-target="ig"]')) === 'Share now: Instagram', 'the one video is ready for both apps');
  check((await sp.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared.length)) === 0, 'the first tap only makes the video');
  check(/#futasaku/.test(await sp.evaluate(() => navigator.clipboard.readText())), 'the first tap copied the caption and hashtags, while the tap still counted');
  await sp.click('.st-share[data-target="tiktok"]');
  await sp.waitForFunction(() => (window as unknown as { __shared: unknown[] }).__shared.length === 1, null, { timeout: 20_000 });
  const shared = await sp.evaluate(() => (window as unknown as { __shared: { keys: string[]; n: number; name: string; type: string; size: number }[] }).__shared[0]!);
  check(shared.n === 1 && /^f\d{3}\.mp4$/.test(shared.name) && shared.type === 'video/mp4' && shared.size > 500_000, `the second tap hands the share sheet one real MP4 (${shared.name}, ${shared.size} bytes)`);
  check(shared.keys.join() === 'files', 'and nothing but the video, so every app in the sheet accepts it');
  await sp.waitForFunction(() => /Logged as posted on TikTok/.test(document.querySelector('.st-sharebar')?.textContent ?? ''), null, { timeout: 10_000 });
  // Instagram takes the same video at once: nothing is made again
  await sp.click('.st-share[data-target="ig"]');
  await sp.waitForFunction(() => (window as unknown as { __shared: unknown[] }).__shared.length === 2, null, { timeout: 5_000 });
  const sharedIg = await sp.evaluate(() => (window as unknown as { __shared: { name: string; size: number }[] }).__shared[1]!);
  check(sharedIg.name === shared.name && sharedIg.size === shared.size, `Instagram is handed the same video, without making it again (${sharedIg.name})`);
  await sp.waitForFunction(() => /Logged as posted on TikTok and Instagram/.test(document.querySelector('.st-sharebar')?.textContent ?? ''), null, { timeout: 10_000 });
  const log = await sp.evaluate(() => JSON.parse(localStorage['futasaku.studio.v1'] ?? '{}') as { posts?: { clipId: string; platform: string }[] });
  check(log.posts?.length === 2 && log.posts.map((p) => p.platform).join() === 'tiktok,ig' && log.posts.every((p) => p.clipId + '.mp4' === shared.name), 'the clip is logged as posted on TikTok and on Instagram today');
  await phone.close();

  // a computer whose browser has no share sheet for files: the video is saved, the caption copied,
  // and TikTok's own upload page opened (the page is never loaded here: the test stays offline)
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await desk.grantPermissions(['clipboard-read', 'clipboard-write']);
  const asked: string[] = [];
  await desk.route(/tiktok\.com|instagram\.com/, (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  const dp = await desk.newPage();
  await dp.goto(`http://localhost:${port}/`);
  await dp.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
  await choose(dp, 'Format', 'flip');
  await choose(dp, 'How many', '1');
  await dp.click('.st-generate');
  await dp.waitForFunction(() => document.querySelectorAll('.st-card.ready').length >= 1, null, { timeout: 120_000 });
  await dp.click('.st-card.ready canvas');
  await dp.waitForSelector('.st-share');
  await dp.click('.st-share[data-target="tiktok"]');
  // (GitHub's small machine makes about one frame a second: the same generous wait as on the phone page)
  await dp.waitForFunction(() => document.querySelector('.st-share[data-target="tiktok"]')?.textContent === 'Post on TikTok', null, { timeout: 900_000 });
  const [, saved] = await Promise.all([dp.waitForEvent('popup'), dp.waitForEvent('download'), dp.click('.st-share[data-target="tiktok"]')]);
  await dp.waitForFunction(() => /upload page is open/.test(document.querySelector('.st-share-line')?.textContent ?? ''), null, { timeout: 10_000 });
  check(asked.some((u) => u.startsWith('https://www.tiktok.com/upload')), `without a share sheet, TikTok's upload page is opened in a new tab (${asked[0] ?? 'nothing asked'})`);
  check(/^f\d{3}\.mp4$/.test(saved.suggestedFilename()), `and the video is saved for it (${saved.suggestedFilename()})`);
  check(/#futasaku/.test(await dp.evaluate(() => navigator.clipboard.readText())), 'with the caption on the clipboard');
  // Instagram on a computer: the same video saved again, and Instagram opened (it has no upload address)
  const [, savedIg] = await Promise.all([dp.waitForEvent('popup'), dp.waitForEvent('download'), dp.click('.st-share[data-target="ig"]')]);
  await dp.waitForFunction(() => /Instagram is open/.test(document.querySelector('.st-share-line')?.textContent ?? ''), null, { timeout: 10_000 });
  check(asked.some((u) => u.startsWith('https://www.instagram.com/')), `Instagram is opened in a new tab (${asked.join(', ')})`);
  check(savedIg.suggestedFilename() === saved.suggestedFilename(), 'with the same video saved for it');
  await desk.close();

  // ---- CLIPS THAT SHOW OFF AN EARNED SET (owner, 2026-12-06, clip idea 4) --------------------
  // The same clip twice: in Garden, and with you in Dune. The board must really change, and the end
  // card's foot must say how the set is earned, at the same width as the foot it replaces.
  check(await page.getByLabel('New sets').isChecked(), '"New sets" is on: the sets are live in the game (0.9, 2026-12-08)');
  const dressed = await page.evaluate(async (root) => {
    const R = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/render.ts`);
    const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
    const P = await import(/* @vite-ignore */ `/@fs${root}src/studio/planner.ts`);
    const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
    const moments = P.momentsFor('spot', lib.moments, new Set(), 0);
    const boards: Uint8ClampedArray[] = [];
    const feet: InkRow[][] = [];
    for (const set of [null, 'dune']) {
      const script = S.buildScript('spot', moments, { number: 3, planetEnding: false, set });
      const art = await R.loadArt(script, 900);
      const c = document.createElement('canvas');
      c.width = 1080;
      c.height = 1920;
      const g = c.getContext('2d')!;
      R.drawFrame(g, script, art, 0, { film: 0 });
      boards.push(g.getImageData(40, 420, 1000, 1030).data);
      R.drawFrame(g, script, art, Math.min(script.endCard.from + 1400, script.endCard.to - 400), { film: 0 });
      feet.push((window as unknown as { __inkRows: (ctx: CanvasRenderingContext2D) => InkRow[] }).__inkRows(g));
    }
    let changed = 0;
    for (let i = 0; i < boards[0]!.length; i += 4) if (Math.abs(boards[0]![i]! - boards[1]![i]!) + Math.abs(boards[0]![i + 1]! - boards[1]![i + 1]!) + Math.abs(boards[0]![i + 2]! - boards[1]![i + 2]!) > 90) changed++;
    return { changed: changed / (boards[0]!.length / 4), plain: feet[0]!, set: feet[1]!, mode: S.buildScript('spot', moments, { number: 3, planetEnding: false }).endCard.mode as string, column: S.TEXT_COLUMN.width as number };
  }, ROOT);
  check(dressed.changed > 0.02, `with a set, your side of the board really wears it (${(dressed.changed * 100).toFixed(1)}% of the board's picture changes)`);
  if (dressed.mode === 'full') {
    const footPlain = dressed.plain.at(-1)!;
    const footSet = dressed.set.at(-1)!;
    check(dressed.plain.length === dressed.set.length, `the end card keeps its rows (${dressed.plain.length} and ${dressed.set.length})`);
    check(Math.abs(footSet.right - footSet.left - (footPlain.right - footPlain.left)) <= 6 && Math.abs(footSet.right - footSet.left + 1 - dressed.column) <= 8, `the set's foot is as wide as the block, like the foot it replaces (${footSet.right - footSet.left + 1} px, ${footPlain.right - footPlain.left + 1} px)`);
    check(Math.abs((footSet.top + footSet.bottom) / 2 - (footPlain.top + footPlain.bottom) / 2) <= 3 && Math.abs(footSet.bottom - footSet.top - (footPlain.bottom - footPlain.top)) <= 6, `and stands in the same place at about the same size (${footSet.top}-${footSet.bottom} against ${footPlain.top}-${footPlain.bottom})`);
    for (const [i, row] of dressed.plain.slice(0, -1).entries()) check(Math.abs(row.top - dressed.set[i]!.top) <= 1 && Math.abs(row.bottom - dressed.set[i]!.bottom) <= 1, `row ${i + 1} of the card does not move for it`);
  }

  // ---- SIX WAYS TO FEEL LIKE FUTASAKU (owner, 2026-12-09: "do 2, 4, 5, 6, 7 and 8"; defaults the
  // owner agreed: page sounds on, "Play FUTASAKU" opens the game in a new tab, the showcase starts
  // with How to Play) ---------------------------------------------------------------------------------
  {
    type PageNow = { plays: number; soundStarted: boolean; reel: { index: number; count: number; playing: boolean; format: string | null; sound: boolean }; reelOpen: boolean; gridOpen: boolean };
    const now = (p: Page): Promise<PageNow> => p.evaluate(() => (window as unknown as { __studio: { page: () => PageNow } }).__studio.page());
    const hand = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await hand.grantPermissions(['clipboard-read', 'clipboard-write']);
    const hp = await hand.newPage();
    const handErrors: string[] = [];
    hp.on('pageerror', (e) => handErrors.push(e.message));

    // 6. A RECIPE LINK opens the studio with its choices, and then the address is tidy again
    await hp.goto(`http://localhost:${port}/?make=flip&n=3&won=1&speed=1.25`);
    await hp.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
    check((await chosen(hp, 'Format')) === 'flip' && (await chosen(hp, 'How many')) === '3' && (await chosen(hp, 'Speed')) === '1.25', 'a recipe link sets the format, the count and the speed');
    check(await hp.getByLabel('Won games first').isChecked(), 'and its switches');
    check(new URL(hp.url()).search === '', `and the address keeps nothing of it once applied (${hp.url()})`);
    check(/Opened with a shared recipe/.test((await hp.textContent('.st-status')) ?? ''), 'the page says it opened a shared recipe');
    let seen = await now(hp);
    check(seen.plays === 0 && !seen.soundStarted, 'no sound before a tap, even with a link that sets things up');

    // 2. THE FORMATS ARE A HAND OF THE GAME'S CARDS, each with its own face (under "Change")
    check(await hp.locator('.st-recipe').isHidden(), 'the choices stay folded away, even for a shared recipe');
    check(/Satisfying Flip/.test((await hp.textContent('.st-recipe-line')) ?? '') && (await hp.textContent('.st-generate')) === 'Generate 3 clips', 'one line and the key say what the recipe will make');
    await openRecipe(hp);
    const faces = await hp.$$eval('.st-hand .st-card-key', (keys) => keys.map((k) => {
      const face = k.querySelector<HTMLElement>('.st-card-face');
      const css = face ? getComputedStyle(face) : null;
      return { value: k.getAttribute('data-value'), role: k.getAttribute('role'), art: css ? `${css.backgroundImage} ${css.backgroundPosition}` : '', name: k.querySelector('.st-card-key-name')?.textContent ?? '', h: (k as HTMLElement).getBoundingClientRect().height };
    }));
    check(faces.length >= 10 && faces.every((f) => f.role === 'radio' && /url\(/.test(f.art) && f.name.length > 0), `every format is a card key with a picture and its name (${faces.length})`);
    check(new Set(faces.map((f) => f.art)).size === faces.length, 'and no two formats wear the same card');
    check(faces.every((f) => f.h >= 44), 'each card is at least a finger tall');

    // 6. "Copy recipe link" copies exactly these choices
    await hp.click('.st-link-key');
    const copied = await hp.evaluate(() => navigator.clipboard.readText());
    check(/[?&]make=flip(&|$)/.test(copied) && /[?&]n=3(&|$)/.test(copied) && /[?&]speed=1\.25(&|$)/.test(copied) && /[?&]won=1(&|$)/.test(copied), `"Copy recipe link" copies the recipe (${copied})`);
    seen = await now(hp);
    check(seen.soundStarted && seen.plays >= 1, `a tap opens the page's sounds and the keys click (${seen.plays})`);

    // 8. GENERATE DEALS THE CLIPS IN like a hand, and the dealing finishes
    await choose(hp, 'Format', 'comeback');
    const before = (await now(hp)).plays;
    await hp.click('.st-generate');
    await hp.waitForFunction(() => document.querySelectorAll('.st-card').length === 3, null, { timeout: 60_000 });
    await hp.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 4_000 });
    check(true, 'the clips are dealt in and every deal animation ends (nothing keeps running)');
    seen = await now(hp);
    check(seen.plays - before >= 4, `each dealt clip makes the game's deal sound, and a last "done" (${seen.plays - before} sounds)`);

    // 5. "Sound off" means silence
    await hp.click('.st-sound-key');
    const quiet = (await now(hp)).plays;
    await choose(hp, 'Format', 'flip');
    await choose(hp, 'Format', 'comeback');
    check((await now(hp)).plays === quiet && (await hp.getAttribute('.st-sound-key', 'aria-pressed')) === 'false', 'with Sound off the keys make no sound');
    await hp.click('.st-sound-key');

    // 7. THE PROFILE GRID: the newest clip top-left, each cut to the middle 3:4, blanks after
    await hp.getByRole('button', { name: 'Profile grid' }).click();
    await hp.waitForFunction(() => document.querySelectorAll('.st-grid-cell.ready').length === 3, null, { timeout: 60_000 });
    const cells = await hp.$$eval('.st-grid-cell', (cs) => cs.map((c) => c.getAttribute('aria-label')));
    check(JSON.stringify(cells) === JSON.stringify(['Cover of C003', 'Cover of C002', 'Cover of C001']), `the grid shows the newest clip first (${cells.join(', ')})`);
    check((await hp.locator('.st-grid-blank').count()) === 0, 'three clips are one full row: no empty places (a short row would end in dark ones, as a profile shows it)');
    const lit = await hp.$eval('.st-grid-cell', (c) => {
      const cv = c as HTMLCanvasElement;
      const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
      const seen = new Set<number>();
      for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
      return seen.size;
    });
    check(lit > 200, `a grid cell is the real cover (${lit} colours sampled)`);
    await hp.keyboard.press('Escape');
    check(!(await now(hp)).gridOpen, 'Escape closes the grid');

    // 4. THE SHOWCASE: How to Play first, playing, and a way into the game
    await hp.getByRole('button', { name: 'Play all' }).click();
    await hp.waitForFunction(() => (window as unknown as { __studio: { page: () => PageNow } }).__studio.page().reel.playing, null, { timeout: 60_000 });
    seen = await now(hp);
    check(seen.reelOpen && seen.reel.format === 'howto' && seen.reel.count >= 2, `the showcase opens on How to Play (${seen.reel.format}, ${seen.reel.count} clips)`);
    const play = hp.locator('.st-reel-play');
    check((await play.getAttribute('href')) === 'https://futasaku.com/?from=studio' && (await play.getAttribute('target')) === '_blank' && /noopener/.test((await play.getAttribute('rel')) ?? ''), '"Play FUTASAKU" opens the game in a new tab, counted as a visit from the studio');
    const box = await play.boundingBox();
    check(!!box && box.y + box.height <= 844, `on a phone "Play FUTASAKU" is on the first screen (its bottom at ${box ? Math.round(box.y + box.height) : '?'} of 844)`);
    const shown = await hp.$eval('.st-reel-screen', (c) => {
      const cv = c as HTMLCanvasElement;
      const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
      const seen = new Set<number>();
      for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
      return seen.size;
    });
    check(shown > 200, `the showcase's phone shows the clip (${shown} colours sampled)`);
    await hp.keyboard.press('ArrowRight');
    check((await now(hp)).reel.index === 1, 'the arrow keys move to the next clip');
    await hp.keyboard.press('Escape');
    check(!(await now(hp)).reelOpen, 'Escape closes the showcase');

    // 8. "What is FUTASAKU?" opens the same showcase with the starter clips
    await hp.click('.st-what-key');
    await hp.waitForFunction(() => (window as unknown as { __studio: { page: () => PageNow } }).__studio.page().reel.playing, null, { timeout: 60_000 });
    check((await now(hp)).reel.format === 'howto', '"What is FUTASAKU?" opens the showcase on How to Play');
    await hp.click('.st-reel .st-close');
    check(!(await now(hp)).reelOpen, 'its Close key closes it');

    // the smallest phone: nothing sideways, on the page or in the showcase
    await hp.setViewportSize({ width: 320, height: 640 });
    check(await hp.evaluate(() => document.documentElement.scrollWidth <= 320), 'at 320 px wide the page does not scroll sideways');
    await hp.click('.st-what-key');
    check(await hp.evaluate(() => document.documentElement.scrollWidth <= 320 && document.querySelector('.st-reel')!.scrollWidth <= 320), 'nor does the showcase');
    await hp.keyboard.press('Escape');

    // 4. `?show`: straight into the showcase, still silent until a tap
    const sh = await hand.newPage();
    sh.on('pageerror', (e) => handErrors.push(e.message));
    await sh.goto(`http://localhost:${port}/?show`);
    await sh.waitForFunction(() => (window as unknown as { __studio?: { page?: () => PageNow } }).__studio?.page?.().reel.playing, null, { timeout: 90_000 });
    const opened = await now(sh);
    check(opened.reelOpen && opened.reel.format === 'howto' && opened.plays === 0, 'a link ending in ?show opens straight into the showcase, on How to Play, with no sound before a tap');
    check(handErrors.length === 0, `no page errors in the six additions (${handErrors.join(' | ')})`);
    await hand.close();
  }

  // ---- THE FINAL PAGE (owner, 2026-12-09: "when generating clip and previewing it's ultra laggy at
  // first. Make it load intentionally to load it up until smooth 60 video. Make 'generate clips' be the
  // first visible thing, but lowkey ... there's too much text") ------------------------------------
  {
    type Final = { loading: boolean; clockOn: boolean; gallery: { rate: number | null; cards: number; clock: number; made: number; of: number }; clip: { open: boolean; ready: boolean; playing: boolean; rate: number; width: number; time: number } };
    const now = (p: Page): Promise<Final> => p.evaluate(() => (window as unknown as { __studio: { page: () => Final } }).__studio.page());
    const opened = async (p: Page): Promise<void> => {
      await p.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
    };
    const sideways = (p: Page): Promise<number> => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const last = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const fp = await last.newPage();
    const finalErrors: string[] = [];
    fp.on('pageerror', (e) => finalErrors.push(e.message));
    await fp.goto(`http://localhost:${port}/`);
    await opened(fp);

    // GENERATE FIRST, QUIET; almost no words; the choices folded away
    const first = await fp.evaluate(() => {
      const view = document.querySelector<HTMLElement>('.st-view:not([hidden])')!;
      const keys = [...view.querySelectorAll<HTMLElement>('button')].filter((b) => b.offsetParent);
      const g = document.querySelector<HTMLElement>('.st-generate')!;
      return { firstKey: keys[0]?.className ?? '', primary: g.classList.contains('primary'), top: g.getBoundingClientRect().top, height: g.getBoundingClientRect().height, words: (document.querySelector<HTMLElement>('#studio')!.innerText.match(/\S+/g) ?? []).length, shown: keys.length };
    });
    check(/st-generate/.test(first.firstKey) && !first.primary, 'Generate is the first key of the page, and a quiet one (not the lit key)');
    check(first.top < 844 / 3 && first.height >= 44, `it sits in the top third of a phone, a finger tall (${Math.round(first.top)} px down)`);
    check(first.words <= 30, `the page opens with almost no words (${first.words})`);
    check(first.shown === 2 && (await fp.locator('.st-recipe').isHidden()), 'under it, one line and "Options"; every choice stays folded away');
    check((await sideways(fp)) === 0, 'nothing scrolls sideways');
    check(!(await now(fp)).clockOn, 'with nothing to show, nothing ticks');
    await fp.click('.st-change-key');
    check(await fp.locator('.st-recipe').isVisible() && (await fp.textContent('.st-change-key')) === 'Done' && (await fp.getAttribute('.st-change-key', 'aria-expanded')) === 'true', '"Options" opens the choices, and says so');
    await fp.click('.st-change-key');
    check(await fp.locator('.st-recipe').isHidden(), 'and "Done" folds them away again');

    // LOADING IS A STATE: the clips are dealt face down, made one by one, and nothing plays meanwhile
    await choose(fp, 'How many', '14');
    await fp.click('.st-change-key');
    await fp.click('.st-generate');
    await fp.waitForFunction(() => document.querySelectorAll('.st-card').length === 14, null, { timeout: 60_000 });
    const dealt = await fp.evaluate(() => ({ busy: document.querySelectorAll('.st-card[aria-busy="true"]').length, ready: document.querySelectorAll('.st-card.ready').length, back: getComputedStyle(document.querySelector('.st-phone-open')!).backgroundImage }));
    check(dealt.busy >= 13 && /url\(/.test(dealt.back), `the clips arrive face down, on the game's card back (${dealt.busy} waiting, ${dealt.ready} ready)`);
    let moved = 0;
    let sampled = 0;
    let said = '';
    for (;;) {
      // one look reads both "is it loading" and the key's words: read in two steps, the page could
      // finish between them and the words of the finished page were taken for the loading ones
      const at = await fp.evaluate(() => ({
        ...(window as unknown as { __studio: { page: () => Final } }).__studio.page(),
        key: document.querySelector('.st-generate')?.textContent ?? '',
      }));
      if (!at.loading && at.gallery.made >= 1) break;
      if (at.loading) {
        sampled++;
        if (at.gallery.clock > 0) moved++;
        said = at.key || said;
      }
      await fp.waitForTimeout(150);
    }
    check(sampled >= 3 && moved === 0, `while clips are being made, no preview plays (${sampled} looks, ${moved} moving)`);
    check(/^Dealing \d+ of \d+$/.test(said), `and the key says how far along it is ("${said}")`);
    const after = await now(fp);
    check(after.gallery.made >= 1 && after.gallery.made < 14, `only the clips near the screen were made (${after.gallery.made} of 14)`);
    // OWNER CHANGED THE PAGE (2026-12-11, "make it very easy to refresh the moments"): with clips on the
    // page the key now offers NEW ones; it read "Generate 14 clips" here before.
    check((await fp.textContent('.st-generate')) === 'Generate 14 new clips', 'when they are in, the key is Generate again, and offers new clips');
    await fp.waitForFunction(() => (window as unknown as { __studio: { page: () => Final } }).__studio.page().gallery.clock > 300, null, { timeout: 30_000 });
    const playing = await now(fp);
    check(playing.gallery.rate === 60 || playing.gallery.rate === 30, `then they play, at the rate this device holds (${playing.gallery.rate} a second, ${playing.gallery.cards} at once)`);
    check((await sideways(fp)) === 0, 'the gallery does not scroll sideways');
    // the ones further down are made when they come near
    await fp.evaluate(() => document.querySelector('.st-card:last-child')!.scrollIntoView({ block: 'center' }));
    await fp.waitForFunction(() => document.querySelector('.st-card:last-child')!.classList.contains('ready'), null, { timeout: 240_000 });
    check(true, 'a clip further down is made when it is scrolled to');
    await fp.evaluate(() => window.scrollTo(0, 0));
    await fp.waitForFunction(() => !(window as unknown as { __studio: { page: () => Final } }).__studio.page().loading, null, { timeout: 240_000 });

    // A CLIP OPENS ON ITS COVER, LOADS, THEN PLAYS
    const firstCard = fp.locator('.st-card.ready .st-phone-open').first();
    check((await firstCard.evaluate((b) => b.tagName)) === 'BUTTON' && /^Open [A-Z]\d{3}, /.test((await firstCard.getAttribute('aria-label')) ?? ''), 'a clip is a real key with a name');
    await firstCard.click();
    await fp.waitForSelector('.st-detail:not([hidden])');
    const opening = await fp.evaluate(() => {
      const d = document.querySelector<HTMLElement>('.st-detail')!;
      const bar = d.querySelector<HTMLElement>('.st-load')!;
      return { role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), loading: d.classList.contains('loading'), bar: bar.getAttribute('role'), focus: document.activeElement?.className ?? '' };
    });
    const early = await now(fp);
    check(opening.role === 'dialog' && opening.modal === 'true', 'the open clip is a dialog');
    check(opening.bar === 'progressbar' && (early.clip.ready || (opening.loading && early.clip.time === 0)), 'it shows that it is loading, and does not play yet');
    check(/st-play-key/.test(opening.focus), 'the keyboard starts on Play');
    await clipReady(fp);
    const ready = await now(fp);
    check(ready.clip.playing && (ready.clip.rate === 60 || ready.clip.rate === 30) && (ready.clip.width === 720 || ready.clip.width === 540), `once loaded it plays, at ${ready.clip.rate} a second and ${ready.clip.width} wide`);
    check(!(await fp.locator('.st-detail').evaluate((d) => d.classList.contains('loading'))), 'and the loading line is gone');
    const t1 = (await now(fp)).clip.time;
    await fp.waitForTimeout(900);
    const t2 = (await now(fp)).clip.time;
    check(t2 > t1, `the clip moves (${Math.round(t1)} to ${Math.round(t2)} ms)`);
    check((await fp.locator('.st-side-facts').textContent())!.split(' · ').length >= 3, 'what the clip is fits one line');
    const folds = await fp.$$eval('.st-detail details.st-fold', (ds) => ds.map((d) => ({ id: d.getAttribute('data-fold'), open: (d as HTMLDetailsElement).open })));
    check(folds.map((f) => f.id).join(',') === 'change,check,cover,words,files' && folds.filter((f) => f.open).map((f) => f.id).join(',') === 'change', `the rest is folded: ${folds.map((f) => f.id).join(', ')}`);
    // OWNER CHANGED THE PAGE (2026-12-11, "a bit confusing. make it more clear"): this line read "Check: all clear"
    check(/^Ready to post: all checks passed$/.test(((await fp.textContent('.st-detail details[data-fold="check"] > summary')) ?? '').trim()), 'the pre-flight check is one line when all is well, and says the clip is ready to post');
    check((await sideways(fp)) === 0, 'the open clip does not scroll sideways');

    // Space or a tap pauses; then nothing ticks
    await fp.keyboard.press('Space');
    check(!(await now(fp)).clip.playing && (await fp.textContent('.st-play-key')) === 'Play', 'Space pauses');
    await fp.waitForFunction(() => !(window as unknown as { __studio: { page: () => Final } }).__studio.page().clockOn, null, { timeout: 5_000 });
    check(true, 'and a paused clip stops the clock: no frames are asked for');
    await fp.locator('.st-big').click();
    check((await now(fp)).clip.playing, 'a tap on the clip plays it again');
    // ONE sound switch, wherever it is pressed
    await fp.click('.st-clip-sound');
    check((await fp.getAttribute('.st-sound-key', 'aria-pressed')) === 'false' && (await fp.textContent('.st-clip-sound')) === 'Muted', 'the clip\'s sound key is the page\'s sound key');
    await fp.click('.st-clip-sound');
    check((await fp.getAttribute('.st-sound-key', 'aria-pressed')) === 'true', 'and it turns back on');
    // previous / next without going back to the gallery
    const idBefore = await fp.textContent('.st-detail-id');
    await fp.keyboard.press('ArrowRight');
    await fp.waitForFunction((was) => document.querySelector('.st-detail-id')?.textContent !== was, idBefore, { timeout: 10_000 });
    const idNext = await fp.textContent('.st-detail-id');
    await clipReady(fp);
    check(idNext !== idBefore && (await now(fp)).clip.playing, `the right arrow opens the next clip, which loads and plays (${idBefore} to ${idNext})`);
    await fp.click('.st-step-keys .st-step:first-child');
    await fp.waitForFunction((was) => document.querySelector('.st-detail-id')?.textContent === was, idBefore, { timeout: 10_000 });
    check(true, 'and the "previous" key goes back');
    await clipReady(fp);
    await fp.keyboard.press('Escape');
    await fp.waitForSelector('.st-detail', { state: 'hidden' });
    check(await fp.evaluate((id) => document.activeElement?.getAttribute('aria-label')?.startsWith(`Open ${id},`) ?? false, idBefore), 'Escape closes it and the keyboard is back on that clip');

    // LEFT ALONE, THE PREVIEWS REST (and the clock stops)
    await fp.waitForFunction(() => (window as unknown as { __studio: { page: () => Final } }).__studio.page().clockOn, null, { timeout: 10_000 });
    await fp.waitForFunction(() => !(window as unknown as { __studio: { page: () => Final } }).__studio.page().clockOn, null, { timeout: 70_000, polling: 500 });
    check(true, 'after 45 seconds with no touch the previews rest: no frames are asked for');
    await fp.mouse.move(120, 300);
    await fp.waitForFunction(() => (window as unknown as { __studio: { page: () => Final } }).__studio.page().clockOn, null, { timeout: 5_000 });
    check(true, 'and a touch wakes them');

    // the library tools moved out of the way, into the Planner
    check((await fp.locator('.st-view:not([hidden]) .st-library').count()) === 0, 'the library tools are not on the first page');
    await fp.click('.st-tab:nth-child(2)');
    check((await fp.locator('.st-view:not([hidden]) .st-library').count()) === 1 && (await fp.getByRole('button', { name: 'Find fresh moments' }).count()) === 1, 'they are in the Planner');
    check(finalErrors.length === 0, `no page errors on the final page (${finalErrors.join(' | ')})`);
    await last.close();

    // THE SMALLEST PHONE: nothing scrolls sideways, at any stage
    const tiny = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true });
    const tp = await tiny.newPage();
    await tp.goto(`http://localhost:${port}/`);
    await opened(tp);
    check((await sideways(tp)) === 0 && (await tp.locator('.st-generate').evaluate((g) => g.getBoundingClientRect().top)) < 568 / 2, 'at 320 px Generate is still in the top half and nothing scrolls sideways');
    await tp.click('.st-change-key');
    check((await sideways(tp)) === 0, 'nor with the choices open');
    await choose(tp, 'How many', '3');
    await tp.click('.st-generate');
    await allReady(tp, 1);
    check((await sideways(tp)) === 0, 'nor the gallery');
    await tp.locator('.st-card.ready .st-phone-open').first().click();
    await clipReady(tp);
    check((await sideways(tp)) === 0, 'nor an open clip');
    // (the showcase and the grid have bars of their own, closed here)
    const keys = await tp.$$eval('.st-detail-bar button, .st-stage-keys button', (bs) => bs.filter((b) => (b as HTMLElement).offsetParent).map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); }));
    check(keys.length === 6, `the clip has its six keys: previous, next, Close, Play, Sound, Safe zones (${keys.length})`);
    check(keys.every((k) => k >= 43.5), `and every key on the clip is a finger wide (smallest ${Math.min(...keys).toFixed(0)} px)`);
    await tiny.close();

    // REDUCED MOTION: stills, and a clip that waits for Play
    const calm = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const cp = await calm.newPage();
    await cp.goto(`http://localhost:${port}/`);
    await opened(cp);
    await choose(cp, 'How many', '3');
    await cp.click('.st-generate');
    await allReady(cp, 1);
    await cp.waitForFunction(() => !(window as unknown as { __studio: { page: () => Final } }).__studio.page().loading, null, { timeout: 240_000 });
    await cp.waitForTimeout(1200);
    const still = await now(cp);
    check(still.gallery.clock === 0 && !still.clockOn, 'with reduced motion the previews are stills and nothing ticks');
    await cp.locator('.st-card.ready .st-phone-open').first().click();
    await clipReady(cp);
    check(!(await now(cp)).clip.playing && (await cp.textContent('.st-play-key')) === 'Play', 'and an opened clip waits for Play');
    await cp.click('.st-play-key');
    check((await now(cp)).clip.playing, 'which still plays it when asked');
    await calm.close();

    // A BROWSER THAT REFUSES SOUND still shows the clip: it loads and plays silent (found on the
    // iPhone engine, 2026-12-09: the clip used to stay on its loading line for ever)
    const mute = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await mute.addInitScript(`window.AudioContext = function () { throw new Error('no sound here'); }; window.webkitAudioContext = window.AudioContext;`);
    const mp = await mute.newPage();
    await mp.goto(`http://localhost:${port}/`);
    await opened(mp);
    await choose(mp, 'How many', '1');
    await mp.click('.st-generate');
    await allReady(mp, 1);
    await mp.locator('.st-card.ready .st-phone-open').first().click();
    await clipReady(mp);
    check((await now(mp)).clip.playing, 'a clip still loads and plays where the browser gives no sound');
    await mute.close();
  }

  // ---- THE GAME'S OWN LOOK (the owner's standing ask: /content always renders the latest game
  // look). The values are held to the game's code in web/tests/studio-game-look.test.ts;
  // here the pictures themselves are looked at: the board is photographed under the game's own
  // names and rules (so the territory has its edge), and a tile is pointed at with a photograph of
  // the game's own light, not with a line the Studio draws. ---------------------------------------
  {
    await page.evaluate(ESBUILD_SHIM);
    const look = await page.evaluate(async (root) => {
      const R = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/render.ts`);
      const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
      const P = await import(/* @vite-ignore */ `/@fs${root}src/studio/planner.ts`);
      const M = await import(/* @vite-ignore */ `/@fs${root}web/src/logic/themes.ts`);
      const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
      const script = S.buildScript('ab', P.momentsFor('ab', lib.moments, new Set(), 0), { number: 1 });
      type Cues = { r: number; of: Record<string, HTMLCanvasElement> };
      type Shots = { cues: Cues | null; rim: { rest: { line: number; glow: number } } | null; unit: number; lip?: number };
      const art = (await R.loadArt(script, 640)) as { scenes: Shots[] };
      const scene = art.scenes[0]!;
      // how much of a picture is painted at all, and whether its light is red (above 0) or blue (below)
      const painted = (c: HTMLCanvasElement): { share: number; warm: number } => {
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let on = 0;
        let warm = 0;
        let weight = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3]! < 24) continue;
          on++;
          warm += (d[i]! - d[i + 2]!) * d[i + 3]!;
          weight += d[i + 3]!;
        }
        return { share: on / (d.length / 4), warm: weight ? warm / weight : 0 };
      };
      const cues = Object.fromEntries(Object.entries(scene.cues?.of ?? {}).map(([name, c]) => [name, painted(c)]));
      // one frame while a tile is pointed at, with the photographs and without them
      const o = script.outlines[0] as { from: number; to: number } | undefined;
      const frame = (with_: unknown): Uint8ClampedArray => {
        const c = document.createElement('canvas');
        c.width = 540;
        c.height = 960;
        const g = c.getContext('2d')!;
        g.scale(0.5, 0.5);
        R.drawFrame(g, script, with_, o ? (o.from + o.to) / 2 : 0);
        return g.getImageData(0, 0, 540, 960).data;
      };
      const lit = frame(art);
      const bare = frame({ ...art, scenes: art.scenes.map((sc) => ({ ...sc, cues: null })) });
      let differ = 0;
      for (let i = 0; i < lit.length; i += 4) if (Math.abs(lit[i]! - bare[i]!) + Math.abs(lit[i + 1]! - bare[i + 1]!) + Math.abs(lit[i + 2]! - bare[i + 2]!) > 24) differ++;
      const edge = document.querySelector('#studio-capture svg .territory-contour');
      const cs = edge ? getComputedStyle(edge) : null;
      return {
        named: document.documentElement.classList.contains('futa04-information'),
        theme: document.documentElement.dataset.theme,
        gameTheme: M.DEFAULT_THEME as string,
        edge: cs ? { stroke: cs.stroke, width: parseFloat(cs.strokeWidth) } : null,
        cues,
        rest: scene.rim?.rest ?? null,
        thick: (scene.lip ?? 0) > 0,
        unit: scene.unit,
        outlined: !!o,
        differ,
      };
    }, ROOT);
    check(look.named && look.theme === look.gameTheme, `the board is photographed under the game's own names (futa04-information, theme "${look.theme}")`);
    // OWNER CHANGED THE RULE (2026-12-22): a thick land ends in its own thickness, with no outline round it.
    if (look.thick) check(look.edge === null, 'a thick land has no line round it, exactly as in the game');
    else check(look.edge && look.edge.stroke !== 'none' && look.edge.width > 0, `so a territory has the game's edge (${look.edge?.stroke}, ${look.edge?.width} wide)`);
    const names = Object.keys(look.cues);
    check(names.length === 9 && names.every((n) => look.cues[n]!.share > 0.01), `the game's light on a tile is photographed once, in every kind a clip uses (${names.length}: ${names.join(', ')})`);
    check(look.cues['chosen-take']!.warm > 8 && look.cues['chosen-bloom']!.warm < -8, `in the game's own colours (a take is ember, red over blue by ${look.cues['chosen-take']!.warm.toFixed(0)}; a Bloom is aqua, ${look.cues['chosen-bloom']!.warm.toFixed(0)})`);
    check(look.cues['shown-yours']!.share < look.cues['chosen-yours']!.share, 'a tile that is only shown has no halo; the chosen one has');
    check(look.outlined && look.differ > 200, `and that light is what a clip points with (${look.differ} pixels of the frame are the photograph)`);
    check(look.rest && look.rest.line > 0 && look.rest.line < 0.5 && look.rest.glow > 0 && look.rest.glow < 0.5, `the rim's rest is read from the game's styles (line ${look.rest?.line.toFixed(3)}, glow ${look.rest?.glow.toFixed(3)} of the lit rim)`);
    check(look.unit > 0, 'and the board says how large one of its units is, for the game\'s Bomb painter');
  }

  // ---- EVERY TILE IN EVERY PICTURE (owner, 2026-12-10: "not all the skin tile actually load -
  // sometimes the board is empty and only the tiles that grew show up on clips - fix this and see if
  // there's any similar issues") ------------------------------------------------------------------
  {
    type Whole = { loading: boolean; clip: { open: boolean; ready: boolean; playing: boolean; failed: boolean }; photographs: { waiting: number; busy: boolean; repainted: number; paintCheck: string }; reelOpen: boolean; reel: { index: number; playing: boolean } };
    const now = (p: Page): Promise<Whole> => p.evaluate(() => (window as unknown as { __studio: { page: () => Whole } }).__studio.page());
    const opened = (p: Page): Promise<unknown> => p.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });

    // (these checks name their helpers inside the page: see helpers/esbuild-keep-names.ts)
    await page.evaluate(ESBUILD_SHIM);
    // THE CAUSE: two boards photographed at once took the one hidden stage from each other. Asked for
    // together (twice the same clip, another clip in another set, a larger size, one of them urgent),
    // every picture must be the picture it is when asked for alone, to the pixel.
    const together = await page.evaluate(async (root) => {
      const R = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/render.ts`);
      const C = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/capture.ts`);
      const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
      const H = await import(/* @vite-ignore */ `/@fs${root}src/studio/shots.ts`);
      const P = await import(/* @vite-ignore */ `/@fs${root}src/studio/planner.ts`);
      const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
      const a = S.buildScript('spot', P.momentsFor('spot', lib.moments, new Set(), 0), { number: 1 });
      const b = S.buildScript('comeback', P.momentsFor('comeback', lib.moments, new Set(), 0), { number: 1, set: 'dune' });
      type Scene = { shots: HTMLCanvasElement[]; empty: HTMLCanvasElement; hexes: Record<string, { r: number }>; checked: { tiles: number; shots: number } };
      // How far apart two pictures are: `values` colour values that are not identical, and `seen`,
      // the share of pixels an eye could tell apart (more than 48 of 765 across the three colours, or
      // a different opacity). Two photographs of one board are not always identical to the last bit
      // (a browser's picture decoder is free to round differently from one decode to the next:
      // GitHub's Chrome gives 55 differing values in 1.8 million here, this machine's gives 0), so
      // the rule is on `seen`. Two boards mixed up differ in 18 to 150 pixels of every 1000.
      const apart = (x: HTMLCanvasElement, y: HTMLCanvasElement): { values: number; seen: number } => {
        if (x.width !== y.width || x.height !== y.height) return { values: -1, seen: 1 };
        const p = x.getContext('2d')!.getImageData(0, 0, x.width, x.height).data;
        const q = y.getContext('2d')!.getImageData(0, 0, y.width, y.height).data;
        let values = 0;
        let seen = 0;
        for (let i = 0; i < p.length; i += 4) {
          const d = Math.abs(p[i]! - q[i]!) + Math.abs(p[i + 1]! - q[i + 1]!) + Math.abs(p[i + 2]! - q[i + 2]!);
          const da = Math.abs(p[i + 3]! - q[i + 3]!);
          for (let c = 0; c < 4; c++) if (p[i + c] !== q[i + c]) values++;
          if (d > 48 || da > 16) seen++;
        }
        return { values, seen: seen / (p.length / 4) };
      };
      const worstOf = (pairs: { values: number; seen: number }[]): { values: number; seen: number } => ({ values: Math.max(...pairs.map((d) => d.values)), seen: Math.max(...pairs.map((d) => d.seen)) });
      // (the very first photograph a page takes differs from every later one by about 20 colour values
      // of at most 2 in 255, measured 2026-12-10: the browser's picture decoder warming up, nothing
      // the eye sees. So one is taken first, and the comparison is between warm photographs.)
      await R.loadArt(a, 640);
      const alone = { a: (await R.loadArt(a, 640)).scenes[0] as Scene, b: (await R.loadArt(b, 640)).scenes[0] as Scene };
      const got = (await Promise.all([R.loadArt(a, 640), R.loadArt(b, 640), R.loadArt(a, 900), R.loadArt(b, 640, { urgent: true })])).map((art: { scenes: Scene[] }) => art.scenes[0]!);
      const worst = worstOf([
        apart(alone.a.empty, got[0]!.empty), ...alone.a.shots.map((shot, i) => apart(shot, got[0]!.shots[i]!)),
        apart(alone.b.empty, got[1]!.empty), ...alone.b.shots.map((shot, i) => apart(shot, got[1]!.shots[i]!)),
        ...alone.b.shots.map((shot, i) => apart(shot, got[3]!.shots[i]!)),
      ]);
      // (and the measure itself must tell two different boards apart, or it proves nothing)
      const others = apart(alone.a.shots[0]!, alone.b.shots[0]!).seen;
      // a set of pictures with the tiles gone (every shot is the bare board) must be caught
      const bare = { shots: alone.a.shots.map(() => alone.a.empty), empty: alone.a.empty, hexes: alone.a.hexes };
      const boards = a.scenes[0].states.map((st: { board: unknown }) => st.board);
      const caught = H.shotsVerdict({ cells: Object.keys(boards[0] as object).length, hexes: Object.values(bare.hexes), counts: C.checkShots(bare, boards) });
      const whole = H.shotsVerdict({ cells: Object.keys(boards[0] as object).length, hexes: Object.values(alone.a.hexes), counts: C.checkShots(alone.a, boards) });
      return { worst, others, sizes: got.map((sc) => Math.round(Object.values(sc.hexes)[0]!.r)), big: got[2]!.shots[0]!.width, checked: got[0]!.checked, caught, whole, idle: C.captureQueue() };
    }, ROOT);
    check(together.worst.seen < 0.001, `boards photographed at the same time are the boards photographed alone (${(together.worst.seen * 1000).toFixed(2)} pixels in 1000 look different; ${together.worst.values} colour values are not identical)`);
    check(together.others > 0.018, `while two different boards are told apart by the same measure (${(together.others * 1000).toFixed(0)} pixels in 1000)`);
    check(together.sizes.every((r) => r > 0) && together.big === 900, `and every cell keeps its place and size (radius ${together.sizes.join(', ')} px)`);
    check(together.checked.tiles >= 10 && together.checked.shots >= 1, `each set of pictures is looked at before a clip may use it (${together.checked.tiles} tiles in ${together.checked.shots} pictures)`);
    check(!together.caught.ok && /tiles are not in the picture/.test(together.caught.why ?? '') && together.whole.ok, `a board whose tiles did not arrive is caught (${together.caught.why}); a whole one passes`);
    check(together.idle.waiting === 0 && !together.idle.busy, 'and afterwards nothing is left waiting');

    // A PICTURE THE BROWSER HAS NOT PAINTED YET. A board photograph is one picture with the tile
    // sheets inside it, and a browser may paint it before those are ready (the iPhone's does) and
    // say nothing: flat cells, no tiles. Each photograph now carries a small cell per picture under
    // the board; an empty cell means "paint it again". Made to happen here by swallowing the first
    // paints of a photograph.
    check(together.idle.paintCheck === 'on', `this browser can be checked for pictures it left out (${together.idle.paintCheck})`);
    const late = await page.evaluate(async (root) => {
      const R = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/render.ts`);
      const C = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/capture.ts`);
      const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
      const P = await import(/* @vite-ignore */ `/@fs${root}src/studio/planner.ts`);
      const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
      const script = S.buildScript('spot', P.momentsFor('spot', lib.moments, new Set(), 0), { number: 1 });
      type Scene = { shots: HTMLCanvasElement[]; empty: HTMLCanvasElement };
      // How far apart two pictures are: `values` colour values that are not identical, and `seen`,
      // the share of pixels an eye could tell apart (more than 48 of 765 across the three colours, or
      // a different opacity). Two photographs of one board are not always identical to the last bit
      // (a browser's picture decoder is free to round differently from one decode to the next:
      // GitHub's Chrome gives 55 differing values in 1.8 million here, this machine's gives 0), so
      // the rule is on `seen`. Two boards mixed up differ in 18 to 150 pixels of every 1000.
      const apart = (x: HTMLCanvasElement, y: HTMLCanvasElement): { values: number; seen: number } => {
        if (x.width !== y.width || x.height !== y.height) return { values: -1, seen: 1 };
        const p = x.getContext('2d')!.getImageData(0, 0, x.width, x.height).data;
        const q = y.getContext('2d')!.getImageData(0, 0, y.width, y.height).data;
        let values = 0;
        let seen = 0;
        for (let i = 0; i < p.length; i += 4) {
          const d = Math.abs(p[i]! - q[i]!) + Math.abs(p[i + 1]! - q[i + 1]!) + Math.abs(p[i + 2]! - q[i + 2]!);
          const da = Math.abs(p[i + 3]! - q[i + 3]!);
          for (let c = 0; c < 4; c++) if (p[i + c] !== q[i + c]) values++;
          if (d > 48 || da > 16) seen++;
        }
        return { values, seen: seen / (p.length / 4) };
      };
      const worstOf = (pairs: { values: number; seen: number }[]): { values: number; seen: number } => ({ values: Math.max(...pairs.map((d) => d.values)), seen: Math.max(...pairs.map((d) => d.seen)) });
      // (as above: the first photograph at a size is not the measure of the later ones. On GitHub's
      // Chrome the first one at a new size differs from the second in 4 pixels of 1000, by eye.)
      await R.loadArt(script, 400);
      const whole = (await R.loadArt(script, 400)).scenes[0] as Scene;
      // what a photograph WITHOUT its tile pictures would be worth on this measure: the bare board
      const tiles = apart(whole.empty, whole.shots[whole.shots.length - 1]!).seen;
      const real = CanvasRenderingContext2D.prototype.drawImage;
      let swallow = 0;
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]): void {
        const from = args[0];
        if (swallow > 0 && from instanceof HTMLImageElement && from.src.startsWith('blob:')) {
          swallow--;
          return;
        }
        (real as (...a: unknown[]) => void).apply(this, args);
      } as typeof real;
      try {
        const before = C.captureQueue().repainted as number;
        swallow = 3;
        const got = (await R.loadArt(script, 400)).scenes[0] as Scene;
        const repainted = (C.captureQueue().repainted as number) - before;
        const worst = worstOf([apart(whole.empty, got.empty), ...whole.shots.map((shot, i) => apart(shot, got.shots[i]!))]);
        swallow = Infinity;
        let refused = '';
        const t0 = performance.now();
        try {
          await R.loadArt(script, 400);
        } catch (err) {
          refused = err instanceof Error ? err.message : String(err);
        }
        return { repainted, worst, tiles, refused, ms: performance.now() - t0, idle: C.captureQueue() };
      } finally {
        CanvasRenderingContext2D.prototype.drawImage = real;
      }
    }, ROOT);
    // (the allowance is 20 pixels in 1000: five times what GitHub's Chrome differs by between two
    // good photographs, and many times less than a photograph that lost its tiles differs by)
    check(late.tiles > 0.1, `a board without its tiles would be told apart at once (${(late.tiles * 1000).toFixed(0)} pixels in 1000)`);
    check(late.repainted === 3 && late.worst.seen < 0.02, `a photograph whose pictures were not painted at first is painted again until they are (${late.repainted} more paints), and is then the photograph it always was (${(late.worst.seen * 1000).toFixed(2)} pixels in 1000 look different; ${late.worst.values} colour values are not identical)`);
    check(/pictures were not painted/.test(late.refused) && late.ms < 5000, `one whose pictures never arrive is refused, not put in a clip (${late.refused}; ${Math.round(late.ms)} ms)`);
    check(late.idle.waiting === 0 && !late.idle.busy, 'and the queue is free again');

    // A HIDDEN TAB HAS NO FRAMES: a photograph must not wait for one
    const hiddenMs = await page.evaluate(async (root) => {
      const R = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/render.ts`);
      const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
      const P = await import(/* @vite-ignore */ `/@fs${root}src/studio/planner.ts`);
      const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
      const script = S.buildScript('flip', P.momentsFor('flip', lib.moments, new Set(), 0), { number: 1 });
      const raf = window.requestAnimationFrame;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      window.requestAnimationFrame = () => 0; // (as in a tab nobody is looking at: no frame ever comes)
      const t0 = performance.now();
      try {
        const art = await Promise.race([R.loadArt(script, 400), new Promise<null>((r) => setTimeout(() => r(null), 30_000))]);
        return art ? performance.now() - t0 : -1;
      } finally {
        window.requestAnimationFrame = raf;
        delete (document as unknown as { hidden?: boolean }).hidden;
      }
    }, ROOT);
    check(hiddenMs >= 0, `a board is photographed in a tab nobody is looking at (${Math.round(hiddenMs)} ms; it used to wait for a frame that never comes)`);

    // THE PLANET COMES BACK when the phone has taken its graphics context away
    const planet = await page.evaluate(async (root) => {
      const R = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/render.ts`);
      const S = await import(/* @vite-ignore */ `/@fs${root}src/studio/script.ts`);
      const P = await import(/* @vite-ignore */ `/@fs${root}src/studio/planner.ts`);
      const lib = await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json();
      const script = S.buildScript('comeback', P.momentsFor('comeback', lib.moments, new Set(), 0, { won: true }), { number: 1 });
      if (!script.endCard.win || script.endCard.win.lost) return { skipped: 'no won clip in the library' };
      const art = await R.loadArt(script, 400);
      if (!art.planet) return { skipped: 'no WebGL here' };
      const at = script.endCard.to - 300;
      const frameOf = (): Uint8ClampedArray => {
        const c = document.createElement('canvas');
        c.width = 270;
        c.height = 480;
        const g = c.getContext('2d')!;
        g.scale(0.25, 0.25);
        R.drawFrame(g, script, art, at, { film: 0 });
        return g.getImageData(0, 0, 270, 480).data;
      };
      const far = (x: Uint8ClampedArray, y: Uint8ClampedArray): number => {
        let n = 0;
        for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i]! - y[i]!) + Math.abs(x[i + 1]! - y[i + 1]!) + Math.abs(x[i + 2]! - y[i + 2]!) > 48) n++;
        return n / (x.length / 4);
      };
      const before = frameOf();
      const canvas = art.planet.canvas as HTMLCanvasElement;
      const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
      const ext = gl?.getExtension('WEBGL_lose_context');
      if (!gl || !ext) return { skipped: 'this browser cannot take a context away' };
      const lostEvent = new Promise<boolean>((r) => {
        canvas.addEventListener('webglcontextlost', () => r(true), { once: true });
        setTimeout(() => r(false), 10_000);
      });
      ext.loseContext();
      if (!(await lostEvent)) return { skipped: 'the browser did not take the context away' };
      const without = frameOf();
      // (a browser allows the context back only once the "lost" event has been fully delivered)
      await new Promise((r) => setTimeout(r, 0));
      const back = new Promise<boolean>((r) => {
        canvas.addEventListener('webglcontextrestored', () => r(true), { once: true });
        setTimeout(() => r(false), 10_000);
      });
      ext.restoreContext();
      if (!(await back)) return { skipped: 'the browser did not give the context back' };
      await new Promise((r) => setTimeout(r, 50));
      const after = frameOf();
      return { gone: far(before, without), healed: far(before, after) };
    }, ROOT);
    check(!('skipped' in planet), `the planet's lost-context check ran (${'skipped' in planet ? planet.skipped : 'yes'})`);
    if (!('skipped' in planet)) {
      check(planet.gone > 0.01, `with its graphics context taken away the planet is not painted (${(planet.gone * 100).toFixed(1)}% of the ending differs)`);
      check(planet.healed < planet.gone / 4, `and when the context returns the planet is there again (${(planet.healed * 100).toFixed(2)}% differs from before)`);
    }

    // A PICTURE THAT FAILS TO DOWNLOAD ONCE is asked for again, and nothing is remembered as broken
    const net = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const np = await net.newPage();
    await installEsbuildShim(np);
    const netErrors: string[] = [];
    np.on('pageerror', (e) => netErrors.push(e.message));
    let dropping = false;
    const dropped = new Set<string>();
    // (the tile sheets and stones of the board: everything the photograph embeds by fetch)
    await np.route((url) => /\.(png|webp|avif|jpg)(\?|$)/.test(url.pathname + url.search), async (route) => {
      const req = route.request();
      if (!dropping || dropped.has(req.url()) || (req.resourceType() !== 'fetch' && req.resourceType() !== 'xhr')) return route.continue();
      dropped.add(req.url());
      return route.abort('failed');
    });
    await np.goto(`http://localhost:${port}/`);
    await opened(np);
    await choose(np, 'How many', '3');
    await np.click('.st-change-key');
    dropping = true;
    await np.click('.st-generate');
    await allReady(np, 1);
    await np.waitForFunction(() => !(window as unknown as { __studio: { page: () => Whole } }).__studio.page().loading, null, { timeout: 240_000 });
    dropping = false;
    check(dropped.size >= 1 && (await np.locator('.st-card.failed').count()) === 0 && (await np.locator('.st-card.ready').count()) === 3, `every board picture's first download was dropped (${dropped.size}) and all three clips still arrived: each picture is asked for a second time`);

    // THE OWNER'S FAULT, MADE ON PURPOSE, ON THE PAGE: while a clip is opened the browser paints
    // none of the board's pictures. The clip must not play flat, empty cells: it says so and offers
    // another try.
    await np.evaluate(() => {
      const real = CanvasRenderingContext2D.prototype.drawImage;
      const w = window as unknown as { __blind: boolean };
      w.__blind = true;
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]): void {
        const from = args[0];
        if (w.__blind && from instanceof HTMLImageElement && from.src.startsWith('blob:')) return;
        (real as (...a: unknown[]) => void).apply(this, args);
      } as typeof real;
    });
    await np.locator('.st-card.ready .st-phone-open').first().click();
    await np.waitForFunction(() => (window as unknown as { __studio: { page: () => Whole } }).__studio.page().clip.failed, null, { timeout: 120_000 });
    const failedNow = await now(np);
    const said = (await np.textContent('.st-share-line')) ?? '';
    check(!failedNow.clip.ready && !failedNow.clip.playing, 'a clip whose tile pictures were not painted is not marked ready and does not play');
    check((await np.locator('.st-clip-retry').isVisible()) && /did not load/.test(said) && /pictures were not painted/.test(said), `it says so and offers "Try again" (${said.slice(0, 110)})`);
    check(failedNow.photographs.waiting === 0 && !failedNow.photographs.busy, 'and the failure leaves nothing waiting behind it');
    await np.evaluate(() => {
      (window as unknown as { __blind: boolean }).__blind = false;
    });
    await np.click('.st-clip-retry');
    await clipReady(np);
    check((await now(np)).clip.playing && !(await now(np)).clip.failed && (await np.locator('.st-clip-retry').isHidden()), '"Try again" loads it once the pictures are painted: nothing was remembered as broken');
    await openFold(np, 'check');
    check((await np.locator('.st-checks li.ok', { hasText: 'Every tile is in the picture' }).count()) === 1, 'the pre-flight check says every tile is in the picture');
    await np.keyboard.press('Escape');
    await np.waitForSelector('.st-detail', { state: 'hidden' });

    check(netErrors.length === 0, `no page errors through all of that (${netErrors.join(' | ')})`);
    await net.close();
  }

  // ---- NEW MOMENTS ON EVERY PRESS, AND A CLEARER PAGE (owner, 2026-12-11: "the whole ui ux a bit
  // confusing. make it more clear. also - the clips generate the same moments all the time - make it
  // very easy to refresh the moments for completely new scenarios") --------------------------------
  {
    type Fresh = { loading: boolean; selecting: boolean; shown: number; unseen: number; clip: { open: boolean }; moments: { id: string; kept: boolean; moments: string[]; board: string[] }[] };
    const now = (p: Page): Promise<Fresh> => p.evaluate(() => (window as unknown as { __studio: { page: () => Fresh } }).__studio.page());
    const opened = (p: Page): Promise<unknown> => p.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
    const settled = (p: Page): Promise<unknown> => p.waitForFunction(() => !(window as unknown as { __studio: { page: () => Fresh } }).__studio.page().loading, null, { timeout: 240_000 });
    const drafts = (f: Fresh): string[] => f.moments.filter((m) => !m.kept).flatMap((m) => m.moments);
    const shared = (a: readonly string[], b: readonly string[]): number => a.filter((x) => b.includes(x)).length;
    const again = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const rp = await again.newPage();
    const freshErrors: string[] = [];
    rp.on('pageerror', (e) => freshErrors.push(e.message));
    await rp.goto(`http://localhost:${port}/`);
    await opened(rp);

    // BEFORE ANYTHING: what to do, in three steps; and the line under the key says what it is
    check((await rp.locator('.st-steps').isVisible()) && (await rp.locator('.st-steps li').allTextContents()).join(' | ') === 'Generate | Tap a clip | Share or save', 'an empty page says what to do in three short steps');
    check(/^Making\s+A week/.test((await rp.textContent('.st-recipe-line')) ?? '') && (await rp.textContent('.st-change-key')) === 'Options', 'the line under the key is labelled "Making", and its key is "Options"');
    check(await rp.locator('.st-foot').isHidden(), 'nothing else is offered until there are clips');
    const start = await now(rp);
    check(start.shown === 0 && start.unseen >= 1400, `nothing has been shown yet (${start.unseen} moments in the library)`);

    // THE FIRST PRESS
    await rp.click('.st-generate');
    const one = await now(rp);
    await allReady(rp, 1);
    await settled(rp);
    // (a clip of three boards, Easy / Medium / Hard, holds three moments: the count is of moments)
    check(one.moments.length === 7 && one.shown === drafts(one).length && one.unseen === start.unseen - drafts(one).length, `a press deals seven clips and remembers their moments (${one.unseen} left)`);
    check(await rp.locator('.st-steps').isHidden(), 'the steps go when there are clips');
    check((await rp.textContent('.st-generate')) === 'Generate 7 new clips', 'the key now says a press makes NEW clips');
    check(/^7 new clips\. Tap one to watch, share or save\.$/.test(((await rp.textContent('.st-status')) ?? '').trim()), 'and the page says what to do with them');
    check((await rp.locator('.st-tools button').allTextContents()).join(' | ') === 'Play all | Profile grid | Select', 'the keys over the clips have plain names: Play all, Profile grid, Select');

    // THE SECOND PRESS: nothing was kept, and still not one moment is the same
    await rp.click('.st-generate');
    const two = await now(rp);
    check(two.moments.length === 7 && shared(drafts(two), drafts(one)) === 0, `a second press shows seven other moments (${shared(drafts(two), drafts(one))} the same)`);
    const boardsOne = one.moments.flatMap((m) => m.board);
    const sameBoards = two.moments.flatMap((m) => m.board).filter((b) => boardsOne.includes(b));
    check(sameBoards.length <= 1, `on other boards too (${sameBoards.length} the same)`);
    check(two.shown === drafts(one).length + drafts(two).length && two.unseen === start.unseen - two.shown, `the page counts them (${two.unseen} left)`);

    // THE SAME KEY AT THE FOOT OF THE CLIPS, with how many moments are left
    await rp.evaluate(() => document.querySelector('.st-foot')!.scrollIntoView({ block: 'end' }));
    check((await rp.locator('.st-again').isVisible()) && (await rp.textContent('.st-again')) === 'Generate 7 new clips', 'under the clips is the same key again');
    check(((await rp.textContent('.st-left')) ?? '').includes(`${two.unseen} of ${start.unseen} left`), `beside it the page says how many moments are left (${(await rp.textContent('.st-left')) ?? ''})`);
    await rp.click('.st-again');
    const three = await now(rp);
    check(shared(drafts(three), [...drafts(one), ...drafts(two)]) === 0, 'it deals seven more that were not shown');
    check(await rp.locator('.st-generate').evaluate((g) => { const r = g.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'and brings the page back to the top, where they are dealt');
    await allReady(rp, 1);
    await settled(rp);

    // A KEPT CLIP STAYS; its moment is never dealt again
    await rp.locator('.st-card.ready .st-phone-open').first().click();
    await clipReady(rp);
    check((await rp.locator('.st-detail details[data-fold="change"] > summary').textContent())!.trim() === 'Edit this clip' && (await rp.locator('.st-detail details[data-fold="change"] .st-label').allTextContents()).join(' | ') === 'Opening line | Moment, speed, ending', 'in the open clip the choices are labelled: Opening line; Moment, speed, ending');
    check((await rp.locator('.st-detail details[data-fold="words"] > summary').textContent())!.trim() === 'Captions and links to copy', 'and the fold with the words says what is in it');
    check(/ · score \d+:\d+ → \d+:\d+ · /.test((await rp.textContent('.st-side-facts')) ?? ''), `the line of facts says which numbers are the score (${(await rp.textContent('.st-side-facts')) ?? ''})`);
    const keptId = (await rp.textContent('.st-detail-id'))!.trim().toLowerCase();
    const keptMoments = three.moments.find((m) => m.id === keptId)!.moments;
    await rp.click('.st-keep');
    check(/stays here when you generate new clips/.test((await rp.textContent('.st-share-line')) ?? '') && (await rp.locator('.st-keep').count()) === 0 && (await rp.locator('.st-kept-note').isVisible()), '"Keep this clip" says what keeping does');

    // ANOTHER MOMENT: the next clip is swapped for a moment not shown before
    await rp.keyboard.press('ArrowRight');
    await rp.waitForFunction((was) => (document.querySelector('.st-detail-id')?.textContent ?? '').trim().toLowerCase() !== was, keptId, { timeout: 10_000 });
    await clipReady(rp);
    const swapId = (await rp.textContent('.st-detail-id'))!.trim().toLowerCase();
    const before = await now(rp);
    await rp.click('.st-swap');
    const after = await now(rp);
    const swapped = after.moments.find((m) => m.id === swapId)!.moments;
    check(shared(swapped, [...drafts(one), ...drafts(two), ...drafts(three)]) === 0 && shared(swapped, after.moments.filter((m) => m.id !== swapId).flatMap((m) => m.moments)) === 0, '"Another moment" swaps the clip for a moment that has not been on the page');
    check(after.shown === before.shown + swapped.length, 'and that one is remembered as shown too');
    await clipReady(rp);
    await rp.keyboard.press('Escape');
    await rp.waitForSelector('.st-detail', { state: 'hidden' });
    await rp.click('.st-generate');
    const four = await now(rp);
    check(four.moments.length === 8 && four.moments.filter((m) => m.kept).map((m) => m.id).join() === keptId, 'after the next press the kept clip is still there, with seven new ones');
    check(shared(drafts(four), [...drafts(one), ...drafts(two), ...drafts(three), ...swapped, ...keptMoments]) === 0, 'and none of the seven was shown before');

    // CHOOSING CLIPS FOR ONE ZIP IS A MODE: no unexplained circles on the clips
    check((await rp.locator('.st-pick-wrap').evaluateAll((ws) => ws.filter((w) => (w as HTMLElement).offsetParent).length)) === 0 && (await rp.locator('.st-batch').isHidden()), 'the clips carry no select circles, and no export bar, until "Select"');
    await rp.click('.st-select-key');
    check((await rp.locator('.st-pick-wrap').evaluateAll((ws) => ws.filter((w) => (w as HTMLElement).offsetParent).length)) === 8 && (await rp.textContent('.st-select-key')) === 'Done' && /Tap the clips you want in one ZIP file/.test((await rp.textContent('.st-status')) ?? ''), '"Select" shows them and says what to do');
    check((await rp.locator('.st-batch').isVisible()) && (await rp.locator('.st-batch .primary').isDisabled()), 'the export bar is there, its key waiting for a choice');
    await rp.locator('.st-card .st-phone-open').first().click();
    const picking = await now(rp);
    check(!picking.clip.open && (await rp.locator('.st-card.picked').count()) === 1 && (await rp.textContent('.st-batch .primary')) === 'Export 1 as one ZIP', 'while selecting, a tap on a clip chooses it instead of opening it');
    // THE CIRCLES ARE MEASURED ONCE THEIR CLIPS HAVE LANDED. The clips are dealt into the gallery
    // with a small grow; on a loaded machine this read arrived mid-deal and saw circles a few
    // per cent under their size (2026-12-20, once in two runs here). Wait for every one-shot
    // animation that carries a circle, for at most four seconds, then measure as before.
    await rp.evaluate(() => {
      const wraps = [...document.querySelectorAll('.st-pick-wrap')];
      const carrying = document.getAnimations().filter((a) => { const t = (a.effect as KeyframeEffect | null)?.target;
        return !!t && wraps.some((w) => t.contains(w)) && Number.isFinite(a.effect?.getComputedTiming().iterations ?? Infinity); });
      return Promise.race([Promise.all(carrying.map((a) => a.finished.catch(() => undefined))), new Promise((done) => setTimeout(done, 4000))]).then(() => undefined);
    });
    const circles = await rp.locator('.st-pick-wrap').evaluateAll((ws) => ws.map((w) => { const r = w.getBoundingClientRect(); return Math.min(r.width, r.height); }));
    check(circles.every((c) => c >= 43.5), `and each circle is a finger wide (${circles.map((c) => c.toFixed(1)).join(' ')})`);
    await rp.click('.st-select-key');
    check((await rp.locator('.st-card.picked').count()) === 0 && (await rp.locator('.st-batch').isHidden()) && !(await now(rp)).selecting, '"Done" leaves the mode and clears the choice');
    check((await rp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) === 0, 'nothing scrolls sideways');

    // THE LIST SURVIVES A RELOAD: tomorrow's first press is new too
    const shownBefore = (await now(rp)).shown;
    await rp.reload();
    await opened(rp);
    check((await now(rp)).shown === shownBefore, `what was shown is remembered on this device (${shownBefore} moments)`);
    await rp.click('.st-generate');
    const five = await now(rp);
    // (the page says how many came round again, if any did, and nothing else repeats)
    const said = Number(/(\d+) (?:was|were) shown before/.exec((await rp.textContent('.st-status')) ?? '')?.[1] ?? 0);
    const repeats = shared(drafts(five), [...drafts(one), ...drafts(two), ...drafts(three), ...swapped, ...drafts(four)]);
    check(five.moments.filter((m) => !m.kept).length === 7 && repeats === said && said <= 1, `so the first press of a new visit shows new moments as well (${repeats} came round, the page says ${said})`);

    // START OVER: the list is forgotten (a kept moment still never comes back)
    await rp.evaluate(() => document.querySelector('.st-foot')!.scrollIntoView({ block: 'end' }));
    await rp.click('.st-start-over');
    check((await now(rp)).shown === 0 && (await rp.locator('.st-start-over').isHidden()) && /Every moment is back in the draw/.test((await rp.textContent('.st-status')) ?? ''), '"Start over" forgets what was shown');
    await rp.click('.st-again');
    const six = await now(rp);
    // OWNER CHANGED THE RULE (2026-12-11): the press after "Start over" used to deal the first seven again
    // (the best-ranked); a press is rolled now, so it deals from the whole library again
    check(six.moments.filter((m) => !m.kept).length === 7 && six.shown === drafts(six).length && shared(drafts(six), keptMoments) === 0, `the next press deals from the whole library again (${six.unseen} left), never the kept one`);

    // THE PLANNER NO LONGER HAS A SECOND GENERATE KEY
    await rp.click('.st-tab:nth-child(2)');
    check((await rp.locator('.st-view:not([hidden]) button', { hasText: /Generate/ }).count()) === 0, 'the Planner has no second Generate key: clips are made in one place');
    check(freshErrors.length === 0, `no page errors (${freshErrors.join(' | ')})`);
    await again.close();

    // WHEN A KIND RUNS OUT: the press is never short, the ones shown longest ago come round, and the
    // page says so. (The library held four exciting explainers before 2026-12-11 and ran out by
    // itself; it holds far more now, so the page is told all but four have been shown.)
    const few = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const op = await few.newPage();
    await op.goto(`http://localhost:${port}/?make=howto&n=3`);
    await opened(op);
    await op.evaluate(ESBUILD_SHIM);
    const leftOver = await op.evaluate(async (root) => {
      const X = await import(/* @vite-ignore */ `/@fs${root}src/studio/excitement.ts`);
      const lib = (await (await fetch(new URL(`/@fs${root}web/studio-data/moments.json`, location.href))).json()) as { moments: { id: string; kinds: string[]; then?: unknown }[] };
      const lively = lib.moments.filter((m) => m.kinds.includes('howTo') && m.then && X.exciting(m, 'howto')).map((m) => m.id);
      localStorage['futasaku.studio.seen.v1'] = JSON.stringify(lively.slice(4));
      return { all: lively.length, left: lively.slice(0, 4) };
    }, ROOT);
    await op.reload();
    await opened(op);
    await op.click('.st-generate');
    const first = await now(op);
    await op.click('.st-generate');
    const second = await now(op);
    check(leftOver.all > 40 && first.moments.length === 3 && drafts(first).every((id) => leftOver.left.includes(id)), `with all but four of the ${leftOver.all} exciting explainers shown, a press deals three of the four`);
    check(second.moments.length === 3, 'the next press still deals a full three');
    check(shared(drafts(second), drafts(first)) === 0 || /shown before/.test((await op.textContent('.st-status')) ?? ''), 'and what comes round again is said');
    check(/2 were shown before/.test((await op.textContent('.st-status')) ?? '') && drafts(second).includes(leftOver.left.find((id) => !drafts(first).includes(id))!), `the one left over, and the two shown longest ago with it (${((await op.textContent('.st-status')) ?? '').trim()})`);
    await few.close();

    // ---- A NEW DEAL ON EVERY PRESS (owner, 2026-12-11: "it's still doing the same scenarios over and
    // over again on the /content --- they should be more exciting, more extreme, and they always
    // should be random, so there need to be more of them --- rework"). These pages roll for
    // themselves, as the owner's does. ---------------------------------------------------------
    const kindsOf = (p: Page): Promise<string[]> => p.locator('.st-card-name').allTextContents();
    const rolledPage = async (): Promise<{ page: Page; close: () => Promise<void> }> => {
      const c = await freeContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
      const pg = await c.newPage();
      await pg.goto(`http://localhost:${port}/`);
      await opened(pg);
      return { page: pg, close: () => c.close() };
    };
    const a = await rolledPage();
    const b = await rolledPage();
    const lib = await a.page.evaluate(() => (window as unknown as { __studio: { library: () => { moments: number; games: number } } }).__studio.library());
    check(lib.moments >= 1400 && lib.games >= 9000, `the library holds ${lib.moments} moments from ${lib.games} games (it was 341 from 1,500)`);
    await a.page.click('.st-generate');
    await b.page.click('.st-generate');
    const dealA = await now(a.page);
    const dealB = await now(b.page);
    check(shared(drafts(dealA), drafts(dealB)) <= 1, `two people pressing Generate for the first time get different clips (${shared(drafts(dealA), drafts(dealB))} moments the same)`);
    await b.close();
    const orders: string[] = [(await kindsOf(a.page)).join(' | ')];
    const everything: string[] = [...drafts(dealA)];
    let repeated = 0;
    let wrongMix = 0;
    for (let press = 2; press <= 6; press++) {
      await a.page.click('.st-generate');
      const deal = await now(a.page);
      repeated += shared(drafts(deal), everything);
      everything.push(...drafts(deal));
      const labels = await kindsOf(a.page);
      orders.push(labels.join(' | '));
      if (labels.length !== 7 || labels.filter((l) => /Spot the Move/.test(l)).length < 2 || labels.filter((l) => /How to Play/.test(l)).length !== 1 || !labels.some((l) => /Satisfying Flip/.test(l)) || !labels.some((l) => /Comeback/.test(l)) || !labels.some((l) => /Two Turns|Three Turns/.test(l))) wrongMix++;
    }
    check(repeated === 0, `six presses in a row never show a moment twice (${everything.length} moments)`);
    check(new Set(orders).size >= 5, `and the clips come in a different order each time (${new Set(orders).size} orders in 6 presses)`);
    check(wrongMix === 0, 'every one of them is still a week: puzzles, a flip, a comeback, one explainer, a story');
    check(/of \d{4,} left/.test((await a.page.textContent('.st-left')) ?? ''), `the page says how many are left (${((await a.page.textContent('.st-left')) ?? '').trim()})`);

    // THE LIBRARY BEFORE IS NOT LOST. Its moments that were not chosen again are saved apart
    // ("retired"): no press deals one, and a clip kept from the old library still opens.
    const old = await a.page.evaluate(async (root) => {
      const lib = (await (await fetch(`/@fs${root}web/studio-data/moments.json`)).json()) as { retired?: { id: string; kinds: string[]; difficulty: string }[] };
      const retired = lib.retired ?? [];
      const puzzle = retired.find((m) => m.kinds.includes('puzzle'));
      return { ids: retired.map((m) => m.id), puzzle: puzzle ? { id: puzzle.id, difficulty: puzzle.difficulty } : null };
    }, ROOT);
    check(old.ids.length > 0 && everything.filter((id) => old.ids.includes(id)).length === 0, `none of the ${old.ids.length} retired moments was dealt in those presses`);
    check(!!old.puzzle, 'one of the retired moments is a Spot the Move position');
    if (old.puzzle) {
      // (written the way the page's own store writes it: as a property, not through setItem)
      await a.page.evaluate((o) => {
        localStorage['futasaku.studio.v1'] = JSON.stringify({ version: 1, clips: [{ id: 'p001', format: 'spot', number: 1, momentIds: [o.id], hookVariant: 0, hookText: '', difficulty: o.difficulty, day: 0, made: '2026-12-10' }], posts: [] });
      }, old.puzzle);
      await a.page.reload();
      await opened(a.page);
      const back = await now(a.page);
      check(back.moments.some((m) => m.kept && m.moments.includes(old.puzzle!.id)), 'a clip kept from the library before is still on the page after a reload');
      await a.page.click('.st-generate');
      const after = await now(a.page);
      check(after.moments.some((m) => m.kept && m.moments.includes(old.puzzle!.id)) && drafts(after).every((id) => !old.ids.includes(id)), 'and it stays through a new press, which deals none of the retired ones');
    }
    await a.close();
  }

  // ---- A MELODY OVER THE BED (owner, 2026-12-11: "see if we can have some melody on top of that,
  // with a different sound ... same scale ... just 1 extra layer quietly going well with the dropped
  // down by octave sounds we have now ... not too busy - always different notes and rhythm ...
  // consider some sound effects on both sounds") ---------------------------------------------------
  {
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const mp = await mctx.newPage();
    const melodyErrors: string[] = [];
    mp.on('pageerror', (e) => melodyErrors.push(e.message));
    await mp.goto(`http://localhost:${port}/`);
    await mp.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
    // THE SWITCH: in Options beside "Background notes", off until it is switched on, remembered after
    await openRecipe(mp);
    const melodySwitch = mp.getByLabel(/^Melody/);
    check((await melodySwitch.count()) === 1 && !(await melodySwitch.isChecked()), 'Options has a "Melody" switch, and it is off until the owner turns it on');
    const rowBox = await mp.locator('label.st-switch', { hasText: 'Melody' }).boundingBox();
    check(!!rowBox && rowBox.height >= 44, `its row is a full touch target (${Math.round(rowBox?.height ?? 0)}px)`);
    await mp.locator('label.st-switch', { hasText: 'Melody' }).click();
    check(await melodySwitch.isChecked(), 'a tap turns it on');
    check(/with melody/.test((await mp.textContent('.st-recipe-line')) ?? ''), 'and the line under the key says "with melody"');
    await mp.reload();
    await mp.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
    await openRecipe(mp);
    check(await mp.getByLabel(/^Melody/).isChecked(), 'the switch is remembered on the next visit');

    // THE SOUND ITSELF, from the page's own mixer: one clip's worth of game sounds, with and without
    await mp.evaluate(ESBUILD_SHIM);
    const heard = await mp.evaluate(async (root) => {
      const A = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/audio.ts`);
      const L = await import(/* @vite-ignore */ `/@fs${root}src/studio/loudness.ts`);
      const M = await import(/* @vite-ignore */ `/@fs${root}src/studio/melody.ts`);
      const B = await import(/* @vite-ignore */ `/@fs${root}src/studio/ambience.ts`);
      const SR = L.MIX_SAMPLE_RATE as number;
      const clip = (number: number, durationMs: number, cues: number): { durationMs: number; number: number; loop: boolean; sounds: { name: string; at: number; step: number }[] } => ({
        durationMs, number, loop: true, sounds: Array.from({ length: cues }, (_, i) => ({ name: 'paint', at: 900 + i * 2300, step: i % 5 })),
      });
      const one = clip(3, 12_000, 5);
      const plain = await A.mixSound(one);
      const tuned = await A.mixSound(one, { melody: true });
      const again = await A.mixSound(one, { melody: true });
      let same = true;
      let added = 0;
      for (let i = 0; i < tuned.channels[0].length; i++) {
        if (tuned.channels[0][i] !== again.channels[0][i]) same = false;
        added += (tuned.channels[0][i] - plain.channels[0][i]) ** 2;
      }
      // the lead alone, in its room: is its first long note in tune? (the strongest pitch within a
      // quarter-tone of where the note should be, read 2 cents at a time)
      const notes = M.leadNotes(one.durationMs, { seed: M.leadSeed(one), pick: one.number });
      const lead = (await A.renderLeadLayer(one)) as Float32Array[];
      const long = notes.find((n: { len: number }) => n.len >= 3) ?? notes[0];
      const from = Math.round(((long.at + 150) / 1000) * SR);
      const to = Math.round(((long.at + long.ms) / 1000) * SR);
      let best = -Infinity;
      let cents = 0;
      for (let c = -50; c <= 50; c += 2) {
        const hz = M.leadHz(long.step) * 2 ** (c / 1200);
        let re = 0;
        let im = 0;
        for (let i = from; i < to; i++) {
          const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i - from)) / (to - from));
          re += lead[0]![i]! * w * Math.cos((2 * Math.PI * hz * i) / SR);
          im += lead[0]![i]! * w * Math.sin((2 * Math.PI * hz * i) / SR);
        }
        if (re * re + im * im > best) {
          best = re * re + im * im;
          cents = c;
        }
      }
      let leadPeak = 0;
      for (const v of lead[0]!) leadPeak = Math.max(leadPeak, Math.abs(v));
      // another clip: other notes; a clip too short for a phrase: no melody at all
      const other = clip(4, 12_000, 7);
      const otherNotes = M.leadNotes(other.durationMs, { seed: M.leadSeed(other), pick: other.number });
      const tiny = clip(2, 2_600, 1);
      const tinyPlain = await A.mixSound(tiny);
      const tinyTuned = await A.mixSound(tiny, { melody: true });
      let tinySame = true;
      for (let i = 0; i < tinyPlain.channels[0].length; i++) if (tinyPlain.channels[0][i] !== tinyTuned.channels[0][i]) tinySame = false;
      // a long clip's melody is worked out off the page's thread: the page never stands still for it
      const lengthy = clip(5, 30_000, 9);
      let stall = 0;
      let last = performance.now();
      const tick = setInterval(() => {
        const now = performance.now();
        stall = Math.max(stall, now - last);
        last = now;
      }, 5);
      const began = performance.now();
      await A.renderLeadLayer(lengthy);
      const leadMs = performance.now() - began;
      stall = Math.max(stall, performance.now() - last);
      clearInterval(tick);
      const bedAt = B.bedTempo(one.durationMs);
      return {
        stall, leadMs,
        plain: { lufs: plain.lufs, peak: plain.peakDb }, tuned: { lufs: tuned.lufs, peak: tuned.peakDb }, same,
        addedDb: 10 * Math.log10(added / tuned.channels[0].length + 1e-20), notes: notes.length, bars: bedAt.notes / 2,
        steps: notes.map((n: { step: number }) => n.step), rhythm: notes.map((n: { slot: number; len: number }) => `${n.slot}:${n.len}`).join(' '),
        otherSteps: otherNotes.map((n: { step: number }) => n.step), otherRhythm: otherNotes.map((n: { slot: number; len: number }) => `${n.slot}:${n.len}`).join(' '),
        cents, seam: Math.abs(lead[0]![0]! - lead[0]![lead[0]!.length - 1]!) / leadPeak, leadLength: lead[0]!.length, clipLength: tuned.channels[0].length, tinySame,
        leadLufs: M.LEAD.lufs, bedLufs: B.BED.lufs,
      };
    }, ROOT);
    check(Math.abs(heard.tuned.lufs + 14) <= 0.5 && heard.tuned.peak <= -1.4, `with the melody the clip is still at the social level and under the ceiling (${heard.tuned.lufs.toFixed(2)} LUFS, peak ${heard.tuned.peak.toFixed(2)}; without: ${heard.plain.lufs.toFixed(2)})`);
    // (everything the switch changes, measured as one: the melody, the bed's breathing and the stepping back)
    check(heard.addedDb > -60 && heard.addedDb < -24, `the melody is really there, and quiet: what the switch adds sits ${Math.round(-heard.addedDb)} dB down`);
    check(heard.leadLufs < heard.bedLufs && heard.bedLufs <= -26, `it is set under the bed on the meter (${heard.leadLufs} against ${heard.bedLufs}), and the bed far under the clip`);
    check(heard.same, 'the same clip gets the same melody, sample for sample (the preview is the exported sound)');
    check(Math.abs(heard.cents) <= 12, `its notes are in tune with the bed's key (${heard.cents} cents on a held note, vibrato and all)`);
    check(heard.notes >= 3 && heard.notes <= heard.bars * 4 && heard.steps.every((s: number) => s >= 5 && s <= 12), `it is not busy: ${heard.notes} notes in ${heard.bars} bars, all between F#4 and B5`);
    check(heard.steps.join() !== heard.otherSteps.join() && heard.rhythm !== heard.otherRhythm, `another clip gets other notes and another rhythm (${heard.steps.join(' ')} / ${heard.otherSteps.join(' ')})`);
    check(heard.leadLength === heard.clipLength && heard.seam < 0.05, `its echoes and room are folded back onto the start, so a loop has no seam (${heard.seam.toFixed(3)})`);
    check(heard.tinySame, 'a clip too short for a phrase is mixed exactly as with the melody off');
    check(heard.stall < 300, `the page stays free while a 30-second clip's melody is worked out (longest pause ${Math.round(heard.stall)} ms of ${Math.round(heard.leadMs)} ms)`);
    check(melodyErrors.length === 0, `no page errors (${melodyErrors.join(' | ')})`);
    await mctx.close();
  }

  // ---- THE FULL MUSIC (owner, 2026-12-12: "Add more variations to the generative music engine ...
  // Never too busy, but once in 30s or so the key changes, there is another 2 different sounding
  // instruments inspired by different analog synthesisors ... Slight retro color style vinyl crack
  // and very slight wobble on the master of the whole music") --------------------------------------
  {
    const sctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const sp = await sctx.newPage();
    const scoreErrors: string[] = [];
    sp.on('pageerror', (e) => scoreErrors.push(e.message));
    await sp.goto(`http://localhost:${port}/`);
    await sp.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
    // THE SWITCH: in Options after "Melody", off until it is switched on, remembered after
    await openRecipe(sp);
    const scoreSwitch = sp.getByLabel(/^Full music/);
    check((await scoreSwitch.count()) === 1 && !(await scoreSwitch.isChecked()), 'Options has a "Full music" switch, and it is off until the owner turns it on');
    const scoreRowBox = await sp.locator('label.st-switch', { hasText: 'Full music' }).boundingBox();
    check(!!scoreRowBox && scoreRowBox.height >= 44, `its row is a full touch target (${Math.round(scoreRowBox?.height ?? 0)}px)`);
    await sp.locator('label.st-switch', { hasText: 'Full music' }).click();
    check(await scoreSwitch.isChecked(), 'a tap turns it on');
    check(/full music/.test((await sp.textContent('.st-recipe-line')) ?? ''), 'and the line under the key says "full music"');
    await sp.reload();
    await sp.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
    await openRecipe(sp);
    check(await sp.getByLabel(/^Full music/).isChecked(), 'the switch is remembered on the next visit');

    // THE SOUND ITSELF, from the page's own mixer
    await sp.evaluate(ESBUILD_SHIM);
    const full = await sp.evaluate(async (root) => {
      const A = await import(/* @vite-ignore */ `/@fs${root}web/src/studio/audio.ts`);
      const M = await import(/* @vite-ignore */ `/@fs${root}src/studio/melody.ts`);
      const S = await import(/* @vite-ignore */ `/@fs${root}src/music/score.ts`);
      const K = await import(/* @vite-ignore */ `/@fs${root}src/music/keys.ts`);
      const clip = (number: number, durationMs: number, cues: number): { durationMs: number; number: number; loop: boolean; sounds: { name: string; at: number; step: number }[] } => ({
        durationMs, number, loop: true, sounds: Array.from({ length: cues }, (_, i) => ({ name: 'paint', at: 900 + i * 2300, step: i % 5 })),
      });
      const one = clip(3, 12_000, 5);
      const plain = await A.mixSound(one);
      const music = await A.mixSound(one, { score: true });
      const again = await A.mixSound(one, { score: true });
      // with both switches on, the full music wins: there is one music, never two
      const both = await A.mixSound(one, { score: true, melody: true });
      let same = true;
      let bothSame = true;
      let added = 0;
      for (let i = 0; i < music.channels[0].length; i++) {
        if (music.channels[0][i] !== again.channels[0][i]) same = false;
        if (music.channels[0][i] !== both.channels[0][i]) bothSame = false;
        added += (music.channels[0][i] - plain.channels[0][i]) ** 2;
      }
      const layer = (await A.renderScoreLayer(one)) as Float32Array[];
      let layerPeak = 0;
      for (const v of layer[0]!) layerPeak = Math.max(layerPeak, Math.abs(v));
      // what is in it: the notes of each instrument, and the keys it passes through
      const plan = S.planClip(one.durationMs, M.leadSeed(one), true);
      const parts = S.partsOf(plan);
      const other = clip(4, 12_000, 7);
      const otherParts = S.partsOf(S.planClip(other.durationMs, M.leadSeed(other), true));
      const tell = (ps: { bed: { semis: number }[]; lead: { semis: number }[]; pad: { semis: number }[]; pluck: { semis: number }[] }): string =>
        [ps.bed, ps.lead, ps.pad, ps.pluck].map((p) => p.map((t) => t.semis).join(' ')).join(' / ');
      // a clip long enough for a key change (owner: "once in 30s or so the key changes")
      const lengthy = clip(5, 30_000, 9);
      const longPlan = S.planClip(lengthy.durationMs, M.leadSeed(lengthy), true);
      let stall = 0;
      let last = performance.now();
      const tick = setInterval(() => {
        const now = performance.now();
        stall = Math.max(stall, now - last);
        last = now;
      }, 5);
      const began = performance.now();
      const longLayer = (await A.renderScoreLayer(lengthy)) as Float32Array[];
      const layerMs = performance.now() - began;
      stall = Math.max(stall, performance.now() - last);
      clearInterval(tick);
      const voices = (ps: { lead: unknown[]; pad: unknown[]; pluck: unknown[] }): number => [ps.lead, ps.pad, ps.pluck].filter((p) => p.length > 0).length;
      return {
        stall, layerMs, same, bothSame,
        plain: { lufs: plain.lufs, peak: plain.peakDb }, music: { lufs: music.lufs, peak: music.peakDb },
        addedDb: 10 * Math.log10(added / music.channels[0].length + 1e-20),
        bed: parts.bed.length, voices: voices(parts), notes: parts.lead.length + parts.pluck.length + parts.pad.length, seconds: one.durationMs / 1000,
        told: tell(parts), otherTold: tell(otherParts),
        keys: longPlan.sections.map((s: { key: unknown }) => K.keyName(s.key)), scenes: longPlan.sections.map((s: { scene: string }) => s.scene), shortKeys: plan.sections.map((s: { key: unknown }) => K.keyName(s.key)),
        seam: Math.abs(layer[0]![0]! - layer[0]![layer[0]!.length - 1]!) / layerPeak, layerLength: layer[0]!.length, clipLength: music.channels[0].length,
        longLength: longLayer[0]!.length, stereo: layer.length,
      };
    }, ROOT);
    check(Math.abs(full.music.lufs + 14) <= 0.5 && full.music.peak <= -1.4, `with the full music the clip is still at the social level and under the ceiling (${full.music.lufs.toFixed(2)} LUFS, peak ${full.music.peak.toFixed(2)}; without: ${full.plain.lufs.toFixed(2)})`);
    check(full.addedDb > -60 && full.addedDb < -20, `the music is really there, and stays behind the game's own sounds: what the switch changes sits ${Math.round(-full.addedDb)} dB down`);
    check(full.same, 'the same clip gets the same music, sample for sample (the preview is the exported sound)');
    check(full.bothSame, 'with "Melody" on as well there is still one music, not two');
    check(full.bed >= 6 && full.voices >= 1 && full.notes <= full.seconds, `it is not busy: the bed's ${full.bed} notes and ${full.notes} more from ${full.voices} other instrument${full.voices === 1 ? '' : 's'} in ${full.seconds} s`);
    check(full.told !== full.otherTold, 'another clip gets other notes');
    check(full.shortKeys.length === 1 && full.shortKeys[0] === 'F# minor', `a short clip stays in the home key (${full.shortKeys.join(', ')})`);
    check(full.keys.length === 2 && full.keys[0] === 'F# minor' && full.keys[1] !== full.keys[0] && full.scenes[0] !== full.scenes[1], `a 30-second clip changes key once, and hands over to another instrument (${full.keys.join(' → ')}; ${full.scenes.join(' → ')})`);
    check(full.stereo === 2 && full.layerLength === full.clipLength && full.longLength === Math.round((30_000 / 1000) * (full.clipLength / 12)) && full.seam < 0.05, `its echoes, room and crackle are folded back onto the start, so a loop has no seam (${full.seam.toFixed(3)})`);
    check(full.stall < 300, `the page stays free while a 30-second clip's music is worked out (longest pause ${Math.round(full.stall)} ms of ${Math.round(full.layerMs)} ms)`);
    check(scoreErrors.length === 0, `no page errors (${scoreErrors.join(' | ')})`);
    await sctx.close();
  }

  // ---- A REAL EXPORT, through the same door the command line uses ---------------------------
  const made = await page.evaluate(async () => {
    const studio = (window as unknown as { __studio: Door & { plan: (n: number, s: unknown, d: string) => { clips: { format: string; momentIds: string[]; number: number; hookVariant: number }[] } } }).__studio;
    const clip = studio.plan(7, null, '2026-12-02').clips.find((c) => c.format === 'flip')!;
    const out = await studio.run({ ...clip, fps: 30 });
    const head = atob(studio.read(`${out.name}.mp4`, 0, 12));
    // the same clip again, faster and without sound: fewer frames of the same script
    const quick = await studio.run({ ...clip, fps: 30, speed: 1.5, silent: true });
    // the cover picture and its 3:4 cut, decoded: their sizes, and where their light is
    // (no named helper in here: the page does not have the test runner's function wrapper)
    const [full, cut] = await Promise.all([`${out.name}.jpg`, `${out.name}-3x4.jpg`].map(async (name) => {
      const size = studio.size(name);
      const parts: string[] = [];
      for (let o = 0; o < size; o += 300_000) parts.push(atob(studio.read(name, o, 300_000)));
      const bytes = Uint8Array.from(parts.join(''), (ch) => ch.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
      const c = document.createElement('canvas');
      c.width = bitmap.width;
      c.height = bitmap.height;
      const g = c.getContext('2d')!;
      g.drawImage(bitmap, 0, 0);
      return g.getImageData(0, 0, c.width, c.height);
    }));
    // above the grid's cut, below it, the hook, the number, the mark; and the same hook, 240 rows higher, in the cut
    const [above, below, hook, series, mark, cutHook] = ([[full!, 0, 0, 1080, 240], [full!, 0, 1680, 1080, 240], [full!, 134, 290, 812, 216], [full!, 54, 1540, 276, 88], [full!, 750, 1540, 276, 88], [cut!, 134, 50, 812, 216]] as [ImageData, number, number, number, number][]).map(([img, x, y, w, h]) => {
      let n = 0;
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (img.data[(yy * img.width + xx) * 4]! > 150) n++;
      return n;
    });
    const coverShot = { size: [full!.width, full!.height, cut!.width, cut!.height], above: above!, below: below!, hook: hook!, series: series!, mark: mark!, cutHook: cutHook! };
    const size = studio.size(`${out.name}.mp4`);
    const cover = atob(studio.read(`${out.name}.jpg`, 0, 3)).charCodeAt(0);
    // and once more with the melody on (owner, 2026-12-11): the same clip, the same checks
    const tuned = await studio.run({ ...clip, fps: 30, melody: true });
    // and with the full music (owner, 2026-12-12)
    const scored = await studio.run({ ...clip, fps: 30, score: true });
    return { ...out, head, size, cover, coverShot, scored: { lufs: scored.lufs, peakDb: scored.peakDb, frames: scored.frames, ok: scored.checks.every((c) => c.ok), bytes: studio.size(`${scored.name}.mp4`) }, tuned: { lufs: tuned.lufs, peakDb: tuned.peakDb, frames: tuned.frames, ok: tuned.checks.every((c) => c.ok), bytes: studio.size(`${tuned.name}.mp4`) }, quick: { frames: quick.frames, durationMs: quick.durationMs, ok: quick.checks.every((c) => c.ok) } };
  });
  check(made.head.slice(4, 8) === 'ftyp', 'the export is an MP4 file');
  check(made.frames === Math.round((made.durationMs / 1000) * 30), `every frame was encoded (${made.frames})`);
  check(made.size > 500_000, `the file has real video in it (${made.size} bytes)`);
  check(made.cover === 0xff, 'the cover is a JPEG');
  // THE COVER SURVIVES THE PROFILE GRID (owner, 2026-12-06): everything lit is inside the middle 3:4
  check(made.coverShot.size.join('x') === '1080x1920x1080x1440', `the cover is 1080 x 1920 and its grid cut 1080 x 1440 (${made.coverShot.size.join(' x ')})`);
  check(made.coverShot.hook > 3000 && made.coverShot.series > 400 && made.coverShot.mark > 400, `the exported cover carries the hook, the clip's number and the mark (${JSON.stringify(made.coverShot)})`);
  check(made.coverShot.above < 150 && made.coverShot.below < 150, `nothing is lit in the parts a grid cuts away (${made.coverShot.above} above, ${made.coverShot.below} below)`);
  check(Math.abs(made.coverShot.cutHook - made.coverShot.hook) < made.coverShot.hook * 0.05, 'and the 3:4 cut is that same middle');
  check(made.sound !== 'none' && made.lufs !== null && Math.abs(made.lufs + 14) <= 1.5 && made.peakDb !== null && made.peakDb <= -1.4, `the sound is at the social level without clipping (${made.lufs} LUFS, peak ${made.peakDb} dB)`);
  check(made.checks.every((c) => c.ok), 'the exported clip passes its own pre-flight check');
  check(made.quick.durationMs === Math.round(made.durationMs / 1.5) && made.quick.frames === Math.round((made.quick.durationMs / 1000) * 30) && made.quick.ok, `at 1.5× speed the same clip is ${(made.quick.durationMs / 1000).toFixed(1)} s instead of ${(made.durationMs / 1000).toFixed(1)} s, in ${made.quick.frames} frames, and passes its check`);
  check(made.tuned.lufs !== null && Math.abs(made.tuned.lufs + 14) <= 1.5 && made.tuned.peakDb !== null && made.tuned.peakDb <= -1.4 && made.tuned.ok && made.tuned.frames === made.frames && made.tuned.bytes > 500_000, `exported with the melody on, the same clip is still ready to post (${made.tuned.lufs} LUFS, peak ${made.tuned.peakDb})`);
  check(made.scored.lufs !== null && Math.abs(made.scored.lufs + 14) <= 1.5 && made.scored.peakDb !== null && made.scored.peakDb <= -1.4 && made.scored.ok && made.scored.frames === made.frames && made.scored.bytes > 500_000, `exported with the full music, the same clip is still ready to post (${made.scored.lufs} LUFS, peak ${made.scored.peakDb})`);
  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  console.log(`content-studio: ${checks} checks passed`);
} finally {
  await browser.close();
  await server.close();
  api.close();
}
