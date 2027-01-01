// THE GAME'S MUSIC, in a real browser against the built page (owner, 2026-12-12: "Music engine
// expansion and implementing it in game as well as clips"; docs/look/MUSIC-ENGINE.md).
//   1. ON QUIETLY BY DEFAULT (owner, 2026-12-13: "On quietly by default yeah"; before that this
//      pinned "down until the player raises it", and before "No music tho on live .com" it pinned
//      "the live address has no Music switch"). A player who has never chosen: the fader stands at
//      the quiet level, nothing is built before their first touch, that touch starts the music,
//      taking it down is kept. A player who keeps the game's sounds off is not given music, and
//      gets it with the sounds when they switch those on.
//   2. For a player who took the music down, Settings has the "Music" row in the Sound group, off;
//      while it is off nothing of the music exists.
//   3. A tap turns it on: the first 32-second section is written in a worker (the page stays free),
//      arrives as 41 seconds of quiet stereo sound, and the next section is placed exactly 32
//      seconds after it on the audio clock.
//   4. A hidden page: the audio engine sleeps (its clock is the music's only timer).
//   5. Off: the sections stop and the worker is gone. On again: the piece carries on.
//   6. The choice is remembered; after a reload the music waits for the player's first touch.
// Run: CHANNEL=futa04 npm run web:build && node --import tsx web/e2e/music.ts   (music-ios.ts: the iPhone engine)
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import type { Page } from 'playwright-core';
import { dragFader } from './helpers/fader.js';
import { lastWord } from './helpers/iphone-engine.js';
import { servePreview, closePreview } from './helpers/preview-port.js';

const ENGINE = process.env.PW_ENGINE === 'webkit' ? 'webkit' : 'chromium';
const served = await servePreview(0, { logLevel: 'silent' });
const browser = ENGINE === 'webkit'
  ? await webkit.launch()
  : await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
let checks = 0;
const check = (ok: unknown, name: string, note = '') => {
  assert(ok, `${name}${note ? ` (${note})` : ''}`);
  checks++;
  console.log(`PASS  ${name}${note ? `  (${note})` : ''}`);
};

type Started = { at: number; now: number; duration: number; rate: number; channels: number; rms: number; peak: number };
type Watch = { workers: { url: string; closed: boolean }[]; starts: Started[]; state: () => string | null };
type Stats = { running: boolean; alive: number; asked: number; next: number; seed: number | null } | null;
type Hook = { ready?: () => boolean; music: () => Stats };

/** What a player has saved before the page opens (once per visit: a reload keeps what the page saved). */
type Before = { musicDown?: boolean; soundOff?: boolean };
let latest: Page | null = null;
const open = async (path: string, before: Before = {}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  const page = latest = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((b: Before) => {
    if (sessionStorage.getItem('music-e2e-seeded')) return;
    sessionStorage.setItem('music-e2e-seeded', '1');
    // (every channel's prefix: the page adds its own, channel.ts)
    for (const prefix of ['', 'main2:', 'futa04:', 'futa05:', 'futa05-test:', 'futa-test:']) {
      if (b.musicDown) localStorage.setItem(`${prefix}music.on`, '0');
      // (the sound choice is saved under its own name with the moment it was made, logic/settings.ts)
      if (b.soundOff) localStorage.setItem(`${prefix}severgrow.settings.v1`, JSON.stringify({ soundOn: false, soundChosenAt: Date.now() }));
    }
  }, before);
  await page.addInitScript(() => {
    (window as unknown as { __name: unknown }).__name = (f: unknown) => f;
    let ctx: BaseAudioContext | null = null;
    const watch: Watch = { workers: [], starts: [], state: () => ctx?.state ?? null };
    (window as unknown as { __musicWatch: Watch }).__musicWatch = watch;
    const Real = window.Worker;
    window.Worker = class extends Real {
      private entry: { url: string; closed: boolean };
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        this.entry = { url: String(url), closed: false };
        watch.workers.push(this.entry);
      }
      override terminate(): void {
        this.entry.closed = true;
        super.terminate();
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, when?: number, offset?: number, duration?: number): void {
      const b = this.buffer;
      // (a section of the music is far longer than any of the game's own sounds)
      if (b && b.duration > 20) {
        ctx = this.context;
        const x = b.getChannelData(0);
        let sum = 0;
        let peak = 0;
        for (let i = 0; i < x.length; i++) {
          sum += x[i]! * x[i]!;
          if (Math.abs(x[i]!) > peak) peak = Math.abs(x[i]!);
        }
        watch.starts.push({ at: when ?? 0, now: this.context.currentTime, duration: b.duration, rate: b.sampleRate, channels: b.numberOfChannels, rms: Math.sqrt(sum / x.length), peak });
      }
      if (duration === undefined) start.call(this, when, offset);
      else start.call(this, when, offset, duration);
    };
  });
  await page.goto(`${served.url}${path}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!(window as unknown as { __severgrow?: Hook }).__severgrow?.ready?.(), undefined, { timeout: 60_000 });
  await page.waitForSelector('#menu:not([hidden])', { timeout: 30_000 });
  await page.waitForTimeout(800);
  return { page, errors, close: () => context.close() };
};
const stats = (page: Page): Promise<Stats> => page.evaluate(() => (window as unknown as { __severgrow: Hook }).__severgrow.music());
const watched = (page: Page): Promise<{ workers: { url: string; closed: boolean }[]; starts: Started[]; state: string | null }> =>
  page.evaluate(() => {
    const w = (window as unknown as { __musicWatch: Watch }).__musicWatch;
    return { workers: w.workers.filter((x) => /music/.test(x.url)), starts: w.starts, state: w.state() };
  });
const openSettings = async (page: Page): Promise<void> => {
  await page.click('#menu-settings');
  await page.waitForFunction(() => { const s = document.getElementById('sheet-settings'); return !!s && !s.hidden && getComputedStyle(s).visibility !== 'hidden'; }, undefined, { timeout: 10_000 });
  await page.waitForTimeout(500);
};

try {
  // ---- 1. on quietly by default, at the live address ----
  {
    const { page, errors, close } = await open('');
    // THE OWNER CHANGED THE RULE (2026-12-13: "On quietly by default yeah"). These checks pinned
    // "live: Settings has the Music fader, down until the player raises it / while it is down there
    // is no music worker / raised, the first section arrives / down again, the sections are let go".
    const fresh = await page.evaluate(() => ({
      level: (document.getElementById('music-fader') as HTMLInputElement | null)?.value ?? null,
      off: document.querySelectorAll('#music-row .fader.is-off').length,
      on: localStorage.getItem('music.on'), saved: localStorage.getItem('music.level'),
    }));
    check(fresh.level === '45' && fresh.off === 0, 'a new player: the Music fader stands at the quiet level', JSON.stringify(fresh));
    check(fresh.on === null && fresh.saved === null, 'a default is not a choice: nothing is saved for it');
    await page.waitForTimeout(1500);
    const untouched = await watched(page);
    const idle = await stats(page);
    check(untouched.workers.length === 0 && untouched.starts.length === 0 && idle !== null && !idle.running && idle.alive === 0, 'before the first touch there is no music worker and nothing is played');
    await openSettings(page);
    await page.waitForFunction(() => (window as unknown as { __musicWatch: Watch }).__musicWatch.starts.length >= 1, undefined, { timeout: 90_000 });
    const first = (await watched(page)).starts[0]!;
    check(Math.abs(first.duration - 41) < 0.05 && first.rms > 0.004 && first.rms < 0.2, 'the first touch starts it: the first section arrives and is real, quiet sound', `${first.duration.toFixed(2)} s, level ${(20 * Math.log10(first.rms)).toFixed(1)} dB`);
    await dragFader(page, 'music-fader', 0);
    await page.waitForTimeout(400);
    const stopped = await stats(page);
    check(!!stopped && !stopped.running && stopped.alive === 0, 'taken down, the sections are let go');
    check((await page.evaluate(() => localStorage.getItem('music.on'))) === '0', 'and that is the player\'s choice now: saved');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!(window as unknown as { __severgrow?: Hook }).__severgrow?.ready?.(), undefined, { timeout: 60_000 });
    await page.waitForSelector('#menu:not([hidden])', { timeout: 30_000 });
    await openSettings(page);
    await page.waitForTimeout(1500);
    const later = await watched(page);
    check(Number(await page.locator('#music-fader').inputValue()) === 0 && later.workers.length === 0, 'on the next visit it stays down, and nothing is built');
    check(errors.length === 0, 'default: no page errors', errors.slice(0, 3).join(' | '));
    await close();
  }
  // ---- 1b. a player who keeps the game silent is not given music ----
  {
    const { page, errors, close } = await open('', { soundOff: true });
    await openSettings(page);
    await page.waitForTimeout(1500);
    const silent = await watched(page);
    check(Number(await page.locator('#music-fader').inputValue()) === 0 && Number(await page.locator('#sound-fader').inputValue()) === 0 && silent.workers.length === 0,
      'a player with the game\'s sounds off: both faders down, no music worker');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    check((await page.locator('#menu-sound').getAttribute('aria-pressed')) === 'false', 'the menu\'s key shows off');
    await page.click('#menu-sound');
    await page.waitForFunction(() => !!(window as unknown as { __severgrow: Hook }).__severgrow.music()?.running, undefined, { timeout: 10_000 });
    await openSettings(page);
    check(Number(await page.locator('#music-fader').inputValue()) === 45 && Number(await page.locator('#sound-fader').inputValue()) > 0, 'they switch the sounds on: the music comes with them, quietly');
    check(errors.length === 0, 'silent player: no page errors', errors.slice(0, 3).join(' | '));
    await close();
  }
  // ---- 1c. the same player raises the Sound fader in Settings instead ----
  {
    const { page, errors, close } = await open('', { soundOff: true });
    await openSettings(page);
    await dragFader(page, 'sound-fader', 60);
    await page.waitForFunction(() => !!(window as unknown as { __severgrow: Hook }).__severgrow.music()?.running, undefined, { timeout: 10_000 });
    check(Number(await page.locator('#music-fader').inputValue()) === 45 && (await page.locator('#music-row .fader.is-off').count()) === 0, 'raising Sound from off brings the music they never chose, and the Music fader shows it');
    check((await page.evaluate(() => localStorage.getItem('music.on'))) === null, 'still not saved as their choice');
    await dragFader(page, 'music-fader', 0);
    await page.waitForTimeout(400);
    await dragFader(page, 'sound-fader', 0);
    await page.waitForTimeout(300);
    await dragFader(page, 'sound-fader', 60);
    await page.waitForTimeout(600);
    check(Number(await page.locator('#music-fader').inputValue()) === 0 && !(await page.evaluate(() => !!(window as unknown as { __severgrow: Hook }).__severgrow.music()?.running)), 'once they have taken the music down it does not come back with the sounds');
    check(errors.length === 0, 'Sound fader: no page errors', errors.slice(0, 3).join(' | '));
    await close();
  }

  // ---- 2-5. /test/ ----
  {
    // (a player who took the music down: the checks from here on are about the fader itself)
    const { page, errors, close } = await open('test/', { musicDown: true });
    await openSettings(page);
    const row = page.locator('#sound-settings #music-row');
    check((await row.count()) === 1 && (await row.isVisible()), '/test/: the Sound group has a Music row');
    check(((await row.locator('span').first().textContent()) ?? '').trim() === 'Music', 'it is named Music');
    const box = await row.boundingBox();
    check(!!box && box.height >= 44, 'the row is a full touch target', `${Math.round(box?.height ?? 0)}px`);
    // OWNER CHANGED THE CONTROL (2026-12-13: "Sound and music should be faders in settings in style of
    // toggles"): this was a switch that a tap turned on. It is a fader now; all the way down is off.
    const fader = page.locator('#music-fader');
    const level = async () => Number(await fader.inputValue());
    // (read by the page's own name for it: the page adds the channel's prefix itself, channel.ts)
    const saved = () => page.evaluate(() => localStorage.getItem('music.level'));
    check((await level()) === 0 && (await page.locator('#music-row .fader.is-off').count()) === 1, 'the fader is down (off) for a player who took it down');
    const touch = await fader.boundingBox();
    check(!!touch && touch.height >= 44, 'the fader gives a thumb 44px to hold', `${Math.round(touch?.height ?? 0)}px`);
    await page.waitForTimeout(1500);
    const idle = await watched(page);
    const before = await stats(page);
    check(idle.workers.length === 0 && idle.starts.length === 0 && before !== null && !before.running && before.alive === 0 && before.seed === null, 'off: no music worker, no section, no piece chosen');

    // on: the longest pause of the page while the first section is written
    await page.evaluate(() => {
      const w = window as unknown as { __stall: number; __stallTick: number };
      w.__stall = 0;
      let last = performance.now();
      w.__stallTick = window.setInterval(() => {
        const now = performance.now();
        w.__stall = Math.max(w.__stall, now - last);
        last = now;
      }, 5);
    });
    const began = Date.now();
    await dragFader(page, 'music-fader', 60);
    check((await level()) === 60 && (await page.locator('#music-row .fader.is-off').count()) === 0, 'dragging the cap up turns it on, at that level', `level ${await level()}`);
    check((await saved()) === '60', 'the level is saved when the player lets go');
    await page.waitForFunction(() => (window as unknown as { __musicWatch: Watch }).__musicWatch.starts.length >= 1, undefined, { timeout: 90_000 });
    const firstMs = Date.now() - began;
    const stall = await page.evaluate(() => { const w = window as unknown as { __stall: number; __stallTick: number }; clearInterval(w.__stallTick); return w.__stall; });
    const one = (await watched(page)).starts[0]!;
    check(Math.abs(one.duration - 41) < 0.05 && one.rate === 32000 && one.channels === 2, 'the first section arrives: 32 seconds and its 9-second tail, in stereo', `${one.duration.toFixed(2)} s at ${one.rate} Hz, after ${firstMs} ms`);
    check(one.rms > 0.004 && one.rms < 0.2 && one.peak < 0.7, 'it is real sound, and quiet', `level ${(20 * Math.log10(one.rms)).toFixed(1)} dB, peak ${(20 * Math.log10(one.peak)).toFixed(1)} dB`);
    check(one.at >= one.now && one.at - one.now < 0.25, 'it starts at once');
    check(stall < 200, 'the page stays free while it is written', `longest pause ${Math.round(stall)} ms`);
    await page.waitForFunction(() => (window as unknown as { __musicWatch: Watch }).__musicWatch.starts.length >= 2, undefined, { timeout: 90_000 });
    const two = await watched(page);
    check(Math.abs(two.starts[1]!.at - (two.starts[0]!.at + 32)) < 1e-6, 'the second section is placed exactly 32 seconds after the first', `${(two.starts[1]!.at - two.starts[0]!.at).toFixed(6)} s`);
    const playing = await stats(page);
    check(!!playing && playing.running && playing.alive === 2 && playing.asked === 1 && playing.seed !== null, 'two sections are held, and no third is written before the first has ended', JSON.stringify(playing));
    check(two.workers.length === 1 && !two.workers[0]!.closed, 'one music worker');
    check(two.state === 'running', 'the audio engine is running');

    // hidden: the engine sleeps; back: it wakes
    await page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:true});Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'))");
    await page.waitForFunction(() => (window as unknown as { __musicWatch: Watch }).__musicWatch.state() !== 'running', undefined, { timeout: 10_000 });
    check(true, 'hidden: the audio engine sleeps, and the music\'s clock with it', (await watched(page)).state ?? '');
    await page.evaluate("delete document.hidden;delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'))");
    await page.waitForFunction(() => (window as unknown as { __musicWatch: Watch }).__musicWatch.state() === 'running', undefined, { timeout: 10_000 });
    check(true, 'shown again: it wakes');

    // off, and on again
    await dragFader(page, 'music-fader', 0);
    await page.waitForTimeout(300);
    check((await level()) === 0 && (await page.evaluate(() => localStorage.getItem('music.on'))) === '0', 'all the way down is off, and remembered');
    const off = await stats(page);
    const offWatch = await watched(page);
    check(!!off && !off.running && off.alive === 0 && offWatch.workers[0]!.closed, 'off: the sections are let go and the worker is gone');
    await dragFader(page, 'music-fader', 40);
    await page.waitForFunction(() => (window as unknown as { __musicWatch: Watch }).__musicWatch.starts.length >= 3, undefined, { timeout: 90_000 });
    const again = await stats(page);
    const againWatch = await watched(page);
    check(!!again && again.running && again.seed === playing!.seed && again.next === 3, 'on again: the same piece carries on with its next section', JSON.stringify(again));
    check(againWatch.workers.length === 2 && againWatch.workers.filter((x) => !x.closed).length === 1, 'with one new worker');
    check(errors.length === 0, '/test/: no page errors', errors.slice(0, 3).join(' | '));

    // ---- 6. remembered; waits for the first touch ----
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!(window as unknown as { __severgrow?: Hook }).__severgrow?.ready?.(), undefined, { timeout: 60_000 });
    await page.waitForSelector('#menu:not([hidden])', { timeout: 30_000 });
    await page.waitForTimeout(1500);
    const cold = await stats(page);
    const coldWatch = await watched(page);
    check(!!cold && !cold.running && coldWatch.workers.length === 0, 'after a reload nothing is written before the player touches the page');
    await openSettings(page);
    check(Number(await page.locator('#music-fader').inputValue()) === 40, 'the level is remembered', await page.locator('#music-fader').inputValue());
    await page.waitForFunction(() => !!(window as unknown as { __severgrow: Hook }).__severgrow.music()?.running, undefined, { timeout: 10_000 });
    check(true, 'the first touch starts the music');
    check(errors.length === 0, 'no page errors after the reload', errors.slice(0, 3).join(' | '));

    // ---- 7. the menu's sound key switches off both the game's sounds and the music (owner,
    // 2026-12-13: "The sound toggle in main menu top left corner should switch off both fx and music")
    const running = () => page.evaluate(() => !!(window as unknown as { __severgrow: Hook }).__severgrow.music()?.running);
    const pressed = () => page.locator('#menu-sound').getAttribute('aria-pressed');
    const levels = async () => ({ sound: Number(await page.locator('#sound-fader').inputValue()), music: Number(await page.locator('#music-fader').inputValue()) });
    const closeSettings = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(500); };
    const both = await levels();
    check(both.sound > 0 && both.music === 40, 'both play: the game\'s sounds and the music', JSON.stringify(both));
    await closeSettings();
    check((await pressed()) === 'true', 'the key shows sound on');
    await page.click('#menu-sound');
    await page.waitForFunction(() => !(window as unknown as { __severgrow: Hook }).__severgrow.music()?.running, undefined, { timeout: 10_000 });
    check((await pressed()) === 'false', 'one press: the key shows off, and the music has stopped');
    await openSettings(page);
    const muted = await levels();
    check(muted.sound === 0 && muted.music === 0, 'Settings shows both faders down', JSON.stringify(muted));
    await closeSettings();
    await page.click('#menu-sound');
    await page.waitForFunction(() => !!(window as unknown as { __severgrow: Hook }).__severgrow.music()?.running, undefined, { timeout: 10_000 });
    check((await pressed()) === 'true', 'pressed again: the music plays again');
    await openSettings(page);
    const back = await levels();
    check(back.sound === both.sound && back.music === 40, 'both are back at the levels they had', JSON.stringify(back));
    // music alone: the player takes the game's sounds down in Settings and keeps the music
    await dragFader(page, 'sound-fader', 0);
    await page.waitForTimeout(300);
    await closeSettings();
    check((await pressed()) === 'true' && (await running()), 'with only the music playing the key still shows on');
    await page.click('#menu-sound');
    await page.waitForFunction(() => !(window as unknown as { __severgrow: Hook }).__severgrow.music()?.running, undefined, { timeout: 10_000 });
    check((await pressed()) === 'false', 'and a press silences it');
    await page.click('#menu-sound');
    await page.waitForFunction(() => !!(window as unknown as { __severgrow: Hook }).__severgrow.music()?.running, undefined, { timeout: 10_000 });
    await openSettings(page);
    const alone = await levels();
    check(alone.sound === 0 && alone.music === 40, 'pressed again: the music is back, and the sounds stay off as the player left them', JSON.stringify(alone));
    check(errors.length === 0, 'no page errors with the key', errors.slice(0, 3).join(' | '));
    await close();
  }
  console.log(`${checks} music checks passed (${ENGINE})`);
} catch (e) {
  // (the Linux build of the iPhone engine can lose a page's process: helpers/iphone-engine.ts then plays the suite once more)
  if (ENGINE === 'webkit' && latest) console.log(`NOTE ${await lastWord(latest as Page)}`);
  throw e;
} finally {
  await browser.close();
  await closePreview(served.server);
}
