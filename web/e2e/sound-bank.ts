// The pre-rendered sound bank, in a real browser.
//
// Proves the allocation contract (createBuffer exactly once per unique voice at unlock, zero while
// playing), the recorded key halves (pointerdown -> press, lift -> release) and landing, that
// Sound off allocates and starts nothing, that a hidden document suspends the AudioContext, and that
// 30 cues at 4x CPU throttle produce no long task. It does not (and cannot) prove it sounds good:
// that needs ears.
//
//   npx tsx web/e2e/sound-bank.ts
//   PW_CHROMIUM=/path/to/chrome npx tsx web/e2e/sound-bank.ts
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { servePreview } from './helpers/preview-port.js';
import { assertDistChannel } from './helpers/dist-channel.js';
import { openMenuEntry } from './helpers/menu-nav.js';
import { playedBefore } from './helpers/played-before.js';

const { server, url: BASE } = await servePreview(4197, { logLevel: 'silent' });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });

type Counters = { buffers: number; sources: number; starts: number };
type LongTask = { start: number; duration: number };

const instrument = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const sb = { buffers: 0, sources: 0, starts: 0 };
    (window as unknown as { __sb: Counters }).__sb = sb;
    (window as unknown as { __long: LongTask[] }).__long = [];
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const AC = w.AudioContext ?? w.webkitAudioContext;
    if (!AC) return;
    const proto = AC.prototype as unknown as {
      createBuffer: (...a: unknown[]) => AudioBuffer;
      createBufferSource: () => AudioBufferSourceNode;
    };
    const createBuffer = proto.createBuffer;
    proto.createBuffer = function (this: AudioContext, ...a: unknown[]) {
      sb.buffers += 1;
      return createBuffer.apply(this, a as never);
    };
    const createSource = proto.createBufferSource;
    proto.createBufferSource = function (this: AudioContext) {
      sb.sources += 1;
      const src = createSource.call(this);
      const start = src.start.bind(src);
      src.start = (when?: number, ...rest: unknown[]) => {
        sb.starts += 1;
        start(when, ...(rest as never[]));
      };
      return src;
    };
    if (typeof PerformanceObserver !== 'undefined') {
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) sbLong().push({ start: entry.startTime, duration: entry.duration });
        }).observe({ entryTypes: ['longtask'] });
      } catch {
        /* longtask is optional; the suite still checks allocations */
      }
    }
    const sbLong = () => (window as unknown as { __long: LongTask[] }).__long;
  });
};

const seeded = (sound: boolean) => async (page: Page) => {
  await page.addInitScript((settings) => {
    localStorage.clear();
    localStorage.setItem('main2:severgrow.settings.v1', JSON.stringify(settings));
    // Music is on quietly by default since 2026-12-13 and has its own switch (music/mount.ts), which
    // the settings' `music: false` no longer reaches: switch it off here, every channel's prefix, so
    // this suite measures the effects alone (its sections are buffers too, and Music keeps the engine
    // awake on purpose).
    for (const prefix of ['', 'main2:', 'futa04:', 'futa05:']) localStorage.setItem(`${prefix}music.on`, '0');
  }, { sound, soundOn: sound, soundChosenAt: 4102444800000, music: false, coach: false, autoSkip: false, reduceMotion: false, speed: 'normal', vibration: false } as const);
  await playedBefore(page); // after the clear above: a new player's PLAY has no Practice yet
};

const counters = (page: Page): Promise<Counters> => page.evaluate(() => ({ ...(window as unknown as { __sb: Counters }).__sb }));
const longTasks = (page: Page): Promise<LongTask[]> => page.evaluate(() => [...(window as unknown as { __long: LongTask[] }).__long]);
const bank = (page: Page) => page.evaluate(() => (window as any).__severgrow.soundBank() as { cues: number; samples: number; bytes: number; primed: number; ready: boolean; primeMs: number; state: string } | null);
const log = (page: Page) => page.evaluate(() => (window as any).__severgrow.soundLog() as { cue: string; layer: string }[]);

const waitBank = async (page: Page) => {
  await page.waitForFunction(() => {
    const b = (window as any).__severgrow?.soundBank?.();
    return b?.ready === true;
  }, undefined, { timeout: 10_000 });
};

try {
  // ---- one real page: the allocation contract and the three layers ----
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await instrument(page);
  await seeded(true)(page);
  await page.goto(`${BASE}?sound=on`); // NOT ?seed=N: that starts a game at boot and hides the menu this suite drives
  await page.waitForSelector('#menu:not([hidden])', { timeout: 40_000 });
  await assertDistChannel(page);

  // Nothing at all before a gesture.
  assert.deepEqual(await counters(page), { buffers: 0, sources: 0, starts: 0 }, 'no AudioContext work before a gesture');

  // The first-tap takes are fetched and decoded while the menu is idle (up to 2.5 s after boot): wait
  // for that, as a player reading the menu does, so the very first press can be a recording.
  await page.waitForTimeout(3200);
  // pointerdown -> tick, lift -> click. This first gesture also unlocks and primes the bank.
  const settings = await page.locator('#menu-settings').boundingBox();
  assert(settings, 'the Settings button is on screen');
  await page.mouse.move(settings.x + settings.width / 2, settings.y + settings.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(40);
  let cues = await log(page);
  // OWNER CHANGED THE RULE (2026-11-05, the owner's recordings): finger-down on a key plays the
  // recorded press (was the synthesized quiet tick), the lift the recorded release.
  assert.equal(cues.at(-1)?.layer, 'recorded', `pointerdown plays the recorded press (${cues.at(-1)?.cue}, ${cues.at(-1)?.layer})`);
  assert.equal(cues.at(-1)?.cue, 'press', 'pointerdown is the press');
  const beforeLift = (await log(page)).length;
  await page.mouse.up();
  await page.waitForTimeout(40);
  cues = await log(page);
  // OWNER CHANGED THE RULE (2026-11-05, narrowed palette): one click per key; the lift is silent.
  assert.equal(cues.length, beforeLift, `the lift is silent (${cues.at(-1)?.cue})`);
  await waitBank(page);

  const first = await bank(page);
  assert(first, 'the bank reports its stats');
  assert.equal(first.cues, 29, `the bank has 29 cues (${first.cues})`);
  assert.equal(first.samples, 167, `the bank has 167 unique buffers (${first.samples})`);
  assert(first.bytes < 1.5 * 1024 * 1024, `the bank is under 1.5 MB (${Math.round(first.bytes / 1024)} KB)`);
  assert(first.primeMs >= 0 && first.primeMs < 5, `the first click is baked in under 5 ms (${first.primeMs.toFixed(2)} ms, ${first.primed} first-tap buffers)`);
  assert(first.primed >= 1, 'the click is ready before the first gesture returns');
  assert.equal(first.state, 'running', 'the context runs after the gesture');
  const afterUnlock = await counters(page);
  // ...plus the recorded sounds' three rooms (warm ring, table, tail: ui/recorded.ts). Their echo
  // buffers used to be made inside the first sound that used each room, during play; since the
  // performance pass (2026-12-05) they are made at unlock and filled in while the page is idle.
  const ROOM_ECHOES = 3;
  assert.equal(afterUnlock.buffers, first.samples + ROOM_ECHOES, `createBuffer runs exactly once per voice (and once per room) at unlock (${afterUnlock.buffers})`);

  // Close Settings, start a game, draw.
  // The Settings button's click is wired after the first async mount, so a click fired the moment
  // the menu appears can land too early (the same race settings-shots.ts retries).
  // The first gesture above was a full tap on Settings, so the sheet may already be open; a second
  // forced click would land on the sheet's own rows (the Tutorial row sits under the menu key).
  let opened = await page.locator('#sheet-settings:not([hidden])').count() > 0;
  for (let i = 0; i < 20 && !opened; i++) {
    await page.click('#menu-settings', { force: true }).catch(() => undefined);
    opened = await page.waitForSelector('#sheet-settings:not([hidden])', { timeout: 700 }).then(() => true).catch(() => false);
  }
  assert(opened, 'the settings sheet opened');
  await page.locator('#sheet-settings [data-close]').click();
  await page.waitForSelector('#sheet-settings', { state: 'hidden' });
  // Practice match lives behind the PLAY doorway on the product channels (helpers/menu-nav.ts), and
  // then the practice tier picker opens: any tier is fine, this suite only needs a live game.
  await openMenuEntry(page, 'menu-new');
  await page.waitForSelector('#levels:not([hidden])', { timeout: 20_000 });
  await page.click('#level-grid [data-difficulty], .level-grid [data-difficulty]');
  await page.waitForFunction(() => !!(window as any).__severgrow?.state?.(), undefined, { timeout: 20_000 });
  await page.waitForFunction(() => !(window as any).__severgrow.busy(), undefined, { timeout: 30_000 });
  // The deal settles a beat after the state object exists (`busy()` keeps the piles disabled), and
  // the draw pile breathes (a 1.8s animation, so Playwright's "stable" never comes). A finger that
  // lands in the instant a reveal flips the pile back to disabled gets no click at all, so retry the
  // tap until the draw commits: the assertion below is unchanged, only the tap is patient.
  await page.waitForSelector('#deck:not([disabled])', { timeout: 20_000 });
  let drew = false;
  for (let i = 0; i < 40 && !drew; i++) {
    await page.locator('#deck').click({ force: true }).catch(() => undefined);
    drew = await page
      .waitForFunction(() => (window as any).__severgrow.state?.().phase === 'ACT', undefined, { timeout: 500 })
      .then(() => true)
      .catch(() => false);
  }
  assert(drew, 'the draw pile tap draws a card and opens the Grow step');

  // Settle -> thud: play a legal Grow (Sprout) and look for the landing pair in the cue log.
  const grow = await page.evaluate(() => {
    const legal = (window as any).__severgrow.legal() as { t: string }[];
    return legal.find((a) => a.t === 'Sprout') ?? null;
  });
  assert(grow, 'a legal Grow is offered after the draw');
  const beforePlay = await counters(page);
  // Starting a match and the draw (the table room's first sound) allocate nothing either.
  assert.equal(beforePlay.buffers, afterUnlock.buffers, `no createBuffer from unlock to the first Grow (${beforePlay.buffers - afterUnlock.buffers})`);
  await page.evaluate((a) => (window as any).__severgrow.playFor(a, 0), grow);
  await page.waitForFunction(() => !(window as any).__severgrow.busy(), undefined, { timeout: 30_000 });
  await page.waitForTimeout(400);
  cues = await log(page);
  assert(cues.some((c) => c.cue === 'place' && c.layer === 'recorded'), `the landing plays a recorded tile take (${cues.map((c) => c.cue).join(',')})`);
  assert(cues.some((c) => c.cue === 'draw'), 'the draw cue is unchanged');
  const afterPlay = await counters(page);
  assert.equal(afterPlay.buffers, beforePlay.buffers, `no createBuffer while playing (${afterPlay.buffers})`);
  assert(afterPlay.sources > beforePlay.sources, 'voices still start');

  // Hidden -> suspended, return -> running and playing again.
  // `value:` rather than a `get:` closure: tsx's keepNames pass rewrites an anonymous getter into
  // `__name(...)`, which does not exist in the page and would throw inside evaluate.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  // The sound fades for HIDE_FADE_MS + 40 ms (100) first: a wave cut on the spot is a click (owner, 2026-12-24).
  await page.waitForFunction(() => (window as any).__severgrow.soundBank()?.state === 'suspended', undefined, { timeout: 1_000, polling: 20 })
    .catch(() => assert.fail('a hidden document suspends the AudioContext within a second'));
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => (window as any).__severgrow.soundBank()?.state === 'running', undefined, { timeout: 5_000 });

  // 4x CPU: 30 cues must not create an audio long task.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const beforeStress = await counters(page);
  await page.evaluate(async () => {
    for (let i = 0; i < 30; i++) {
      // the key click (the lift is silent with the recordings, owner 2026-11-05)
      (window as any).__severgrow.soundCue('press');
      await new Promise((r) => setTimeout(r, 70));
    }
  });
  await page.waitForTimeout(250);
  const afterStress = await counters(page);
  assert(afterStress.starts - beforeStress.starts >= 30, `30 clicks start voices under 4x CPU (${afterStress.starts - beforeStress.starts})`);
  assert.equal(afterStress.buffers, beforeStress.buffers, 'still zero createBuffer under 4x CPU');
  const tasks = (await longTasks(page)).filter((t) => t.duration >= 50);
  assert.equal(tasks.length, 0, `no audio long task at 4x CPU (${tasks.map((t) => `${Math.round(t.duration)}ms`).join(', ')})`);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  // Quiet spell -> the engine sleeps (owner, 2026-12-16: "yes sleep it"). A running AudioContext
  // costs CPU even in silence; after QUIET_SLEEP_MS (15 s) with nothing playing and no Music it
  // suspends, and the next sound or tap wakes it with nothing lost.
  const state = async () => (await bank(page))?.state;
  const asleep = () => page.waitForFunction(() => (window as any).__severgrow.soundBank()?.state === 'suspended', undefined, { timeout: 40_000, polling: 500 });
  await asleep();
  const beforeWake = (await log(page)).length;
  await page.evaluate(() => (window as any).__severgrow.soundCue('press'));
  await page.waitForFunction(() => (window as any).__severgrow.soundBank()?.state === 'running', undefined, { timeout: 5_000 });
  const woke = await log(page);
  assert.equal(woke.length, beforeWake + 1, 'the sound that wakes the engine still plays');
  assert.equal(woke.at(-1)?.cue, 'press', 'the waking cue is the one asked for');
  await asleep();
  // A tap on an empty edge wakes it too (the press under the finger is then ready at once).
  await page.mouse.move(2, 422);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForFunction(() => (window as any).__severgrow.soundBank()?.state === 'running', undefined, { timeout: 5_000 });
  assert.equal(await state(), 'running', 'a tap wakes the sleeping engine');
  await page.close();

  // ---- Sound off: no context, no bank, no voices ----
  const off = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await instrument(off);
  await seeded(false)(off);
  await off.goto(`${BASE}?sound=on`); // again no ?seed=N: this page needs the menu
  await off.waitForSelector('#menu:not([hidden])', { timeout: 40_000 });
  await openMenuEntry(off, 'menu-new');
  await off.waitForSelector('#levels:not([hidden])', { timeout: 20_000 });
  await off.click('#level-grid [data-difficulty], .level-grid [data-difficulty]');
  await off.waitForFunction(() => !!(window as any).__severgrow?.state?.(), undefined, { timeout: 20_000 });
  await off.waitForTimeout(400);
  assert.equal((await bank(off))?.ready ?? false, false, 'Sound off builds no bank');
  assert.deepEqual(await counters(off), { buffers: 0, sources: 0, starts: 0 }, 'Sound off starts nothing');
  await off.close();

  console.log('Sound bank checks passed: 167 buffers baked once + 3 room echoes at unlock, 0 during play, recorded key click / silent lift / landing, Sound off silent, hidden suspended, 30 cues at 4x CPU with no long task, sleeps after a quiet spell and wakes on a sound or tap');
} finally {
  await browser.close();
  await server.close();
}
