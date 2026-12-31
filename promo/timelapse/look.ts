// A first look: every given version, resumed mid-game, one picture each.   tsx look.ts <work> <out> [ids...]
import { mkdirSync, readFileSync } from 'node:fs';
import { launch, open, readGame, resume, serve } from './old-build.js';

const [work = '', out = '', ...ids] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const all = readFileSync(new URL('./versions.tsv', import.meta.url), 'utf8').trim().split('\n').map((l) => l.split('\t')[0]!);
const browser = await launch();
const todo = ids.length ? ids : all;
const one = async (id: string) => {
  const site = await serve(`${work}/builds/${id}`);
  const { context, page, errors, refused } = await open(browser, site.port, { width: 430, height: 932, scale: 1, save: readGame(`${work}/games/${id}.json`) });
  try {
    await resume(page);
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${out}/${id}.png` });
    const board = await page.evaluate(() => { const b = document.querySelector('#board')?.getBoundingClientRect(); return b ? [b.x, b.y, b.width, b.height].map(Math.round) : null; });
    console.log(id, JSON.stringify(board), errors.length ? errors[0] : '', refused.length ? `refused ${[...new Set(refused)].join(' ')}` : '');
  } catch (e) { console.log('FAIL', id, String(e).slice(0, 200)); }
  await context.close(); site.close();
};
const queue = [...todo];
await Promise.all([1, 2, 3, 4].map(async () => { for (let id; (id = queue.shift());) await one(id); }));
await browser.close();
