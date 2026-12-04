// Small skins polish (2026-12-03 pass): names a player (and a screen reader) can read, a failed save
// that says the right thing in the house's own words, and notes that never linger or float unstyled.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ONLINE } from '../../src/strings.js';

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), 'utf8');

describe('the unlock moment', () => {
  const src = read('../src/player/skin-unlock.ts');
  it('names the set as players know it, not by its code id', () => {
    expect(src).toContain("el.setAttribute('aria-label', SKIN_NAMES[skin]);");
    expect(src).not.toContain("el.setAttribute('aria-label', skin);");
  });
  it('a second unlock never inherits the first one\'s close timer', () => {
    const show = src.slice(src.indexOf('document.addEventListener(\'keydown\', onKey, true);'));
    expect(show).toMatch(/if \(timer\) clearTimeout\(timer\);\s*timer = setTimeout\(close, SKIN_UNLOCK_DWELL_MS\);/);
  });
});

describe('the skins pane', () => {
  const src = read('../src/online/skin-switch.ts');
  const css = read('../src/online/skin-switch.css');
  it('a failed planet save speaks about the land, in strings.ts', () => {
    expect(ONLINE.worldSkinNotSaved('Garden')).toBe('Not saved. Your land stays Garden.');
    expect(src).toContain('ONLINE.worldSkinNotSaved(SKIN_NAMES[skinChoice().mine])');
    expect(src).not.toMatch(/Not saved — the board stays/);
  });
  it('the note is styled like its sibling line', () => {
    expect(css).toMatch(/#world-skin-switch \.world-skin-locked,\s*#world-skin-switch \.world-skin-note \{/);
  });
  it('every row clears an old note when tapped, the board row too', () => {
    expect(src).toMatch(/button\.addEventListener\('click', \(\) => \{\s*if \(note\) note\.hidden = true;\s*chooseSkin\(\{ background: b\.id \}\);/);
  });
});

describe('the unlock moment and focus', () => {
  const src = read('../src/player/skin-unlock.ts');
  it('takes focus when it shows (a screen reader hears the set), and gives it back when it closes', () => {
    expect(src).toMatch(/before = document\.activeElement/);
    expect(src).toMatch(/node\.focus\?\.\(\{ preventScroll: true \}\)|el\.focus\?\.\(\{ preventScroll: true \}\)/);
    expect(src).toMatch(/back\.focus\?\.\(\{ preventScroll: true \}\)/);
  });
});
