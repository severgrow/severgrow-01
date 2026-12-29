// JUICE PASS 3: CARDS AND PILES ANSWER THE TOUCH (owner, 2026-12-15; docs/look/JUICE-PLUS.md). With the
// recorded sounds a touch on a card or a pile was silent: the card's pick only played on the lift
// (the click), a beat after the finger landed, and a drag never played it at all. On /test the
// finger's touch-down plays the card's own sound at once (the click then does not repeat it), and a
// pile you can use answers with a soft card tap. Nothing sounds where the touch cannot do anything.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TOUCH, touchKind, touchOnce } from '../src/juice-plus/touch-sound.js';
import { SOUND_MOMENTS } from '../src/ui/sound-moments.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

/** A fake element: `matches` is the list of selectors its closest() answers. */
const el = (matches: string[], disabled = false) => {
  const self = { disabled, getAttribute: (n: string) => (n === 'aria-disabled' && disabled ? 'true' : null), closest: (s: string) => (s.split(',').some((x) => matches.includes(x.trim())) ? self : null) };
  return self;
};
const live = { cards: true, piles: true };

describe('what a touch is', () => {
  it('a hand card while the hand is live is a card touch', () => {
    expect(touchKind(el(['#hand .card']), live)).toBe('card');
  });
  it('a usable pile is a pile touch', () => {
    expect(touchKind(el(['#deck']), live)).toBe('pile');
    expect(touchKind(el(['#discard']), live)).toBe('pile');
  });
  it('a disabled pile, a dead hand, or anything else is silent', () => {
    expect(touchKind(el(['#deck'], true), live)).toBeNull();
    expect(touchKind(el(['#hand .card']), { cards: false, piles: true })).toBeNull();
    expect(touchKind(el(['#deck']), { cards: true, piles: false })).toBeNull();
    expect(touchKind(el(['#board .hex-cell']), live)).toBeNull();
  });
});

describe('one sound per touch', () => {
  it('the click right after a touch does not play the pick again, once', () => {
    const once = touchOnce();
    once.touched(1000);
    expect(once.consume(1000 + 120)).toBe(true);
    expect(once.consume(1000 + 130)).toBe(false);
  });
  it('a click long after the touch (a held card) plays as usual', () => {
    const once = touchOnce();
    once.touched(1000);
    expect(once.consume(1000 + TOUCH.dedupeMs + 1)).toBe(false);
  });
  it('a click with no touch before it plays as usual (keyboard, tests)', () => {
    expect(touchOnce().consume(5)).toBe(false);
  });
  it('the pile tap is softer than a card pick', () => {
    expect(TOUCH.pileGain).toBeGreaterThan(0);
    expect(TOUCH.pileGain).toBeLessThan(1);
  });
});

describe('wiring', () => {
  it('the touch-down path asks the juice switch and the turn', () => {
    const src = read('../src/app/menu-keys.ts');
    expect(src).toMatch(/juicePlusOn\(\)/);
    expect(src).toMatch(/touchKind\(el,/);
    expect(src).toMatch(/sound\.cardTouch\(\)/);
    expect(src).toMatch(/sound\.pileTouch\(\)/);
  });
  it('the sound table names both moments, /test only', () => {
    for (const id of ['card.touch', 'pile.touch']) {
      const row = SOUND_MOMENTS.find((m) => m.id === id);
      expect(row?.voice, id).toBe('card');
      expect(row?.where, id).toMatch(/test/);
    }
  });
});
