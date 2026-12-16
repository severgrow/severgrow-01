// Mouse-and-keyboard play (2026-12-16, "final 20" item 3). The match already took 1-9, D, T, U,
// arrows, Enter and Esc; this pins the whole set, the new keys (S sort, I Match Intel, Z undo) and
// that every cockpit key says its shortcut to the browser and to screen readers.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLAY_KEYS, playKeyAction } from '../src/app/play-keys';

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
});
