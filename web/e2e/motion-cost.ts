// MOTION COST (Beta 0.8): plays a big Blast, a Bomb, a Huge cut, a Bloom and a Surround finish (through
// its result card) in Chromium with the CPU
// slowed 4x (a mid-range phone) and reports the frame gaps and long tasks the feel harness saw while
// each played. A MEASURING TOOL, not a gate: compare before/after a change (see docs/HANDOFF-0.8.md,
// "Frame cost" — Beta 0.8 measured the same stalls on the build before the pass).
//   CHANNEL=futa04 npm run web:build && node --import tsx web/e2e/motion-cost.ts
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { allNeighbors, coordKey, legalActions, newGame, viewFor } from '../../src/engine/index.js';
import type { Action, Card, Player, State } from '../../src/engine/index.js';
import { positionSave } from './position.js';
import {writeFileSync} from 'node:fs';
import { resolve } from 'node:path';
import { cutPosition } from './cut-positions.js';
import { resumeSavedGame } from './helpers/menu-nav.js';

const port = 4239;
// MOTION_ROUTE=/test/ measures the same build at its /test/ address, where the work kept off live is
// on (the rebuilt Bomb and Blast, docs/MOMENTS.md). /test/... is served from the build's root, as
// futasaku.com serves it.
const route = process.env.MOTION_ROUTE === '/test/' ? '/test/' : '/';
// FUTA_DIST=<dir> measures another build folder instead of web/dist (two builds, turn about, is the
// only fair comparison on a shared machine: runs minutes apart differ by more than most changes).
const dist = process.env.FUTA_DIST ? { build: { outDir: resolve(process.env.FUTA_DIST) } } : {};
const server = await preview({ configFile: 'web/vite.config.ts', ...dist, preview: { port, strictPort: true }, logLevel: 'silent', plugins: [{
  name: 'serve-test-route',
  configurePreviewServer(srv) {
    srv.middlewares.use((req, _res, next) => {
      if (req.url && /^\/test(\/|$)/.test(req.url)) req.url = req.url.replace(/^\/test/, '') || '/';
      next();
    });
  },
}] });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });

const blastFixture = (): { state: State; blast: Action; bomb: Action; bloom: Action | undefined } => {
  const base = newGame(3107);
  const target = { q: -1, r: 2 };
  const board = { ...base.board, [coordKey(target)]: { owner: 1 as Player, strength: 9 } };
  for (const nb of allNeighbors(target)) {
    if (board[coordKey(nb)] === null) board[coordKey(nb)] = { owner: 1 as Player, strength: 4 };
    for (const n2 of allNeighbors(nb)) if (board[coordKey(n2)] === null) board[coordKey(n2)] = { owner: 1 as Player, strength: 2 };
  }
  const state: State = { ...base, phase: 'ACT', actor: 0, turnPlayer: 0, board,
    hands: [[{ id: 1000, suit: null, rank: 0 }, { id: 1001, suit: null, rank: 0 }, ...base.hands[0].slice(0, 5)] as Card[], base.hands[1]] };
  const legal = legalActions(viewFor(state, 0));
  return { state, blast: legal.find((a) => a.t === 'MegaBomb' && coordKey(a.target) === coordKey(target))!, bomb: legal.find((a) => a.t === 'PlayFruit')!, bloom: undefined };
};
const bloomFixture = (): { state: State; bloom: Action } => {
  const start = newGame(11);
  const terrain = { ...start.terrain };
  for (const key of Object.keys(terrain)) terrain[key] = 'normal';
  const c = (id: number, suit: Card['suit'], rank: number): Card => ({ id, suit, rank });
  const state: State = { ...start, terrain, phase: 'ACT', actor: 0, turnPlayer: 0, hands: [[c(900, 0, 1), c(901, 0, 2), c(902, 0, 3), c(903, 0, 4), c(910, 1, 5)], start.hands[1]] };
  return { state, bloom: legalActions(viewFor(state, 0)).filter((a) => a.t === 'Bloom').sort((a, b) => (b as { cards: number[] }).cards.length - (a as { cards: number[] }).cards.length)[0]! };
};

/**
 * A Surround finish: my last tile closes the ring around their home (the staging of moments-film.ts
 * and finish-altview.ts). The longest moment in the game: the Surround's beats, the finish wave and
 * then the result card, so it is measured for `FINISH_TAIL_MS` after the board goes quiet.
 */
const finishFixture = (): { state: State; action: Action } => {
  const base = newGame(3107);
  const board = { ...base.board };
  const ring = ['-1,1', '0,0', '1,0', '2,0', '2,-1', '3,-2', '3,-3', '2,-3', '1,-2', '0,1', '0,2', '-1,2', '-2,1', '-2,0'];
  ring.forEach((key, i) => {
    assert(key in board && !board[key] && base.terrain[key] !== 'rock', `motion-cost: ${key} cannot hold a tile`);
    board[key] = { owner: 0, strength: 2 + (i % 7) };
  });
  const state: State = { ...base, board, phase: 'ACT', actor: 0, turnPlayer: 0, hands: [[{ id: 1200, suit: 1, rank: 9 }] as Card[], base.hands[1]], history: [] };
  const action = legalActions(viewFor(state, 0)).find((a) => a.t === 'Sprout' && coordKey(a.coord) === '1,-1');
  assert(action, 'motion-cost: the finish fixture needs its closing tile to be legal');
  return { state, action };
};
const FINISH_TAIL_MS = 2500;

const measure = async (name: string, state: State, action: Action, tailMs = 0) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.addInitScript((save) => {
    (window as any).__name = (fn: unknown) => fn;
    localStorage.setItem('main2:severgrow.save.v7', save);
    localStorage.setItem('main2:severgrow.settings.v1', JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, autoSkip: false, reduceMotion: false, speed: 'normal', vibration: false }));
  }, positionSave({ state }));
  await page.goto(`http://localhost:${port}${route}`);
  await resumeSavedGame(page);
  await page.waitForFunction(() => document.querySelectorAll('#board .hex-cell').length > 0);
  await page.waitForTimeout(1500);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Performance.enable');
  const metricsBefore=await cdp.send('Performance.getMetrics');
  if(process.env.MOTION_PROFILE){await cdp.send('Profiler.enable');await cdp.send('Profiler.start');}
  const r = await page.evaluate(async ([a, tail]) => {
    const g = (window as any).__severgrow;
    g.clearRenderCosts();
    const gaps: number[] = [];
    const longs:number[]=[];
    // where the long tasks fall in the moment: [ms after the move, ms long], the three longest
    const when:[number,number][]=[];
    const observer=new PerformanceObserver(list=>{for(const entry of list.getEntries()){longs.push(entry.duration);when.push([Math.round(entry.startTime-t0),Math.round(entry.duration)]);}});
    observer.observe({type:'longtask',buffered:false});
    let last = performance.now();
    const t0 = last;
    let on = true;
    const tick = (t: number) => { gaps.push(t - last); last = t; if (on) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    if(!g.playFor(a, 0))throw new Error('motion-cost fixture action was not accepted');
    while (g.busy() || performance.now() - t0 < 200) await new Promise((res) => setTimeout(res, 50));
    // a moment that goes on after the board is quiet (the result card's arrival)
    if (tail) await new Promise((res) => setTimeout(res, tail));
    on = false;
    for(const entry of observer.takeRecords()){longs.push(entry.duration);when.push([Math.round(entry.startTime-t0),Math.round(entry.duration)]);}
    observer.disconnect();
    gaps.sort((x, y) => x - y);
    const rc = g.renderCosts ? g.renderCosts() : null;
    return { rc: rc ? JSON.stringify(rc).slice(0, 300) : null, lt:longs.slice(-6).map(Math.round), top:when.sort((x,y)=>y[1]-x[1]).slice(0,3), ms: Math.round(performance.now() - t0), p95: Math.round(gaps[Math.floor(gaps.length * 0.95)]!), max: Math.round(gaps.at(-1)!), frames: gaps.length, longMax: Math.round(Math.max(0,...longs)) };
  }, [action, tailMs] as const);
  const metricsAfter=await cdp.send('Performance.getMetrics');
  if(process.env.MOTION_PROFILE){const profile=await cdp.send('Profiler.stop');writeFileSync(`/tmp/motion-${name.replace(/ /g,'-')}.json`,JSON.stringify(profile));}
  const work=Object.fromEntries(['LayoutDuration','RecalcStyleDuration','ScriptDuration','TaskDuration'].map(key=>[key,Math.round(1000*((metricsAfter.metrics.find(m=>m.name===key)?.value??0)-(metricsBefore.metrics.find(m=>m.name===key)?.value??0)))]));
  Object.assign(r,{work});
  console.log(`${name.padEnd(8)} ${JSON.stringify(r)}`);
  await page.close();
  return r;
};

try {
  const b = blastFixture();
  const results = [];
  // MOTION_ONLY=finish,cut measures only those moments (a narrower, quicker comparison).
  const only = (process.env.MOTION_ONLY ?? '').split(',').filter(Boolean);
  const wanted = (name: string) => !only.length || only.some((o) => name.includes(o));
  for(let run=0;run<Math.max(1,Math.min(5,Number(process.env.MOTION_RUNS)||1));run++){
    if (wanted('blast')) results.push(await measure('blast', b.state, b.blast));
    if (wanted('bomb')) results.push(await measure('bomb', b.state, b.bomb));
    if (wanted('huge cut')) results.push(await measure('huge cut', cutPosition(9, false).state, cutPosition(9, false).action));
    if (wanted('bloom')) results.push(await measure('bloom', bloomFixture().state, bloomFixture().bloom));
    if (wanted('finish')) results.push(await measure('finish', finishFixture().state, finishFixture().action, FINISH_TAIL_MS));
  }
  assert(results.every((r) => r.frames > 0), 'every move was measured');
  if (process.env.MOTION_OUT) writeFileSync(process.env.MOTION_OUT,JSON.stringify({
    label:process.env.LABEL??'candidate',route,only,conditions:'390x844, CPU slowdown 4; frame opportunities measured by rAF, not physical display frames; serial runs',results,
  },null,2));
  console.log('motion-cost: measured (report only)');
} finally {
  await browser.close();
  await server.close();
}
