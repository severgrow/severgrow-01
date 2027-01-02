// THE LIGHT GOES ROUND THE THING EXACTLY (owner, 2027-01-01: "highlight not being perfectly around the card in lessons or idle
// tips when on small mobile"). On every painted frame the glow shows, its outline is compared with the box of the very card,
// pile or key it is for: its place, its turn, its size in mid breath. Phones, a tablet, computers, a zoomed browser, a page
// that is turned half way; the first three games and a hint in a real level. Both engines (light-fit-ios.ts).
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
import { launchIphoneEngine } from './helpers/iphone-engine.js';
import { productFixture } from './helpers/product-fixture.js';

const WEBKIT = process.env.PW_ENGINE === 'webkit';
const f = await productFixture({ offlineApiPort: Number(process.env.OFFLINE_API_PORT ?? 65529) });
const start = (): Promise<Browser> => (WEBKIT ? launchIphoneEngine() : chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })) as Promise<Browser>;
/** px: a light that stands still, and one whose thing is moving under it. */
const REST = 0.6, MOVING = 1.2;
type Fit = { on: string; off: number; ms: number; frames: number; still: number; note: string };
type Screen = { w: number; h: number; level: number; touch?: boolean; dsf?: number; turn?: boolean };

/** Reads every painted frame: straight after the page has drawn, so the glow and its card are seen as the eye sees them. */
const WATCH = () => {
  const fits: Record<string, Fit> = {}, w = window as any;
  w.__fits = fits;
  let since = 0, who = '', last = '', before = 0;
  // WHERE THINGS STOOD AT THE FRAME. A starved machine answers 80 to 200 ms after the frame it is asked about, and by then a
  // breathing card or a pile sliding aside has gone on (1 Jan). The light is right when it is round the thing as it stood at
  // that very frame, or as it stands now (the page may have moved it later in the same frame).
  const then = new Map<Element, DOMRect>();
  // ONE MOMENT FOR BOTH (1 Jan, WebKit). A pile and its light breathe by two animations on one clock, and the engine draws them so.
  // ASKED, it answers for each as of its last style pass, up to 140 ms apart (measured: both clocks at 647 ms, the light said 760, the
  // pile 620: 0.7 px "off" that nobody can see). So while the two clocks are the same, the pile's box is taken at the light's moment.
  const atTheLight = (el: HTMLElement, light: HTMLElement, size: number): DOMRect => {
    const box = el.getBoundingClientRect(), breathOf = (e: Element) => e.getAnimations().find((a) => a.id === 'lesson-beat-breath'), lit = breathOf(light), owner = el.closest<HTMLElement>('#deck, #discard'), own = owner && breathOf(owner);
    const alone = own && (own.effect as KeyframeEffect).composite === 'replace';
    if (!lit || !owner || !alone || Math.abs(Number(lit.currentTime) - Number(own.currentTime)) > 1) return box;
    const drawn = parseFloat(getComputedStyle(owner).scale) || 1, k = size / drawn, o = owner.getBoundingClientRect(), [px, py] = getComputedStyle(owner).transformOrigin.split(' ').map(parseFloat) as [number, number];
    const x = o.left + (px / owner.offsetWidth) * o.width, y = o.top + (py / owner.offsetHeight) * o.height;
    return new DOMRect(x + (box.left - x) * k, y + (box.top - y) * k, box.width * k, box.height * k);
  };
  // THE LIGHT OF THAT FRAME TOO (2 Jan, WebKit). Card and light read at one frame agree within 0.2% of the card's size; the card of the
  // frame against the light asked a moment later does not (measured: 0.4% here, 0.9% on GitHub, 1.7 px on the biggest screen's card).
  type Drawn = { who: string; d: string; size: number; ox: number; oy: number };
  const drawn = (): Drawn | null => {
    const light = document.getElementById('tutorial-focus'), cs = light && getComputedStyle(light);
    if (!light || !cs || cs.display === 'none') return null;
    const [ox, oy] = cs.transformOrigin.split(' ').map(parseFloat) as [number, number], paths = light.querySelectorAll('path.focus-glow');
    return { who: light.dataset.who ?? '', d: paths.length === 1 ? paths[0]!.getAttribute('d') ?? '' : '', size: (parseFloat(cs.scale) || 1) * (cs.transform === 'none' ? 1 : new DOMMatrix(cs.transform).a), ox, oy };
  };
  let lightThen: Drawn | null = null;
  /** The four corners of a light round `el`. */
  const corners = (l: Drawn, el: HTMLElement) => {
    const q = [...l.d.matchAll(/[QM](-?[\d.]+),(-?[\d.]+)(?=\s)/g)].slice(0, 4).map((m) => ({ x: l.ox + (Number(m[1]) - l.ox) * l.size, y: l.oy + (Number(m[2]) - l.oy) * l.size }));
    if (q.length !== 4) return null;
    // (the cut edge hangs under a card and is not in its box: the lower corners are taken back up the card)
    const [a, b, c, d] = q as [any, any, any, any], wide = Math.hypot(b.x - a.x, b.y - a.y), tall = Math.hypot(d.x - a.x, d.y - a.y), up = (wide / el.offsetWidth) * el.offsetHeight / tall;
    return [a, b, { x: b.x + (c.x - b.x) * up, y: b.y + (c.y - b.y) * up }, { x: a.x + (d.x - a.x) * up, y: a.y + (d.y - a.y) * up }] as { x: number; y: number }[];
  };
  const away = (at: { x: number; y: number }[], b: DOMRect) => {
    const xs = at.map((p) => p.x), ys = at.map((p) => p.y);
    return Math.max(Math.abs(Math.min(...xs) - b.left), Math.abs(Math.max(...xs) - b.right), Math.abs(Math.min(...ys) - b.top), Math.abs(Math.max(...ys) - b.bottom));
  };
  const note = () => { lightThen = drawn(); then.clear(); for (const e of document.querySelectorAll('#hand .card, .pile .pile-card, #deck, #discard')) then.set(e, e.getBoundingClientRect()); };
  const read = () => {
    const light = document.getElementById('tutorial-focus'), cs = light && getComputedStyle(light);
    if (!light || !cs || cs.display === 'none' || Number(cs.opacity) < 0.05) { who = ''; return; }
    const lit = drawn()!, size = lit.size;
    const names = (light.dataset.who ?? '').split(' ').filter(Boolean), paths = [...light.querySelectorAll('path.focus-glow')];
    if (names.length !== 1 || paths.length !== 1) return;
    const name = names[0]!;
    if (name !== who) { who = name; since = performance.now(); before = Infinity; }
    const el = /^\d+$/.test(name) ? document.querySelector<HTMLElement>(`#hand .card[data-card="${name}"]`) : document.querySelector<HTMLElement>(`#${name} .pile-card`) ?? document.getElementById(name);
    if (!el) return;
    const at = corners(lit, el);
    if (!at) return;
    const box = atTheLight(el, light, size), boxThen = then.get(el), atThen = lightThen?.who === lit.who && boxThen ? corners(lightThen, el) : null;
    const now = Math.min(away(at, box), away(at, boxThen ?? box), atThen ? away(atThen, boxThen!) : Infinity);
    // (a reading can fall between the hand being laid out anew and the frame that paints it: what the eye sees stays for two)
    const off = Math.min(now, before);
    before = now;
    const on = `${document.documentElement.dataset.first ?? 'lesson'}:${document.documentElement.dataset.step}:${/^\d+$/.test(name) ? 'card' : name}`;
    const seen = fits[on] ??= { on, off: 0, ms: 0, frames: 0, still: 0, note: '' }, place = `${box.left.toFixed(1)} ${box.top.toFixed(1)}`;
    seen.frames++;
    if (place === last) seen.still = Math.max(seen.still, off);
    last = place;
    if (off > seen.off) { seen.off = off; seen.ms = Math.round(performance.now() - since); seen.note = `glow ${at.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} box ${box.left.toFixed(1)},${box.top.toFixed(1)} ${box.width.toFixed(1)}x${box.height.toFixed(1)}`; }
  };
  // (while the page itself is being resized the board and the hand are laid out step by step: the light is judged once that is over)
  // (a slow machine can be read after the window has changed and before the page is told: the size itself is watched, and the
  // first reading after it counts only with a second, like any other)
  let resized = -Infinity, size = `${innerWidth}x${innerHeight}`;
  const turned = () => { resized = performance.now(); size = `${innerWidth}x${innerHeight}`; };
  addEventListener('resize', turned);
  const channel = new MessageChannel();
  channel.port1.onmessage = () => { if (size !== `${innerWidth}x${innerHeight}`) turned(); if (performance.now() - resized > 250) read(); else before = 0; };
  const frame = () => { note(); channel.port2.postMessage(0); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
};

const lights = new Set<string>();
const KEYS = ['futa05:', 'futa05-test:'];
const play = async (browser: Browser, s: Screen): Promise<void> => {
  const name = `${s.w}x${s.h}${s.dsf ? `@${s.dsf}` : ''} level ${s.level}`;
  const context = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.dsf ?? 2, hasTouch: !!s.touch, ...(WEBKIT ? {} : { isMobile: !!s.touch }) });
  const page: Page = await context.newPage(), errors: string[] = [];
  page.on('pageerror', (e) => { if (!/access control checks/.test(String(e))) errors.push(String(e)); });
  await page.addInitScript(({ keys, level }) => {
    (window as any).__name = (x: unknown) => x;
    for (const k of keys) {
      localStorage.setItem(`${k}severgrow.install-prompt.v1`, '{"never":true}');
      if (level > 1) localStorage.setItem(`${k}severgrow.campaign.progress.v3`, JSON.stringify({ version: 1, unlocked: level, completed: Array.from({ length: level - 1 }, (_, i) => `c1-${String(i + 1).padStart(2, '0')}`), best: {} }));
    }
  }, { keys: KEYS, level: s.level });
  await page.goto(`${f.origin}/test/`);
  await page.waitForFunction('window.__severgrow?.ready?.()');
  await page.evaluate(WATCH);
  await page.click('#menu-play');
  if (s.level > 1) await page.click('#menu-campaign');
  for (let i = 0; i < 4; i++) {
    await page.waitForFunction(() => { const h = (window as any).__severgrow, t = h.state?.(); return t?.actor === 0 && !h.busy() && h.legal().length > 0; }, undefined, { timeout: 30_000 });
    // a real level shows a move only after a while
    await page.waitForTimeout(s.level > 3 ? 5200 : 2600);
    if (s.turn && i === 1) {
      await page.setViewportSize({ width: s.w - 40, height: s.h - 60 });
      await page.waitForTimeout(900);
      await page.setViewportSize({ width: s.w, height: s.h });
      await page.waitForTimeout(900);
    }
    if (i < 3) {
      await page.evaluate(() => { const h = (window as any).__severgrow; h.playFor(h.lessonMove?.() ?? h.legal()[0], 0); });
      await page.waitForTimeout(300);
    }
  }
  const fits = Object.values(await page.evaluate(() => (window as any).__fits as Record<string, Fit>));
  await context.close();
  const say = fits.map((x) => `${x.on} ${x.off.toFixed(2)}/${x.still.toFixed(2)}`).join(', ');
  const bad = fits.filter((x) => x.off > MOVING || x.still > REST);
  if (process.env.LOOK) { console.log(`  ${name}: ${say}`); for (const x of bad) console.log(`    ${x.on} ${x.off.toFixed(2)} still ${x.still.toFixed(2)} at ${x.ms} ms, ${x.note}`); return; }
  assert.deepEqual(bad.map((x) => `${x.on}: ${x.off.toFixed(2)} px off at ${x.ms} ms (${x.note})`), [], name);
  assert.ok(fits.length, `${name}: the light was seen`);
  for (const x of fits) lights.add(x.on.split(':').at(-1)!);
  assert.deepEqual(errors, [], name);
  console.log(`  ok  ${name}: never more than ${Math.max(...fits.map((x) => x.off)).toFixed(2)} px off (${fits.length} lights)`);
};

const ALL: Screen[] = [
  { w: 320, h: 568, level: 1, touch: true }, { w: 375, h: 667, level: 4, touch: true }, { w: 360, h: 640, level: 2, touch: true }, { w: 390, h: 844, level: 1, touch: true },
  { w: 430, h: 932, level: 4, touch: true }, { w: 320, h: 568, level: 6, touch: true }, { w: 768, h: 1024, level: 1, touch: true }, { w: 1440, h: 900, level: 1, turn: true },
  { w: 2560, h: 1440, level: 2, dsf: 1 }, { w: 960, h: 600, level: 1, dsf: 1.5 }, { w: 1800, h: 1125, level: 2, dsf: 0.8 }, { w: 1309, h: 818, level: 4, dsf: 1.1 },
];
const want = process.env.ONLY?.split(',').map(Number);
const queue = ALL.filter((_, i) => !want || want.includes(i)), failed: unknown[] = [];
try {
  // (a browser of its own for each lane: one engine gives a page behind another hardly any frames)
  await Promise.all([0, 1].map(async () => {
    const browser = await start();
    for (let s = queue.shift(); s; s = queue.shift()) await play(browser, s).catch((e: unknown) => { failed.push(e); console.log(`  NOT ok: ${String((e as Error).message).slice(0, 700)}`); });
    await browser.close();
  }));
  if (failed.length) throw failed[0];
  // (one slow page may miss a light that is gone in a moment; all of them together may not)
  if (!want) assert.deepEqual([...lights].filter((x) => x === 'card' || x === 'deck').sort(), ['card', 'deck'], 'the light was seen on a card and on a pile');
  console.log(`light-fit (${WEBKIT ? 'WebKit' : 'Chromium'}): PASS`);
} finally {
  await f.close();
}
process.exit(0);
