// THE KEY GROWS INTO THE SCREEN (Final-20 item 4, 2026-12-20). The PLAY submenu grows out of the
// PLAY key and folds back into it, with the game's own surface motion (never a View Transition: a
// tap during one is lost, measured in Chromium and WebKit).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCREEN_GROW, growOrigin, growsFrom } from '../src/ui/screen-grow';

const screens = readFileSync(new URL('../src/app/screens.ts', import.meta.url), 'utf8');

describe('the key grows into the screen', () => {
  it('grows from the key centre, in the screen\'s own box', () => {
    expect(growOrigin({ left: 100, top: 400, width: 200, height: 56 })).toBe('200px 428px');
    expect(growOrigin({ left: 100.4, top: 400.2, width: 199, height: 55 }, { left: 20, top: 10 })).toBe('180px 418px');
  });
  it('starts a little smaller, never a zoom from nothing', () => {
    expect(SCREEN_GROW).toBeGreaterThan(0.9);
    expect(SCREEN_GROW).toBeLessThan(0.99);
  });
  it('only a key with a box on screen grows a screen', () => {
    expect(growsFrom(null)).toBe(false);
    expect(growsFrom({ left: 0, top: 0, width: 0, height: 0 })).toBe(false);
    expect(growsFrom({ left: 10, top: 10, width: 120, height: 44 })).toBe(true);
  });
  it('is wired into PLAY: read the key first, grow on the way in, fold on the way out', () => {
    // The key is measured before anything is written (no forced layout in the press).
    expect(screens).toMatch(/const box = key && !\$\('menu'\)\.hidden \? key\.getBoundingClientRect\(\) : null;\s*\n\s*const grow = growsFrom\(box\);/);
    expect(screens).toContain("menu.style.transformOrigin = growOrigin(box)");
    expect(screens).toContain("arriveScreen(menu, menu.querySelector(SCREEN_HEAD.levels), 'menu', 'play', grow);");
    expect(screens).toContain('{ travel: 0, scale: SCREEN_GROW, duration: arrival.duration }');
    expect(screens).toContain('exitSurface(menu, grown ? { travel: 0, scale: SCREEN_GROW, onDone } : { travel: 6, scale: 0.99, onDone });');
    // No View Transitions anywhere in the game.
    expect(screens).not.toMatch(/startViewTransition/);
  });
});
