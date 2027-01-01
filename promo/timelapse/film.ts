// Films every moving shot, one picture per 1/60 s.   tsx film.ts <work> <tall|wide> <preview|full> [shot ids...]
import { existsSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { camera, MEASURE, openScene, type Scene } from './engine.js';
import { STAGE } from './frame.js';
const [work = '', stageName = 'tall', mode = 'preview', ...only] = process.argv.slice(2);
const wide = stageName === 'wide', S = STAGE[stageName as 'tall' | 'wide'], full = mode === 'full';
const game = (id: string) => JSON.parse(readFileSync(`${work}/games/${id}.json`, 'utf8'));
const fits = JSON.parse(readFileSync(`${work}/stills/fits.json`, 'utf8'));

type On = Record<number, (s: Scene) => unknown>;
type Shot = { id: string; build: string; game?: string; frames: number; route?: string; query?: string; w?: number; h?: number; wh?: number; ww?: number; finger?: boolean; phone?: boolean; hex?: number; fixed?: { x: number; y: number }; fail?: RegExp; init?: string; epoch?: string;
  world?: string; notch?: number; settle?: number; pre?: (s: Scene, g: any) => Promise<unknown>; on?: On; each?: (s: Scene, f: number) => unknown };
const js = (f: string) => (s: Scene) => s.eval(f);
const click = (sel: string) => (s: Scene) => s.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('nothing to click: ' + ${JSON.stringify(sel)}); e.click(); })()`);
const play = (id: string) => (s: Scene) => s.eval(`__severgrow.playFor(${JSON.stringify(game(id).play)}, 0)`);
/** Start filming this many frames after the move was played. */
const from = (id: string, frames: number) => async (s: Scene) => { await play(id)(s); await s.run(frames); };
const cell = (s: Scene, key: string) => s.at(`#board .hex-cell[data-key="${key}"]`);

const world = (until: string) => { const w = JSON.parse(readFileSync(`${work}/planet/real-tiles.json`, 'utf8'));
  return JSON.stringify({ ok: true, world: { version: w.version, revision: 1, cost: w.cost, challengeStake: w.challengeStake, saleReturn: w.saleReturn, growAnywhere: w.growAnywhere, cells: w.cells, disputes: [], rankings: [],
    claims: w.claims.filter((c: any) => c.claimedAt <= Date.parse(until)).map((c: any) => ({ ...c, ownerId: c.owner, ownerName: '', ownerTag: '', ownerLevel: null })) } }); };
const planet = (cx: number, cy: number) => async (s: Scene) => {
  await click('#menu-world')(s); await s.run(150, 12);
  for (let i = 0; i < 14; i++) { s.mouse('mouseWheel', cx, cy, { button: 'none', deltaX: 0, deltaY: 240 }); await s.run(6, 4); }
  await s.run(90, 4);
};
const spin = (touch: boolean, x0: number, y: number, v: number) => ({
  start: async (s: Scene) => { if (touch) s.touch('touchStart', x0, y); else { s.mouse('mouseMoved', x0, y); s.mouse('mousePressed', x0, y); } for (let i = 1; i <= 24; i++) { touch ? s.touch('touchMove', x0 + v * i, y) : s.mouse('mouseMoved', x0 + v * i, y, { buttons: 1, button: 'left' }); await s.run(1); } },
  each: (s: Scene, f: number) => { const x = x0 + v * (25 + f); touch ? s.touch('touchMove', x, y) : s.mouse('mouseMoved', x, y, { buttons: 1, button: 'left' }); },
});
const spinP = spin(true, wide ? 860 : 100, wide ? 380 : 470, .5), spinE = spin(true, 120, 600, .5);

const gotIt = async (s: Scene) => { await js(`[...document.querySelectorAll('button')].find((b) => /Got it/.test(b.textContent) && b.offsetParent)?.click()`)(s); await s.run(60); };
/** One clear action per shot, and enough time around it to melt in and out. `frames` includes the 48 pictures of the melt into the next shot. */
export const SHOTS: Shot[] = [
  { id: '01-hook', build: 'now', game: 'hook-a', frames: 165, pre: from('hook-a', 38), ...(wide ? { world: world('2026-12-31T23:00Z') } : {}) },
  { id: '04-first', build: 'd01-mycelium', game: 'c-d01-mycelium', frames: 200, h: 1300, wh: 1300, on: { 20: js(`[...document.querySelectorAll('button.move')].find((b) => /B3 C4 C5/.test(b.textContent)).click()`), 90: js(`[...document.querySelectorAll('button')].find((b) => b.textContent === 'Play it').click()`) } },
  { id: '06-fire', build: 'd02-fire', game: 'c-d02-fire', frames: 226, pre: async (s) => { await click('#moves .kind, .btn.kind')(s); await s.run(30); const c = await cell(s, '0,-1'); await s.tap(c.x, c.y); await s.run(40); }, on: { 84: click('#confirm-play') } },
  { id: '09-before', build: 'd04-tree', game: 'turn-tree', frames: 190, pre: gotIt },
  { id: '09-turn', build: 'd04-turn', game: 'c-d04-turn', frames: 302, pre: gotIt, on: { 186: play('c-d04-turn') } },
  { id: '11-painted', build: 'x-v3last', game: 'c-x-v3last-bomb', query: '?skin-preview=v3', frames: 275, on: { 66: play('c-x-v3last-bomb') } },
  { id: '13-egg', build: 'x-egg', route: '/test/', frames: 200, phone: true, hex: wide ? 33.5 : 28, fixed: { x: 215, y: 634 }, world: world('2026-11-04T15:20Z'), init: `Object.defineProperty(window, 'innerHeight', { get: () => 640 });`, pre: async (s) => { await planet(215, 430)(s); await spinE.start(s); }, each: spinE.each },
  { id: '14-name', build: 'd06-name', game: 'c-d06-name', frames: 228, pre: async (s) => { await js(`document.querySelectorAll('#hand button')[1].click()`)(s); await s.run(80); }, on: { 112: play('c-d06-name') } },
  { id: '16-led', build: 'd08-led', game: 'c-d08-led', frames: 275, on: { 72: play('c-d08-led') } },
  { id: '19-planet', build: 'd35-planet', route: '/test/', frames: 275, ...(wide ? { ww: 1800, finger: true, hex: 46, fixed: { x: 900, y: 382 } } : { hex: 28, fixed: { x: 215, y: 472 } }), world: world('2026-11-04T01:00Z'), pre: async (s) => { await planet(wide ? 900 : 215, wide ? 380 : 430)(s); await spinP.start(s); }, each: spinP.each },
  { id: '20-forest', build: 'd45-forest', game: 'c-d45-forest', frames: 275, pre: from('c-d45-forest', 4) },
  { id: '22-now', build: 'now', game: 'win-a', frames: 462, w: 546, h: 996, notch: 264, ...(wide ? {} : { hex: 38.45 }), on: { 66: play('win-a') }, ...(wide ? { world: world('2026-12-31T23:00Z') } : {}) },
];

const out = `${work}/cap/${stageName}-${process.env.TAKE ?? mode}`; mkdirSync(out, { recursive: true });
const film = async (x: Shot) => {
  const dir = `${out}/${x.id}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const g = x.game ? game(x.game) : null, phone = !wide || !!x.phone;
  const w = phone ? x.w ?? 430 : x.ww ?? 1280, h = phone ? x.h ?? 860 : x.wh ?? 720;
  const guess = `${wide ? 'wide-' : ''}${x.build}`, known = existsSync(`${work}/cap/hex.json`) ? JSON.parse(readFileSync(`${work}/cap/hex.json`, 'utf8')) : {};
  const hex = x.hex ?? known[`${stageName}/${x.id}`] ?? fits[guess]?.hex ?? 37.5, k = S.hex / hex; // sizes settle slightly differently at each sharpness, so previews use the real one
  const browser = await camera(k), t0 = Date.now();
  try {
    const s = await openScene(browser, { dir: `${work}/builds/${x.build}`, w, h, k, touch: phone, finger: !!x.finger, save: g, store: g?.store, ...(x.route ? { route: x.route } : {}), ...(x.query ? { query: x.query } : {}), ...(x.world ? { world: x.world } : {}), ...(x.init ? { init: x.init } : {}), ...(x.fail ? { fail: x.fail } : {}), ...(x.notch && !wide ? { notch: x.notch } : {}), ...(x.epoch ? { epoch: x.epoch } : {}) });
    await s.run(60, 25); if (g) await s.eval(`document.getElementById('menu-continue')?.click()`); await s.run(x.settle ?? 170, 6);
    if (x.pre) await x.pre(s, g);
    const first = x.fixed ? { ...x.fixed, hex: x.hex } : await s.eval(MEASURE), places: unknown[] = [];
    for (let f = 0; f < x.frames; f++) {
      if (x.on?.[f]) await x.on[f]!(s); if (x.each) await x.each(s, f);
      if (full || f % (mode === 'size' ? 25 : 9) === 0) { await s.shot(`${dir}/${String(f).padStart(4, '0')}.png`); places.push(x.fixed ? { ...x.fixed, hex: x.hex } : await s.eval(MEASURE)); } else await s.run(1);
    }
    writeFileSync(`${dir}/place.json`, JSON.stringify({ w, h, k, places }));
    const p = places as any[], drift = first ? Math.max(...p.filter(Boolean).map((q) => Math.hypot(q.x - p[0].x, q.y - p[0].y))) : 0;
    console.log(`${x.id} ok ${((Date.now() - t0) / 1000).toFixed(0)}s hex ${(first as any)?.hex?.toFixed(3)} at ${(first as any)?.x?.toFixed(1)},${(first as any)?.y?.toFixed(1)} drift ${drift.toFixed(1)} fit ${Math.max(...p.map((q) => q?.err ?? 0)).toFixed(2)} size ${(Math.max(...p.map((q) => q?.hex ?? 0)) / Math.min(...p.map((q) => q?.hex ?? 9e9))).toFixed(4)} ${s.errors[0] ?? ''} ${[...new Set(s.refused)]}`);
    const tally = new Map<string, number>(); for (const q of p) if (q) tally.set(q.hex.toFixed(4), (tally.get(q.hex.toFixed(4)) ?? 0) + 1);
    await browser.close(); return tally.size ? Number([...tally].sort((a, b) => b[1] - a[1])[0]![0]) : undefined;
  } catch (e) { await browser.close().catch(() => undefined); throw e; }
};
const queue = SHOTS.filter((x) => !only.length || only.some((o) => x.id.startsWith(o)));
const hexes: Record<string, number> = {};
await Promise.all(Array.from({ length: full ? 3 : 4 }, async () => { for (let x; (x = queue.shift());) for (let t = 1; t <= 3; t++) { try { const hx = await film(x); if (hx) hexes[`${stageName}/${x.id}`] = hx; break; } catch (e) { console.log(`${x.id} try ${t}: ${String(e).slice(0, 220)}`); if (!/stuck/.test(String(e))) break; } } }));
let old = {}; try { old = JSON.parse(readFileSync(`${work}/cap/hex.json`, 'utf8')); } catch { /* first */ }
writeFileSync(`${work}/cap/hex.json`, JSON.stringify({ ...old, ...hexes }, null, 1));
process.exit(0);
