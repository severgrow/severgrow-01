// READABLE MOVES browser suite (web/src/readable/, owner 2026-12-04: "Do 1,2, and 3 on test").
//   CHANNEL=futa04 npm run web:build && node --import tsx web/e2e/readable-moves.ts [--shots=dir]
// Proves in a real browser, on the same build served at / and at /test/:
//   3. who is who: as a match opens on /test/, one green ring on my home and one red ring on theirs,
//      gone within a few seconds; none on /, none on /test/?plain, none with Reduce motion;
//   1. the warning (the ground gives way, ui/doom-cue.ts; no outline): on /test/, the opponent's cut marks exactly the tiles it then removes, BEFORE
//      they go, and leaves nothing behind; my own cut is never warned; none on /.
// Cue 2, the board flying to the grown tile, needs the finish card's Planet and a signed-in account:
// web/e2e/endgame-planet.ts proves it (its "[flight]" checks, on a stubbed server).
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { preview } from 'vite';
import { allNeighbors, apply, coordKey, legalActions, newGame, parseKey, viewFor } from '../../src/engine/index.js';
import type { Action, Card, Player, State } from '../../src/engine/index.js';
import { cutPosition } from './cut-positions.js';
import { positionSave } from './position.js';

const shotsDir = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, note?: string) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};
const PORT = Number(process.env.E2E_PORT ?? 4793);
const ORIGIN = `http://127.0.0.1:${PORT}`;
// The same build serves live (/) and /test/ in production; locally /test/... is rewritten to the
// build's root, so the page runs at a /test/ address exactly as on futasaku.com/test/.
const server = await preview({
  configFile: 'web/vite.config.ts',
  ...(process.env.FUTA_DIST ? { build: { outDir: process.env.FUTA_DIST } } : {}),
  preview: { host: '127.0.0.1', port: PORT, strictPort: true },
  logLevel: 'error',
  plugins: [{
    name: 'serve-test-route',
    configurePreviewServer(srv) {
      srv.middlewares.use((req, _res, next) => {
        if (req.url && /^\/test(\/|$)/.test(req.url)) req.url = req.url.replace(/^\/test/, '') || '/';
        next();
      });
    },
  }],
});
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });
const settings = (reduceMotion: boolean) => ({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, autoSkip: false, reduceMotion, speed: 'normal', vibration: false });
const errors: string[] = [];

const newPage = async (save: string | null, reduceMotion = false): Promise<Page> => {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: shotsDir ? 2 : 1 });
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(([s, g]) => {
    (window as any).__name = (f: unknown) => f;
    if (s) localStorage.setItem('main2:severgrow.save.v7', s as string);
    localStorage.setItem('main2:severgrow.settings.v1', g as string);
  }, [save, JSON.stringify(settings(reduceMotion))] as const);
  return p;
};
const shot = async (p: Page, name: string) => { if (shotsDir) await p.screenshot({ path: `${shotsDir}/${name}.png` }); };

/** Everything the cues drew, sampled every frame inside the page until `ms` have passed. */
type Seen = { t: number; cls: string; key: string | null; stroke: string; x: number; y: number }[];
const watch = (p: Page, ms: number) => p.evaluate((ms) => new Promise<Seen>((resolve) => {
  const seen: Seen = [];
  const t0 = performance.now();
  const tick = (now: number) => {
    for (const n of document.querySelectorAll<SVGElement>('#board .l-fx :is(.rm-ring,.rm-doom)')) {
      const b = n.getBoundingClientRect();
      seen.push({ t: Math.round(now - t0), cls: n.getAttribute('class') ?? '', key: n.getAttribute('data-key'), stroke: n.classList.contains('rm-home') ? getComputedStyle(document.getElementById(/#([^")]+)/.exec(getComputedStyle(n).fill)?.[1] ?? '')?.firstElementChild ?? n).stopColor : '', x: b.x + b.width / 2, y: b.y + b.height / 2 });
    }
    if (now - t0 < ms) requestAnimationFrame(tick); else resolve(seen);
  };
  requestAnimationFrame(tick);
}), ms);

// ---- 3. WHO IS WHO ----
const opening = async (path: string, reduceMotion = false) => {
  const p = await newPage(null, reduceMotion);
  await p.goto(`${ORIGIN}${path}`);
  await p.waitForFunction(() => !!(window as any).__severgrow, undefined, { timeout: 30000 });
  // the ring is drawn as the match opens (after the opening ceremony), and gone in ~1.4 s
  const seen = await watch(p, 9000);
  const homeCentre = await p.evaluate(() => {
    const out: Record<string, { x: number; y: number }> = {};
    const st = (window as any).__severgrow.state();
    for (const [key, t] of Object.entries(st.board as Record<string, { owner: number; root?: boolean } | null>)) {
      if (!t?.root) continue;
      const b = document.querySelector(`#board .hex-cell[data-key="${key}"]`)?.getBoundingClientRect();
      if (b) out[t.owner] = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }
    return out;
  });
  // the page's own player colours, as the current look defines them, resolved to rgb()
  const colours = await p.evaluate(() => ['--c-you', '--c-bot'].map((v) => {
    const probe = document.createElement('i');
    probe.style.color = `var(${v})`;
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }));
  const left = await p.evaluate(() => document.querySelectorAll('#board :is(.rm-ring,.rm-doom)').length);
  const sheet = await p.evaluate(() => !!document.getElementById('readable-style'));
  return { p, seen, homeCentre, colours, left, sheet };
};

{
  const o = await opening('/test/?seed=2');
  const me = o.seen.filter((s) => s.cls.includes('rm-me'));
  const them = o.seen.filter((s) => s.cls.includes('rm-them'));
  check('/test/: a ring pulses on my home as the match opens', me.length > 0);
  check('/test/: a ring pulses on the opponent\'s home', them.length > 0);
  const near = (a: { x: number; y: number }, b?: { x: number; y: number }) => !!b && Math.hypot(a.x - b.x, a.y - b.y) < 6;
  check('the green one sits on my home, the red one on theirs', !!me[0] && !!them[0] && near(me[0], o.homeCentre[0]) && near(them[0], o.homeCentre[1]),
    JSON.stringify({ me: me[0], them: them[0], homes: o.homeCentre }));
  check('mine in my colour (--c-you), theirs in theirs (--c-bot)', me[0]?.stroke === o.colours[0] && them[0]?.stroke === o.colours[1], `${me[0]?.stroke} / ${them[0]?.stroke} vs ${o.colours}`);
  if (shotsDir) {
    // a still of the pulse, for a person to look at: a fresh opening, frozen a third of the way in
    const s = await newPage(null);
    await s.goto(`${ORIGIN}/test/?seed=2`);
    await s.waitForSelector('#board .rm-home', { timeout: 15000 });
    await s.evaluate(() => document.getAnimations().forEach((a) => { if ((a.effect as KeyframeEffect | null)?.target instanceof SVGElement && (a.effect as KeyframeEffect).target!.classList.contains('rm-home')) { a.pause(); a.currentTime = 230; } }));
    await shot(s, 'who-is-who');
    await s.close();
  }
  const span = me.length ? me.at(-1)!.t - me[0]!.t : 0;
  check('the pulse is short (two beats, under 2.5 s) and leaves nothing behind', span > 300 && span < 2500 && o.left === 0, `${span} ms, ${o.left} left`);
  await o.p.close();
}
for (const [path, why] of [['/?seed=2', 'the live address'], ['/test/?seed=2&plain', '/test/?plain']] as const) {
  const o = await opening(path);
  check(`${why}: no ring and no extra stylesheet`, o.seen.length === 0 && !o.sheet, `${o.seen.length} frames with a ring`);
  await o.p.close();
}
{
  const o = await opening('/test/?seed=2', true);
  check('Reduce motion on /test/: no ring', o.seen.length === 0, `${o.seen.length}`);
  await o.p.close();
}

// ---- 1. THE RED WARNING ----
const cutBy = async (path: string, opponentCuts: boolean, fixture: { state: State; action: Action } = cutPosition(3, opponentCuts), still?: string) => {
  const { state, action } = fixture;
  const cutter = opponentCuts ? 1 : 0;
  const p = await newPage(positionSave({ state }));
  await p.goto(`${ORIGIN}${path}`);
  await p.waitForSelector('#menu-continue', { state: 'attached' });
  await p.evaluate(() => (document.getElementById('menu-continue') as HTMLElement | null)?.click());
  await p.waitForFunction(() => !!(window as any).__severgrow?.state(), undefined, { timeout: 30000 });
  const before = await p.evaluate(() => Object.keys((window as any).__severgrow.state().board).filter((k) => (window as any).__severgrow.state().board[k]));
  // play the cutting move and watch every frame: when each ring is up, and when each tile goes
  await p.evaluate((on) => { (window as any).__wantStill = on; }, !!still);
  const pending = p.evaluate(async ([a, who, still]) => {
    const g = (window as any).__severgrow;
    const rings: Record<string, number> = {};
    const gone: Record<string, number> = {};
    const lastSeen: Record<string, number> = {};
    const tiles = () => new Set([...document.querySelectorAll('#board .hex-cell')].filter((c) => c.querySelector('.tile, .seed-stone, [class*="tile"]')).map((c) => c.getAttribute('data-key')!));
    void tiles;
    const t0 = performance.now();
    const ok = g.playFor(a, who);
    const frame = () => new Promise<number>((r) => requestAnimationFrame(r));
    let now = await frame();
    let shot = false;
    while (now - t0 < 12000) {
      // a ring counts as up once it is really visible (a warning can wait for its cause to land)
      for (const n of document.querySelectorAll('#board .rm-doom')) { if (Number(getComputedStyle(n).opacity) < 0.5) continue; const k = n.getAttribute('data-key')!; rings[k] ??= Math.round(now - t0); lastSeen[k] = Math.round(now - t0); }
      const shown = g.shownBoard?.() as Record<string, unknown> | undefined;
      if (shown) for (const k of Object.keys(rings)) if (!shown[k] && gone[k] === undefined) gone[k] = Math.round(now - t0);
      if (!shot && still && Object.keys(rings).length && now - t0 > Math.min(...Object.values(rings)) + 120) {
        shot = true;
        // freeze only what is running, and restart only that (a deliberately paused one stays paused)
        const running = document.getAnimations().filter((x) => x.playState === 'running');
        running.forEach((x) => x.pause());
        (window as any).__still = true;
        await new Promise<void>((r) => { (window as any).__resume = r; });
        running.forEach((x) => x.play());
      }
      if (!g.busy() && now - t0 > 400) break;
      now = await frame();
    }
    return { ok, rings, gone, lastSeen, left: document.querySelectorAll('#board :is(.rm-ring,.rm-doom)').length, animating: document.getAnimations().filter((x) => (x.effect as KeyframeEffect | null)?.target?.closest?.('.rm-ring,.rm-doom')).length };
  }, [action, cutter, !!still] as const);
  if (still) {
    await p.waitForFunction(() => (window as any).__still === true, undefined, { timeout: 15000 }).catch(() => undefined);
    await shot(p, still);
    await p.evaluate(() => (window as any).__resume?.());
  }
  const result = await pending;
  const after = await p.evaluate(() => (window as any).__severgrow.state().board as Record<string, unknown>);
  const removed = before.filter((k) => !after[k]);
  return { p, removed, ...result };
};

{
  const r = await cutBy('/test/', true, undefined, 'warning-cut');
  const ringed = Object.keys(r.rings).sort();
  check('/test/: the opponent\'s move is played', r.ok);
  check(`the opponent's cut warns exactly the tiles it removes (${r.removed.length})`, JSON.stringify(ringed) === JSON.stringify([...r.removed].sort()), `ringed ${ringed} removed ${r.removed}`);
  check('each warning is up before its tile goes', ringed.length > 0 && ringed.every((k) => r.gone[k] === undefined || r.rings[k]! < r.gone[k]!), JSON.stringify({ rings: r.rings, gone: r.gone }));
  const up = Math.min(...Object.values(r.rings)), down = Math.max(...Object.values(r.lastSeen));
  // (Not while taking stills: the game's own step timers keep running while a picture is taken.)
  if (!shotsDir) check('the warning is on long enough to read (0.4 s or more) and not a long stare (under 1.6 s)', down - up >= 400 && down - up < 1600, `${up}-${down} ms; the board drops the tiles at ${Math.min(...Object.values(r.gone))} ms`);
  check('nothing is left once the move has played', r.left === 0 && r.animating === 0, `${r.left} rings, ${r.animating} animations`);
  await r.p.close();
}
{
  // The opponent's Bomb on one of my tiles (a tile off my network: a hit, and no cut behind it)
  const base = newGame(3107);
  const st: State = { ...base, phase: 'ACT', actor: 1, turnPlayer: 1, history: [] };
  // a tile of mine right beside their home: a Bomb must touch the bomber's own network
  const theirHome = Object.keys(base.board).find((k) => base.board[k]?.owner === 1 && base.board[k]?.root)!;
  const target = allNeighbors(parseKey(theirHome)).find((c) => coordKey(c) in base.board && !base.board[coordKey(c)])!;
  st.board = { ...base.board, [coordKey(target)]: { owner: 0 as Player, strength: 3 } };
  st.hands = [base.hands[0], [{ id: 1000, suit: null, rank: 0 }, ...base.hands[1].slice(0, 6)] as Card[]];
  const bomb = legalActions(viewFor(st, 1)).find((a) => a.t === 'PlayFruit' && coordKey(a.target) === coordKey(target));
  check('the Bomb fixture is legal', !!bomb);
  if (bomb) {
    const r = await cutBy('/test/', true, { state: st, action: bomb }, 'warning-bomb');
    check('the opponent\'s Bomb rings its target before the tile goes', Object.keys(r.rings).includes(coordKey(target)) && (r.gone[coordKey(target)] ?? Infinity) > r.rings[coordKey(target)]!, JSON.stringify({ rings: r.rings, gone: r.gone, removed: r.removed }));
    check('nothing is left after the Bomb', r.left === 0 && r.animating === 0, `${r.left} rings`);
    await r.p.close();
  }
}
{
  // The opponent's Blast on a cluster of my tiles: every tile it destroys is ringed, and none is left
  const base = newGame(3107);
  // beside their home: a Blast must touch the bomber's own network
  const theirHome = Object.keys(base.board).find((k) => base.board[k]?.owner === 1 && base.board[k]?.root)!;
  const target = allNeighbors(parseKey(theirHome)).find((c) => coordKey(c) in base.board && !base.board[coordKey(c)])!;
  const board = { ...base.board, [coordKey(target)]: { owner: 0 as Player, strength: 9 } };
  for (const c of allNeighbors(target)) if (board[coordKey(c)] === null) board[coordKey(c)] = { owner: 0 as Player, strength: 4 };
  const st: State = { ...base, phase: 'ACT', actor: 1, turnPlayer: 1, board, history: [],
    hands: [base.hands[0], [{ id: 1000, suit: null, rank: 0 }, { id: 1001, suit: null, rank: 0 }, ...base.hands[1].slice(0, 5)] as Card[]] };
  const blast = legalActions(viewFor(st, 1)).find((a) => a.t === 'MegaBomb' && coordKey(a.target) === coordKey(target));
  check('the Blast fixture is legal', !!blast);
  if (blast) {
    const r = await cutBy('/test/', true, { state: st, action: blast });
    const ringed = Object.keys(r.rings).sort();
    // what the rules remove (the board read afterwards can already hold the opponent's next tiles)
    const next = apply(st, blast).board;
    const removed = Object.keys(st.board).filter((k) => st.board[k]?.owner === 0 && !next[k]).sort();
    check('the opponent\'s Blast rings every tile it destroys, before each goes', ringed.length > 1 && JSON.stringify(ringed) === JSON.stringify(removed)
      && ringed.every((k) => r.gone[k] === undefined || r.rings[k]! < r.gone[k]!), JSON.stringify({ rings: r.rings, removed }));
    check('nothing is left after the Blast', r.left === 0 && r.animating === 0, `${r.left} rings`);
    await r.p.close();
  }
}
{
  const r = await cutBy('/test/', false);
  check('/test/: my own cut is never warned', r.ok && Object.keys(r.rings).length === 0, JSON.stringify(r.rings));
  await r.p.close();
}
{
  const r = await cutBy('/', true);
  check('the live address: the opponent\'s cut carries no ring', r.ok && Object.keys(r.rings).length === 0, JSON.stringify(r.rings));
  await r.p.close();
}

check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
await new Promise<void>((r) => server.httpServer.close(() => r()));
console.log(failed ? `${failed} readable-moves checks FAILED` : 'readable-moves checks passed');
process.exit(failed ? 1 : 0);
