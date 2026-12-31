import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountKeyMark, walksKeys } from '../src/app/key-mark.js';

const key = (k: string, more = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...more });

const page = (inMatch = false) => {
  const classes = new Set<string>();
  const on: Record<string, (e: unknown) => void> = {};
  vi.stubGlobal('document', { documentElement: { classList: {
    add: (c: string) => classes.add(c),
    toggle: (c: string, want: boolean) => (want ? classes.add(c) : classes.delete(c)),
  } } });
  vi.stubGlobal('window', { addEventListener: (type: string, fn: (e: unknown) => void) => { on[type] = fn; } });
  mountKeyMark({ inMatch: () => inMatch });
  return { quiet: () => classes.has('keys-quiet'), press: (k: string) => on.keydown!(key(k)), tap: () => on.pointerdown!({}) };
};

afterEach(() => vi.unstubAllGlobals());

describe('the mark round a key belongs to somebody walking the keys (owner, 2026-12-31)', () => {
  it('Esc, Enter and letters never draw it', () => {
    const p = page();
    for (const k of ['Escape', 'Enter', ' ', 'f']) p.press(k);
    expect(p.quiet()).toBe(true);
  });
  it('Tab or an arrow shows it, the next click or tap hides it', () => {
    const p = page();
    p.press('Tab'); expect(p.quiet()).toBe(false);
    p.tap(); expect(p.quiet()).toBe(true);
    p.press('ArrowDown'); expect(p.quiet()).toBe(false);
    p.press('Escape'); expect(p.quiet(), 'still walking after Esc').toBe(false);
  });
  it('in a match the arrows are the board\'s; Tab still counts', () => {
    const p = page(true);
    p.press('ArrowLeft'); expect(p.quiet()).toBe(true);
    p.press('Tab'); expect(p.quiet()).toBe(false);
  });
  it('a chord walks nowhere', () => {
    expect(walksKeys(key('Tab', { altKey: true }), false)).toBe(false);
    expect(walksKeys(key('ArrowLeft', { metaKey: true }), false)).toBe(false);
  });
});
