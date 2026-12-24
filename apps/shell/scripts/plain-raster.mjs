// The same app and lesson with the pages drawn by the processor instead of the graphics chip (a WebView flag that only
// a developer's Android system reads). One question: are the stones whole then? Reported, never failed.
import { _android as android } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { bareRows, screenOf } from './stones.mjs';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const PKG = 'com.futasaku.app', pause = (ms) => new Promise((r) => setTimeout(r, ms));
const [device] = await android.devices();
await device.shell('settings put system user_rotation 0');
for (const [name, flags] of [['graphics chip', ''], ['processor', '--disable-gpu-rasterization']]) {
  await device.shell(`echo "_ ${flags}" > /data/local/tmp/webview-command-line; chmod 644 /data/local/tmp/webview-command-line`);
  await device.shell(`am force-stop ${PKG}`); await pause(2000);
  await device.shell(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
  const page = await (await device.webView({ pkg: PKG }, { timeout: 90_000 })).page();
  await page.waitForFunction('window.__severgrow?.ready?.()', null, { timeout: 120_000 }); await pause(3000);
  await page.evaluate(() => document.getElementById('menu-tutorial').click()); await pause(30_000);
  const { box, dpr } = await page.evaluate(() => { const r = document.querySelector('#board .planet-outline').getBoundingClientRect(); return { box: [r.left, r.top, r.right, r.bottom], dpr: devicePixelRatio }; });
  const [l, t, r, b] = box.map((v) => v * dpr);
  console.log(`drawn by the ${name}`, JSON.stringify(bareRows(screenOf(Buffer.from(await device.shell('screencap'))), [l, t + 136, r, b + 136])));
  await device.screenshot({ path: `${out}/by-the-${name.replace(' ', '-')}.png` });
  const f = (await device.shell('logcat -d | grep -i "command line\\|webview-command" | tail -3')).toString().trim(); if (f) console.log(f);
}
await device.close(); process.exit(0);
