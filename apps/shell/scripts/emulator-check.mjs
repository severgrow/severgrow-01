// THE ANDROID APP ON A REAL ANDROID SYSTEM (owner, 2026-12-15: "do all" to "open the Android app on
// a phone emulator in GitHub's checks"). Run by .github/workflows/apps.yml inside a booted emulator,
// on a debug build whose WebView can be inspected. It drives the installed app as a player would:
//   - the app starts and the game reaches its main menu, with no page errors;
//   - nothing is drawn under the status bar (Android 15+ draws apps edge to edge), and the strips
//     above and below the game are its dark, never white;
//   - Android's own Back key closes a window, then from the main menu sends the app to the background;
//   - pictures of each step for the owner (artifact "android-app").
// Usage: node apps/shell/scripts/emulator-check.mjs <out-dir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { _android as android } from 'playwright-core';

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

const [device] = await android.devices();
if (!device) throw new Error('no Android device or emulator found');
console.log(`device: ${device.model()} (${device.serial()})`);
const sdk = (await device.shell('getprop ro.build.version.sdk')).toString().trim();
const webviewVersion = (await device.shell(`dumpsys package com.google.android.webview | grep versionName | head -1`)).toString().trim();
console.log(`Android SDK ${sdk}; WebView ${webviewVersion || 'unknown'}`);

await device.shell(`am force-stop ${PKG}`);
await device.shell(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
const webView = await device.webView({ pkg: PKG }, { timeout: 90_000 });
const page = await webView.page();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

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
await device.shell('input keyevent 4');
await pause(1500);
check('Settings opens, and Android Back closes it', opened && !(await page.locator('#sheet-settings').isVisible()));
check('...and the app is still open on the main menu', await page.locator('#menu').isVisible()
  && (await page.evaluate('document.visibilityState')) === 'visible');

await device.shell('input keyevent 4');
await pause(2500);
const resumed = (await device.shell('dumpsys activity activities | grep -E "mResumedActivity|topResumedActivity" | head -2')).toString();
check('from the main menu, Android Back leaves the app', !resumed.includes(PKG), resumed.trim().replace(/\s+/g, ' ').slice(0, 160));

check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 400));
if (consoleErrors.length) console.log(`console errors (reported, not failed: this build talks to no server): ${consoleErrors.slice(0, 5).join(' | ').slice(0, 600)}`);

writeFileSync(`${out}/result.txt`, [`Android SDK ${sdk}; WebView ${webviewVersion}`, `geometry ${JSON.stringify(geometry)}`, ...lines].join('\n') + '\n');
await device.close();
console.log(failed ? `${failed} check(s) FAILED` : 'all Android app checks passed');
process.exit(failed ? 1 : 0);
