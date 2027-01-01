// The camera. It holds the browser's own clock and frames in its hand: nothing moves until the next frame is asked for,
// so every picture is exactly 1/60 s after the one before it, however slow this machine is.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from './old-build.js';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const SHELL = '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell';

/** Page side: timers, dates and performance.now() all read one hand-turned clock. */
const CLOCK = `(() => {
  if (window.__tick) return; window.__name = (f) => f;
  const T0 = __EPOCH__; let now = 0, id = 1e6; const due = new Map();
  const D = Date; class FD extends D { constructor(...a) { a.length ? super(...a) : super(T0 + now); } static now() { return Math.floor(T0 + now); } }
  window.Date = FD; performance.now = () => now;
  window.setTimeout = (f, ms = 0, ...a) => { due.set(++id, { t: now + Math.max(0, +ms || 0), f, a }); return id; };
  window.setInterval = (f, ms = 0, ...a) => { const e = Math.max(1, +ms || 0); due.set(++id, { t: now + e, f, a, e }); return id; };
  window.clearTimeout = window.clearInterval = (n) => { due.delete(n); };
  window.requestIdleCallback = (f) => setTimeout(() => f({ didTimeout: false, timeRemaining: () => 12 }), 1); window.cancelIdleCallback = clearTimeout;
  const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf(() => f(now));
  let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  window.__tick = async (ms) => {
    const end = now + ms;
    for (let guard = 0; guard < 4000; guard++) {
      let k = 0, best = null; for (const [n, x] of due) if (x.t <= end && (!best || x.t < best.t)) { best = x; k = n; }
      if (!best) break;
      now = Math.max(now, best.t); if (best.e) best.t = now + best.e; else due.delete(k);
      try { typeof best.f === 'function' ? best.f(...best.a) : 0; } catch (e) { console.error(e); }
      await null;
    }
    now = end;
  };
})()`;

/** `k` = how many picture dots per page dot: a real sharper screen, not an enlargement. */
export const camera = async (k = 1) => {
  const browser = await chromium.launch({ executablePath: SHELL, args: [`--force-device-scale-factor=${k}`, '--no-sandbox', '--enable-begin-frame-control', '--run-all-compositor-stages-before-draw', '--disable-threaded-animation', '--disable-threaded-scrolling',
    '--disable-checker-imaging', '--disable-new-content-rendering-timeout', '--disable-image-animation-resync', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio',
    '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--no-proxy-server'] });
  return browser;
};
export type SceneOpen = { dir?: string; origin?: string; route?: string; query?: string; w: number; h: number; k: number; touch?: boolean; finger?: boolean; save?: { key: string; value: unknown } | null; store?: Record<string, string>; epoch?: string;
  init?: string; world?: string | null; fail?: RegExp; /** the strip a phone keeps free for its camera and clock */ notch?: number };
const PREFIXES = ['', 'test:', 'test2:', 'main2:', 'futa03:', 'futa04:', 'futa05:', 'futa05-test:'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const openScene = async (browser: any, o: SceneOpen) => {
  const site = o.dir ? await serve(o.dir) : { port: Number(new URL(o.origin!).port), close: () => undefined }, root = await browser.newBrowserCDPSession();
  const { browserContextId } = await root.send('Target.createBrowserContext');
  const { targetId } = await root.send('Target.createTarget', { url: 'about:blank', width: o.w, height: o.h, browserContextId, enableBeginFrameControl: true });
  const { sessionId } = await root.send('Target.attachToTarget', { targetId, flatten: false });
  let id = 0; const wait = new Map<number, (m: any) => void>(), hear: ((m: any) => void)[] = [];
  root.on('Target.receivedMessageFromTarget', (e: any) => { if (e.sessionId !== sessionId) return; const m = JSON.parse(e.message); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); } else hear.forEach((h) => h(m)); });
  const send = (method: string, params: any = {}) => new Promise<any>((ok, no) => { const n = ++id; wait.set(n, (m) => m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)); root.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: n, method, params }) }).catch(no); });
  const errors: string[] = [], refused: string[] = [];
  hear.push((m) => {
    if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 200));
    if (m.method !== 'Fetch.requestPaused') return;
    const url = new URL(m.params.request.url), requestId = m.params.requestId;
    if (o.fail?.test(url.pathname)) return void send('Fetch.fulfillRequest', { requestId, responseCode: 404, body: '' });
    if (o.world && /\/v1\/world$/.test(url.pathname)) return void send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'application/json' }, { name: 'access-control-allow-origin', value: '*' }, { name: 'access-control-allow-headers', value: '*' }], body: Buffer.from(o.world).toString('base64') });
    if (/^(data|blob):$/.test(url.protocol) || (o.origin ? /^(127\.0\.0\.1|localhost)$/.test(url.hostname) : url.hostname === '127.0.0.1' && Number(url.port) === site.port)) return void send('Fetch.continueRequest', { requestId });
    refused.push(url.host); void send('Fetch.failRequest', { requestId, errorReason: 'ConnectionRefused' });
  });
  await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: o.w, height: o.h, deviceScaleFactor: 0, mobile: o.touch ?? true });
  if (o.notch) await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: o.notch, topMax: o.notch } });
  if (o.finger || (o.touch ?? true)) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const add = (source: string) => send('Page.addScriptToEvaluateOnNewDocument', { source });
  await add(CLOCK.replace('__EPOCH__', String(Date.parse(o.epoch ?? '2026-12-31T12:00:00Z'))));
  if (o.init) await add(o.init);
  await add(`(() => { try { if (sessionStorage.getItem('promo')) return; sessionStorage.setItem('promo', '1'); const save = ${JSON.stringify(o.save ? [o.save.key, JSON.stringify(o.save.value)] : null)}, store = ${JSON.stringify(o.store ?? {})};
    for (const p of ${JSON.stringify(PREFIXES)}) { if (save) localStorage.setItem(p + save[0], save[1]); localStorage.setItem(p + 'severgrow.unlocks.v1', 'all'); for (const k in store) localStorage.setItem(p + k, store[k]); } } catch {} })()`);
  await send('Page.navigate', { url: `${o.origin ?? `http://127.0.0.1:${site.port}`}${o.route ?? '/'}${o.query ?? ''}` });

  // ahead of the machine's own clock, or the browser quietly falls back to real time
  let stage = ''; const late = <T>(p: Promise<T>, what: string, ms = 20000) => { stage = what; let t: any; return Promise.race([p, new Promise<never>((_, no) => { t = setTimeout(() => no(new Error('stuck: ' + what)), ms); })]).finally(() => clearTimeout(t)); };
  let ticks = Number(process.hrtime.bigint() / 1000000n) + 3600000;
  const frame = async (shot: boolean, ms = 1000 / 60) => {
    ticks += ms;
    await late(send('Runtime.evaluate', { expression: `window.__tick && __tick(${ms})`, awaitPromise: true }).catch(() => undefined), `tick ${ticks}`);
    return late(send('HeadlessExperimental.beginFrame', { frameTimeTicks: ticks, interval: 1000 / 60, ...(shot ? { screenshot: { format: 'png', optimizeForSpeed: true } } : {}) }), `frame ${ticks}`);
  };
  let last: Buffer | null = null;
  const s = {
    errors, refused,
    eval: async <T = any>(expression: string): Promise<T> => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: false }); if (r.exceptionDetails) throw new Error(String(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 300)); return r.result.value; },
    /** Let time pass without filming. `real` gives files and the bot's own thread a moment to answer. */
    run: async (frames: number, real = 0) => { for (let i = 0; i < frames; i++) { await frame(false); if (real) await sleep(real); } },
    /** Let time pass in long steps, for settling only. */
    wait: async (ms: number, real = 0) => { for (let t = 0; t < ms; t += 100) { await frame(false, 100); if (real) await sleep(real); } },
    until: async (expression: string, max = 900) => { for (let i = 0; i < max; i++) { if (await s.eval(`!!(${expression})`)) return i; await frame(false); await sleep(4); } throw new Error('never: ' + expression); },
    shot: async (path: string) => { const r = await frame(true); if (r.screenshotData) last = Buffer.from(r.screenshotData, 'base64'); if (last) writeFileSync(path, last); return !!r.screenshotData; },
    touch: (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => { void send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }).catch(() => undefined); },
    mouse: (type: string, x: number, y: number, extra = {}) => { void send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', ...(type === 'mousePressed' ? { buttons: 1 } : {}), clickCount: 1, ...extra }).catch(() => undefined); },
    at: (selector: string) => s.eval<{ x: number; y: number }>(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) throw new Error('no ' + ${JSON.stringify(selector)}); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`),
    tap: async (x: number, y: number) => { if (o.touch ?? true) { s.touch('touchStart', x, y); await frame(false); s.touch('touchEnd'); } else { s.mouse('mouseMoved', x, y); s.mouse('mousePressed', x, y); await frame(false); s.mouse('mouseReleased', x, y); } },
    close: async () => { await root.send('Target.disposeBrowserContext', { browserContextId }).catch(() => undefined); site.close(); },
  };
  return s;
};
export type Scene = Awaited<ReturnType<typeof openScene>>;
/** Where the board is, from every hex's own name "q,r": a straight-line fit that ignores hexes caught mid-pop. */
export const MEASURE = `(() => { const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  const cells = [...document.querySelectorAll('#board .hex-cell[data-key]')];
  if (cells.length < 7) { const list = [...document.querySelectorAll('#board polygon.hex')].map(box); if (list.length < 7) return null;
    const x = list.reduce((s, c) => s + c.x, 0) / list.length, y = list.reduce((s, c) => s + c.y, 0) / list.length;
    let near = 0; for (const a of list) near += Math.min(...list.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y))); return { x, y, hex: near / list.length / Math.sqrt(3), n: list.length }; }
  let pts = cells.map((c) => { const [q, r] = c.dataset.key.split(',').map(Number); return { q, r, ...box(c.querySelector('.hex') || c) }; }), fit = null;
  for (let pass = 0; pass < 6; pass++) {
    let A = [[0,0,0],[0,0,0],[0,0,0]], X = [0,0,0], Y = [0,0,0];
    for (const p of pts) { const v = [1, p.q, p.r]; for (let i = 0; i < 3; i++) { X[i] += v[i] * p.x; Y[i] += v[i] * p.y; for (let j = 0; j < 3; j++) A[i][j] += v[i] * v[j]; } }
    const det = (m) => m[0][0]*(m[1][1]*m[2][2]-m[1][2]*m[2][1]) - m[0][1]*(m[1][0]*m[2][2]-m[1][2]*m[2][0]) + m[0][2]*(m[1][0]*m[2][1]-m[1][1]*m[2][0]), D = det(A);
    const sol = (V) => [0,1,2].map((c) => det(A.map((row, i) => row.map((v, j) => j === c ? V[i] : v))) / D), x = sol(X), y = sol(Y);
    const err = pts.map((p) => Math.hypot(p.x - x[0] - x[1]*p.q - x[2]*p.r, p.y - y[0] - y[1]*p.q - y[2]*p.r)), worst = Math.max(...err);
    fit = { x: x[0], y: y[0], hex: (Math.hypot(x[1], y[1]) + Math.hypot(x[2], y[2])) / 2 / Math.sqrt(3), turn: Math.atan2(y[1], x[1]) * 180 / Math.PI, turnR: Math.atan2(y[2], x[2]) * 180 / Math.PI, n: pts.length, err: worst };
    if (worst < .25 || pts.length < 16) break; const cut = Math.max(.2, [...err].sort((a, b) => a - b)[Math.floor(pts.length * .8)]); pts = pts.filter((_, i) => err[i] <= cut);
  } return fit; })()`;
export { existsSync, mkdirSync, readFileSync, sleep };
