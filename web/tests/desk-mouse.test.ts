// The desktop mouse (Steam pass D2, 2026-12-16; docs/look/DESKTOP-STEAM.md): one hover language for every
// key, right-click as cancel with no browser menu inside the game, no stray text selection, and a
// FUTASAKU tooltip (the key's words and its key cap) in place of the browser's grey box.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KEEPS_BROWSER_MENU, keyCap, placeTip, tipContent } from '../src/app/desk-mouse';

const css = readFileSync(new URL('../src/app/desk-mouse.css', import.meta.url), 'utf8');
const strip = (s: string) => s.replace(/\/\*[^]*?\*\//g, '');

describe('desk mouse: tooltip words', () => {
  it('names keys the way a key cap reads', () => {
    expect(keyCap('Escape')).toBe('Esc');
    expect(keyCap('d')).toBe('D');
    expect(keyCap('?')).toBe('?');
    expect(keyCap(' ')).toBe('Space');
  });

  it('shows the title first, else the label, with every key cap', () => {
    expect(tipContent({ title: 'Take back your last move', label: 'Undo', keys: 'U Z' }))
      .toEqual({ words: 'Take back your last move', caps: ['U', 'Z'] });
    expect(tipContent({ title: null, label: 'Menu', keys: 'Escape' })).toEqual({ words: 'Menu', caps: ['Esc'] });
    expect(tipContent({ title: '  ', label: 'Draw pile: 61 cards', keys: 'D' })).toEqual({ words: 'Draw pile: 61 cards', caps: ['D'] });
    expect(tipContent({ title: 'Sorted by suit', label: null, keys: null })).toEqual({ words: 'Sorted by suit', caps: [] });
  });

  it('speaks to a mouse: "Tap" reads "Click"', () => {
    expect(tipContent({ title: 'Sorted by suit. Tap to sort by number.', label: null, keys: 'S' })?.words).toBe('Sorted by suit. Click to sort by number.');
    expect(tipContent({ title: null, label: 'Draw pile: 61 cards. tap to draw.', keys: null })?.words).toBe('Draw pile: 61 cards. click to draw.');
    expect(tipContent({ title: 'Tapestry', label: null, keys: null })?.words).toBe('Tapestry');
  });

  it('shows nothing when there is nothing to say', () => {
    expect(tipContent({ title: '', label: '', keys: '' })).toBeNull();
    expect(tipContent({ title: null, label: null, keys: null })).toBeNull();
  });
});

describe('desk mouse: tooltip placement', () => {
  const view = { w: 1440, h: 900 };
  const size = { w: 120, h: 30 };

  it('sits centred under a key near the top', () => {
    const p = placeTip({ left: 10, top: 6, right: 54, bottom: 50 }, size, view);
    expect(p.side).toBe('below');
    expect(p.y).toBeGreaterThan(50);
    expect(p.x).toBeGreaterThanOrEqual(8);
  });

  it('goes above a key near the bottom (the cockpit)', () => {
    const p = placeTip({ left: 700, top: 830, right: 760, bottom: 890 }, size, view);
    expect(p.side).toBe('above');
    expect(p.y + size.h).toBeLessThan(830);
    expect(p.x).toBe(730 - 60);
  });

  it("speaks beside a menu's full-width key, never across the key under it", () => {
    const p = placeTip({ left: 526, top: 380, right: 914, bottom: 430 }, size, view);
    expect(p.side).toBe('right');
    expect(p.x).toBeGreaterThan(914);
    expect(p.y + size.h / 2).toBe(405);
    // ...and goes back under it where the window has no room at its side.
    expect(placeTip({ left: 526, top: 380, right: 914, bottom: 430 }, { w: 540, h: 30 }, view).side).toBe('below');
  });

  it('never leaves the window at the sides', () => {
    expect(placeTip({ left: 1420, top: 400, right: 1440, bottom: 420 }, size, view).x).toBe(view.w - size.w - 8);
    expect(placeTip({ left: 0, top: 400, right: 20, bottom: 420 }, size, view).x).toBe(8);
  });
});

describe('desk mouse: right-click', () => {
  it('keeps the browser menu on fields, editable text, links and the invite code only', () => {
    for (const s of ['input', 'textarea', 'select', '[contenteditable', 'a[href]', '.online-code']) expect(KEEPS_BROWSER_MENU).toContain(s);
    expect(KEEPS_BROWSER_MENU).not.toContain('button');
  });

  it('the match cancels on a right-click and never opens its menu with it', () => {
    const src = readFileSync(new URL('../src/app/match-keys.ts', import.meta.url), 'utf8');
    const block = src.slice(src.indexOf("addEventListener('contextmenu'"));
    expect(block.length).toBeGreaterThan(0);
    const body = block.slice(0, block.indexOf('});'));
    expect(body).toContain('defaultPrevented');
    expect(body).toContain('cancelSel()');
    expect(body).not.toContain('hud-menu');
  });

  it('is wired from main.ts', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toContain('mountDeskMouse(');
  });
});

describe('desk mouse: the look', () => {
  it('every hover and the no-select rule live behind a mouse (hover and a fine pointer)', () => {
    const body = strip(css);
    const outside = body.replace(/@media \(hover: hover\) and \(pointer: fine\)\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, '');
    expect(outside).not.toMatch(/:hover/);
    expect(outside).not.toMatch(/user-select:\s*none/);
    expect(body).toMatch(/user-select:\s*none/);
  });

  it('a hovered key keeps the one material: no frame, no new fill, the light kit only', () => {
    const body = strip(css);
    const hover = [...body.matchAll(/([^{}]*:hover[^{}]*)\{([^{}]*)\}/g)].map((m) => m[2]!).join('\n');
    expect(hover).not.toMatch(/\bborder(-color)?\s*:/);
    expect(hover).not.toMatch(/\boutline\s*:/);
    expect(hover).not.toMatch(/\bfilter\s*:/);
    expect(hover).toMatch(/--lk-/);
  });

  it('fields, editable text and chat messages stay selectable; the invite code still selects whole', () => {
    const body = strip(css);
    const sel = body.match(/([^{}]*)\{[^{}]*user-select:\s*text/)?.[1] ?? '';
    for (const s of ['input', 'textarea', '[contenteditable', '.match-chat-text', '.world-chat-text']) expect(sel).toContain(s);
    const online = readFileSync(new URL('../src/online/online.css', import.meta.url), 'utf8');
    expect(online).toMatch(/\.online-code[^{]*\{[^}]*user-select:\s*all/);
  });

  it('the tooltip arrives and leaves on INTERFACE_MOTION and keeps still under reduced motion', () => {
    const body = strip(css);
    expect(body).toMatch(/#desk-tip[^{]*\{[^}]*transition:[^;]*var\(--ix-open\)/);
    expect(body).toMatch(/prefers-reduced-motion: reduce[^]*#desk-tip[^{]*\{[^}]*transition:\s*none/);
  });
});
