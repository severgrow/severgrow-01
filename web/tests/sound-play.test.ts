// PLAYFUL SOUND (owner, 2026-12-02: "make the bloom sounds more unpredictable: 50% of times how it
// is, but 50% the notes are randomised so they're creating different melodies. find another 3 tricks
// how to make the whole sound system a bit more creative and fun and apply").
//
// These are presentation only and decided by the game itself (its seed, the turn, the player), never
// by Math.random: the same Bloom replays with the same tune, and a test can pin it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { bloomMelody, countFigure, goldFigure, melodyKey } from '../src/logic/sound-play.js';
import { mainSource } from './helpers/main-source.js';

const root = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const keys = Array.from({ length: 400 }, (_, i) => melodyKey(1000 + i * 7, 3 + (i % 9), i % 2, 5));
const ladder = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('a Bloom\'s tune', () => {
  it('about half the Blooms climb the key as before; the other half play a tune of their own', () => {
    const tunes = keys.map((k) => bloomMelody(5, k));
    const plain = tunes.filter((t) => t.join() === ladder(5).join()).length;
    expect(plain / tunes.length).toBeGreaterThan(0.4);
    expect(plain / tunes.length).toBeLessThan(0.6);
    // many different tunes, not one alternative
    expect(new Set(tunes.map((t) => t.join())).size).toBeGreaterThan(40);
  });

  it('every tune is one note per tile, in the key\'s nine notes, never the same note twice running', () => {
    for (const n of [3, 4, 5, 6]) {
      for (const k of keys.slice(0, 120)) {
        const t = bloomMelody(n, k);
        expect(t).toHaveLength(n);
        for (const [i, step] of t.entries()) {
          expect(Number.isInteger(step) && step >= 0 && step <= 8, `${k}: ${t}`).toBe(true);
          if (i) expect(step, `${k}: ${t}`).not.toBe(t[i - 1]);
        }
      }
    }
  });

  it('a tune ends on its highest note, so the ring that follows always resolves upward', () => {
    for (const k of keys.slice(0, 200)) {
      const t = bloomMelody(5, k);
      expect(t.at(-1), `${t}`).toBe(Math.max(...t));
    }
  });

  it('the same Bloom always plays the same tune (a replay sounds like the game did)', () => {
    for (const k of keys.slice(0, 50)) expect(bloomMelody(4, k)).toEqual(bloomMelody(4, k));
    expect(readFileSync(root('../src/logic/sound-play.ts'), 'utf8')).not.toMatch(/Math\.random/);
  });

  it('trick 1: the sketch hums the tune: painting the Bloom and landing it use the same key', () => {
    const main = mainSource();
    expect(main).toMatch(/sound\.paint\(i, bloomTuneNow\(HUMAN, [^)]*\)\[i\]\)/);
    expect(main).toMatch(/sound\.bloomTile\(i, step\.tiles\.length, by === HUMAN, tune\[i\]\)/);
  });
});

describe('trick 2: a count is a little figure, not a ladder', () => {
  it('two notes up, one back, climbing: 0 2 1 3 2 4 ...', () => {
    expect(Array.from({ length: 10 }, (_, i) => countFigure(i))).toEqual([0, 2, 1, 3, 2, 4, 3, 5, 4, 6]);
    expect(countFigure(40)).toBe(8);
  });
});

describe('trick 3: a gold hex answers with one of three small figures, in turn', () => {
  it('a single tap, two rising notes, three rising notes: all ending on the top note', () => {
    const shapes = [0, 1, 2, 3].map(goldFigure);
    expect(shapes[0]).toHaveLength(1);
    expect(shapes[1]).toHaveLength(2);
    expect(shapes[2]).toHaveLength(3);
    expect(shapes[3]).toEqual(shapes[0]);
    for (const shape of shapes) {
      expect(shape.at(-1)!.down).toBe(0);
      for (let i = 1; i < shape.length; i++) {
        expect(shape[i]!.down).toBeLessThan(shape[i - 1]!.down);
        expect(shape[i]!.delay).toBeGreaterThan(shape[i - 1]!.delay);
      }
    }
  });
});
