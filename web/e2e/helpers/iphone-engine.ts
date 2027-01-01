// A SUITE THAT PLAYS TO A WIN, ON THE IPHONE'S BROWSER ENGINE. On Linux that engine draws with Skia, and now
// and then its page process dies on Skia's own check while a win is drawn (docs/PERFORMANCE-RELIABILITY-2026-11.md,
// "The death of a page at a win, found"). Page code cannot reach that, and an iPhone or a Mac draws with Core
// Graphics instead; .github/workflows/apple-engine.yml plays the same wins there.
//
// So when, and only when, the engine's own process died on Linux, the suite is played again once, and says so.
// Any failed check, page error or silence fails at once, and so does a second death.
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { webkit, type Browser, type Page } from 'playwright-core';

/**
 * THE IPHONE'S ENGINE, FOR A SUITE THAT PLAYS TO A WIN. On Linux its build keeps every 2D canvas as a picture on an emulated
 * graphics card, and its store of those pictures loses count when frames come fast: that is the death above (counted in
 * docs/PERFORMANCE-RELIABILITY-2026-11.md, "The death of a page at a win, found"). `willReadFrequently` is the web's own way to ask for a canvas in plain
 * memory, which is the nearer thing to an iPhone as well. Nothing else about the page changes, and a Mac is left alone.
 */
export const plainCanvases = (): void => {
  for (const C of [window.HTMLCanvasElement, window.OffscreenCanvas]) {
    if (!C) continue;
    const own = C.prototype.getContext as (this: unknown, kind: string, options?: object) => unknown;
    (C.prototype as unknown as { getContext: typeof own }).getContext = function (kind, options) { return own.call(this, kind, kind === '2d' ? { ...options, willReadFrequently: true } : options); };
  }
};
export const launchIphoneEngine = async (platform: string = process.platform, start: () => Promise<Browser> = () => webkit.launch()): Promise<Browser> => {
  const browser = await start();
  if (platform !== 'linux') return browser;
  const context = browser.newContext.bind(browser);
  browser.newContext = async (o) => { const c = await context(o); await c.addInitScript(plainCanvases); return c; };
  browser.newPage = async (o) => { const c = await browser.newContext(o), page = await c.newPage(); page.on('close', () => void c.close().catch(() => undefined)); return page; };
  return browser;
};

// (31 Dec: face-down hears of the death from the page's own crash event, and says so in these words; and a page load
// can end in the engine's "internal error", its own word for a process of its own that failed, not for an answer it got.)
export const ENGINE_DIED = /(?:Target|Page) crashed|the engine's page process died|WebKit encountered an internal error/;
export const playAgain = (code: number, log: string, platform: string, round: number): boolean =>
  code !== 0 && round === 1 && platform === 'linux' && ENGINE_DIED.test(log);

/**
 * The same rule for one game of a suite that plays many wins: every win is a chance for the engine to die, so a whole
 * suite played again meets as many chances again (1 Jan: two deaths over four plays of first-games). Here only the game
 * that died is played again, once. Such a suite is not played again as a whole: `onIphoneEngine(suite, false)`.
 */
export const gameAgain = async (name: string, game: () => Promise<void>, platform: string = process.platform): Promise<void> => {
  try { await game(); } catch (e) {
    if (!playAgain(1, String(e), platform, 1)) throw e;
    console.log(`::notice title=${name}::the Linux build of the iPhone engine died while drawing (not the page); this game is played again once`);
    await game();
  }
};

/** The engine's own page processes and what the system says of each: its state, and whether it is being written to a crash file. */
const engineProcesses = (): string[] => {
  try {
    return readdirSync('/proc').filter((d) => /^\d+$/.test(d)).flatMap((pid) => {
      try {
        const s = readFileSync(`/proc/${pid}/status`, 'utf8'), of = (key: string): string => new RegExp(`^${key}:\\s*(.*)$`, 'm').exec(s)?.[1] ?? '';
        return /WebProcess/.test(of('Name')) ? [`${of('Name')} ${of('State')}, dumping ${of('CoreDumping')}`] : [];
      } catch { return []; }
    });
  } catch { return []; }
};

/**
 * What a page that has stopped says for itself. A process that died on the engine's own check is silent for as long as
 * the system takes to write its crash file (GitHub's machines write one, 31 Dec): that is a dead page, not a slow one.
 */
export const lastWord = async (page: Page): Promise<string> => {
  const answer = await Promise.race([page.evaluate(() => {
    const h = (window as unknown as { __severgrow?: { busy(): boolean; state(): { phase: string; result?: unknown } | null } }).__severgrow, s = h?.state();
    return JSON.stringify({ classes: document.documentElement.className, hidden: document.hidden, busy: h?.busy(), phase: s?.phase, result: s?.result });
  }), new Promise<null>((said) => setTimeout(() => said(null), 5000))]).catch((e: unknown) => String(e));
  // A page that is gone while its browser still runs was not closed by the suite (a suite closes its pages after its last
  // word, or the whole browser with them): the engine took it away with the process that died (GitHub, 1 Jan).
  if (answer !== null && /has been closed/.test(answer) && page.context().browser()?.isConnected()) return `the engine's page process died, and its page with it (${answer})`;
  if (answer !== null) return answer;
  const now = engineProcesses();
  if (now.some((p) => /dumping 1/.test(p))) return `Page crashed: its process is being written to a crash file (${now.join('; ')})`;
  const died = await page.waitForEvent('crash', { timeout: 45_000 }).then(() => true, () => false);
  return died ? `Page crashed (${now.join('; ')})` : `the page no longer answers (${now.join('; ') || 'no page process'})`;
};

const play = (file: string): Promise<{ code: number; log: string }> => new Promise((done) => {
  const child = spawn(process.execPath, [...process.execArgv, file], { env: { ...process.env, PW_ENGINE: 'webkit' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d: Buffer) => { log += d; process.stdout.write(d); });
  child.stderr.on('data', (d: Buffer) => { log += d; process.stderr.write(d); });
  child.on('close', (code) => done({ code: code ?? 1, log }));
});

export const onIphoneEngine = async (suite: string, whole = true): Promise<void> => {
  const file = fileURLToPath(new URL(`../${suite}.ts`, import.meta.url));
  let round = 1, end = await play(file);
  if (whole && playAgain(end.code, end.log, process.platform, round)) {
    console.log(`::notice title=${suite}::the Linux build of the iPhone engine died while drawing (not the page); played again once`);
    round++; end = await play(file);
  }
  process.exit(end.code);
};
