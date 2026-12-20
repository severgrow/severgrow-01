// ONE definition of the mark per surface role (owner brand pack, 2026-11-07):
//   PAINT  → home-screen menu only (true vector SVG)
//   PLAIN  → small logos everywhere else (true vector SVG)
//   HEX    → app icon + card back (SVG → PNG/WebP offline)
//   FAVICON tree-hex → favicon + tiny marks (tree-only PNG; HEX has kanji)
//
// `web/e2e/branding-surfaces.ts` measures the built page. This file locks the source invariants
// that make that possible, so a future surface cannot quietly grow a second, drifting logo.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WORDMARK_URL, PAINT_URL, createHudBrandMark, homePaintMark, mountBranding } from '../src/player/branding.js';
import { mountRootFlags } from '../src/ui/root-flags.js';
import { descendantsOf, listenerBag, makeEl, type FakeEl } from './helpers/fake-dom.js';
import { mainSource } from './helpers/main-source.js';
import { styleSource } from './helpers/style-source.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
const branding = read('src/player/branding.ts');
const brandingCss = read('src/player/branding.css');
const main = mainSource();

const sources = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (name === 'assets' || name === 'fonts') return [];
  if (statSync(path).isDirectory()) return sources(path);
  return path.endsWith('.ts') ? [path] : [];
});

const allSource = sources(join(root, 'src')).map((path) => ({ path: path.slice(root.length), text: readFileSync(path, 'utf8') }));

/** The menu glyph as the browser measures it: its box on screen, its own height, stroke and scale. */
type Glyph = { box: { top: number; left: number; height: number }; own: number; stroke: number; scale: number };
/**
 * The few parts of the page mountBranding touches, mounted: the page's root with its style
 * properties, the match (hidden on a menu), the menu key's glyph, and the browser's frame queue
 * and observers, which the test runs by hand.
 */
const brandPage = (o: { quad?: boolean; inGame?: boolean; bigSize?: string } = {}) => {
  const props = new Map<string, string>();
  const html = makeEl('html');
  (html as unknown as { style: unknown }).style = {
    setProperty: (k: string, v: string) => { props.set(k, v); },
    removeProperty: (k: string) => { props.delete(k); },
    getPropertyValue: (k: string) => props.get(k) ?? '',
  };
  if (o.quad) html.dataset.quad = '1';
  if (o.bigSize) props.set('--big-size', o.bigSize);
  const head = makeEl('head'), body = makeEl('body');
  const part = (tag: string, id: string, cls = '') => { const el = makeEl(tag); el.id = id; el.className = cls; return el; };
  const game = part('div', 'game'); game.hidden = !o.inGame;
  const hud = part('div', '', 'hud');
  game.append(hud);
  const summary = part('div', '', 'go-summary');
  body.append(game, part('div', 'logo'), summary);
  const glyph: Glyph = { box: { top: 20, left: 30, height: 12 }, own: 10, stroke: 2, scale: 1.5 };
  const path = {
    getScreenCTM: () => ({ c: 0, d: glyph.scale }),
    getBBox: () => ({ height: glyph.own }),
    getBoundingClientRect: () => glyph.box,
  };
  const menuIcon = { querySelector: (sel: string) => (sel === 'path' ? path : null) };
  const frames: (() => void)[] = [];
  const observers: { kind: 'resize' | 'mutation'; target: unknown; options?: unknown; run: () => void }[] = [];
  const win = listenerBag();
  const all = () => [body, ...descendantsOf(body)];
  vi.stubGlobal('document', {
    documentElement: html, head, body, title: '',
    createElement: makeEl,
    createElementNS: (_ns: string, tag: string) => makeEl(tag),
    getElementById: (id: string) => all().find((el) => el.id === id) ?? null,
    querySelector: (sel: string) => (sel === '#hud-menu .i' ? menuIcon : sel === '#gameover .go-summary' ? summary : null),
  });
  vi.stubGlobal('window', win);
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => { frames.push(f); return frames.length; });
  vi.stubGlobal('getComputedStyle', () => ({ strokeWidth: `${glyph.stroke}px` }));
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly run: () => void) {}
    observe(target: unknown) { observers.push({ kind: 'resize', target, run: this.run }); }
  });
  vi.stubGlobal('MutationObserver', class {
    constructor(private readonly run: () => void) {}
    observe(target: unknown, options: unknown) { observers.push({ kind: 'mutation', target, options, run: this.run }); }
  });
  mountBranding();
  /** One frame: what was asked for before it, and nothing asked for during it. */
  const frame = () => { for (const f of frames.splice(0)) f(); };
  /** Frames until the page asks for no more. */
  const settle = () => { for (let i = 0; i < 5 && frames.length; i++) frame(); };
  const px = (name: string) => (props.has(name) ? parseFloat(props.get(name)!) : null);
  const mark = () => ({ height: px('--futasaku-logo-height'), top: px('--futasaku-logo-top'), inkLeft: px('--futasaku-menu-ink-left') });
  /** The observer that watches the page's root for the desktop layout coming or going. */
  const layoutWatch = () => observers.filter((ob) => ob.kind === 'mutation' && ob.target === html);
  // Each call is a fresh page and replaces the one before: use a page before making the next.
  return { html, body, game, hud, summary, glyph, menuIcon, props, win, observers, frame, settle, mark, layoutWatch };
};
afterEach(() => { vi.unstubAllGlobals(); });

describe('owner brand pack roles', () => {
  it('ships the owner pure-vector SVGs plus tree-only favicon and HEX PNG derivative', () => {
    for (const name of [
      'src/assets/brand/favicon-tree-hex.png',
      'src/assets/brand/plain-wordmark.svg',
      'src/assets/brand/paint-wordmark.svg',
      'src/assets/brand/hex-emblem.svg',
      'src/assets/brand/hex-emblem.png',
      'src/assets/brand/plain-wordmark.png',
    ]) expect(existsSync(join(root, name)), name).toBe(true);
  });

  it('tab icon: edge to edge, cream wins a dark browser and off-black is the light fallback (owner, 2026-11-20)', () => {
    const html = read('index.html');
    for (const size of [16, 32, 48]) {
      // The bright (cream) mark must win when the browser reports a dark colour scheme.
      expect(html).toMatch(new RegExp(`href="\\./futasaku-tab-${size}\\.png" media="\\(prefers-color-scheme: dark\\)"`));
      // The off-black mark is the unconditional light-chrome fallback.
      expect(html).toMatch(new RegExp(`href="\\./futasaku-tab-dark-${size}\\.png" />`));
      for (const name of [`futasaku-tab-${size}.png`, `futasaku-tab-dark-${size}.png`]) {
        expect(existsSync(join(root, 'public', name)), name).toBe(true);
        // PNG width/height live at bytes 16..23 of the IHDR chunk
        const png = readFileSync(join(root, 'public', name));
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
      }
    }
    // The bright set is LAST, so a browser that ignores `media` takes it too: the dark-chrome case
    // (and incognito reporting light) is the one that must never fall back to a mark that vanishes.
    expect(html.indexOf('futasaku-tab-16.png" media')).toBeGreaterThan(html.indexOf('futasaku-tab-dark-48.png'));
    // No duplicate unconditional links: each size has one fallback and one dark-scheme entry.
    for (const size of [16, 32, 48]) {
      expect(html.match(new RegExp(`futasaku-tab-${size}\\.png"`, 'g')) ?? []).toHaveLength(1);
      expect(html.match(new RegExp(`futasaku-tab-dark-${size}\\.png"`, 'g')) ?? []).toHaveLength(1);
    }
  });

  it('PAINT and PLAIN SVGs are pure vector (no embedded raster)', () => {
    for (const name of ['src/assets/brand/plain-wordmark.svg', 'src/assets/brand/paint-wordmark.svg', 'src/assets/brand/hex-emblem.svg']) {
      const svg = read(name);
      expect(svg, name).not.toMatch(/<image|data:image/);
      expect(svg, name).toMatch(/<path/);
    }
    expect(read('src/assets/brand/paint-wordmark.svg').match(/<path/g)?.length ?? 0).toBeGreaterThanOrEqual(90);
  });

  it('maps PAINT SVG to the home menu and PLAIN SVG to small marks', () => {
    // A mark's address is its file's path, or (inlined) the picture itself, known by its own box.
    const shows = (url: string, file: string, box: string) => url.includes(file) || decodeURIComponent(url).includes(`viewBox='${box}'`) || decodeURIComponent(url).includes(`viewBox="${box}"`);
    expect(shows(WORDMARK_URL, 'plain-wordmark.svg', '-28 11 2106 662'), 'the shared wordmark is PLAIN').toBe(true);
    expect(shows(PAINT_URL, 'paint-wordmark.svg', '27 59 1995 565'), 'the paint mark is PAINT').toBe(true);
    expect(shows(WORDMARK_URL, 'paint-wordmark.svg', '27 59 1995 565')).toBe(false);
    // every small mark is the PLAIN picture, whole, in the wordmark's own box
    brandPage();
    const small = createHudBrandMark('one') as unknown as FakeEl;
    expect(small.tag).toBe('svg');
    expect(small.getAttribute('viewBox')).toBe('0 0 2106 662');
    expect(small.getAttribute('aria-label')).toBe('Futasaku');
    expect(small.children.map((c) => [c.tag, c.id, c.getAttribute('href')])).toEqual([['image', 'one', WORDMARK_URL]]);
  });

  it('only branding.ts imports the live brand marks', () => {
    const importers = allSource
      .filter((f) => /assets\/brand\/(paint-wordmark|plain-wordmark)/.test(f.text))
      .map((f) => f.path);
    expect(importers, 'a second surface with its own logo import drifts').toEqual([
      'src/player/branding.ts',
    ]);
  });

  it('every surface asks the same helper for its mark', () => {
    expect(branding).toMatch(/export function createHudBrandMark/);
    const finishes = main.match(/createHudBrandMark/g)?.length ?? 0;
    expect(finishes, 'main.ts must not hand-build a second mark').toBe(0);
    const players = allSource.filter((f) => /createHudBrandMark/.test(f.text)).map((f) => f.path).sort();
    expect(players).toEqual(['src/online/lobby-ui.ts', 'src/player/branding.ts', 'src/replay/player.ts']);
  });

  it('the mark is mounted outside #game, where the veils cannot reach it', () => {
    const page = brandPage({ inGame: true });
    const badge = page.body.children.filter((el) => el.id === 'hud-brand');
    expect(badge.map((el) => el.tag)).toEqual(['svg']);
    expect(page.game.contains(badge[0]!)).toBe(false);
    expect(page.hud.children).toEqual([]);
    expect(branding).not.toMatch(/#game > \.hud'\)\?\.append/);
  });

  it('the badge is fixed above every veil and never filtered', () => {
    const css = brandingCss;
    const rule = css.match(/#hud-brand\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/position:\s*fixed/);
    expect(rule).toMatch(/z-index:\s*7[0-9]/);
    expect(rule, 'a filter would blur the badge by design').not.toMatch(/(^|;|\s)(-webkit-)?filter\s*:/);
    expect(css).toMatch(/#go-brand\s*\{[^}]*var\(--futasaku-logo-height/);
    // …and the height both read is published from the menu key's ink (measured below)
    const page = brandPage({ inGame: true });
    page.settle();
    expect(page.mark().height).toBeCloseTo((10 + 2) * 1.5 * 1.82, 6);
    expect(page.summary.children.map((el) => el.id)).toEqual(['go-brand']);
  });

  it('PAINT gets a barely-noticeable almost-black drop shadow on the home menu', () => {
    expect(brandingCss).toMatch(/drop-shadow\(0 1px 1\.5px rgba\(8, 8, 10/);
  });

  it('the badge stands down while the install invitation is open', () => {
    const css = brandingCss;
    // The page-wide :has() became a page flag set from the same element (ui/root-flags.ts: that rule
    // restyled the whole page for every element added while a game opened). Same answer, same priority.
    expect(css)
      .toMatch(/\.has-install-prompt:not\(#no-has\)\s*#hud-brand\s*\{\s*display:\s*none/);
    // The flag follows the invitation itself: there and not hidden, on <html> and <body> alike.
    const html = makeEl('html'), body = makeEl('body');
    const watchers: (() => void)[] = [];
    vi.stubGlobal('document', { documentElement: html, body, getElementById: (id: string) => body.children.find((el) => el.id === id) ?? null });
    vi.stubGlobal('MutationObserver', class { constructor(run: () => void) { watchers.push(run); } observe() { /* run by hand below */ } });
    mountRootFlags();
    const flagged = () => [html, body].map((el) => el.classList.contains('has-install-prompt'));
    expect(flagged()).toEqual([false, false]);
    const prompt = makeEl('div');
    prompt.id = 'install-prompt';
    body.append(prompt);
    for (const run of watchers) run();
    expect(flagged()).toEqual([true, true]);
    prompt.hidden = true;
    for (const run of watchers) run();
    expect(flagged()).toEqual([false, false]);
    // another screen opening is not the invitation
    const over = makeEl('div');
    over.id = 'gameover';
    body.append(over);
    for (const run of watchers) run();
    expect(flagged()).toEqual([false, false]);
    expect(html.classList.contains('has-gameover')).toBe(true);
  });

  // OWNER CHANGED THE RULE (2026-11-08: the desktop menu showed the brush grain as rectangles, "should
  // never happen"): the home menu uses a 4x render of the vector, not the SVG. Still never a SOFT
  // upsample: it is rendered from the vector at 4x its largest on-screen size.
  // OWNER CHANGED THE RULE (2026-11-09, experiment): "replace the paint logo in main menu with the
  // new plain one". The home menu preloads and shows the PLAIN mark, cropped to the paint box.
  it('preloads the home PLAIN mark, not a soft raster upsample or the retired primary SVG', () => {
    expect(read('index.html')).toMatch(/rel="preload" href="\.\/src\/assets\/brand\/plain-wordmark-menu\.svg"/);
    expect(read('index.html')).not.toMatch(/paint-wordmark-shadow-3x\.png/);
    expect(read('index.html')).not.toMatch(/futasaku-primary-logo\.svg/);
  });

  it('home PAINT box matches the SVG viewBox aspect and avoids crunchy rendering', () => {
    const css = brandingCss;
    expect(css).toMatch(/#menu #logo\s*\{[^}]*aspect-ratio:\s*1995\s*\/\s*565/);
    expect(css).toMatch(/image-rendering:\s*auto/);
    expect(styleSource()).toMatch(/plain-wordmark-menu\.svg/);
    expect(read('src/player/planet-lockup.ts')).toMatch(/aspect-ratio:\s*1995\s*\/\s*565/);
  });

  it('the home PLAIN mark is the plain paths in the paint box, one solid fill (experiment, 2026-11-09)', () => {
    const plain = read('src/assets/brand/plain-wordmark.svg');
    const menu = read('src/assets/brand/plain-wordmark-menu.svg');
    expect(menu).toContain('viewBox="27 59 1995 565"'); // the same box the lockup is sized from
    const paths = (s: string) => s.match(/<path[^>]*>/g) ?? [];
    expect(paths(menu)).toEqual(paths(plain)); // the very same geometry, only cropped
    expect(menu).not.toMatch(/clipPath|<filter|<image/); // nothing that can come apart in WebKit
    expect(branding).toMatch(/container\.replaceChildren\(plainMarkImg\(\)\)/);
    expect(branding).toContain('img.src = plainMenuUrl;');
  });

  it('does not ship the soft 3× PAINT upsample as a live asset', () => {
    expect(existsSync(join(root, 'src/assets/brand/paint-wordmark-3x.png'))).toBe(false);
    expect(existsSync(join(root, 'src/assets/brand/paint-wordmark-shadow-3x.png'))).toBe(false);
    expect(existsSync(join(root, 'src/assets/brand/paint-wordmark-shadow.png'))).toBe(false);
  });
});

describe('the home PAINT mark cannot come apart (owner, 2026-11-08)', () => {
  it('is one 4x render of the vector: wide enough for a retina desktop menu, and small', async () => {
    const { readFileSync, statSync } = await import('node:fs');
    const { fileURLToPath } = await import('node:url');
    const file = fileURLToPath(new URL('../src/assets/brand/paint-wordmark-4x.webp', import.meta.url));
    const buf = readFileSync(file);
    // RIFF....WEBP, VP8L/VP8X: width from the VP8X header (24-bit, little-endian, +1)
    expect(buf.subarray(0, 4).toString()).toBe('RIFF');
    expect(buf.subarray(8, 12).toString()).toBe('WEBP');
    const chunk = buf.subarray(12, 16).toString();
    const width = chunk === 'VP8X' ? 1 + buf.readUIntLE(24, 3) : 0;
    expect(width).toBeGreaterThanOrEqual(1800); // the desktop menu shows it at ~450 px, x4
    expect(statSync(file).size).toBeLessThan(200_000);
    // the image the paint mark shows is that render, not the SVG
    brandPage();
    const img = homePaintMark() as unknown as FakeEl & { src: string };
    expect(img.tag).toBe('img');
    expect(img.src.includes('paint-wordmark-4x.webp') || img.src.startsWith('data:image/webp')).toBe(true);
    expect(img.src).not.toBe(PAINT_URL);
  });
});

// The desktop header mirrors (owner, 2026-12-16: "logo, menu button, etc could be bigger ... a lot of
// amazing alignment and symmetry wherever possible, everything looks intentional"). On the desktop
// quarters layout the mark's INK ends as far from the right edge as the menu glyph's ink starts from
// the left, both share one centre line, and the full-screen glyph under the mark ends on the same
// line. web/e2e/desktop-input.ts measures it on the picture; this pins the source of each number.
describe('the desktop header mirrors (owner, 2026-12-16)', () => {
  const css = brandingCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const wordmark = read('src/assets/brand/plain-wordmark.svg');
  const inkOf = (svg: string) => {
    const ds = [...svg.matchAll(/<path[^>]* d="([^"]+)"/g)].map((m) => m[1]!);
    const n = ds.flatMap((d) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0])));
    const xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1);
    return { ds, l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
  };

  it('0.0846 is the wordmark\'s right bearing over its height, and its ink is centred in the box', () => {
    const [vx, vy, vw, vh] = wordmark.match(/viewBox="([^"]+)"/)![1]!.split(/\s+/).map(Number) as [number, number, number, number];
    const ink = inkOf(wordmark);
    // Straight lines only (M, L, Z, absolute), filled with no stroke: the corner points ARE the ink.
    expect(ink.ds.join('').replace(/[-\d.\s]/g, '')).toMatch(/^[MLZ]+$/);
    expect(wordmark).not.toMatch(/stroke-width/);
    expect(((vx + vw) - ink.r) / vh).toBeCloseTo(0.0846, 4);
    expect(Math.abs((ink.t - vy) - (vy + vh - ink.b))).toBeLessThanOrEqual(1);
    expect(css).toMatch(/html\.futa04-branding\[data-quad='1'\] #hud-brand \{[^}]*right: calc\(var\(--futasaku-menu-ink-left, 20px\) - var\(--futasaku-logo-height, 22px\) \* 0\.0846\);/);
  });

  it('the full-screen glyph steps out by the difference between the two bearings', () => {
    // app-window.ts: the expand / collapse corners end at x = 20 of 24 with a round 1.6 stroke, so
    // their ink stops 24 - 20 - 0.8 = 3.2 units short of the key's right end.
    const icons = read('src/logic/app-window.ts');
    for (const name of ['ICON_EXPAND', 'ICON_COLLAPSE']) {
      const svg = icons.match(new RegExp(`const ${name} = \`([^\`]+)\``))![1]!;
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toContain('stroke-width="1.6"');
      expect(svg).toContain('stroke-linecap="round"');
      // Walk the corner paths (M, H, V and their relative forms) to their right-most point.
      let right = 0;
      for (const [, d] of svg.matchAll(/<path d="([^"]+)"/g)) {
        let x = 0, y = 0;
        for (const [, cmd, args] of d!.matchAll(/([MLHVmlhv])([^MLHVmlhv]*)/g)) {
          const n = (args!.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
          if (cmd === 'M' || cmd === 'L') { x = n[0]!; y = n[1]!; } else if (cmd === 'm' || cmd === 'l') { x += n[0]!; y += n[1]!; }
          else if (cmd === 'H') x = n[0]!; else if (cmd === 'h') x += n[0]!; else if (cmd === 'V') y = n[0]!; else y += n[0]!;
          right = Math.max(right, x);
        }
        expect(y).toBeGreaterThanOrEqual(0);
      }
      expect(right).toBe(20);
      expect(24 - (right + 0.8)).toBeCloseTo(3.2, 6);
    }
    expect(css).toMatch(/html\.futa04-branding\[data-quad='1'\] #hud-window \{[^}]*margin-right: calc\(var\(--futasaku-logo-height, 22px\) \* 0\.0846 - 3\.2px \* var\(--head-k, 1\)\);/);
  });

  it('branding.ts centres the mark on the glyph on a computer, publishes the glyph\'s left ink, and re-measures when the layout flips', () => {
    // The glyph on screen: box top 20, left 30, 12 tall; its own height 10 with a stroke of 2, drawn
    // at 1.5x. So its ink is (10 + 2) x 1.5 = 18 tall, half a stroke is 1.5, and the mark is 18 x 1.82.
    const height = 18 * 1.82;
    // a phone: the mark's top stays on the glyph's ink top, as it always was
    const phone = brandPage({ inGame: true });
    expect(phone.mark()).toEqual({ height: null, top: null, inkLeft: null });
    phone.settle();
    expect(phone.mark().height).toBeCloseTo(height, 6);
    expect(phone.mark().top).toBeCloseTo(20 - 1.5, 6);
    expect(phone.mark().inkLeft).toBeCloseTo(30 - 1.5, 6);
    // a computer: the mark's middle is the glyph's middle; the glyph's left ink is published the same
    const desk = brandPage({ inGame: true, quad: true });
    desk.settle();
    expect(desk.mark().height).toBeCloseTo(height, 6);
    expect(desk.mark().top).toBeCloseTo(20 + 12 / 2 - height / 2, 6);
    expect(desk.mark().inkLeft).toBeCloseTo(30 - 1.5, 6);
    // never above the screen's top or left of its edge
    desk.glyph.box = { top: 2, left: 1, height: 12 };
    desk.win.fire('resize');
    expect(desk.mark().top).toBe(0);
    expect(desk.mark().inkLeft).toBe(0);
    // the layout flips (a window made narrow): the page's root is watched for exactly that, and the
    // mark is measured again at once, with no resize
    desk.glyph.box = { top: 20, left: 30, height: 12 };
    const watch = desk.layoutWatch();
    expect(watch.map((ob) => ob.options)).toEqual([{ attributes: true, attributeFilter: ['data-quad'] }]);
    delete desk.html.dataset.quad;
    watch[0]!.run();
    expect(desk.mark().top).toBeCloseTo(20 - 1.5, 6);
    desk.html.dataset.quad = '1';
    watch[0]!.run();
    expect(desk.mark().top).toBeCloseTo(20 + 12 / 2 - height / 2, 6);
  });

  // The menus show the same mark (PLAY, Settings...), but there the match header is hidden and its
  // ink cannot be measured: the mark kept the phone's 22px until a first match, then jumped to the
  // header's size (33px at 1920 x 1080). On a computer the menus now take the header's own numbers,
  // per unit of the header factor (measured: height 21.76, top 11.12, ink 6 + 13.03 at every size).
  it('on a computer\'s menus the mark takes the header\'s size and place from the header factor', () => {
    // a computer's menu, the screen's factor not set: the header factor is a quarter more than 1
    const menu = brandPage({ quad: true });
    menu.settle();
    expect(menu.mark().height).toBeCloseTo(21.76 * 1.25, 6);
    expect(menu.mark().top).toBeCloseTo(11.12 * 1.25, 6);
    expect(menu.mark().inkLeft).toBeCloseTo(6 + 13.03 * 1.25, 6);
    // a big screen: the same numbers per unit of the header factor (the screen's factor x 1.25)
    const big = brandPage({ quad: true, bigSize: '1.2' });
    big.settle();
    expect(big.mark().height).toBeCloseTo(21.76 * 1.5, 6);
    expect(big.mark().top).toBeCloseTo(11.12 * 1.5, 6);
    expect(big.mark().inkLeft).toBeCloseTo(6 + 13.03 * 1.5, 6);
    // it never reads the hidden header's glyph on a menu (that gave the phone's size until a match)
    big.glyph.own = 40;
    big.win.fire('resize');
    big.settle();
    expect(big.mark().height).toBeCloseTo(21.76 * 1.5, 6);
    // only on a computer: a phone's menus keep what they had (the last match's numbers, or the CSS's)
    const phone = brandPage({ inGame: true });
    phone.settle();
    const fromMatch = phone.mark();
    phone.game.hidden = true;
    phone.win.fire('resize');
    phone.settle();
    expect(phone.mark()).toEqual(fromMatch);
    const fresh = brandPage();
    fresh.settle();
    expect(fresh.mark()).toEqual({ height: null, top: null, inkLeft: null });
    // leaving the computer layout on a menu hands the mark back to the CSS's own values
    const leaving = brandPage({ quad: true });
    leaving.settle();
    expect(leaving.mark().height).toBeCloseTo(21.76 * 1.25, 6);
    delete leaving.html.dataset.quad;
    leaving.layoutWatch()[0]!.run();
    leaving.settle();
    expect(leaving.mark()).toEqual({ height: null, top: null, inkLeft: null });
    // a match that opens before the frame is measured from its own glyph, never from these numbers
    const opening = brandPage({ quad: true });
    opening.frame();
    opening.game.hidden = false;
    opening.frame();
    expect(opening.mark()).toEqual({ height: null, top: null, inkLeft: null });
    const bigUi = read('src/player/big-ui.css');
    expect(bigUi).toMatch(/html\[data-quad='1'\] \{ --head-k: calc\(var\(--big-size, 1\) \* 1\.25\); \}/);
  });

  it('the phone header is untouched: every mirror rule is behind the desktop layout', () => {
    for (const rule of css.match(/[^{}]*\{[^}]*--futasaku-menu-ink-left[^}]*\}|[^{}]*\{[^}]*3\.2px \* var\(--head-k[^}]*\}/g) ?? []) {
      expect(rule.trim()).toMatch(/^html\.futa04-branding\[data-quad='1'\]/);
    }
  });
});
