// The storyboard: every shot as the real frame it will be, in one picture.   tsx storyboard.ts <work> <out.png>
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { launch } from './old-build.js';
import { css, DRAW, frame, STAGE, type StageName } from './frame.js';
const [work = '', out = ''] = process.argv.slice(2);
const film = JSON.parse(readFileSync(new URL('./shots.json', import.meta.url), 'utf8'));
const fits = { ...JSON.parse(readFileSync(`${work}/stills/fits.json`, 'utf8')), ...JSON.parse(readFileSync(`${work}/stills/fits-online.json`, 'utf8')) };
// pictures with no board in them: where the thing itself sits
Object.assign(fits, { 'x-planet': { x: 215, y: 472, hex: 28 }, 'x-egg': { x: 215, y: 634, hex: 28 }, 'x-naked-both': { x: 215, y: 267, hex: 30.26 } });
const subject = (sha: string) => execFileSync('git', ['log', '-1', '--format=%s', sha], { encoding: 'utf8' }).trim();
const size = (id: string) => { const b = readFileSync(`${work}/stills/${id}.png`); return { w: b.readUInt32BE(16) / 2.5, h: b.readUInt32BE(20) / 2.5 }; };
const spec = (s: any) => ({ ...s, ...(s.pic ? { src: `file://${work}/stills/${s.pic}.png`, fit: fits[s.pic], page: size(s.pic) } : {}),
  ...(s.sha ? { message: s.typed ? subject(s.sha).slice(0, Math.round(subject(s.sha).length * s.typed)) + '\u2588' : subject(s.sha) } : {}) });

const browser = await launch(['--allow-file-access-from-files']);
const dir = `${work}/frames`; mkdirSync(dir, { recursive: true });
const shoot = async (name: string, body: string, w: number, h: number, extra = '') => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  writeFileSync(`${dir}/${name}.html`, `<!doctype html><meta charset=utf8><style>${css()}${extra}</style><body>${body}`);
  await page.goto(`file://${dir}/${name}.html`); await page.evaluate(DRAW); await page.waitForTimeout(120);
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true }); await page.close();
};
const jobs: (() => Promise<void>)[] = [];
const add = (name: string, o: any, stage: StageName) => jobs.push(() => shoot(name, frame(o, stage), STAGE[stage].w, STAGE[stage].h));
for (const s of film.shots) if (!s.stack) add(s.n, spec(s), 'tall');
film.wide.forEach((s: any, i: number) => add(`wide${i}`, spec(s), 'wide'));
for (const id of film.stack) add(`stack-${id}`, spec({ pic: id, bare: true }), 'tall');
await Promise.all([1, 2, 3, 4].map(async () => { for (let j; (j = jobs.shift());) await j(); }));

const W = 470, H = Math.round(W * 16 / 9), G = 34;
const dayOf = (s: any) => s.bare && !s.day ? 'NOW' : s.end ? 'END' : s.stack ? `DAY 1 → ${s.day}` : s.spin ? `DAY 92 → 1` : `DAY ${s.day}`;
const label = (s: any) => `<div class="lab"><div class="top"><b>${s.n ?? ''}</b><span>${s.t ? `${s.t} s` : ''}</span><em>${dayOf(s)}</em></div><p>${s.what}</p>${s.sha ? `<q>${subject(s.sha).slice(0, 118)}${subject(s.sha).length > 118 ? '…' : ''}</q>` : ''}${s.caption ? `<u>Caption: ${s.caption.replace('\n', ' ')}</u>` : ''}</div>`;
const stackPic = `<div class="pic stack">${film.stack.map((id: string) => `<i style="background-image:url(file://${dir}/stack-${id}.png)"></i>`).join('')}</div>`;
const cards = film.shots.map((s: any) => `<div class="card">${s.stack ? stackPic : `<img class="pic" src="file://${dir}/${s.n}.png">`}${label(s)}</div>`);
const wides = film.wide.map((s: any, i: number) => `<div class="card two"><img class="pic w" src="file://${dir}/wide${i}.png">${label(s)}</div>`);
const intro = `<div class="card intro"><h1>FUTASAKU</h1><h2>50 second time-lapse<br>Storyboard</h2><p>Every picture is that day's real build, running.</p><p>The board sits in the same spot, at the same size, in every shot.</p><p>Counters and messages come straight from git.</p></div>`;
const sheet = `<div class="sheet">${intro}${cards.join('')}${wides.join('')}</div>`;
await shoot('sheet', sheet, W * 5 + G * 6, 1000, `
  body{background:#1d2021}.sheet{display:grid;grid-template-columns:repeat(5,${W}px);gap:${G + 10}px ${G}px;padding:${G}px;color:#efe6cf}
  .pic{display:block;width:${W}px;height:${H}px;border-radius:14px;box-shadow:0 0 0 2px #3a3f40}.two{grid-column:span 2}.pic.w{width:${W * 2 + G}px;height:${Math.round((W * 2 + G) * 9 / 16)}px}
  .lab{padding:16px 4px 0;font:400 23px/31px Mono}.top{display:flex;gap:14px;align-items:baseline;margin-bottom:8px}.top b{font:800 34px/1 Besley;color:#ffd98a}.top span{color:#a9a595}.top em{margin-left:auto;font:700 27px/1 Besley;color:#fff6df}
  .lab p{font:500 26px/34px Besley;color:#fff6df}.lab q{display:block;margin-top:10px;color:#b5af9c;font-size:20px;line-height:27px;quotes:'“' '”';overflow-wrap:anywhere}.lab u{display:block;margin-top:10px;text-decoration:none;color:#ffd98a;font-size:22px;line-height:28px}
  .stack{display:flex;flex-wrap:wrap;align-content:center;justify-content:center;gap:6px;background:#0b0d0d}.stack i{width:86px;height:86px;border-radius:8px;background-size:98px auto;background-position:50% 47.7%}
  .intro{padding:60px 20px}.intro h1{font:800 60px/1 Besley;letter-spacing:.02em;color:#fff6df}.intro h2{font:600 32px/44px Besley;color:#ffd98a;margin:28px 0 60px}.intro p{font:500 30px/42px Besley;color:#d8d0ba;margin-bottom:28px}`);
await browser.close();
execFileSync('cp', [`${dir}/sheet.png`, out]);
