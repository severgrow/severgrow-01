// Focus across screens (web/src/app/screen-focus.ts): the decisions, and the limits on what it watches.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KEY_INTENT_MS, arrivedScreen, focusAfterScreen, keyIntent } from '../src/app/screen-focus.js';

// FOCUS FOLLOWS THE PLAYER FROM SCREEN TO SCREEN (keyboard pass, 2026-12-20). Found by walking the
// game with the keyboard alone: Enter on PLAY opened PLAY and left focus on the page body, so a
// second Enter did nothing; Esc came back to the menu with focus on nothing at all.
describe('focus follows the player from screen to screen', () => {
  const at = (s: Partial<Parameters<typeof focusAfterScreen>[0]>) =>
    focusAfterScreen({ byKey: true, inMatch: false, lost: true, back: false, ...s });
  it('a screen opened with a key hands focus to its main key', () => {
    expect(at({})).toBe('main');
  });
  it('going back returns focus to the key that opened the screen just left', () => {
    expect(at({ back: true })).toBe('opener');
  });
  it('a mouse or a finger never gets a focus ring it did not ask for', () => {
    expect(at({ byKey: false })).toBeNull();
    expect(at({ byKey: false, back: true })).toBeNull();
  });
  it('a screen that placed focus itself keeps it (the Planet focuses its own window)', () => {
    expect(at({ lost: false })).toBeNull();
    expect(at({ lost: false, back: true })).toBeNull();
  });
  it('a match keeps the keyboard for the match: nothing is focused when one starts', () => {
    expect(at({ inMatch: true })).toBeNull();
  });
  it('the keys that can change the screen: Enter and Space on a key, and Esc; never while typing', () => {
    const key = (k: string) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false });
    expect(keyIntent(key('Enter'), false)).toBe(true);
    expect(keyIntent(key(' '), false)).toBe(true);
    expect(keyIntent(key('Escape'), false)).toBe(true);
    expect(keyIntent(key('Escape'), true)).toBe(true);
    expect(keyIntent(key('Enter'), true)).toBe(false);
    expect(keyIntent(key(' '), true)).toBe(false);
    expect(keyIntent(key('ArrowDown'), false)).toBe(false);
    expect(keyIntent(key('Tab'), false)).toBe(false);
    expect(keyIntent({ ...key('Enter'), ctrlKey: true }, false)).toBe(false);
  });
  it('a key press stays the cause of a screen change for two seconds, no longer', () => {
    expect(KEY_INTENT_MS).toBe(2000);
  });
  // FOUND 2026-12-20 on a slow test machine, then by hand: Esc and, a tenth of a second later, Enter.
  // PLAY was still folding away, so re-opening it never lifted its `hidden` mark; nothing told this
  // module a screen had come up, and focus stayed on nothing for the rest of the visit.
  describe('which screen has come up', () => {
    it('is the one whose hidden mark was lifted', () => {
      expect(arrivedScreen(['play'], ['menu', 'play'])).toBe('play');
      expect(arrivedScreen(['menu', 'play'], [])).toBe('play');
    });
    it('a screen re-opened while it was still folding away lifts no mark: it is the screen left on show', () => {
      expect(arrivedScreen([], ['play'])).toBe('play');
    });
    it('a mark that was only set (a fold that finished) changes nothing: the screen on show is the one already known', () => {
      expect(arrivedScreen([], ['menu'])).toBe('menu');
    });
    it('no screen on show at all is no arrival', () => {
      expect(arrivedScreen([], [])).toBeNull();
    });
  });
  const mod = readFileSync(new URL('../src/app/screen-focus.ts', import.meta.url), 'utf8');
  it('watches only the screens themselves, and only their hidden mark: never the whole page', () => {
    expect(mod.match(/new MutationObserver\(/g)).toHaveLength(1);
    expect(mod).toMatch(/\.observe\(s, \{ attributes: true, attributeFilter: \['hidden'\] \}\)/);
    expect(mod).not.toMatch(/subtree: true/);
  });
  it('a pointer press drops the key press: the mouse has taken over', () => {
    expect(mod).toMatch(/addEventListener\('pointerdown', \(\) => \{ intent = null; \}, \{ capture: true, passive: true \}\)/);
  });
  it('keeps no timer and no frame loop for it', () => {
    expect(mod.slice(mod.indexOf('import '))).not.toMatch(/setTimeout|setInterval|requestAnimationFrame/);
  });
  it('main.ts only mounts it, with the same "in a match" answer the desktop keyboard gets', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/mountScreenFocus\(\{ inMatch: \(\) => !\$\('game'\)\.hidden \}\);/);
  });
});
