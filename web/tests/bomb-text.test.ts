// The wording pass's quick look (logic/bomb-text.ts renameText) gives exactly bombText's result.
import { describe, expect, it } from 'vitest';
import * as strings from '../../src/strings.js';
import { bombText, renameText } from '../src/logic/bomb-text.js';

/** Every string reachable in the game's copy module (frozen objects, arrays, string-returning helpers left out). */
const allStrings = (v: unknown, out: string[] = [], seen = new Set<unknown>()): string[] => {
  if (typeof v === 'string') out.push(v);
  else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const x of Object.values(v)) allStrings(x, out, seen);
  }
  return out;
};

describe('renameText', () => {
  it('renames what bombText renames', () => {
    for (const s of ['Mega Bomb', 'MEGA BOMB!', 'Fruited!', 'fruited', 'Sprout one card', 'sprout', 'SPROUT', 'Fruit cards', 'a Fruit card', 'FRUIT', 'Fruit', 'fruit', 'Play a Fruit on it', 'Sprouting', 'Fruitful'])
      expect(renameText(s), s).toBe(bombText(s));
  });

  it('leaves alone what bombText leaves alone', () => {
    for (const s of ['', 'Grow', 'Bomb', 'Blast', 'Draw from the deck', 'Your turn', 'Mega  Bomb', 'MegaBomb', 'PlayFruit'])
      expect(renameText(s), s).toBe(bombText(s));
  });

  it('agrees with bombText on every string in the game copy', () => {
    const all = allStrings(strings);
    expect(all.length).toBeGreaterThan(300);
    expect(all.some((s) => /fruit|sprout/i.test(s))).toBe(true);
    for (const s of all) expect(renameText(s), s).toBe(bombText(s));
  });
});
