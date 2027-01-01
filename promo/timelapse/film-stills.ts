// The shots that hold still: day 1, the naked page, and every version of the rapid stack.   tsx film-stills.ts <work> <tall|wide> [ids...]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { camera, MEASURE, openScene, type Scene } from './engine.js';
import { STAGE } from './frame.js';
const [work = '', stageName = 'tall', ...only] = process.argv.slice(2);
const wide = stageName === 'wide', HEX = STAGE[stageName as 'tall'].hex, shots = JSON.parse(readFileSync(new URL('./shots.json', import.meta.url), 'utf8'));
/** These days the game printed a big DRAW on the board between moves: picture them just after a move instead. */
const after = (game: string) => ({ game, act: async (s: Scene) => { await s.eval(`__severgrow.playFor(${JSON.stringify(JSON.parse(readFileSync(`${work}/games/${game}.json`, 'utf8')).play)}, 0)`); await s.run(86); } });
const Q: Record<string, { build?: string; query?: string; h?: number; epoch?: string; fail?: RegExp; k?: number; game?: string; act?: (s: Scene) => Promise<unknown> }> = {
  'd01-severgrow': { h: 1300 }, 'd01-mycelium': wide ? { h: 960 } : {}, 'd05-v2': { build: 'd05-design', query: '?design=1' }, 'd05-v3': { build: 'd05-v3life', query: '?design=v3' },
  'd06-name': after('c-d06-name'), 'd06-futasaku': after('c-d06-name'), 'd06-bomb': after('c-d06-fruitbomb'), 'd07-tactile': after('c-d06-fruitbomb'),
  'x-naked': { fail: /assets\/.*\.(css|js)$/, k: wide ? 2 : 1080 / 430 },
  'x-daily': { build: 'd27-daily', epoch: '2026-10-29T12:00:00Z', act: async (s) => { await s.eval(`document.getElementById('menu-play').click()`); await s.run(40, 5); await s.eval(`document.getElementById('menu-daily').click()`); await s.run(90, 8);
    await s.eval(`document.querySelector('#daily-actions button')?.click()`); await s.run(200, 8); } },
};
const out = `${work}/cap/${stageName}-stills`; mkdirSync(out, { recursive: true });
const one = async (id: string) => {
  const q = Q[id] ?? {}, build = q.build ?? id, path = `${work}/games/${q.game ?? build}.json`, g = (q.game || !q.act) && !q.fail && existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
  const w = wide ? 1280 : 430, h = q.h ?? (wide ? 720 : 860); let k = q.k ?? HEX / (wide ? 52 : 38);
  // twice (or until it stops changing): once to learn how big the board really is at this sharpness, then the picture itself
  for (let round = 0; round < 4; round++) {
    const browser = await camera(k);
    try {
      const s = await openScene(browser, { dir: `${work}/builds/${build}`, w, h, k, touch: !wide, save: g, store: g?.store, ...(q.query ? { query: q.query } : {}), ...(q.epoch ? { epoch: q.epoch } : {}), ...(q.fail ? { fail: q.fail } : {}) });
      await s.run(40, 25); if (g) await s.eval(`document.getElementById('menu-continue')?.click()`); await s.wait(2500, 15); if (q.act && !q.game) await q.act(s);
      await s.wait(3000, 10); if (q.game) await q.act!(s); const place = await s.eval(MEASURE), off = q.k ? 0 : Math.abs(place.hex * k / HEX - 1);
      if (off > [.0008, 1, 1, 1][round]!) { k = HEX / place.hex; continue; }
      await s.shot(`${out}/${id}.png`);
      writeFileSync(`${out}/${id}.json`, JSON.stringify({ w, h, k, places: [place] })); console.log(id, 'ok', round, (place ? place.hex * k : 0).toFixed(2), JSON.stringify(place), s.errors[0] ?? ''); return;
    } finally { await browser.close(); }
  }
  throw new Error('the board size does not settle');
};
const queue = ['x-naked', ...shots.stack].filter((x) => x !== 'now' && !(process.env.MISSING && existsSync(`${out}/${x}.json`))).filter((x) => !only.length || only.includes(x));
await Promise.all(Array.from({ length: Number(process.env.HANDS ?? 3) }).map(async () => { for (let id; (id = queue.shift());) for (let t = 0; t < 3; t++) try { await one(id); break; } catch (e) { console.log(id, 'again', String(e).slice(0, 160)); } }));
process.exit(0);
