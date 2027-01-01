// The key under the corner mark (owner, 2026-12-31): sign in from the first screen a new device sees, or your name.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cornerPlace, cornerSays, firstGameNow } from '../src/accounts/corner-key.js';
import type { CornerFacts } from '../src/accounts/corner-key.js';
import { MENU } from '../../src/strings.js';

const facts = (f: Partial<CornerFacts>): CornerFacts => ({ mark: true, play: false, firstGame: false, key: true, busy: false, name: null, ...f });

describe('the key under the corner mark', () => {
  it('PLAY says SIGN IN, or the player by name', () => {
    expect(cornerSays(facts({ play: true }))).toBe(MENU.login);
    expect(cornerSays(facts({ play: true, name: 'RYK' }))).toBe('RYK');
  });
  it('the first games offer the way in, so nobody plays them twice for want of signing in', () => {
    expect(cornerSays(facts({ firstGame: true }))).toBe(MENU.login);
    expect(cornerSays(facts({ firstGame: true, name: 'RYK' }))).toBeNull();
  });
  it('no other match has a word in its header, and without the mark there is no key', () => {
    expect(cornerSays(facts({}))).toBeNull();
    expect(cornerSays(facts({ name: 'RYK' }))).toBeNull();
    expect(cornerSays(facts({ mark: false, play: true }))).toBeNull();
  });
  it('a hint or the bulb in a later match lights the same lamp, and that is not a first game', () => {
    for (const level of [1, 2, 3]) expect(firstGameNow('mine', level)).toBe(true);
    for (const level of [4, 7, 10, 50, null]) expect(firstGameNow('hint', level)).toBe(false);
    expect(firstGameNow(undefined, 1)).toBe(false);
  });
  it('is never a dead key: none where the menu has none, none while a sign-in is on its way', () => {
    expect(cornerSays(facts({ key: false, play: true }))).toBeNull();
    expect(cornerSays(facts({ busy: true, firstGame: true }))).toBeNull();
  });
  it('sits under the mark on a phone, one target with it, and beside it where the header is wide or the screen low', () => {
    const phone = cornerPlace({ w: 390, h: 844 }, { left: 315, right: 384, top: 16, bottom: 38 });
    expect(phone).toEqual({ beside: false, right: 6, top: 12, height: 56, width: 69 });
    for (const [w, h] of [[844, 390], [1440, 900], [768, 1024]]) {
      const p = cornerPlace({ w: w!, h: h! }, { left: w! - 63, right: w! - 6, top: 16, bottom: 34 });
      expect(p.beside).toBe(true);
      expect(p.right).toBe(75);
      expect(p.height).toBeGreaterThanOrEqual(44);
    }
  });
  it('is the one sign-in key pressed again, not a second way in', () => {
    const src = readFileSync(new URL('../src/accounts/corner-key.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/menuKey\.click\(\)/);
    expect(src).not.toMatch(/openEmail|start\(|setInterval|requestAnimationFrame\(function/);
  });
});
