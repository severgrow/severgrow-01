// THE ANDROID APP ON A REAL ANDROID SYSTEM (owner, 2026-12-15: "do all" to "open the Android app on
// a phone emulator in GitHub's checks"). Run by .github/workflows/apps.yml inside a booted emulator,
// on a debug build whose WebView can be inspected. It drives the installed app as a player would:
//   - the app starts and the game reaches its main menu, with no page errors;
//   - nothing is drawn under the status bar (Android 15+ draws apps edge to edge), and the strips
//     above and below the game are its dark, never white;
//   - Android's own Back key closes a window, then from the main menu sends the app to the background;
//   - Share hands a real picture to Android's own share sheet, and closing it is no error;
//   - the phone is turned on its side in a lesson and back: same page, same game, everything in view;
//   - the app comes back from the background as it was left;
//   - the board's stones are all there (stones.mjs reads the screen itself);
//   - with no connection the menu keeps its SIGN IN key;
//   - pictures of each step for the owner (artifact "android-app").
// Usage: node apps/shell/scripts/emulator-check.mjs <out-dir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { _android as android } from 'playwright-core';
import { bareRows, screenOf } from './stones.mjs';

const out = process.argv[2] ?? 'android-app';
mkdirSync(out, { recursive: true });
const PKG = 'com.futasaku.app';
let failed = 0;
const lines = [];
const check = (name, ok, note = '') => {
  if (!ok) failed += 1;
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`;
  lines.push(line);
  console.log(line);
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

let [device] = await android.devices();
if (!device) throw new Error('no Android device or emulator found');
console.log(`device: ${device.model()} (${device.serial()})`);
const sdk = (await device.shell('getprop ro.build.version.sdk')).toString().trim();
const webviewVersion = (await device.shell(`dumpsys package com.google.android.webview | grep versionName | head -1`)).toString().trim();
console.log(`Android SDK ${sdk}; WebView ${webviewVersion || 'unknown'}`);

// Whatever stops the check, the phone's own log says why.
const phoneLog = async () => (await device.shell('logcat -d -t 4000')).toString().split('\n').filter((l) => /futasaku|chromium|cr_|WebView|DEBUG|AndroidRuntime|lowmemory|am_|ActivityManager|libc/i.test(l));
process.on('uncaughtException', async (e) => {
  console.log(`FAIL  the check stopped: ${String(e?.message ?? e).split('\n')[0]}`);
  const log = await phoneLog().catch(() => []);
  writeFileSync(`${out}/phone-log.txt`, log.join('\n'));
  console.log(log.filter((l) => /crash|fatal|died|kill|abort|signal|gone|exception/i.test(l)).slice(-40).join('\n'));
  await device.screenshot({ path: `${out}/stopped.png` }).catch(() => undefined);
  process.exit(1);
});
// The emulator's own home screen can be too slow and put "isn't responding" over the app, which then
// swallows the Back key (2026-12-24): no such boxes here. The game's own crash still fails the check.
await device.shell('settings put global hide_error_dialogs 1');
// One that is already up stays up whatever the setting says, and Back does not close it: the home screen it
// talks about is closed instead (its box goes with it), before the game starts and before every Back.
const noBoxes = async () => {
  for (let i = 0; i < 5; i++) {
    const windows = (await device.shell('dumpsys window windows')).toString();
    const who = /Application Not Responding: ([\w.]+)/.exec(windows)?.[1];
    if (!who || who === PKG) return;
    console.log(`(closed Android's "${who} isn't responding")`);
    await device.shell(`am force-stop ${who}`);
    await pause(1500);
  }
};
const pressBack = async () => { await noBoxes(); await device.shell('input keyevent 4'); };
await noBoxes();
await device.shell(`am force-stop ${PKG}`);
await device.shell(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
/** The game's page. Just after it is switched on, Android still loads its own screen settings and opens the app a second
 *  time; a connection to the first page then never answers (2026-12-24: 42 silent minutes). So: a limit, and asked anew. */
const gamePage = async () => {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const found = await Promise.race([
      device.webView({ pkg: PKG }, { timeout: 40_000 }).then((v) => v.page())
        .then(async (p) => ((await p.evaluate('location.href')).startsWith('https://localhost') ? p : null)).catch(() => null),
      pause(45_000).then(() => null),
    ]);
    if (found) return found;
    console.log(`(no answer from the game's page, try ${attempt}: asking anew)`);
    await Promise.race([device.close().catch(() => undefined), pause(5000)]);
    await pause(3000);
    [device] = await android.devices();
  }
  return null;
};
let page = await gamePage();
if (!page) throw new Error('the game\'s page never answered');
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const consoleErrors = [];
let drawing = 0; // warnings the graphics write for each frame (each one is sent on to the phone's log)
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); if (/RENDER WARNING/.test(m.text())) drawing += 1; });

const ready = await page.waitForFunction('window.__severgrow?.ready?.()', null, { timeout: 120_000 }).then(() => true, () => false);
check('the app starts and the game reaches its main menu', ready && await page.locator('#menu').isVisible());
await pause(2500);
await device.screenshot({ path: `${out}/1-main-menu.png` });

const geometry = await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  document.body.append(probe);
  const s = getComputedStyle(probe);
  const insetTop = parseFloat(s.paddingTop);
  const insetBottom = parseFloat(s.paddingBottom);
  probe.remove();
  const tops = [...document.querySelectorAll('#menu button, #menu img, #menu svg, #menu h1')]
    .filter((el) => el.getClientRects().length > 0 && !el.closest('[hidden]'))
    .map((el) => el.getBoundingClientRect().top);
  return {
    insetTop, insetBottom, innerHeight, screenHeight: screen.height, dpr: devicePixelRatio,
    shell: !!(window.Capacitor?.isNativePlatform?.()), platform: window.Capacitor?.getPlatform?.(),
    highest: tops.length ? Math.min(...tops) : null,
  };
});
console.log('geometry', JSON.stringify(geometry));
check('the page knows it is inside the Android app', geometry.shell && geometry.platform === 'android');
// Either the WebView reports the status bar (env() > 0) and the menu stays below it, or the app keeps
// the WebView below the bars itself (it is then shorter than the screen).
const belowBar = geometry.insetTop > 0
  ? geometry.highest !== null && geometry.highest >= geometry.insetTop - 0.5
  : geometry.innerHeight < geometry.screenHeight - 16;
check('nothing on the main menu is drawn under the status bar', belowBar,
  `inset top ${geometry.insetTop}px, highest item ${geometry.highest}px, page ${geometry.innerHeight}px of ${geometry.screenHeight}px`);

// THE STRIPS ABOVE AND BELOW THE GAME ARE THE GAME'S DARK (2026-12-15: the first run showed them
// white). Read from the screen itself: `screencap` without -p is raw RGBA after a small header. The
// median of a pixel row inside the status bar and inside the navigation bar must be dark (icons are
// a few light pixels; the median is the bar's own colour).
{
  const raw = Buffer.from(await device.shell('screencap'));
  const w = raw.readUInt32LE(0), h = raw.readUInt32LE(4);
  const header = raw.length - w * h * 4;
  const rowMedian = (y) => {
    const lum = [];
    for (let x = 0; x < w; x += 1) {
      const i = header + (y * w + x) * 4;
      lum.push(0.2126 * raw[i] + 0.7152 * raw[i + 1] + 0.0722 * raw[i + 2]);
    }
    lum.sort((a, b) => a - b);
    return Math.round(lum[lum.length >> 1]);
  };
  const top = rowMedian(Math.round(h * 0.01)), bottom = rowMedian(h - 1 - Math.round(h * 0.006));
  check('the status bar strip is the game\'s dark, not white', top < 60, `median brightness ${top} of 255`);
  check('the navigation bar strip is the game\'s dark, not white', bottom < 60, `median brightness ${bottom} of 255`);
}

// Android's real Back key (KEYCODE_BACK = 4), through Capacitor's App plugin to the page.
await page.locator('#menu-settings').click();
const opened = await page.waitForSelector('#sheet-settings', { state: 'visible', timeout: 10_000 }).then(() => true, () => false);
await pause(800);
await device.screenshot({ path: `${out}/2-settings.png` });
await pressBack();
await page.waitForSelector('#sheet-settings', { state: 'hidden', timeout: 8000 }).catch(() => undefined);
const stillOpen = await page.locator('#sheet-settings').isVisible();
check('Settings opens, and Android Back closes it', opened && !stillOpen, `opened ${opened}, still open after Back ${stillOpen}`);
check('...and the app is still open on the main menu', await page.locator('#menu').isVisible()
  && (await page.evaluate('document.visibilityState')) === 'visible');

// SHARE (web/src/platform/shell-share.ts): Android's WebView has none of its own.
const top = async () => (await device.shell('dumpsys activity activities | grep -E "ResumedActivity" | head -3; dumpsys window | grep mCurrentFocus | head -2')).toString().trim().replace(/\s+/g, ' ');
const until = async (ok, ms) => { let last = ''; for (const end = Date.now() + ms; Date.now() < end; await pause(500)) { last = await top(); if (ok(last)) break; } return last; };
const shares = await page.evaluate(async () => {
  window.__kept = 'same page';
  const c = Object.assign(document.createElement('canvas'), { width: 400, height: 300 });
  c.getContext('2d').fillRect(0, 0, 400, 300);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  const file = new File([blob], 'futasaku-check.png', { type: 'image/png' });
  if (!navigator.share || !navigator.canShare?.({ files: [file] })) return false;
  window.__shared = 'open';
  navigator.share({ files: [file], title: 'FUTASAKU' }).then(() => { window.__shared = 'done'; }, (e) => { window.__shared = `${e.name}: ${e.message}`; });
  return true;
});
const sheet = await until((s) => /Chooser|Resolver/i.test(s), 20_000);
await pause(1500);
await device.screenshot({ path: `${out}/3-share.png` });
check('Share opens the phone\'s own share sheet with a picture', shares && /Chooser|Resolver/i.test(sheet), `${shares} ${sheet.slice(0, 160)} ${await page.evaluate('window.__shared').catch(() => '')}`);
await pressBack();
await page.waitForFunction("window.__shared !== 'open'", null, { timeout: 15_000 }).catch(() => undefined);
await until((s) => s.includes(PKG), 10_000);
const after = String(await page.evaluate('window.__shared'));
check('closing the share sheet comes back to the game, and is no error', /^(done|AbortError)/.test(after) && (await top()).includes(PKG), after);

// TURNED ON ITS SIDE, AND BACK, in the middle of a lesson.
await page.evaluate(() => document.getElementById('menu-tutorial').click());
const playing = await page.waitForFunction(() => !document.getElementById('game').hidden && !!window.__severgrow.state(), null, { timeout: 30_000 }).then(() => true, () => false);
await pause(4000);
const look = () => page.evaluate(() => {
  const box = (s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? [r.left, r.top, r.right, r.bottom].map((n) => Math.round(n * 10) / 10) : null; };
  const inside = (b) => !!b && b[0] >= -1 && b[1] >= -1 && b[2] <= innerWidth + 1 && b[3] <= innerHeight + 1;
  const parts = { board: box('#board .planet-outline'), piles: box('#deck'), menu: box('#hud-menu') };
  return { wide: innerWidth > innerHeight, size: `${innerWidth}x${innerHeight}`, layout: document.documentElement.dataset.layout, kept: window.__kept, turn: window.__severgrow.state()?.turnNumber, parts, inside: Object.values(parts).every(inside) };
});
// At rest: the same three times over, 1.5 s apart (this phone draws in software; the board was still arriving after 4 s).
const seen = async () => {
  let last = null; let same = 0;
  for (const end = Date.now() + 45_000; Date.now() < end && same < 2; await pause(1500)) {
    const now = await look();
    same = JSON.stringify(now) === JSON.stringify(last) ? same + 1 : 0;
    last = now;
  }
  return last;
};
// Where the page starts on the screen: under the status bar.
const barHeight = Number(/type=statusBars[^\n]*?frame=\[0,0\]\[\d+,(\d+)\]/.exec((await device.shell('dumpsys window')).toString())?.[1] ?? 136);
const onScreen = ([l, t, r, b]) => [l * geometry.dpr, t * geometry.dpr + barHeight, r * geometry.dpr, b * geometry.dpr + barHeight];
const stones = async (box) => bareRows(screenOf(Buffer.from(await device.shell('screencap'))), onScreen(box));
const tileWarnings = async () => Number((await device.shell('logcat -d | grep -c "tile memory limits"')).toString().trim());
// The same place to a pixel, as web/e2e/rotation.ts has it. Whole numbers were compared until 2026-12-25: a pile at 248.5
// read 248 before and 249 after, and the check was red with nothing moved.
const same = (a, b) => !!a && !!b && JSON.stringify({ ...a, parts: 0 }) === JSON.stringify({ ...b, parts: 0 })
  && Object.keys(a.parts).every((k) => a.parts[k] && b.parts[k] && a.parts[k].every((n, i) => Math.abs(n - b.parts[k][i]) <= 1));
const upright = await seen();
await device.screenshot({ path: `${out}/4-lesson.png` });
{
  const s = await stones(upright.parts.board);
  check('the board\'s stones are all there', s.bare.length === 0, `${s.bare.length} of ${s.rows} rows bare: ${s.bare.join(' ')}; bar ${barHeight}px`);
  console.log('picture memory warnings before turning', await tileWarnings());
}
await device.shell('settings put system accelerometer_rotation 0');
await device.shell('settings put system user_rotation 1');
await page.waitForFunction('innerWidth > innerHeight', null, { timeout: 15_000 }).catch(() => undefined);
await pause(4000);
const onSide = await seen();
await device.screenshot({ path: `${out}/5-lesson-on-its-side.png` });
await device.shell('settings put system user_rotation 0');
await page.waitForFunction('innerWidth < innerHeight', null, { timeout: 15_000 }).catch(() => undefined);
await pause(4000);
const back = await seen();
await device.screenshot({ path: `${out}/6-lesson-back.png` });
console.log('turned', JSON.stringify({ upright, onSide, back }));
check('a lesson starts', playing && upright.inside, JSON.stringify(upright.parts));
check('on its side: the sideways layout, everything in view, the same page', onSide.wide && onSide.layout === 'side' && onSide.inside && onSide.kept === 'same page', JSON.stringify(onSide));
check('turned back: exactly what it was', same(back, upright), JSON.stringify(back));

// Out to the background and in again: the same page, the same game.
await device.shell('input keyevent 3');
await pause(4000);
await device.shell(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
await pause(3000);
const again = await seen().catch(() => null);
check('back from the background it is where it was left', same(again, upright), JSON.stringify(again));

// Leave the lesson the way a player does: Back opens the match menu, its last key goes to the main menu.
await page.evaluate(() => document.getElementById('hud-menu').click());
await pause(1500);
await page.evaluate(() => document.getElementById('gm-main').click());
await page.waitForFunction("document.getElementById('menu').getClientRects().length > 0", null, { timeout: 30_000 }).catch(() => undefined);
await pause(3000);
await device.screenshot({ path: `${out}/7-menu-after-the-lesson.png` });
check('the match menu leads back to the main menu', await page.locator('#menu').isVisible());

await pressBack();
await until((s) => !s.includes(PKG), 10_000);
const resumed = (await device.shell('dumpsys activity activities | grep -E "mResumedActivity|topResumedActivity" | head -2')).toString();
check('from the main menu, Android Back leaves the app', !resumed.includes(PKG), resumed.trim().replace(/\s+/g, ' ').slice(0, 160));

// ANDROID THROWS THE PAGE AWAY (it does when memory is short): the app opens the game again by itself.
await device.shell(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
await pause(2500);
const cdp = await page.context().newCDPSession(page);
void cdp.send('Page.crash').catch(() => undefined);
await pause(6000);
// Asked anew: the old connection keeps answering with the page that was lost (it has the same process number).
await device.close();
[device] = await android.devices();
await noBoxes();
page = await gamePage();
const reopened = page && await page.waitForFunction('window.__severgrow?.ready?.()', null, { timeout: 90_000 }).then(() => true, () => false);
await device.screenshot({ path: `${out}/8-after-the-page-was-lost.png` });
if (!reopened) console.log((await phoneLog()).filter((l) => /futasaku|crash|gone|died|AndroidRuntime|render/i.test(l)).slice(-40).join('\n'));
check('when Android throws the page away, the game opens again by itself', !!reopened && (await top()).includes(PKG));
// This build's server cannot be reached, like a phone in flight mode: the key was painted, then taken away for the
// whole visit and the keys jumped (2026-12-31). Nobody answering is not "sign-in is switched off".
{
  const key = await page.evaluate(() => { const k = document.getElementById('menu-login'); return { seen: !!k && !k.hidden && k.getBoundingClientRect().width > 0, says: k?.textContent }; }).catch((e) => ({ seen: false, says: String(e) }));
  check('with no server to ask, SIGN IN stays on the menu', key.seen, JSON.stringify(key));
}

// THE REVIEWERS' DOOR (web/src/menu/review-door.ts, docs/publish/STORE-LISTING.md): what the notes to Apple and Google promise.
if (reopened) {
  const practiceShut = await page.evaluate(() => document.getElementById('menu-new').hidden || !!document.getElementById('menu-new').dataset.opens);
  await page.locator('#menu-settings').click();
  await page.waitForSelector('#sheet-settings', { state: 'visible', timeout: 10_000 }).catch(() => undefined);
  await pause(800);
  for (let i = 0; i < 7; i++) await page.evaluate(() => document.getElementById('settings-title').click());
  await pause(1500);
  const all = await page.evaluate(() => ({ practice: !document.getElementById('menu-new').hidden && !document.getElementById('menu-new').dataset.opens, settings: !document.getElementById('sheet-settings').hidden }));
  await device.screenshot({ path: `${out}/9-every-mode-open.png` });
  check('seven taps on the Settings title open every mode, for the stores\' reviewers', practiceShut && all.practice && !all.settings, `shut before ${practiceShut}, after ${JSON.stringify(all)}`);
}

console.log('picture memory warnings in all', await tileWarnings().catch(() => 'unknown'));
check('the graphics have nothing to complain about', drawing === 0, `${drawing} warnings`);
check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 400));
if (consoleErrors.length) console.log(`console errors (reported, not failed: this build talks to no server): ${consoleErrors.slice(0, 5).join(' | ').slice(0, 600)}`);

writeFileSync(`${out}/result.txt`, [`Android SDK ${sdk}; WebView ${webviewVersion}`, `geometry ${JSON.stringify(geometry)}`, ...lines].join('\n') + '\n');
await device.close();
console.log(failed ? `${failed} check(s) FAILED` : 'all Android app checks passed');
process.exit(failed ? 1 : 0);
