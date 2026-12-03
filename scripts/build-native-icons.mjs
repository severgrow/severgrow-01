#!/usr/bin/env node
// Draws THE APP's icons and launch pictures (Android and iOS; docs/NATIVE-APPS.md) from the one
// vector emblem, web/public/brand/hex-emblem.svg, and writes them into the two native projects.
//
// They match the web icons scripts/build-app-icons.mjs makes: the cream tree-hex on the soil
// ground. The launch pictures use the game's own first ground (#0e0f10, web/index.html), so the
// hand-over from launch picture to game shows no change of colour.
//
// Run: PW_CHROMIUM=/path/to/chromium npm run native:icons     (re-run after the emblem changes)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('..', import.meta.url));
const EMBLEM = readFileSync(`${root}web/public/brand/hex-emblem.svg`, 'utf8');
const SOIL = '#18191a'; // the icon ground (the web icons' own)
const GROUND = '#0e0f10'; // the game's first ground: launch pictures
const INK = '#efe5cb'; // the cream the menu tints the tree with

const RES = 'android/app/src/main/res';
const IOS = 'ios/App/App/Assets.xcassets';
const DENSITIES = [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]];
const SPLASH = { mdpi: [480, 320], hdpi: [800, 480], xhdpi: [1280, 720], xxhdpi: [1600, 960], xxxhdpi: [1920, 1280] };

/**
 * `content` is the emblem's bounding box as a fraction of the SHORT side.
 *   - shown-whole icons: 0.84, the web icons' own measure;
 *   - Android's adaptive foreground: its 108dp picture is cut to a 66dp safe circle (61%), so the
 *     emblem's furthest point must stay inside it: 0.56 keeps the hex's corners within 58%;
 *   - the round legacy icon is cut to a circle: 0.74 keeps the corners inside it.
 */
const targets = [];
for (const [density, scale] of DENSITIES) {
  targets.push({ path: `${RES}/mipmap-${density}/ic_launcher.png`, w: 48 * scale, h: 48 * scale, ground: SOIL, content: 0.84 });
  targets.push({ path: `${RES}/mipmap-${density}/ic_launcher_round.png`, w: 48 * scale, h: 48 * scale, ground: SOIL, content: 0.74, round: true });
  targets.push({ path: `${RES}/mipmap-${density}/ic_launcher_foreground.png`, w: 108 * scale, h: 108 * scale, ground: null, content: 0.56 });
  const [long, short] = SPLASH[density];
  targets.push({ path: `${RES}/drawable-land-${density}/splash.png`, w: long, h: short, ground: GROUND, content: 0.3 });
  targets.push({ path: `${RES}/drawable-port-${density}/splash.png`, w: short, h: long, ground: GROUND, content: 0.3 });
}
targets.push({ path: `${RES}/drawable/splash.png`, w: 480, h: 320, ground: GROUND, content: 0.3 });
// The App Store refuses an icon with transparency: this one is written without an alpha channel.
targets.push({ path: `${IOS}/AppIcon.appiconset/AppIcon-512@2x.png`, w: 1024, h: 1024, ground: SOIL, content: 0.84 });
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'])
  targets.push({ path: `${IOS}/Splash.imageset/${name}`, w: 2732, h: 2732, ground: GROUND, content: 0.16 });
// The Play Store listing's own icon (512, opaque), kept beside the guide's other store material.
targets.push({ path: 'docs/store/play-icon-512.png', w: 512, h: 512, ground: SOIL, content: 0.84 });

// ---------- PNG writer (8-bit; RGB when the picture is opaque, RGBA when it is not) ----------
const crcTable = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, sum]);
};
const encodePng = (w, h, rgba, alpha) => {
  const bpp = alpha ? 4 : 3;
  const raw = Buffer.alloc((w * bpp + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * bpp + 1);
    for (let x = 0; x < w; x++) for (let c = 0; c < bpp; c++) raw[row + 1 + x * bpp + c] = rgba[(y * w + x) * 4 + c];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
};

const browser = await chromium.launch({ headless: true, executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  await page.evaluate(async ({ svg, ink }) => {
    // The emblem once, at a generous size, tinted with the ink and cropped to its own outline.
    const image = new Image();
    await new Promise((ok, fail) => { image.onload = ok; image.onerror = fail; image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; });
    const side = 2048;
    const c = Object.assign(document.createElement('canvas'), { width: side, height: side });
    const g = c.getContext('2d');
    g.drawImage(image, 0, 0, side, side);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = ink;
    g.fillRect(0, 0, side, side);
    const px = g.getImageData(0, 0, side, side).data;
    let x0 = side, y0 = side, x1 = -1, y1 = -1;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) if (px[(y * side + x) * 4 + 3] > 8) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    window.emblem = { canvas: c, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }, { svg: EMBLEM, ink: INK });

  for (const t of targets) {
    const base64 = await page.evaluate(({ w, h, ground, content, round }) => {
      const e = window.emblem;
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      if (round) { g.beginPath(); g.arc(w / 2, h / 2, Math.min(w, h) / 2, 0, Math.PI * 2); g.clip(); }
      if (ground) { g.fillStyle = ground; g.fillRect(0, 0, w, h); }
      const scale = (Math.min(w, h) * content) / Math.max(e.w, e.h);
      const dw = e.w * scale, dh = e.h * scale;
      g.drawImage(e.canvas, e.x, e.y, e.w, e.h, (w - dw) / 2, (h - dh) / 2, dw, dh);
      const data = g.getImageData(0, 0, w, h).data;
      let s = '';
      for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
      return btoa(s);
    }, t);
    const rgba = Buffer.from(base64, 'base64');
    const alpha = !t.ground || t.round === true;
    const out = `${root}${t.path}`;
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, encodePng(t.w, t.h, rgba, alpha));
    console.log(`${t.path}  ${t.w}x${t.h}${alpha ? ' (transparent)' : ''}`);
  }
} finally {
  await browser.close();
}
