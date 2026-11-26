import { describe, expect, it } from 'vitest';
import { CARDS_CSS, THROW_INK } from '../src/player/cards.js';
import { INFORMATION_CSS } from '../src/player/information.js';

describe('the suit ink answers the step', () => {
  it('leaves cream and neutral pixels intact while muting each printed suit', () => {
    const cream = [224, 211, 179];
    const neutral = [25, 24, 23];
    const suits = [[141, 174, 63], [156, 88, 149], [39, 130, 170], [172, 52, 38]];
    for (const [i, [r, g, b, offset]] of THROW_INK.entries()) {
      const mask = (pixel: number[]) => (r * pixel[0]! + g * pixel[1]! + b * pixel[2]!) / 255 + offset;
      expect(mask(cream)).toBeLessThanOrEqual(0);
      expect(mask(neutral)).toBeLessThanOrEqual(0);
      expect(mask(suits[i]!)).toBeGreaterThan(0.75);
    }
  });

  it('scopes the colour treatment to unpicked numbered cards in the Throw hand', () => {
    for (const i of [0, 1, 2, 3]) {
      expect(CARDS_CSS).toContain(`#hand:not(.waiting) .card.s${i}:not(.futa04-throw-picked) > .futa04-card-art::after { filter:url(#futasaku-throw-ink-${i})`);
    }
    expect(CARDS_CSS).not.toContain('var(--card-ink, 0)');
    expect(INFORMATION_CSS).toMatch(/\.card\.futa04-throw-picked[^}]*filter:\s*grayscale\(1\)/);
  });
});
