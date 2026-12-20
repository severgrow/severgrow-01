// Focus across screens (web/src/app/screen-focus.ts): the decisions, and the limits on what it watches.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEY_INTENT_MS, arrivedScreen, focusAfterScreen, keyIntent, mountScreenFocus } from '../src/app/screen-focus.js';
import { descendantsOf, listenerBag, makeEl, matches, type FakeEl } from './helpers/fake-dom.js';

// The page as the keyboard pass walks it: the menu (PLAY, SETTINGS) and the PLAY screen (a back key
// and PRACTICE, its main key), a body that is not a screen, and the browser's own parts: focus, a
// clock, and the one observer that tells the module a watched `hidden` changed.
const walk = (o: { inMatch?: boolean } = {}) => {
  const body = makeEl('body');
  const win = listenerBag();
  const page = {
    body, activeElement: null as FakeEl | null,
    querySelectorAll: (selector: string) => descendantsOf(body).filter((n) => matches(n, selector)),
    elementFromPoint: (x: number, y: number) => descendantsOf(body).find((n) => n.tag === 'button' && shown(n) && inside(n, x, y)) ?? null,
  };
  const shown = (el: FakeEl) => !el.closest('[hidden]');
  const boxOf = new Map<FakeEl, { left: number; top: number }>();
  const inside = (el: FakeEl, x: number, y: number) => { const b = boxOf.get(el)!; return x >= b.left && x <= b.left + 200 && y >= b.top && y <= b.top + 44; };
  const laidOut = <T extends FakeEl>(el: T): T => Object.assign(el, {
    isConnected: true, tagName: el.tag.toUpperCase(), isContentEditable: false,
    getClientRects: () => (shown(el) ? [{}] : []),
    getBoundingClientRect: () => { const b = boxOf.get(el) ?? { left: 0, top: 0 }; return { ...b, width: 200, height: 44, right: b.left + 200, bottom: b.top + 44 }; },
  });
  const screen = (id: string, hidden: boolean) => {
    const el = laidOut(makeEl('section'));
    el.id = id; el.className = 'screen'; el.hidden = hidden;
    body.append(el);
    return el;
  };
  let row = 0;
  const key = (id: string, parent: FakeEl, primary = false) => {
    const el = laidOut(makeEl('button'));
    el.id = id; if (primary) el.className = 'primary';
    boxOf.set(el, { left: 20, top: 40 + 60 * row++ });
    el.focus = () => { page.activeElement = el; };
    parent.append(el);
    return el;
  };
  const menu = screen('menu', false), play = screen('play', true);
  const overlay = laidOut(makeEl('div')); overlay.id = 'scrim'; body.append(overlay);
  const menuPlay = key('menu-play', menu), menuSettings = key('menu-settings', menu);
  const playBack = key('play-back', play), practice = key('practice', play, true);
  const watched: { target: FakeEl; options: unknown }[] = [];
  const observers: ((records: { target: FakeEl }[]) => void)[] = [];
  const clock = { now: 50_000 };
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', win);
  vi.stubGlobal('innerWidth', 1280); vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('HTMLElement', class { static [Symbol.hasInstance](x: unknown) { return !!x && (x as { nodeType?: number }).nodeType === 1; } });
  vi.stubGlobal('MutationObserver', class {
    constructor(changed: (records: { target: FakeEl }[]) => void) { observers.push(changed); }
    observe(target: FakeEl, options: unknown) { watched.push({ target, options }); }
  });
  vi.spyOn(performance, 'now').mockImplementation(() => clock.now);
  mountScreenFocus({ inMatch: () => o.inMatch ?? false });
  const press = (k: string) => win.fire('keydown', { key: k, ctrlKey: false, metaKey: false, altKey: false, isComposing: false });
  /** The game shows `to` and hides `from`, as `showScreen` does, and the browser reports both. */
  const go = (from: FakeEl, to: FakeEl) => {
    from.hidden = true; to.hidden = false;
    for (const changed of observers) changed([{ target: from }, { target: to }]);
  };
  return { page, win, menu, play, overlay, menuPlay, menuSettings, playBack, practice, watched, observers, clock, press, go, focus: () => page.activeElement?.id ?? null };
};
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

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
    it('walks: Esc, then Enter while PLAY is still folding away, and focus follows all the same', () => {
      const w = walk();
      w.menuPlay.focus();
      w.press('Enter');
      w.go(w.menu, w.play);
      expect(w.focus()).toBe('practice');
      // Esc: the menu comes up at once; PLAY folds away, on show but inert, its mark not yet set.
      w.press('Escape');
      w.menu.hidden = false; w.play.setAttribute('inert', '');
      for (const changed of w.observers) changed([{ target: w.menu }]);
      expect(w.focus()).toBe('menu-play');
      // Enter before the fold ends: PLAY is simply live again (no mark lifts); only the menu's is set.
      w.press('Enter');
      w.play.removeAttribute('inert'); w.menu.hidden = true;
      for (const changed of w.observers) changed([{ target: w.menu }]);
      expect(w.focus()).toBe('practice');
      w.press('Escape');
      w.go(w.play, w.menu);
      expect(w.focus()).toBe('menu-play');
    });
    it('walks: a fold that simply finishes moves focus nowhere', () => {
      const w = walk();
      w.menuPlay.focus();
      w.press('Enter');
      w.go(w.menu, w.play);
      w.press('Escape');
      w.menu.hidden = false; w.play.setAttribute('inert', '');
      for (const changed of w.observers) changed([{ target: w.menu }]);
      w.play.hidden = true; w.play.removeAttribute('inert');
      for (const changed of w.observers) changed([{ target: w.play }]);
      expect(w.focus()).toBe('menu-play');
    });
  });
  const mod = readFileSync(new URL('../src/app/screen-focus.ts', import.meta.url), 'utf8');

  it('walks: Enter on a menu key lands on the new screen\'s main key, Esc returns to the key that opened it', () => {
    const w = walk();
    // (opened from the menu's SECOND key, so "the key that opened it" is not just the menu's first)
    w.menuSettings.focus();
    w.press('Enter');
    w.go(w.menu, w.play);
    expect(w.focus()).toBe('practice');
    w.press('Escape');
    w.go(w.play, w.menu);
    expect(w.focus()).toBe('menu-settings');
    // The press stays the cause for two seconds (a hub that waits for the network), no longer.
    w.press('Enter');
    w.clock.now += KEY_INTENT_MS;
    w.go(w.menu, w.play);
    expect(w.focus()).toBe('practice');
    w.press('Escape');
    w.clock.now += KEY_INTENT_MS + 1;
    w.go(w.play, w.menu);
    expect(w.focus()).toBe('practice');
    // A match keeps the keyboard for the match.
    const match = walk({ inMatch: true });
    match.menuPlay.focus();
    match.press('Enter');
    match.go(match.menu, match.play);
    expect(match.focus()).toBe('menu-play');
  });
  it('watches only the screens themselves, and only their hidden mark: never the whole page', () => {
    const w = walk();
    // one observer, on the two screens and nothing else (not the body, not a scrim, not a key)
    expect(w.observers).toHaveLength(1);
    expect(w.watched).toEqual([
      { target: w.menu, options: { attributes: true, attributeFilter: ['hidden'] } },
      { target: w.play, options: { attributes: true, attributeFilter: ['hidden'] } },
    ]);
    // a screen added to the page later joins at the next key press, with the same narrow watch
    const late = makeEl('section'); late.className = 'screen'; late.hidden = true;
    w.page.body.append(late);
    w.press('Enter');
    expect(w.observers).toHaveLength(1);
    expect(w.watched.filter((x) => x.target === late)).toEqual([{ target: late, options: { attributes: true, attributeFilter: ['hidden'] } }]);
    expect(w.watched.every((x) => x.target.tag === 'section')).toBe(true);
    expect(mod).not.toMatch(/subtree: true/);
  });
  it('a pointer press drops the key press: the mouse has taken over', () => {
    const w = walk();
    w.menuPlay.focus();
    w.press('Enter');
    w.win.fire('pointerdown', {});
    w.go(w.menu, w.play);
    expect(w.focus()).toBe('menu-play'); // no ring was handed to a screen the mouse opened
    // and a screen opened with no key at all (a tap, the game itself) moves no focus either
    const tap = walk();
    tap.go(tap.menu, tap.play);
    expect(tap.focus()).toBeNull();
    // it hears the press before any key's own handler, and can never hold up a scroll
    expect(w.win.heard.filter((h) => h.name === 'pointerdown').map((h) => h.options)).toEqual([{ capture: true, passive: true }]);
  });
  it('keeps no timer and no frame loop for it', () => {
    expect(mod.slice(mod.indexOf('import '))).not.toMatch(/setTimeout|setInterval|requestAnimationFrame/);
  });
  it('main.ts only mounts it, with the same "in a match" answer the desktop keyboard gets', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/mountScreenFocus\(\{ inMatch: \(\) => !\$\('game'\)\.hidden \}\);/);
  });
});
