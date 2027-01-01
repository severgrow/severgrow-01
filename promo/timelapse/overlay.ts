// Draws every different state of the counter unit (and the end card) as a see-through picture.   tsx overlay.ts <states.json> <out> <tall|wide>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { css, led, STAGE, type StageName } from './frame.js';
const [from = '', out = '', name = 'tall'] = process.argv.slice(2), stage = name as StageName, S = STAGE[stage], u = S.unit;
const { states } = JSON.parse(readFileSync(from, 'utf8')) as { states: any[] };
const SHADOW = 80, left = stage === 'wide' ? 70 : 0, W = u.w + left, H = u.h + SHADOW;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;'), pad = (n: number, d: number) => String(n).padStart(d, '0');
/** Whole words on one or two lines; what does not fit ends in "…", as in any commit list. */
const wrap = (text: string, cols: number, lines: number) => {
  const rows: string[] = []; let row = '';
  for (const word of text.split(' ')) { if ((row ? row.length + 1 : 0) + word.length > cols) { rows.push(row); row = word; } else row = row ? `${row} ${word}` : word; }
  rows.push(row); if (rows.length <= lines) return rows;
  const kept = rows.slice(0, lines); let end = kept[lines - 1]!; while (end.length + 2 > cols) end = end.slice(0, end.lastIndexOf(' ')); kept[lines - 1] = end.replace(/[\s,;:—-]+$/, '') + ' …'; return kept;
};
const rise = (t: number, at: number, d = 14) => { const p = Math.min(1, Math.max(0, (t - at) / d)); return 1 - (1 - p) ** 3; };
const unit = (s: any, cols: number) => {
  let msg = ''; if (s.msg) { const rows = wrap(s.msg, cols, s.lines), total = rows.join('').length; let left = Math.ceil(total * s.shown);
    msg = `<div class="msg" style="display:block;-webkit-line-clamp:none">${rows.map((r) => { const n = Math.min(r.length, Math.max(0, left)), here = left > 0 && left <= r.length; left -= r.length; return `<div style="white-space:pre">${esc(r.slice(0, n))}${here && s.cursor ? '<i></i>' : ''}&#8203;</div>`; }).join('')}</div>`; }
  return `<div class="unit" style="left:${left}px;top:0;width:${u.w}px;height:${u.h}px;--pad:${u.pad}px;--top:${u.top}px;--label:${S.type.label}px;--cap:${S.type.cap}px;--capw:${S.type.capW}px;--msg:${S.type.msg}px;${stage === 'wide' ? 'border-radius:0 0 0 26px' : ''}">
    <div class="row"><span class="count"><b>DAY</b><span class="win">${led(pad(s.day, 2), S.dot, s.roll)}</span></span><span class="count"><b>COMMIT</b><span class="win">${led(pad(s.commit, 4), S.dot, s.roll)}</span></span>
    ${s.cap ? `<span class="cap" style="opacity:${s.capA};transform:translateY(${((1 - s.capA) * 10).toFixed(2)}px)">${esc(s.cap)}</span>` : ''}</div>${msg}</div>`;
};
const end = (t: number) => { const a = (at: number, up = 16) => `style="opacity:${rise(t, at).toFixed(3)};transform:translateY(${((1 - rise(t, at)) * up).toFixed(2)}px)"`;
  return `<div class="frame" style="width:${S.w}px;height:${S.h}px"><div class="end ${stage}"><h1 ${a(0)}>FUTASAKU</h1><hr style="transform:scaleX(${rise(t, 12, 18).toFixed(3)})"><p ${a(20)}>Small board. ${stage === 'tall' ? '<br>' : ''}Big decisions.</p><a ${a(37)}>futasaku.com</a></div></div>`; };
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const queue = states.map((s, i) => ({ s, i }));
await Promise.all([1, 2, 3].map(async () => {
  const page = await browser.newPage({ viewport: { width: S.w, height: S.h } });
  await page.setContent(`<style>${css()} body{background:transparent} .led.roll .on{filter:drop-shadow(0 5px 0 #ffd98a44) drop-shadow(0 -5px 0 #ffd98a33)!important}</style><span id="m" style="font:400 ${S.type.msg}px Mono;letter-spacing:-.045em;position:absolute;visibility:hidden">${'x'.repeat(100)}</span><div id="r"></div>`);
  await page.evaluate(() => Promise.all(['400 20px Mono', '600 20px Besley', '800 20px Besley', '500 20px Besley'].map((f) => document.fonts.load(f))));
  const cols = Math.floor((u.w - 2 * u.pad) / (await page.evaluate(() => document.getElementById('m')!.getBoundingClientRect().width / 100)));
  for (let x; (x = queue.shift());) {
    await page.evaluate((h) => { document.getElementById('r')!.innerHTML = h; }, x.s.end !== undefined ? end(x.s.end) : unit(x.s, cols));
    const clip = x.s.end !== undefined ? { x: 0, y: 0, width: S.w, height: S.h } : { x: 0, y: 0, width: W, height: H };
    await page.screenshot({ path: `${out}/${pad(x.i, 4)}.png`, omitBackground: true, clip });
  }
}));
writeFileSync(`${out}/info.json`, JSON.stringify({ x: u.x - left, y: u.y, w: W, h: H })); console.log(states.length, 'drawn'); await browser.close();
