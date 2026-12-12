// CONTENT STUDIO — make clips from the command line (script tool; not part of the game).
//
//   npx tsx scripts/studio-export.ts --week=7                 # a week of clips, one command
//   npx tsx scripts/studio-export.ts --week=14 --fps=60 --silent --answers
//   npx tsx scripts/studio-export.ts --examples               # one clip of each of five formats
//   npx tsx scripts/studio-export.ts --clip=spot:m992a818e:14 # one clip: format, moment id, number
//   npx tsx scripts/studio-export.ts --week=7 --won           # won games first (they end on the planet)
//   npx tsx scripts/studio-export.ts --week=7 --plain-ending  # won clips end on the plain card instead
//   npx tsx scripts/studio-export.ts --week=7 --sets          # every third clip of a series shows an earned set (only once the sets are live)
//   npx tsx scripts/studio-export.ts --week=7 --moves=2       # every clip shows 2 moves (1, 2 or 3)
//   npx tsx scripts/studio-export.ts --week=7 --any-moves     # also games with small moves in them (the default is exciting moves only)
//   npx tsx scripts/studio-export.ts --week=7 --speed=1.25    # every clip plays faster (0.75, 1, 1.25, 1.5)
//   npx tsx scripts/studio-export.ts --week=7 --roll=12345    # the same week as the run that printed that roll (every run is a new deal)
//   npx tsx scripts/studio-export.ts --week=7 --fixed         # the fixed order and the top-ranked moments, as before 2026-12-11
//
// It opens the SAME page the owner uses, in headless Chromium, and asks it to export: the same
// renderer, the same virtual clock, the same sound mix. This browser build cannot write AAC, so
// the page hands back H.264 video plus the mixed sound as WAV, and ffmpeg joins them without
// touching the picture (the video stream is copied, never re-encoded).
//
// Output goes OUTSIDE the repository (default ../futasaku-content-output, or STUDIO_OUT):
//   <id>.mp4            post-ready: 1080 x 1920, H.264, AAC, about -14 LUFS
//   covers/<id>.jpg     the cover picture, made for the profile grid (and <id>-3x4.jpg, its middle)
//   silent/, answers/   with --silent and --answers
//   captions.txt, captions.csv, posting-calendar.ics
//   studio-plan.json    the plan so far: series numbers and used moments carry on next time, and
//                       the page's Planner can Import it
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
import { createServer } from 'vite';
import { postingCalendar } from '../src/studio/extras.js';
import { acceptPlan, parseState } from '../src/studio/planner.js';
import type { PlannedClip } from '../src/studio/planner.js';
import type { PostKit } from '../src/studio/postkit.js';
import { FORMAT_INFO } from '../src/studio/script.js';
import type { FormatId } from '../src/studio/script.js';
import { cleanSpeed } from '../src/studio/speed.js';

const run = promisify(execFile);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = resolve(process.env.STUDIO_OUT ?? resolve(ROOT, '..', 'futasaku-content-output'));
if (OUT.startsWith(ROOT)) throw new Error('Videos are never written inside the repository. Set STUDIO_OUT to a folder outside it.');

const arg = (name: string): string | null => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const flag = (name: string): boolean => process.argv.includes(`--${name}`);
const fps = arg('fps') === '60' ? 60 : 30;

const ffmpeg = (): string => {
  const fromEnv = process.env.STUDIO_FFMPEG ?? process.env.CLIP_FFMPEG;
  return fromEnv && existsSync(fromEnv) ? fromEnv : 'ffmpeg';
};

const launch = async (): Promise<Browser> => {
  const tries = [process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : null, {}, { executablePath: '/opt/pw-browsers/chromium' }, { channel: 'chrome' }].filter((x): x is Record<string, string> => !!x);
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

type Spec = { format: FormatId; momentIds: string[]; number: number; hookVariant: number; fps: number; silent?: boolean; answer?: boolean; bed?: boolean; melody?: boolean; score?: boolean; planetEnding?: boolean; speed?: number; set?: string };
type Made = {
  name: string; frames: number; fps: number; sound: 'aac' | 'none' | 'wav'; lufs: number | null; peakDb: number | null; durationMs: number; bytes: number;
  hook: string; facts: { answer: string; board: string; scoreBefore: [number, number]; scoreAfter: [number, number] }; kit: PostKit; captions: string;
  checks: { ok: boolean; label: string; detail: string }[]; files: string[];
};
type Door = {
  ready: boolean;
  library: () => { moments: number; games: number; found: number };
  plan: (count: number, saved: unknown, today: string, o?: { won?: boolean; moves?: 1 | 2 | 3; exciting?: boolean; sets?: boolean; roll?: number }) => { clips: PlannedClip[]; skipped: string[] };
  run: (spec: Spec) => Promise<Made>;
  size: (name: string) => number;
  read: (name: string, offset: number, length: number) => string;
  drop: (name: string) => boolean;
};
declare global {
  interface Window {
    __studio: Door;
  }
}

const pull = async (page: Page, name: string, to: string): Promise<void> => {
  const size = await page.evaluate((n) => window.__studio.size(n), name);
  const parts: Buffer[] = [];
  const step = 3 * 1024 * 1024;
  for (let at = 0; at < size; at += step) parts.push(Buffer.from(await page.evaluate(([n, o, l]) => window.__studio.read(n, o, l), [name, at, step] as const), 'base64'));
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, Buffer.concat(parts));
  await page.evaluate((n) => window.__studio.drop(n), name);
};

/** Export one clip through the page and finish it on disk. Returns what was made. */
const make = async (page: Page, spec: Spec, folder: string): Promise<Made> => {
  const made = await page.evaluate((s) => window.__studio.run(s), spec);
  const target = resolve(OUT, folder, `${made.name}.mp4`);
  const video = resolve(OUT, '.work', `${made.name}.video.mp4`);
  const wav = resolve(OUT, '.work', `${made.name}.wav`);
  await pull(page, `${made.name}.mp4`, video);
  for (const cover of [`${made.name}.jpg`, `${made.name}-3x4.jpg`]) {
    if (!spec.answer && !spec.silent) await pull(page, cover, resolve(OUT, 'covers', cover));
    else await page.evaluate((n) => window.__studio.drop(n), cover);
  }
  mkdirSync(dirname(target), { recursive: true });
  if (made.sound === 'wav') {
    await pull(page, `${made.name}.wav`, wav);
    // join the page's own sound to the page's own picture: the video stream is copied untouched
    await run(ffmpeg(), ['-y', '-loglevel', 'error', '-i', video, '-i', wav, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-shortest', target]);
  } else writeFileSync(target, readFileSync(video));
  return made;
};

const today = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const csv = (text: string): string => `"${text.replace(/"/g, '""')}"`;

const main = async (): Promise<void> => {
  const started = Date.now();
  mkdirSync(OUT, { recursive: true });
  const planFile = resolve(OUT, 'studio-plan.json');
  let state = parseState(existsSync(planFile) && !flag('fresh') ? JSON.parse(readFileSync(planFile, 'utf8')) : null);

  const server = await createServer({ configFile: resolve(ROOT, 'web/vite.studio.config.ts'), server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on('pageerror', (e) => console.error(`page error: ${e.message}`));
    await page.goto(`http://localhost:${port}/`);
    await page.waitForFunction(() => window.__studio?.ready === true, null, { timeout: 120_000 });
    const lib = await page.evaluate(() => window.__studio.library());

    let clips: PlannedClip[] = [];
    const skipped: string[] = [];
    const single = arg('clip');
    if (single) {
      const [format, momentId, number] = single.split(':');
      clips = [{ id: `${FORMAT_INFO[format as FormatId].code}${String(Number(number ?? 1)).padStart(3, '0')}`, format: format as FormatId, number: Number(number ?? 1), momentIds: (momentId ?? '').split('+'), hookVariant: Number(arg('hook') ?? 0), hookText: '', difficulty: null, day: 1, made: today() }];
    } else {
      const count = flag('examples') ? 14 : Math.max(1, Math.min(14, Number(arg('week') ?? 7)));
      const asked = Number(arg('moves'));
      const moves = asked === 1 || asked === 2 || asked === 3 ? asked : null;
      // EVERY RUN IS A NEW DEAL (owner, 2026-12-11: "they always should be random"); the roll is
      // printed so a run can be made again. The examples and --fixed keep the fixed order.
      const asRoll = Number(arg('roll'));
      const roll = flag('examples') || flag('fixed') ? null : Number.isFinite(asRoll) && arg('roll') !== null ? asRoll >>> 0 : Math.floor(Math.random() * 0xffffffff) >>> 0;
      if (roll !== null) console.log(`studio export: roll ${roll} (add --roll=${roll} to deal the same week again)`);
      const plan = await page.evaluate(([n, saved, day, won, m, exciting, sets, r]) => window.__studio.plan(n, saved, day, { won, exciting, sets, ...(m ? { moves: m } : {}), ...(r === null ? {} : { roll: r }) }), [count, state, today(), flag('won'), moves, !flag('any-moves'), flag('sets'), roll] as const);
      clips = plan.clips;
      skipped.push(...plan.skipped);
      if (flag('examples')) {
        // finished examples: one of each of seven formats
        const want: FormatId[] = ['spot', 'flip', 'comeback', 'howto', 'ab', 'story', 'saga'];
        clips = want.map((f) => clips.find((c) => c.format === f)).filter((c): c is PlannedClip => !!c);
      }
    }

    console.log(`library: ${lib.moments} moments (from ${lib.found} found in ${lib.games} games). Making ${clips.length} clip${clips.length === 1 ? '' : 's'} at ${fps} fps -> ${OUT}`);
    const captions: string[] = [];
    const rows: string[] = ['file,format,caption,hashtags,shorts_title,pinned_comment,answer_reply,link_tiktok,link_shorts,link_reels'];
    const calendar: Parameters<typeof postingCalendar>[0] = [];
    let failedChecks = 0;
    for (const clip of clips) {
      const spec: Spec = { format: clip.format, momentIds: clip.momentIds, number: clip.number, hookVariant: clip.hookVariant, fps, bed: !flag('no-bed'), melody: flag('melody'), score: flag('score'), planetEnding: !flag('plain-ending'), speed: cleanSpeed(arg('speed')), ...(clip.set ? { set: clip.set } : {}) };
      const made = await make(page, spec, '.');
      const bad = made.checks.filter((c) => !c.ok);
      failedChecks += bad.length;
      console.log(`  ${made.name}.mp4  ${FORMAT_INFO[clip.format].name.padEnd(26)} ${(made.durationMs / 1000).toFixed(1)} s  ${made.frames} frames  ${made.lufs ?? '-'} LUFS  peak ${made.peakDb ?? '-'} dB  "${made.hook}"  ${bad.length ? `CHECK FAILED: ${bad.map((c) => c.label).join(', ')}` : 'pre-flight clear'}`);
      console.log(`      ${made.facts.board}: ${made.facts.answer} (${made.facts.scoreBefore.join(':')} -> ${made.facts.scoreAfter.join(':')})`);
      if (flag('silent')) await make(page, { ...spec, silent: true }, 'silent');
      if (flag('answers') && clip.format === 'spot') await make(page, { ...spec, answer: true }, 'answers');
      captions.push(made.captions);
      const k = made.kit;
      rows.push([`${made.name}.mp4`, FORMAT_INFO[clip.format].name, k.caption, k.hashtags.join(' '), k.title, k.pinnedComment, k.answerReply ?? '', k.links.tiktok, k.links.yt, k.links.ig].map(csv).join(','));
      calendar.push({ clip, caption: k.caption, hashtags: k.hashtags, link: k.links.tiktok });
      state = acceptPlan(state, [{ ...clip, hookText: made.hook }]);
    }
    writeFileSync(resolve(OUT, 'captions.txt'), `${captions.join('\n\n')}\n`);
    writeFileSync(resolve(OUT, 'captions.csv'), `${rows.join('\n')}\n`);
    writeFileSync(resolve(OUT, 'posting-calendar.ics'), postingCalendar(calendar, today(), 18));
    if (!flag('no-plan')) writeFileSync(planFile, `${JSON.stringify(state, null, 1)}\n`);
    rmSync(resolve(OUT, '.work'), { recursive: true, force: true });
    for (const line of skipped) console.log(`  skipped: ${line}`);
    console.log(`done in ${((Date.now() - started) / 1000).toFixed(0)} s: ${clips.length} clips, covers, captions.txt, captions.csv, posting-calendar.ics${failedChecks ? ` — ${failedChecks} pre-flight check(s) FAILED` : ''}`);
    if (failedChecks) process.exitCode = 1;
  } finally {
    await browser.close();
    await server.close();
  }
};

await main();
