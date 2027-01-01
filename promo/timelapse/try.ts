// Look at one moment of one build, quickly:  tsx try.ts <work> <build> <game|-> <out dir> <k> <frames to skip after action> [js action] ...
import { camera, MEASURE, mkdirSync, openScene, readFileSync } from './engine.js';
const [work = '', build = '', game = '-', out = '', k = '1', every = '10', count = '6', action = '', query = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const g = game === '-' ? null : JSON.parse(readFileSync(`${work}/games/${game}.json`, 'utf8'));
const b = await camera(), t0 = Date.now();
const s = await openScene(b, { dir: `${work}/builds/${build}`, w: 430, h: 860, k: Number(k), save: g, store: g?.store, query });
await s.run(60, 25); await s.eval(`document.getElementById('menu-continue')?.click()`); await s.run(170, 6);
console.log(build, 'ready', Date.now() - t0, JSON.stringify(await s.eval(MEASURE)));
if (action) console.log('action ->', await s.eval(action.replace('PLAY', JSON.stringify(g?.play ?? null))));
const t1 = Date.now(); let n = 0;
for (let i = 0; i < Number(count); i++) { await s.shot(`${out}/${String(i).padStart(3, '0')}.png`); n++; await s.run(Number(every) - 1); }
console.log('shots', n, 'ms/frame', (Date.now() - t1) / (n * Number(every)), s.errors.slice(0, 3), [...new Set(s.refused)]);
await b.close(); process.exit(0);
