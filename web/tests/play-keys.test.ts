// Mouse-and-keyboard play (2026-12-16, "final 20" item 3). The match already took 1-9, D, T, U,
// arrows, Enter and Esc; this pins the whole set, the new keys (S sort, I Match Intel, Z undo) and
// that every cockpit key says its shortcut to the browser and to screen readers.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { escapeOpensMenu, PLAY_KEYS, playKeyAction } from '../src/app/play-keys';

const plain = { ctrlKey: false, metaKey: false, altKey: false };

describe('play keys', () => {
  it('maps each letter to one cockpit control, either case', () => {
    expect(playKeyAction({ key: 'd', ...plain })).toBe('deck');
    expect(playKeyAction({ key: 'D', ...plain })).toBe('deck');
    expect(playKeyAction({ key: 't', ...plain })).toBe('discard');
    expect(playKeyAction({ key: 'u', ...plain })).toBe('undo');
    expect(playKeyAction({ key: 'z', ...plain })).toBe('undo');
    expect(playKeyAction({ key: 's', ...plain })).toBe('sort');
    expect(playKeyAction({ key: 'i', ...plain })).toBe('intel');
    // Desktop pass D3: H (or ?) opens How to play, the pause menu's Rules key.
    expect(playKeyAction({ key: 'h', ...plain })).toBe('howto');
    expect(playKeyAction({ key: '?', ...plain })).toBe('howto');
  });

  it('leaves the browser its own shortcuts (Ctrl/Cmd/Alt) and unknown keys alone', () => {
    expect(playKeyAction({ key: 'z', ...plain, ctrlKey: true })).toBeNull();
    expect(playKeyAction({ key: 'd', ...plain, metaKey: true })).toBeNull();
    expect(playKeyAction({ key: 's', ...plain, altKey: true })).toBeNull();
    expect(playKeyAction({ key: 'q', ...plain })).toBeNull();
    expect(playKeyAction({ key: 'Enter', ...plain })).toBeNull();
  });

  it('each control names its keys for aria-keyshortcuts', () => {
    const byAction = Object.fromEntries(PLAY_KEYS.map((k) => [k.action, k.keys]));
    expect(byAction.deck).toEqual(['D']);
    expect(byAction.undo).toEqual(['U', 'Z']);
    expect(PLAY_KEYS.every((k) => k.selector.length > 0)).toBe(true);
  });

  it('the match listens through the shared map', () => {
    const src = readFileSync(new URL('../src/app/match-keys.ts', import.meta.url), 'utf8');
    expect(src).toContain('playKeyAction(');
    expect(src).toContain('labelPlayKeys(');
  });

  // Desktop: Esc with nothing left to cancel opens the match menu, as the phone's Back already does
  // (platform/app-back.ts presses #hud-menu). Anything picked is cancelled first.
  it('Esc opens the match menu only when nothing is picked', () => {
    const clear = { sel: { card: null, hex: null, kind: null }, bloomPick: [], inspectKey: null, cardPinned: false };
    expect(escapeOpensMenu(clear)).toBe(true);
    expect(escapeOpensMenu({ ...clear, sel: { ...clear.sel, card: 2 } })).toBe(false);
    expect(escapeOpensMenu({ ...clear, sel: { ...clear.sel, hex: '0,0' } })).toBe(false);
    expect(escapeOpensMenu({ ...clear, sel: { ...clear.sel, kind: 'sprout' } })).toBe(false);
    expect(escapeOpensMenu({ ...clear, bloomPick: ['0,0'] })).toBe(false);
    expect(escapeOpensMenu({ ...clear, inspectKey: '1,2' })).toBe(false);
    expect(escapeOpensMenu({ ...clear, cardPinned: true })).toBe(false);
  });

  it('the match menu key says Escape, and the match uses the rule', () => {
    const src = readFileSync(new URL('../src/app/match-keys.ts', import.meta.url), 'utf8');
    expect(src).toContain('escapeOpensMenu(');
    const keys = readFileSync(new URL('../src/app/play-keys.ts', import.meta.url), 'utf8');
    expect(keys).toMatch(/#hud-menu[^\n]*Escape|Escape[^\n]*#hud-menu/);
  });

  // The pause menu's key legend (mouse-and-keyboard computers only) lists every key the match
  // listens to, Esc included, so nothing is a secret.
  it('the pause legend shows every play key and Esc', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const legend = html.match(/<p class="gm-keys"[^]*?<\/p>/)?.[0] ?? '';
    const caps = [...legend.matchAll(/<kbd>([^<]+)<\/kbd>/g)].map((m) => m[1]);
    for (const { keys } of PLAY_KEYS) expect(caps).toContain(keys[0]);
    expect(caps).toContain('Esc');
  });
});
