// The desktop keyboard (Steam pass D3, docs/DESKTOP-STEAM.md): Esc is Back on every screen, arrows
// move between keys by where they sit, F toggles full screen. The rules are pure; the browser suite
// desk-keys proves them on the page.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { arrowDir, deskEscapeGoesBack, deskKeyAction, nextInDirection, sceneChanged, tabWrap, typingTarget } from '../src/app/desk-keys.js';

const box = (x: number, y: number, w = 100, h = 40) => ({ left: x, top: y, right: x + w, bottom: y + h });

describe('nextInDirection: the key the arrow points at', () => {
  // a menu column: PLAY, THE PLANET, SETTINGS
  const column = [box(0, 0), box(0, 60), box(0, 120)];
  it('down and up walk a column', () => {
    expect(nextInDirection(column[0]!, column, 'down')).toBe(1);
    expect(nextInDirection(column[1]!, column, 'down')).toBe(2);
    expect(nextInDirection(column[2]!, column, 'up')).toBe(1);
  });
  it('nothing further that way: no move (the column does not wrap)', () => {
    expect(nextInDirection(column[2]!, column, 'down')).toBe(-1);
    expect(nextInDirection(column[0]!, column, 'up')).toBe(-1);
    expect(nextInDirection(column[0]!, column, 'left')).toBe(-1);
  });
  it('a grid: right stays on the row, down stays in the column', () => {
    const grid = [box(0, 0), box(120, 0), box(240, 0), box(0, 60), box(120, 60), box(240, 60)];
    expect(nextInDirection(grid[0]!, grid, 'right')).toBe(1);
    expect(nextInDirection(grid[1]!, grid, 'down')).toBe(4);
    expect(nextInDirection(grid[5]!, grid, 'left')).toBe(4);
    expect(nextInDirection(grid[4]!, grid, 'up')).toBe(1);
  });
  it('prefers a key in line over a nearer one off to the side', () => {
    // from a wide key at the top, down: the wide key straight below, not the small one off the edge
    const from = box(0, 0, 300, 40);
    const keys = [from, box(320, 50, 40, 40), box(0, 110, 300, 40)];
    expect(nextInDirection(from, keys, 'down')).toBe(2);
  });
  it('two keys side by side under one: down goes to the one most in line', () => {
    const keys = [box(100, 0, 200, 40), box(0, 60, 190, 40), box(210, 60, 190, 40)];
    expect(nextInDirection(keys[0]!, keys, 'down')).toBe(1); // overlaps 90px vs 90px: the first wins ties
    const shifted = [box(160, 0, 200, 40), keys[1]!, keys[2]!];
    expect(nextInDirection(shifted[0]!, shifted, 'down')).toBe(2);
  });
});

describe('arrowDir and typing targets', () => {
  it('reads the four arrows; nothing else', () => {
    expect(arrowDir({ key: 'ArrowDown', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false })).toBe('down');
    expect(arrowDir({ key: 'ArrowLeft', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false })).toBe('left');
    expect(arrowDir({ key: 'Tab', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false })).toBeNull();
    // chords stay the browser's
    expect(arrowDir({ key: 'ArrowDown', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false })).toBeNull();
    expect(arrowDir({ key: 'ArrowDown', ctrlKey: false, metaKey: false, altKey: false, shiftKey: true })).toBeNull();
  });
  it('a field, a fader, a selector or the planet keep their own arrows and letters', () => {
    expect(typingTarget({ tagName: 'INPUT', type: 'text', role: null, inGroup: false, editable: false })).toBe(true);
    expect(typingTarget({ tagName: 'INPUT', type: 'range', role: null, inGroup: false, editable: false })).toBe(true);
    expect(typingTarget({ tagName: 'TEXTAREA', type: '', role: null, inGroup: false, editable: false })).toBe(true);
    expect(typingTarget({ tagName: 'CANVAS', type: '', role: null, inGroup: false, editable: false })).toBe(true);
    expect(typingTarget({ tagName: 'DIV', type: '', role: 'slider', inGroup: false, editable: false })).toBe(true);
    expect(typingTarget({ tagName: 'BUTTON', type: 'button', role: 'radio', inGroup: true, editable: false })).toBe(true);
    expect(typingTarget({ tagName: 'DIV', type: '', role: null, inGroup: false, editable: true })).toBe(true);
    expect(typingTarget({ tagName: 'BUTTON', type: 'button', role: null, inGroup: false, editable: false })).toBe(false);
    expect(typingTarget({ tagName: 'INPUT', type: 'checkbox', role: null, inGroup: false, editable: false })).toBe(false);
  });
});

describe('Esc as Back outside a match', () => {
  const calm = { inMatch: false, layerOpen: false, handled: false, typing: false };
  it('presses the screen back key when nothing else took the key', () => {
    expect(deskEscapeGoesBack(calm)).toBe(true);
  });
  it('never in a match (match-keys owns Esc there), never over an open window, never twice', () => {
    expect(deskEscapeGoesBack({ ...calm, inMatch: true })).toBe(false);
    expect(deskEscapeGoesBack({ ...calm, layerOpen: true })).toBe(false);
    expect(deskEscapeGoesBack({ ...calm, handled: true })).toBe(false);
    expect(deskEscapeGoesBack({ ...calm, typing: true })).toBe(false);
  });
});

describe('the single-letter desktop keys', () => {
  const k = (key: string, extra: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...extra });
  it('F toggles full screen; chords and other letters do nothing here', () => {
    expect(deskKeyAction(k('f'))).toBe('fullscreen');
    expect(deskKeyAction(k('F'))).toBe('fullscreen');
    expect(deskKeyAction(k('f', { ctrlKey: true }))).toBeNull();
    expect(deskKeyAction(k('f', { metaKey: true }))).toBeNull();
    expect(deskKeyAction(k('d'))).toBeNull();
  });
});

// Found in the D6 audit (2026-12-16): with Settings open, Tab walked out of the window onto the home
// menu's keys behind it. A window that says it is modal keeps Tab inside: past its last key Tab comes
// back to its first, Shift+Tab the other way, and a focus outside it (the page, a click on the glass)
// starts at its first key. Inside, the browser's own order stands.
describe('Tab stays inside an open window', () => {
  const [close, sound, keys] = ['close', 'sound', 'keys'];
  const stops = [close, sound, keys];
  it('past the last key, back to the first; before the first, round to the last', () => {
    expect(tabWrap(stops, keys, true, false)).toBe(close);
    expect(tabWrap(stops, close, true, true)).toBe(keys);
  });
  it('inside, between keys, the browser moves focus as always', () => {
    expect(tabWrap(stops, close, true, false)).toBeNull();
    expect(tabWrap(stops, keys, true, true)).toBeNull();
    expect(tabWrap(stops, sound, true, false)).toBeNull();
  });
  it('focus outside the window (or on the page itself) comes in at the first key, or the last with Shift', () => {
    expect(tabWrap(stops, 'menu-play', false, false)).toBe(close);
    expect(tabWrap(stops, null, false, true)).toBe(keys);
  });
  it('a window with no keys leaves Tab alone', () => {
    expect(tabWrap([], null, false, false)).toBeNull();
  });
  it('only a modal window, the topmost; after every other listener (a window with its own ring wins)', () => {
    const src = readFileSync(new URL('../src/app/desk-keys.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/const MODAL = '\[role="dialog"\]\[aria-modal="true"\]';/);
    expect(src).toMatch(/window\.addEventListener\('keydown', \(e\) => \{\s*if \(e\.key !== 'Tab'/);
    expect(src).toMatch(/if \(e\.defaultPrevented\) return;/);
  });
});

describe('wiring', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const back = readFileSync(new URL('../src/platform/app-back.ts', import.meta.url), 'utf8');
  const mod = readFileSync(new URL('../src/app/desk-keys.ts', import.meta.url), 'utf8');
  it('main.ts mounts it; it reuses the Android Back key finder (one rule for Back)', () => {
    expect(main).toMatch(/mountDeskKeys\(/);
    expect(back).toMatch(/export const screenBackKey/);
    expect(mod).toMatch(/screenBackKey/);
  });
  it('F does not collide with a match key', () => {
    const play = readFileSync(new URL('../src/app/play-keys.ts', import.meta.url), 'utf8');
    expect(play).not.toMatch(/keys: \[[^\]]*'F'/);
  });

  // Found in the browser: the board's idle tip (aria-hidden) changes its class on every key, which
  // read as "a window answered Esc" and kept Esc from leaving PLAY.
  it('a window closing, a card hiding or another screen coming up counts as answering Esc', () => {
    const menu = {}, play = {}, sheet = {};
    // Each mark is the list of parts wearing it (hidden, open, expanded), in page order.
    const parts = (n: number) => Array.from({ length: n }, () => ({}));
    const forty = parts(40), card = {}, menuKey = {};
    const at = (marks: unknown[][], shown: unknown[]) => ({ marks, shown });
    expect(sceneChanged(at([forty, [], []], [menu, play]), at([forty, [], []], [menu, play]))).toBe(false);
    expect(sceneChanged(at([forty, [], []], [menu, play, sheet]), at([[...forty, card], [], []], [menu, play]))).toBe(true);
    expect(sceneChanged(at([forty, [], []], [play]), at([forty, [], []], [menu]))).toBe(true);
    expect(sceneChanged(at([forty, [card], []], [menu]), at([forty, [], []], [menu]))).toBe(true);
    expect(sceneChanged(at([forty, [], [menuKey]], [menu]), at([forty, [], []], [menu]))).toBe(true);
  });
  // Found by territory-challenges on /test (2026-12-16): Esc closed the Planet's challenge window,
  // which hid that window and showed the tile bar in the same moment. The COUNT of hidden parts did
  // not move, so Esc also read as Back and left the Planet. Which parts are hidden is what counts.
  it('one part hiding while another shows still counts as answering Esc (same count, other parts)', () => {
    const planet = {}, challengeSheet = {}, tileBar = {}, rest = [{}, {}, {}];
    const before = { marks: [[...rest, tileBar], [], []], shown: [planet] };
    const after = { marks: [[...rest, challengeSheet], [], []], shown: [planet] };
    expect(before.marks[0]!.length).toBe(after.marks[0]!.length);
    expect(sceneChanged(before, after)).toBe(true);
  });
  it('the scene reads the parts themselves, not how many there are', () => {
    const src = readFileSync(new URL('../src/app/desk-keys.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/querySelectorAll\(m\)\.length/);
    expect(src).toMatch(/marks: MARKS\.map\(\(m\) => \[\.\.\.document\.querySelectorAll\(m\)\]\)/);
  });
  // Found by the release-gate Planet suite (2026-12-16): Esc on the Planet put down the selected tile
  // and, in the same press, Esc = Back left the Planet. A step back that only clears a selection
  // changes no window, so the page cannot see it: the part that answers Esc must say so itself.
  it('a part that answers Esc on its own marks the key answered (the Planet step back, its chat)', () => {
    const world = readFileSync(new URL('../src/online/world-view.ts', import.meta.url), 'utf8');
    const stepBack = world.slice(world.indexOf('// Escape steps back one layer'));
    expect(stepBack).toMatch(/else if \(this\.selected\) this\.deselect\(\);\s*else return;\s*event\.preventDefault\(\);\s*event\.stopPropagation\(\);/);
    const chat = readFileSync(new URL('../src/online/territory-chat.ts', import.meta.url), 'utf8');
    expect(chat).toMatch(/event\.key === 'Escape' && this\.open\) \{ event\.preventDefault\(\); this\.setOpen\(false\);/);
  });
  it('decoration reacting to a key never counts: parts inside aria-hidden are not counted, and no page watcher', () => {
    const src = readFileSync(new URL('../src/app/desk-keys.ts', import.meta.url), 'utf8');
    expect(src).toContain(':not([aria-hidden="true"] *)');
    expect(src).not.toContain('MutationObserver');
  });
});
