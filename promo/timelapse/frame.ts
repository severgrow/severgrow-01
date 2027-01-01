// One frame of the film as a page: the game picture with its board locked in place, and the counter unit above it.
import { readFileSync } from 'node:fs';
const b64 = (p: string) => readFileSync(p).toString('base64');
const FONTS = new URL('../../web/src/fonts/v2/', import.meta.url).pathname;

/** The board never leaves this spot. `hex` = centre to corner of one hex, in video pixels. */
export const STAGE = {
  tall: { w: 1080, h: 1920, x: 540, y: 1004, hex: 76, unit: { x: 0, y: 0, w: 1080, h: 336, pad: 46, top: 116 }, dot: 9, type: { label: 25, cap: 42, capW: 390, msg: 35 } },
  wide: { w: 1920, h: 1080, x: 541, y: 540, hex: 75, unit: { x: 1050, y: 0, w: 870, h: 252, pad: 40, top: 36 }, dot: 7.5, type: { label: 21, cap: 33, capW: 320, msg: 28 } },
};
export type StageName = keyof typeof STAGE;
export type FrameSpec = { src?: string | null; fit?: { x: number; y: number; hex: number } | null; page?: { w: number; h: number }; day?: number; commit?: number; spin?: boolean;
  message?: string; caption?: string; bare?: boolean; plain?: boolean; frozen?: boolean; end?: boolean };

const DIGITS: Record<string, string> = {
  '0': '01110 10001 10011 10101 11001 10001 01110', '1': '00100 01100 00100 00100 00100 00100 01110', '2': '01110 10001 00001 00110 01000 10000 11111',
  '3': '01110 10001 00001 00110 00001 10001 01110', '4': '00010 00110 01010 10010 11111 00010 00010', '5': '11111 10000 11110 00001 00001 10001 01110',
  '6': '00110 01000 10000 11110 10001 10001 01110', '7': '11111 00001 00010 00100 01000 01000 01000', '8': '01110 10001 10001 01110 10001 10001 01110', '9': '01110 10001 10001 01111 00001 00010 01100',
};
/** A dot-matrix window: every dot is there, the lit ones glow. */
export const led = (text: string, dot = 9, blur = false) => {
  let s = '', x0 = 0;
  for (const c of text) {
    DIGITS[c]!.split(' ').forEach((row, y) => [...row].forEach((on, x) => { s += `<circle cx="${(x0 + x + .5) * dot}" cy="${(y + .5) * dot}" r="${dot * .37}" class="${on === '1' ? 'on' : 'off'}"/>`; }));
    x0 += 6;
  }
  return `<svg class="led${blur ? ' roll' : ''}" width="${(x0 - 1) * dot}" height="${7 * dot}">${s}</svg>`;
};
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export const css = () => `
@font-face{font-family:Mono;src:url(data:font/woff2;base64,${b64(FONTS + 'fragment-mono-latin-400-normal.woff2')})}
@font-face{font-family:Besley;font-weight:400 900;src:url(data:font/woff2;base64,${b64(FONTS + 'besley-wght.woff2')})}
*{box-sizing:border-box;margin:0}
.frame{position:relative;overflow:hidden;background:#0b0d0d;color:#efe6cf}
.frame canvas.game{position:absolute;inset:0}
.frame.frozen canvas.game{filter:saturate(.55) brightness(.62)}
.unit{position:absolute;background:linear-gradient(180deg,#0a0b0c 0,#121415 52%,#1a1d1e 100%);box-shadow:0 1px 0 #000,0 2px 0 #3a3e3f inset,0 -2px 0 #34383a inset,0 26px 40px -14px #000c}
.unit::before{content:"";position:absolute;inset:0;opacity:.5;background:repeating-linear-gradient(90deg,#ffffff05 0 1px,transparent 1px 3px)}
.unit>*{position:absolute}
.row{left:var(--pad);right:var(--pad);top:var(--top);display:flex;align-items:center;gap:20px;height:92px}
.count{display:flex;align-items:center;gap:12px}
.count b{font:400 var(--label)/1 Mono;letter-spacing:.02em;color:#a8a493}
.win{padding:14px 15px;border-radius:12px;background:#050606;box-shadow:0 2px 0 #3b3f41,0 0 0 1px #000,0 6px 14px #000 inset;display:block;line-height:0}
.led .off{fill:#1b1a15}.led .on{fill:#ffd98a;filter:drop-shadow(0 0 3px #ffb84a99)}
.led.roll .on{filter:blur(1.2px) drop-shadow(0 7px 0 #ffd98a55) drop-shadow(0 -7px 0 #ffd98a44)}
.cap{margin-left:auto;font:600 var(--cap)/1.1 Besley;text-align:right;color:#fff6df;max-width:var(--capw);white-space:pre-line}
.msg{left:var(--pad);right:var(--pad);top:calc(var(--top) + 106px);font:400 var(--msg)/1.27 Mono;color:#ddd6c1;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;letter-spacing:-.045em}
.msg i{display:inline-block;width:15px;height:28px;background:#ffd98a;vertical-align:-5px;margin-left:5px}
.end{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:54px;background:radial-gradient(90% 60% at 50% 45%,#1a1e1e 0,#0c0e0e 60%,#070808 100%)}
.end h1{font:800 132px/1 Besley;letter-spacing:.035em;color:#fff6df}.end p{font:500 54px/1.25 Besley;color:#d8d0ba;text-align:center}.end a{font:400 38px/1 Mono;color:#ffd98a}
.end.wide h1{font-size:168px}.end.wide p{font-size:64px}.end.wide a{font-size:44px}
.end hr{width:150px;height:3px;border:0;background:#4a4e4f}`;

export const frame = (o: FrameSpec, stage: StageName = 'tall') => {
  const S = STAGE[stage], u = S.unit;
  if (o.end) return `<div class="frame" style="width:${S.w}px;height:${S.h}px"><div class="end"><h1>FUTASAKU</h1><hr><p>Small board. ${stage === 'tall' ? '<br>' : ''}Big decisions.</p><a>futasaku.com</a></div></div>`;
  const game = o.src ? `<canvas class="game" width="${S.w}" height="${S.h}" data-src="${o.src}" data-fit='${JSON.stringify({ ...o.fit, pw: o.page!.w, ph: o.page!.h, X: S.x, Y: S.y, H: S.hex, plain: !!o.plain, top: o.bare ? 0 : u.h })}'></canvas>` : '';
  const pad = (n: number, d: number) => String(n).padStart(d, '0');
  const unit = o.bare ? '' : `<div class="unit" style="left:${u.x}px;top:${u.y}px;width:${u.w}px;height:${u.h}px;--pad:${u.pad}px;--top:${u.top}px;--label:${S.type.label}px;--cap:${S.type.cap}px;--capw:${S.type.capW}px;--msg:${S.type.msg}px;${stage === 'wide' ? 'border-radius:0 0 0 26px' : ''}">
    <div class="row"><span class="count"><b>DAY</b><span class="win">${led(pad(o.day!, 2), S.dot, o.spin)}</span></span><span class="count"><b>COMMIT</b><span class="win">${led(pad(o.commit!, 4), S.dot, o.spin)}</span></span>
    ${o.caption ? `<span class="cap">${esc(o.caption)}</span>` : ''}</div>${o.message ? `<div class="msg">${esc(o.message).replace('\u2588', '<i></i>')}</div>` : ''}</div>`;
  return `<div class="frame${o.frozen ? ' frozen' : ''}" style="width:${S.w}px;height:${S.h}px">${game}${unit}</div>`;
};

/** Runs in the page: puts each picture so its board lands on the fixed spot, and carries its own edge colours out to the sides. */
export const DRAW = `(async () => {
  for (const c of document.querySelectorAll('canvas.game')) {
    const f = JSON.parse(c.dataset.fit), img = new Image(); img.src = c.dataset.src; await img.decode();
    const g = c.getContext('2d'), k = f.H / f.hex, w = f.pw * k, h = f.ph * k, x = f.X - f.x * k, y = f.Y - f.y * k, r = img.width / f.pw;
    g.imageSmoothingQuality = 'high';
    // the page's edges, softened, fill whatever the old page did not reach
    g.filter = 'blur(34px)'; const e = 3 * r, o = 110;
    if (f.plain) { // something runs off this page's edge: carry on the background only, and let it fade out
      const p = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); p.canvas.width = 1; p.canvas.height = 2; p.drawImage(img, 8, 60 * r, 4, 4, 0, 0, 1, 1); p.drawImage(img, 8, img.height * .6, 4, 4, 0, 1, 1, 1);
      const d = p.getImageData(0, 0, 1, 2).data, bg = g.createLinearGradient(0, y, 0, y + h * .6); bg.addColorStop(0, 'rgb(' + d.slice(0, 3) + ')'); bg.addColorStop(1, 'rgb(' + d.slice(4, 7) + ')');
      g.filter = 'none'; g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
      const m = document.createElement('canvas'); m.width = c.width; m.height = c.height; const q = m.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(img, x, y, w, h);
      q.globalCompositeOperation = 'destination-in'; const v = q.createLinearGradient(x, 0, x + w, 0); v.addColorStop(0, '#0000'); v.addColorStop(.05, '#000'); v.addColorStop(.95, '#000'); v.addColorStop(1, '#0000'); q.fillStyle = v; q.fillRect(0, 0, c.width, c.height);
      g.drawImage(m, 0, 0); continue;
    }
    if (y > 0) g.drawImage(img, 0, 0, img.width, e, x - o, -o, w + 2 * o, y + 2 * o);
    if (y + h < c.height) g.drawImage(img, 0, img.height - e, img.width, e, x - o, y + h - o, w + 2 * o, c.height - y - h + 2 * o);
    if (x > 0) g.drawImage(img, 0, 0, e, img.height, -o, y, x + 2 * o, h);
    if (x + w < c.width) g.drawImage(img, img.width - e, 0, e, img.height, x + w - o, y, c.width - x - w + 2 * o, h);
    if (y > 0) { if (x > 0) g.drawImage(img, 0, 0, e, e, -o, -o, x + 2 * o, y + 2 * o); if (x + w < c.width) g.drawImage(img, img.width - e, 0, e, e, x + w - o, -o, c.width - x - w + 2 * o, y + 2 * o); }
    g.filter = 'none'; g.drawImage(img, x, y, w, h);
  }
  await document.fonts.ready; document.body.dataset.ready = '1';
})()`;
