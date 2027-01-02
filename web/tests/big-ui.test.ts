// "Final 20" item 2 (owner, 2026-12-16): on a big monitor the menus, the sheets and the result card
// grow with the screen, the way the match's instrument already does (desktopInstrument). They are
// laptop-sized today: a 420px column in the middle of a 2560x1440 screen. Phones, tablets and
// laptops (up to 1440x900) are untouched; the factor only starts above that and stops at 1.5.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bigUiScale } from '../src/player/big-ui';
import { paneTilePx } from '../src/online/endgame-planet';

const css = readFileSync(new URL('../src/player/big-ui.css', import.meta.url), 'utf8');

describe('big-screen scale for menus, sheets and the result card', () => {
  it('is exactly 1 on phones, tablets and laptops', () => {
    for (const [w, h] of [[320, 568], [390, 844], [844, 390], [1024, 768], [1180, 820], [1366, 1024], [1376, 1032], [1280, 800], [1440, 900], [1536, 864], [1920, 900]]) {
      expect(bigUiScale(w!, h!), `${w}x${h}`).toBe(1);
    }
  });

  it('grows with the smaller of width and height on big monitors, in 0.02 steps', () => {
    expect(bigUiScale(1920, 1080)).toBe(1.2);
    expect(bigUiScale(1920, 960)).toBe(1.06);
    expect(bigUiScale(2560, 1440)).toBe(1.5);
    expect(bigUiScale(2560, 1300)).toBe(1.44);
    expect(bigUiScale(3440, 1300)).toBe(1.44); // ultrawide: the height decides
    for (let w = 1000; w <= 4000; w += 37) for (let h = 600; h <= 2400; h += 41) {
      const k = bigUiScale(w, h);
      expect(Math.abs(Math.round(k * 50) - k * 50)).toBeLessThan(1e-9);
      expect(k).toBeGreaterThanOrEqual(1);
      expect(k).toBeLessThanOrEqual(1.5);
    }
  });

  it('never makes a scaled surface wider or taller than the screen it scales for', () => {
    // The widest scaled surface is a 550px sheet; the tallest is the full-height result card.
    for (let w = 1000; w <= 4000; w += 50) for (let h = 600; h <= 2400; h += 50) {
      const k = bigUiScale(w, h);
      expect(550 * k).toBeLessThanOrEqual(w);
      expect(900 * k).toBeLessThanOrEqual(Math.max(900, h) + 1e-9);
    }
  });

  it('scales the menu columns, every sheet and the result card, and nothing else', () => {
    expect(css).toMatch(/html\[data-big-ui\] :is\(\.menu-inner, \.levels-inner, \.sheet, #gameover \.go-card\) \{\s*zoom: var\(--big-ui\);/);
    // ...and the result card's planet canvas undoes it: it measures itself in screen pixels.
    expect(css).toMatch(/#gameover \.go-world-surface > \.planet-canvas \{\s*zoom: calc\(1 \/ var\(--big-ui\)\);/);
    // The online screens' panel is a menu column too (2026-12-21); the Planet's screen is not.
    expect(css).toMatch(/html\[data-big-ui\] :is\(\.online-hub, \.online-waiting, \.online-join\) \.online-inner \{ zoom: var\(--big-ui\); \}/);
    expect(css.match(/zoom:/g)?.length).toBe(3);
  });

  it('gives back the screen heights zoom would otherwise multiply', () => {
    // CSS zoom scales viewport units too (86dvh at 1.44 drew 1783px on a 1440px screen), so every
    // screen-height cap on a scaled surface is divided by the same factor.
    expect(css).toMatch(/--dialog-max-h: calc\(\(100dvh[^;]*\) \/ var\(--big-ui\)\)/);
    expect(css).toMatch(/--window-max-h: calc\(\(100dvh[^;]*\) \/ var\(--big-ui\)\)/);
    expect(css).toMatch(/#gameover\[data-anatomy='planet'\] \.go-card \{\s*height: calc\(\(100dvh[^;]*\) \/ var\(--big-ui\)\)/);
    // ...and the result card keeps no cap of its own: it is exactly the screen's height (finish-fit).
    expect(css).toMatch(/#gameover\[data-anatomy='planet'\] \.go-card \{[^}]*max-height: none;/);
  });

  it('the result card\'s planet opens with your land filling the same share of every pane', () => {
    // Phones are exactly as before: 76 px on the 390x844 pane it was tuned on, and on anything smaller.
    expect(paneTilePx(370, 592)).toBe(76);
    expect(paneTilePx(340, 410)).toBe(76);
    expect(paneTilePx(560, 300)).toBe(76); // a landscape phone's short pane
    // A laptop's 440 px column and a zoomed 2560x1440 card grow the tile with the pane.
    expect(paneTilePx(440, 642)).toBe(91);
    expect(paneTilePx(660, 1060)).toBe(136);
  });
});

// Lengths measured on screen and written back inside a zoomed surface are divided by its zoom
// (the menu lockup and the practice streak column were drawn 1.44x too big at 2560x1300 without it).
describe('layoutBox', () => {
  const el = (zoom: number, shown = 1) => ({ currentCSSZoom: zoom, offsetWidth: 440, offsetHeight: 706,
    getBoundingClientRect: () => ({ left: 950, top: 188, width: 440 * zoom * shown, height: 706 * zoom * shown }) }) as unknown as HTMLElement;
  // 2026-12-24: the result card's Planet took its unzoomed size on a 2560x1440 screen and filled a corner of its pane.
  it('is the size on the screen: a zoomed card is measured zoomed', async () => {
    const { layoutBox } = await import('../src/player/big-ui');
    expect(layoutBox(el(1.5))).toEqual({ left: 950, top: 188, width: 660, height: 1059 });
    expect(layoutBox(el(1))).toEqual({ left: 950, top: 188, width: 440, height: 706 });
  });
  it('is the size at rest: an opening at 99.6% does not make it smaller', async () => {
    const { layoutBox } = await import('../src/player/big-ui');
    expect(layoutBox(el(1.5, 0.996))).toMatchObject({ width: 660, height: 1059 });
  });
});

describe('zoomOf', () => {
  it('reads the browser\'s own effective zoom when it has one', async () => {
    const { zoomOf } = await import('../src/player/big-ui');
    expect(zoomOf({ currentCSSZoom: 1.44 } as unknown as Element)).toBe(1.44);
  });
  it('is 1 outside the zoomed surfaces, and for stand-ins without closest()', async () => {
    const { zoomOf } = await import('../src/player/big-ui');
    expect(zoomOf({ closest: () => null } as unknown as Element)).toBe(1);
    expect(zoomOf({} as Element)).toBe(1);
  });
  it('falls back to --big-ui inside a zoomed surface', async () => {
    const { zoomOf, BIG_UI_SURFACES } = await import('../src/player/big-ui');
    const seen: string[] = [];
    const prev = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = { documentElement: { style: { getPropertyValue: () => '1.2' } } };
    try {
      expect(zoomOf({ closest: (s: string) => (seen.push(s), {}) } as unknown as Element)).toBe(1.2);
      expect(seen).toEqual([BIG_UI_SURFACES]);
    } finally { (globalThis as { document?: unknown }).document = prev; }
  });
});


// Found by the desktop pass (2026-12-16) in WebKit, the engine of Safari: inside a CSS-zoomed
// surface it reports every box divided by the zoom (Chromium and Firefox report the box as drawn),
// so the code that measures and writes back (the menu lockup, the streak column, the screen's Back
// key under the pointer) would be wrong there. Where boxes are measured that way the big-screen
// zoom stays off: Safari keeps the laptop-sized menus it had before, and nothing is mis-measured.
describe('big-screen zoom only where boxes are measured as drawn', () => {
  it('zooms in an engine that measures zoomed boxes as drawn', async () => {
    const { bigUiFactor } = await import('../src/player/big-ui');
    expect(bigUiFactor(2560, 1440, true)).toBe(1.5);
    expect(bigUiFactor(1920, 1080, true)).toBe(1.2);
  });
  it('stays at 1 where the engine reports zoomed boxes unzoomed', async () => {
    const { bigUiFactor } = await import('../src/player/big-ui');
    expect(bigUiFactor(2560, 1440, false)).toBe(1);
    expect(bigUiFactor(1920, 1080, false)).toBe(1);
  });
  it('the mount asks the engine once, before it zooms anything', () => {
    const src = readFileSync(new URL('../src/player/big-ui.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/bigUiFactor\(innerWidth, innerHeight, zoomMeasuredAsDrawn\(\)\)/);
  });
});

// THE MATCH HEADER GROWS WITH THE SCREEN TOO (Steam pass D5, 2026-12-16; docs/look/DESKTOP-STEAM.md). At
// 2560x1440 the menu key, the corner mark and the full-screen key were laptop-sized in the corners.
// They take the same factor, as SIZES (not zoom): the logo, the rail, the chat and the plate measure
// the header, so its boxes must be what they look like, in every engine (Safari included).
describe('the match header on a big screen', () => {
  const src = readFileSync(new URL('../src/player/big-ui.ts', import.meta.url), 'utf8');
  it('publishes the size factor in every engine, apart from the zoom', () => {
    expect(src).toMatch(/const size = bigUiScale\(innerWidth, innerHeight\);/);
    expect(src).toContain("root.style.setProperty('--big-size', String(size))");
    expect(src).toContain('root.dataset.bigSize');
  });
  // Owner, 2026-12-16: "on desktop logo, menu button, etc could be bigger".
  it('one header factor: the screen\'s on a big screen, a quarter more on a computer\'s quarters, 1 on a phone', () => {
    expect(css).toMatch(/html\[data-big-size\] \{ --head-k: var\(--big-size\); \}/);
    expect(css).toMatch(/html\[data-quad='1'\] \{ --head-k: calc\(var\(--big-size, 1\) \* 1\.25\); \}/);
    // the computer's rule comes later, so with both it wins
    expect(css.indexOf("html[data-quad='1'] { --head-k")).toBeGreaterThan(css.indexOf('html[data-big-size] { --head-k'));
  });
  it('sizes the menu key and its glyph, the full-screen key and its icon, and lets the mark follow', () => {
    const on = String.raw`:is\(\[data-big-size\], \[data-quad='1'\]\)`;
    const has = (pattern: string) => expect(css).toMatch(new RegExp(pattern));
    has(String.raw`html${on} #hud-menu \{\s*width: calc\(var\(--h-btn, 44px\) \* var\(--head-k\)\);\s*height: calc\(var\(--h-btn, 44px\) \* var\(--head-k\)\);\s*font-size: calc\(1\.3rem \* var\(--head-k\)\);`);
    has(String.raw`html\.futa04-branding\.slim-hud${on} \.game > \.hud \{\s*grid-template-columns: calc\(44px \* var\(--head-k\)\) minmax\(0, 1fr\) auto;`);
    has(String.raw`html${on} #hud-window \{\s*width: calc\(44px \* var\(--head-k\)\);\s*height: calc\(44px \* var\(--head-k\)\);`);
    has(String.raw`html${on} #hud-window svg \{\s*width: calc\(24px \* var\(--head-k\)\);\s*height: calc\(24px \* var\(--head-k\)\);`);
    // The mark is sized from the menu key's ink (branding.ts), so only its width cap needs the factor.
    has(String.raw`html\.futa04-branding${on} #hud-brand \{\s*max-width: calc\(90px \* var\(--head-k\)\);`);
    const branding = readFileSync(new URL('../src/player/branding.ts', import.meta.url), 'utf8');
    expect(branding).toMatch(/new ResizeObserver\(align\)\.observe\(menuIcon\)/);
  });
  // The menu's own corners grow with the match header (owner, 2026-12-16: "logo, menu button, etc
  // could be bigger"): the sound key top left and the full-screen key top right, one size, one inset.
  it('the menu\'s corner keys (sound, full screen, inbox) grow by the same factor, as one set', () => {
    const on = String.raw`:is\(\[data-big-size\], \[data-quad='1'\]\)`;
    const has = (pattern: string) => expect(css).toMatch(new RegExp(pattern));
    has(String.raw`html${on} :is\(#menu-sound, #app-window, #menu-inbox\) \{\s*width: calc\(44px \* var\(--head-k\)\);\s*height: calc\(44px \* var\(--head-k\)\);`);
    has(String.raw`html${on} :is\(#menu-sound, #app-window, #menu-inbox\) > svg \{\s*width: calc\(20px \* var\(--head-k\)\);\s*height: calc\(20px \* var\(--head-k\)\);`);
  });
});
