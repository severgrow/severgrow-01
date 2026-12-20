// THE MAIN MENU DOES NOT ZOOM (owner, 2026-11-08: "make it impossible to zoom out on main menu").
//
// The planet behind the menu already ignores pinch and wheel in its menu mode (sphere/planet.ts); what
// moved was the PAGE: a browser pinch, a trackpad pinch (ctrl + wheel), or Ctrl/Cmd + - / + / 0. While
// the menu shows, each of those is refused; every other screen keeps the browser's own zoom.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MENU_ZOOM_LOCK_CSS, isZoomKey, mountMenuZoomLock } from '../src/player/menu-zoom-lock.js';
import { listenerBag, makeEl, type FakeEl } from './helpers/fake-dom.js';
import { mainSource } from './helpers/main-source.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const src = read('../src/player/menu-zoom-lock.ts');
const main = mainSource();

// The page as the lock touches it: #menu, #online-world-screen (when the build has Territory), the
// head, and the two things it listens on. `flush` is the browser telling the lock that a watched
// `hidden` changed.
const page = (o: { menuHidden?: boolean; world?: 'absent' | 'hidden' | 'open' } = {}) => {
  const menu = makeEl('div'); menu.id = 'menu'; menu.hidden = o.menuHidden ?? false;
  const world = o.world === 'absent' ? null : makeEl('div');
  if (world) { world.id = 'online-world-screen'; world.hidden = (o.world ?? 'hidden') === 'hidden'; }
  const head = makeEl('head');
  const doc = listenerBag(), win = listenerBag();
  const watched: { target: FakeEl; options: Record<string, unknown> }[] = [];
  const observers: (() => void)[] = [];
  vi.stubGlobal('document', {
    ...doc, head, createElement: makeEl,
    getElementById: (id: string) => (id === 'menu' ? menu : id === 'online-world-screen' ? world : null),
  });
  vi.stubGlobal('window', win);
  vi.stubGlobal('MutationObserver', class {
    constructor(changed: () => void) { observers.push(changed); }
    observe(target: FakeEl, options: Record<string, unknown>) { watched.push({ target, options }); }
  });
  mountMenuZoomLock();
  /** Every way a page zoom can start; true = the lock refused it. */
  const refused = () => ({
    gesturestart: doc.fire('gesturestart').defaultPrevented,
    gesturechange: doc.fire('gesturechange').defaultPrevented,
    gestureend: doc.fire('gestureend').defaultPrevented,
    pinch: doc.fire('touchmove', { touches: [{}, {}] }).defaultPrevented,
    trackpad: win.fire('wheel', { ctrlKey: true }).defaultPrevented,
    key: win.fire('keydown', { key: '-', ctrlKey: true, metaKey: false }).defaultPrevented,
  });
  return { menu, world, head, doc, win, watched, refused, flush: () => { for (const changed of observers) changed(); } };
};
const ALL = { gesturestart: true, gesturechange: true, gestureend: true, pinch: true, trackpad: true, key: true };
const NONE = { gesturestart: false, gesturechange: false, gestureend: false, pinch: false, trackpad: false, key: false };

afterEach(() => { vi.unstubAllGlobals(); });

describe('the main menu cannot be zoomed', () => {
  it('stops a touch pinch from starting while the menu shows (pan only, no pinch-zoom)', () => {
    expect(MENU_ZOOM_LOCK_CSS).toMatch(/#menu \{ touch-action:\s*pan-x pan-y; \}/);
  });
  it('refuses Safari gesture zoom and the trackpad pinch (ctrl + wheel)', () => {
    const { doc, win, refused } = page();
    expect(refused()).toEqual(ALL);
    // Only the zoom is refused: one finger still pans, a plain wheel still scrolls, a plain key types.
    expect(doc.fire('touchmove', { touches: [{}] }).defaultPrevented).toBe(false);
    expect(win.fire('wheel', { ctrlKey: false }).defaultPrevented).toBe(false);
    expect(win.fire('keydown', { key: '-', ctrlKey: false, metaKey: false }).defaultPrevented).toBe(false);
    expect(win.fire('keydown', { key: 'a', ctrlKey: true, metaKey: false }).defaultPrevented).toBe(false);
    // A listener the browser treats as passive cannot refuse anything: each one that has to say no
    // to a touch or a wheel asks for `passive: false`.
    const active = [...doc.heard, ...win.heard].filter((h) => h.name !== 'keydown');
    expect(active.map((h) => h.name).sort()).toEqual(['gesturechange', 'gestureend', 'gesturestart', 'touchmove', 'wheel']);
    for (const h of active) expect(h.options, h.name).toEqual({ passive: false });
  });
  it('refuses Ctrl/Cmd with + - = 0, and nothing else', () => {
    const k = (key: string, ctrlKey = false, metaKey = false) => isZoomKey({ key, ctrlKey, metaKey });
    for (const key of ['+', '-', '=', '0', '_']) {
      expect(k(key, true)).toBe(true);
      expect(k(key, false, true)).toBe(true);
      expect(k(key)).toBe(false);
    }
    expect(k('a', true)).toBe(false);
  });
  it('is on only while the menu shows, and writes nothing to the page when the menu comes back', () => {
    // A game is on (the menu is hidden): every screen but the menu keeps the browser's own zoom.
    const game = page({ menuHidden: true });
    expect(game.refused()).toEqual(NONE);
    const wrote = () => JSON.stringify([game.head.children.length, game.menu.className, game.menu.attrs, game.menu.style, game.head.children[0]!.textContent]);
    const before = wrote();
    // Back on the menu: locked again, and nothing was written to the page to get there.
    game.menu.hidden = false; game.flush();
    expect(game.refused()).toEqual(ALL);
    expect(wrote()).toBe(before);
    game.menu.hidden = true; game.flush();
    expect(game.refused()).toEqual(NONE);
    // The one thing it ever adds is its static rule, once, at mount.
    expect(game.head.children.map((n) => [n.tag, n.id, n.textContent])).toEqual([['style', 'menu-zoom-lock-css', MENU_ZOOM_LOCK_CSS]]);

    // Territory opens OVER the menu (the menu stays unhidden): its planet keeps its own pinch.
    const territory = page({ world: 'open' });
    expect(territory.refused()).toEqual(NONE);
    territory.world!.hidden = true; territory.flush();
    expect(territory.refused()).toEqual(ALL);
    territory.world!.hidden = false; territory.flush();
    expect(territory.refused()).toEqual(NONE);
    // A build with no Territory screen locks on the menu alone.
    expect(page({ world: 'absent' }).refused()).toEqual(ALL);
    // A page with no menu at all (a studio route) mounts nothing.
    vi.stubGlobal('document', { getElementById: () => null });
    expect(() => mountMenuZoomLock()).not.toThrow();

    // CI (living-territory-ios, 2026-11-08): rewriting the viewport meta / toggling a class on <html>
    // as the menu returned made WebKit relayout mid Territory retreat. The lock is a flag only.
    expect(src).not.toContain('viewport');
    expect(src).not.toMatch(/classList\.toggle/);
    // one attribute on one element each: the two screens' own `hidden`, no page-subtree watcher
    expect(territory.watched).toEqual([
      { target: territory.menu, options: { attributes: true, attributeFilter: ['hidden'] } },
      { target: territory.world, options: { attributes: true, attributeFilter: ['hidden'] } },
    ]);
    expect(src).not.toMatch(/subtree:\s*true/);
    expect(main).toContain('mountMenuZoomLock()');
  });
});
