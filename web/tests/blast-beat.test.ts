// THE BLAST WAITS, THEN DROPS (owner, 2026-12-31: "should have more waiting time and drop typa thing --- nothing too crazy but
// heavier impact feel").
import { describe, expect, it } from 'vitest';
import { BLAST_FLOOR, BLAST_HEIGHT, blastBeat, bombLook } from '../src/logic/blast-beat.js';
import { PINNED } from '../src/logic/motion.js';

describe('the beat', () => {
  it('rises, hangs, drops, stops, then the land goes ring by ring', () => {
    const b = blastBeat(1);
    expect(b.up).toBeLessThan(b.drop);
    expect(b.drop).toBeLessThan(b.hit);
    expect(b.drop - b.up, 'the wait is the longest part before the hit').toBeGreaterThan(b.up);
    expect(b.hit - b.drop, 'the drop is over before you can follow it').toBeLessThanOrEqual(150);
    expect(b.fallAt(0) - b.hit, 'everything stands still at contact').toBe(PINNED.blastStop);
    expect(b.fallAt(2) - b.fallAt(1)).toBe(PINNED.blastRing);
    expect(b.hold).toBeGreaterThan(b.fallAt(1));
  });
  it('nothing too crazy: the hit comes in under seven tenths, the biggest Blast ends inside the two seconds a cut may take', () => {
    expect(blastBeat(1).hit).toBeLessThanOrEqual(700);
    expect(blastBeat(1).hold).toBeLessThanOrEqual(1400);
    expect(blastBeat(9).hold).toBeLessThanOrEqual(PINNED.cutCap);
    expect(blastBeat(3).hold).toBeGreaterThan(blastBeat(1).hold);
  });
  it('Reduce motion: no rise and no drop; it lands at once and still holds the screen', () => {
    const b = blastBeat(1, true);
    expect([b.up, b.drop, b.hit]).toEqual([0, 0, 0]);
    expect(b.hold).toBeGreaterThanOrEqual(BLAST_FLOOR);
  });
});

describe('the two Bombs', () => {
  const b = blastBeat(1), looks = Array.from({ length: 61 }, (_, i) => bombLook(b.hit * i / 60, b));
  it('go up once and come down once, onto the tile', () => {
    const top = looks.reduce((n, l, i) => l.lift > looks[n]!.lift ? i : n, 0);
    looks.slice(1, top + 1).forEach((l, i) => expect(l.lift).toBeGreaterThanOrEqual(looks[i]!.lift));
    looks.slice(top + 1).forEach((l, i) => expect(l.lift).toBeLessThanOrEqual(looks[top + i]!.lift));
    expect(Math.max(...looks.map((l) => l.lift))).toBeLessThanOrEqual(BLAST_HEIGHT);
    expect(looks.at(-1)!.lift).toBeCloseTo(0);
    expect(looks.at(-1)!.scale).toBeCloseTo(1);
  });
  it('fall like weight: the second half of the drop covers far more than the first', () => {
    const at = (p: number) => bombLook(b.drop + (b.hit - b.drop) * p, b).lift;
    expect(at(0.5) - at(1)).toBeGreaterThan((at(0) - at(0.5)) * 4);
  });
  it('their shadow says how high they are: wide and faint up there, small and dark at the ground', () => {
    const high = bombLook(b.drop - 1, b), low = bombLook(b.hit, b);
    expect(high.shade).toBeGreaterThan(low.shade * 1.5);
    expect(low.dark).toBeGreaterThan(high.dark * 1.5);
  });
});
