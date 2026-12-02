// CONTENT STUDIO — the browser suite: the owner lock, the page, a real export.
//
//   node --import tsx web/e2e/content-studio.ts        (PW_CHROMIUM=<chromium> if Playwright's own is missing)
//
// The page is served by its own Vite config, exactly as `npm run studio:dev` serves it. A small
// stand-in for the admin API answers the session question, so the lock is tested for real:
// no token, a stranger's token, the owner's token.
import assert from 'node:assert/strict';
import { createServer as createHttp } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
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
const door = (page: Page): Promise<boolean> => page.evaluate(() => !!(window as unknown as { __studio?: Door }).__studio?.ready);

try {
  // ---- THE LOCK (a real host name, so the local-preview exception does not apply) ----------
  const locked = await browser.newContext();
  const stranger = await locked.newPage();
  const requested: string[] = [];
  stranger.on('request', (r) => requested.push(r.url()));
  await stranger.goto(`http://studio.test:${port}/`);
  await stranger.waitForFunction(() => /admin page/i.test(document.getElementById('studio-boot')?.textContent ?? ''), null, { timeout: 30_000 });
  check(/Sign in on the admin page/.test((await stranger.textContent('#studio-boot')) ?? ''), 'no token: the page asks for the admin sign-in');
  check(!(await door(stranger)), 'no token: the studio is not mounted');
  check(await stranger.locator('#studio').isHidden(), 'no token: nothing of the studio is shown');
  check(!requested.some((u) => /studio\/main|studio-data|mp4-muxer/.test(u)), 'no token: the studio code and the library are never requested');
  check(await stranger.locator('#studio-boot a').getAttribute('href') === `http://studio.test:${port}/admin/`, 'the sign-in link goes to the admin page');

  await stranger.evaluate(() => localStorage.setItem('futasaku.admin.token.v1', 'a-players-token-0123456789'));
  await stranger.reload();
  await stranger.waitForFunction(() => /for the owner/i.test(document.getElementById('studio-boot')?.textContent ?? ''), null, { timeout: 30_000 });
  check(!(await door(stranger)), 'a player who is not the owner is refused by the server');

  await stranger.evaluate((t) => localStorage.setItem('futasaku.admin.token.v1', t), OWNER);
  await stranger.reload();
  await stranger.waitForFunction(() => !!(window as unknown as { __studio?: Door }).__studio?.ready, null, { timeout: 90_000 });
  check(/Signed in as RYK/.test((await stranger.textContent('.st-sub')) ?? ''), 'the owner is let in, by name');
  check((await stranger.locator('meta[name="robots"]').getAttribute('content'))?.includes('noindex'), 'the page is noindex');
  await locked.close();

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
  check(labels.filter((l) => /Spot the Move/.test(l)).length === 4 && labels.some((l) => /Satisfying Flip/.test(l)) && labels.some((l) => /Comeback/.test(l)) && labels.some((l) => /How to Play/.test(l)), 'the week is the planned rotation');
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
  // ---- THE BACKGROUND IS ONE EVEN FIELD (owner: "the background creates a square under the board")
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
    // the commonest colour in a patch (the stars are a few pixels; the field is the rest)
    const patches: Record<string, [number, number, number, number]> = {
      aboveTheBoard: [10, 250, 90, 150], besideTheBoardLeft: [10, 700, 90, 400], besideTheBoardRight: [980, 700, 90, 400],
      atTheBoardsTopEdge: [10, 400, 90, 80], atTheBoardsBottomEdge: [10, 1360, 90, 80], belowTheBoard: [10, 1700, 90, 150], inTheBoardsCorner: [140, 470, 60, 40],
    };
    const out: Record<string, string> = {};
    for (const [name, [x, y, w, h]] of Object.entries(patches)) {
      const d = g.getImageData(x, y, w, h).data;
      const seen = new Map<string, number>();
      for (let i = 0; i < d.length; i += 4) seen.set(`${d[i]},${d[i + 1]},${d[i + 2]}`, (seen.get(`${d[i]},${d[i + 1]},${d[i + 2]}`) ?? 0) + 1);
      out[name] = [...seen.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    }
    return { out, background: R.BACKGROUND };
  }, ROOT);
  const colours = new Set(Object.values(field.out));
  check(colours.size === 1, `the background is the same colour above, beside, around and below the board (${JSON.stringify(field.out)})`);
  check([...colours][0] === '10,10,11' && field.background === '#0a0a0b', 'and that colour is the one background colour');

  for (const seam of seams) check(seam.worst === 0, `${seam.format}: the last frame is the first frame, pixel for pixel (worst difference ${seam.worst})`);
  check(seams.length === 8, 'all eight formats were checked for their loop');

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
