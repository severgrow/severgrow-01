// CLIP STUDIO — the exporter (script tool; not part of the game).
//
// Renders the hidden /clip page headlessly frame by frame (1080x1920, 30 fps), encodes the video
// with ffmpeg, and mixes the game's own recorded takes from the SAME event timeline the page plays.
// It also makes a contact sheet of every puzzle so the owner can pick favourites.
//
//   CHANNEL=futa-test npm run web:build
//   npx tsx scripts/clip-export.ts                 # 5 example videos + the contact sheet
//   npx tsx scripts/clip-export.ts --all           # all 50 videos
//   npx tsx scripts/clip-export.ts --ids=p003,p011 # chosen puzzles
//
// Everything is written OUTSIDE the repo (default ../severgrow-clip-output).
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import { clipSoundFile, clipSoundSeconds, clipSoundSemis } from '../web/src/clip/sound-map.js';

const run = promisify(execFile);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = resolve(ROOT, 'web/dist');
const PUZZLES = resolve(ROOT, 'web/public/clip-puzzles');
const SFX = resolve(ROOT, 'web/public/audio/fx');
const OUT = resolve(process.env.CLIP_OUT ?? resolve(ROOT, '..', 'severgrow-clip-output'));

const arg = (name: string): string | null => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};
const flag = (name: string): boolean => process.argv.includes(`--${name}`);
const ids = (): string[] | null => {
  const raw = arg('ids');
  if (raw) return raw.split(',').map((s) => (/^\d+$/.test(s) ? `p${s.padStart(3, '0')}` : s));
  return null;
};

const FPS = 30;
const VIDEO_W = 1080;
const VIDEO_H = 1920;
const VIEW_W = 360;
const VIEW_H = 640;
const SHEET_W = 360;
const SHEET_H = 640;
const SHEET_DPR = 1.5;
const SHEET_AT = 3_500;

const resolveFfmpeg = (): string => {
  const fromEnv = process.env.CLIP_FFMPEG;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const home = process.env.HOME ?? '';
  const cached = resolve(home, '.cache/futasaku-clip/ffmpeg');
  if (existsSync(cached)) return cached;
  return 'ffmpeg';
};

type Index = { puzzles: { id: string; file: string }[] };

type Plan = {
  usedCards: number[];
  switchAt: number;
  flights: { card: number; key: string; at: number; end: number }[];
  reveal: { key: string; at: number }[];
  removals: { key: string; at: number; owner: 0 | 1 }[];
  strike: unknown;
  sounds: { at: number; sound: Parameters<typeof clipSoundFile>[0]; semis?: number; gain?: number }[];
  scoreBefore: [number, number];
  scoreAfter: [number, number];
};

const startServer = async (): Promise<{ url: string; close: () => Promise<void> }> => {
  const types: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
    '.mp3': 'audio/mpeg',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
    '.webmanifest': 'application/manifest+json',
  };
  const server = createServer((req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      let path = decodeURIComponent(url.pathname);
      if (path === '/' || path === '') path = '/index.html';
      if (path === '/clip' || path === '/clip/') path = '/clip/index.html';
      const file = resolve(DIST, `.${path}`);
      if (!file.startsWith(DIST)) {
        res.statusCode = 403;
        res.end('forbidden');
        return;
      }
      if (!existsSync(file) || !statSync(file).isFile()) {
        res.statusCode = 404;
        res.end('not found');
        return;
      }
      res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream');
      res.setHeader('cache-control', 'no-store');
      createReadStream(file).pipe(res);
    } catch {
      res.statusCode = 500;
      res.end('server error');
    }
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('clip export: server has no port');
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((done) => server.close(() => done())),
  };
};

const launch = async () => {
  const wanted = process.env.PW_CHROMIUM;
  const tries = [
    ...(wanted ? [{ executablePath: wanted }] : []),
    {},
    { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
  ];
  let last: unknown;
  for (const options of tries) {
    try {
      return await chromium.launch({ headless: true, ...options });
    } catch (err) {
      last = err;
    }
  }
  throw last;
};

const videoArgs = (frames: string, out: string): string[] => [
  '-y',
  '-hide_banner',
  '-loglevel',
  'error',
  '-start_number',
  '0',
  '-framerate',
  String(FPS),
  '-i',
  frames,
  '-vf',
  `scale=${VIDEO_W}:${VIDEO_H}:flags=lanczos,format=yuv420p`,
  '-c:v',
  'libx264',
  '-preset',
  'medium',
  '-crf',
  '19',
  '-r',
  String(FPS),
  '-movflags',
  '+faststart',
  out,
];

const audioFilter = (plan: Plan): string[] => {
  const sounds = plan.sounds;
  const filters: string[] = [];
  sounds.forEach((s, i) => {
    const vol = Math.max(0, Math.min(1, s.gain ?? 1)).toFixed(3);
    const semis = clipSoundSemis(s.sound) + (s.semis ?? 0);
    const ratio = 2 ** (semis / 12);
    // Pitch steps, exactly where the page steps: a Bloom's cards climb, the Blast sits three
    // semitones down. atempo restores the take's length after asetrate moves its pitch.
    const pitch = semis
      ? `asetrate=${Math.round(44_100 * ratio)},aresample=44100,atempo=${(1 / ratio).toFixed(6)},`
      : '';
    // A note-set file holds nine notes: the clip plays its first note only, as the page does.
    const seconds = clipSoundSeconds(s.sound);
    const cut = seconds === null ? '' : `atrim=0:${seconds.toFixed(3)},`;
    filters.push(`[${i + 1}:a]${cut}aformat=sample_rates=44100:channel_layouts=stereo,${pitch}volume=${vol},adelay=delays=${Math.round(s.at)}:all=1[s${i}]`);
  });
  const mix = sounds.map((_, i) => `[s${i}]`).join('');
  filters.push(`${mix}amix=inputs=${sounds.length}:normalize=0:dropout_transition=0,alimiter=limit=0.95,apad=whole_dur=14,aformat=sample_rates=44100:channel_layouts=stereo[a]`);
  return filters;
};

const main = async (): Promise<void> => {
  if (!existsSync(resolve(DIST, 'clip/index.html'))) {
    throw new Error('clip export: no clip build. Run `CHANNEL=futa-test npm run web:build` first.');
  }
  const ffmpeg = resolveFfmpeg();
  const index = JSON.parse(readFileSync(resolve(PUZZLES, 'index.json'), 'utf8')) as Index;
  const wanted = ids() ?? index.puzzles.slice(0, flag('all') ? index.puzzles.length : 5).map((p) => p.id);
  const toExport = index.puzzles.filter((p) => wanted.includes(p.id));
  if (!toExport.length) throw new Error(`clip export: none of ${wanted.join(',')} exist`);

  mkdirSync(resolve(OUT, 'videos'), { recursive: true });
  mkdirSync(resolve(OUT, 'sheets'), { recursive: true });
  mkdirSync(resolve(OUT, 'frames'), { recursive: true });

  const server = await startServer();
  const browser = await launch();
  const made: { id: string; file: string; bytes: number }[] = [];
  try {
    for (const entry of toExport) {
      const started = Date.now();
      const context = await browser.newContext({ viewport: { width: VIEW_W, height: VIEW_H }, deviceScaleFactor: 3 });
      const page = await context.newPage();
      await page.goto(`${server.url}/clip/?p=${entry.id}&record=1`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => (window as unknown as { __clip?: { ready?: boolean } }).__clip?.ready === true, null, { timeout: 60_000 });
      await page.evaluate(() => document.fonts.ready);
      const duration = (await page.evaluate(() => (window as unknown as { __clip: { duration: number } }).__clip.duration)) as number;
      const plan = (await page.evaluate(() => (window as unknown as { __clip: { plan: () => Plan } }).__clip.plan())) as Plan;
      const frames = Math.round((duration / 1000) * FPS);
      const dir = resolve(OUT, 'frames', entry.id);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      for (let i = 0; i < frames; i++) {
        const ms = (i * 1000) / FPS;
        await page.evaluate((t) => (window as unknown as { __clip: { seek: (ms: number) => Promise<void> } }).__clip.seek(t), ms);
        await page.screenshot({ path: resolve(dir, `frame-${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
      }
      const silent = resolve(OUT, 'videos', `${entry.id}-silent.mp4`);
      await run(ffmpeg, videoArgs(resolve(dir, 'frame-%05d.jpg'), silent), { maxBuffer: 1024 * 1024 * 32 });
      const out = resolve(OUT, 'videos', `${entry.id}.mp4`);
      const inputs = plan.sounds.map((s) => resolve(SFX, clipSoundFile(s.sound)));
      const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', silent, ...inputs.flatMap((f) => ['-i', f]), '-filter_complex', audioFilter(plan).join(';'), '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', '14', '-movflags', '+faststart', out];
      await run(ffmpeg, args, { maxBuffer: 1024 * 1024 * 32 });
      rmSync(silent, { force: true });
      rmSync(dir, { recursive: true, force: true });
      const bytes = statSync(out).size;
      made.push({ id: entry.id, file: out, bytes });
      console.log(`video ${entry.id}: ${(bytes / 1024 / 1024).toFixed(1)} MB in ${((Date.now() - started) / 1000).toFixed(1)} s (${frames} frames, ${plan.sounds.length} sounds)`);
      await context.close();
    }

    // CONTACT SHEET: one picture of every puzzle at the hint beat.
    if (!flag('no-contact')) {
      console.log(`contact sheet: ${index.puzzles.length} puzzles at ${SHEET_AT} ms ...`);
      const context = await browser.newContext({ viewport: { width: SHEET_W, height: SHEET_H }, deviceScaleFactor: SHEET_DPR });
      const page = await context.newPage();
      for (let i = 0; i < index.puzzles.length; i++) {
        const entry = index.puzzles[i]!;
        await page.goto(`${server.url}/clip/?p=${entry.id}&sheet=1&record=1`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => (window as unknown as { __clip?: { ready?: boolean } }).__clip?.ready === true, null, { timeout: 60_000 });
        await page.evaluate((t) => (window as unknown as { __clip: { seek: (ms: number) => Promise<void> } }).__clip.seek(t), SHEET_AT);
        await page.screenshot({ path: resolve(OUT, 'sheets', `sheet-${String(i + 1).padStart(3, '0')}.jpg`), type: 'jpeg', quality: 92 });
      }
      await context.close();
      const sheet = resolve(OUT, 'contact-sheet.jpg');
      await run(
        ffmpeg,
        [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          '-framerate',
          '1',
          '-start_number',
          '1',
          '-i',
          resolve(OUT, 'sheets', 'sheet-%03d.jpg'),
          '-filter_complex',
          'tile=5x10:margin=12:padding=6:color=0x0e0f10',
          '-frames:v',
          '1',
          '-q:v',
          '2',
          sheet,
        ],
        { maxBuffer: 1024 * 1024 * 64 },
      );
      console.log(`contact sheet: ${sheet}`);
    }
  } finally {
    await browser.close();
    await server.close();
  }

  const manifest = { madeAt: new Date().toISOString(), videos: made, contactSheet: resolve(OUT, 'contact-sheet.jpg') };
  const manifestPath = resolve(OUT, 'manifest.json');
  const { writeFileSync } = await import('node:fs');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`\n${made.length} videos + contact sheet in ${OUT}`);
  for (const m of made) console.log(`  ${m.file}`);
  console.log(`  ${manifest.contactSheet}`);
};

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
