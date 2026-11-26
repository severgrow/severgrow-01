import { describe, expect, it } from 'vitest';
import { CARDS_CSS } from '../src/player/cards.js';
import { INFORMATION_CSS } from '../src/player/information.js';

describe('the suit ink answers the step', () => {
  it('paints a separate ink layer with the same atlas crop as the card face', () => {
    expect(CARDS_CSS).toMatch(/\.futa04-card-art::after\s*\{[^}]*background-size:inherit;\s*background-position:inherit;/);
    expect(CARDS_CSS).not.toContain('var(--card-ink, 0)');
  });

  it('scopes the baked ink to unpicked numbered cards in the Throw hand', () => {
    for (const i of [0, 1, 2, 3]) {
      expect(CARDS_CSS).toContain(`[data-step='throw'] #hand:not(.waiting) .card.s${i}:not(.futa04-throw-picked) > .futa04-card-art::after { background-image:url(`);
    }
    expect(INFORMATION_CSS).toMatch(/\.card\.futa04-throw-picked[^}]*filter:\s*grayscale\(1\)/);
  });
});
