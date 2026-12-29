// JUICE PASS 14: THE LAST CARDS OF THE DECK BUILD TENSION (owner, 2026-12-15; docs/look/JUICE-PLUS.md). The
// deck turned amber at five and the last card chimed, but the draws before it passed like any other.
// On /test, each draw that leaves 3, 2 or 0 cards gives a wood tap from the closing-in voice, a note
// higher and a little louder each time; the last card keeps its own chime (no tick on top of it); the
// draw that empties the deck adds a light buzz. Nothing ticks when the count rises (a new match).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DECK_TENSION, deckTension } from '../src/juice-plus/deck-tension.js';
import { SOUND_MOMENTS } from '../src/ui/sound-moments.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

describe('which draws tick', () => {
  it('3, 2 and 0 left tick; 1 left is the chime\'s', () => {
    expect(deckTension(4, 3)).not.toBeNull();
    expect(deckTension(3, 2)).not.toBeNull();
    expect(deckTension(2, 1)).toBeNull();
    expect(deckTension(1, 0)).not.toBeNull();
  });
  it('earlier draws, no change, a rising count or a first look stay quiet', () => {
    expect(deckTension(9, 8)).toBeNull();
    expect(deckTension(3, 3)).toBeNull();
    expect(deckTension(0, 40)).toBeNull();
    expect(deckTension(-1, 3)).toBeNull();
  });
  it('each tick is higher and louder than the one before', () => {
    const t = [deckTension(4, 3)!, deckTension(3, 2)!, deckTension(1, 0)!];
    for (let i = 1; i < t.length; i++) {
      expect(t[i]!.step).toBeGreaterThan(t[i - 1]!.step);
      expect(t[i]!.gain).toBeGreaterThan(t[i - 1]!.gain);
    }
    expect(Math.max(...t.map((x) => x.step))).toBeLessThanOrEqual(8);
  });
  it('only the draw that empties the deck buzzes, lightly', () => {
    expect(deckTension(4, 3)!.buzz).toBe(0);
    expect(deckTension(1, 0)!.buzz).toBe(DECK_TENSION.buzzMs);
    expect(DECK_TENSION.buzzMs).toBeLessThanOrEqual(24);
  });
});

describe('wiring', () => {
  it('the piles ask the switch and play the tick', () => {
    const src = read('../src/app/hand.ts');
    expect(src).toMatch(/juicePlusOn\(\)/);
    expect(src).toMatch(/deckTension\(/);
    expect(src).toMatch(/sound\.deckTick\(/);
  });
  it('the sound table names it, /test only', () => {
    const row = SOUND_MOMENTS.find((m) => m.id === 'deck.last-ticks');
    expect(row?.voice).toBe('closing');
    expect(row?.where).toMatch(/test/);
  });
});
