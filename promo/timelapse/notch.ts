// On a phone of this shape, where does today's board sit, as video pixels when the page fills the whole picture?   tsx notch.ts <work> <width,height,notch> ...
import { camera, MEASURE, openScene, readFileSync } from './engine.js';
const [work = '', ...tries] = process.argv.slice(2), g = JSON.parse(readFileSync(`${work}/games/win-a.json`, 'utf8'));
await Promise.all(tries.map(async (t) => { const [w, h, notch] = t.split(',').map(Number) as [number, number, number], k = 1080 / w, b = await camera(1), s = await openScene(b, { dir: `${work}/builds/now`, w, h, k: 1, touch: true, save: g, store: g?.store, notch });
  await s.run(40, 25); await s.eval(`document.getElementById('menu-continue')?.click()`); await s.wait(3000, 12); const p = await s.eval(MEASURE); console.log(t, 'hex', (p.hex * k).toFixed(1), '(76)  y', (p.y * k).toFixed(0), '(1004)  x', (p.x * k).toFixed(0)); await b.close(); }));
process.exit(0);
