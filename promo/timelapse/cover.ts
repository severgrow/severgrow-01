// The two cover pictures: the first board and today's board, one half each, on the same spot.   tsx cover.ts <work> <tall|wide> <out.png>
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { css, led, STAGE, type StageName } from './frame.js';
const [work = '', name = 'tall', out = ''] = process.argv.slice(2), S = STAGE[name as StageName], tall = name === 'tall';
const pic = (what: string) => { const p = `${work}/t/cover-${name}-${what.replace(/\W/g, '-')}.png`; execFileSync('python3', [new URL('./comp.py', import.meta.url).pathname, work, name, p.replace('.png', ''), `clean:${what}`]); return `data:image/png;base64,${readFileSync(`${p.replace('.png', '')}/clean.png`).toString('base64')}`; };
const [then, now] = [pic('still:d01-mycelium:0'), pic('22-now:129')];
const plate = (day: string, side: string) => `<div class="plate ${side}"><b>DAY</b><span class="win">${led(day, tall ? 15 : 11)}</span></div>`;
const html = `<style>${css()}
  body{background:#0b0d0d;width:${S.w}px;height:${S.h}px;overflow:hidden;position:relative} .half{position:absolute;inset:0;width:${S.w}px;height:${S.h}px;background-size:100% 100%}
  .then{background-image:url(${then});clip-path:inset(0 ${S.w - S.x}px 0 0)} .now{background-image:url(${now});clip-path:inset(0 0 0 ${S.x}px)}
  .seam{position:absolute;top:0;bottom:0;left:${S.x - 5}px;width:10px;background:linear-gradient(90deg,#0c0d0e,#5b6062 30%,#9aa0a1 50%,#4b5052 70%,#0c0d0e);box-shadow:0 0 34px 6px #000a}
  .bar{position:absolute;left:0;right:0;background:linear-gradient(180deg,#0a0b0c,#141718 55%,#1a1d1e);box-shadow:0 2px 0 #3a3e3f inset,0 -2px 0 #34383a inset,0 0 60px #000c}
  .plate{position:absolute;display:flex;align-items:center;gap:22px} .plate b{font:400 ${tall ? 40 : 30}px/1 Mono;color:#a8a493} .win{padding:${tall ? '20px 22px' : '15px 17px'}}
  h1{position:absolute;font:800 ${tall ? 134 : 104}px/1 Besley;letter-spacing:.03em;color:#fff6df;margin:0;white-space:nowrap}
</style>
<div class="half then"></div><div class="half now"></div><div class="seam"></div>` + (tall
  ? `<div class="bar" style="top:0;height:464px"></div><div class="bar" style="bottom:0;height:440px"></div><div style="position:absolute;left:0;width:540px;top:296px;height:145px;display:grid;place-items:center">${plate('01', 'l')}</div><div style="position:absolute;left:540px;width:540px;top:296px;height:145px;display:grid;place-items:center">${plate('92', 'r')}</div>
     <h1 style="left:0;right:0;text-align:center;top:1546px">FUTASAKU</h1>`
  : `<div class="bar" style="top:0;bottom:0;left:auto;right:0;width:905px;box-shadow:2px 0 0 #3a3e3f inset,-30px 0 60px #000c"></div><div style="position:absolute;right:0;width:905px;top:0;bottom:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:76px"><h1 style="position:static">FUTASAKU</h1><div style="display:flex;gap:56px;align-items:center"><div style="position:relative">${plate('01', 'l').replace('class="plate', 'style="position:static" class="plate')}</div><div style="width:34px;height:3px;background:#6d7274"></div><div>${plate('92', 'r').replace('class="plate', 'style="position:static" class="plate')}</div></div></div>`);
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }), page = await browser.newPage({ viewport: { width: S.w, height: S.h } });
await page.setContent(html); await page.evaluate(() => Promise.all(['800 20px Besley', '400 20px Mono'].map((f) => document.fonts.load(f)))); await page.waitForTimeout(300);
await page.screenshot({ path: out }); await browser.close();
