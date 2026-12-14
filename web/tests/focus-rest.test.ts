// THE LESSON'S HIGHLIGHT RESTS WHEN ITS TARGET IS STILL (2026-12-14). The loop that keeps the glow
// and the pointer on a lesson's target measured the page on every frame for as long as the lesson
// waited for the player. Measured on the first lesson (4x slower CPU): the page was busy 820–950 ms
// of every second while the player only read, because a frame asked for on every frame makes the
// page restyle every animation on the screen, and the measuring forces it to. The loop now stops
// once what it measures and what it has drawn have both held still, and starts again on any change.
import { describe, expect, it } from 'vitest';
import { createStillness, focusSignature, STILL_FRAMES, GLANCES_MS, createGlances } from '../src/player/focus-rest.js';

const box = (left: number, top = 10) => ({ left, top, right: left + 40, bottom: top + 60 });

describe('stillness', () => {
  it('asks for rest only after the same reading on enough frames in a row', () => {
    const still = createStillness();
    const out: boolean[] = [];
    for (let i = 0; i < STILL_FRAMES + 2; i++) out.push(still.seen('a'));
    expect(out.indexOf(true)).toBe(STILL_FRAMES);
  });
  it('any change starts the count again', () => {
    const still = createStillness(3);
    expect([still.seen('a'), still.seen('a'), still.seen('a'), still.seen('b'), still.seen('b'), still.seen('b'), still.seen('b')])
      .toEqual([false, false, false, false, false, false, true]);
  });
  it('waking forgets what was seen, so the same reading must hold again', () => {
    const still = createStillness(2);
    still.seen('a'); still.seen('a');
    expect(still.seen('a')).toBe(true);
    still.wake();
    expect(still.seen('a')).toBe(false);
    expect(still.seen('a')).toBe(false);
    expect(still.seen('a')).toBe(true);
  });
  it('holds long enough to outlast a slide between two renders', () => {
    // 20 frames is a third of a second at 60 a second: longer than the 280 ms the glow is held
    // for a target that blinks out of the page between two steps.
    expect(STILL_FRAMES * (1000 / 60)).toBeGreaterThan(280);
  });
});

describe('what counts as the same reading', () => {
  it('the same target, drawn where it is: the same', () => {
    expect(focusSignature(box(100), box(100), false)).toBe(focusSignature(box(100), box(100), false));
  });
  it('a glow still gliding to its target is not still', () => {
    expect(focusSignature(box(100), box(96.4), false)).not.toBe(focusSignature(box(100), box(100), false));
  });
  it('a target that moved a pixel is not the same', () => {
    expect(focusSignature(box(101), box(101), false)).not.toBe(focusSignature(box(100), box(100), false));
  });
  it('a glide that has all but arrived counts as arrived', () => {
    expect(focusSignature(box(100), box(100.02), false)).toBe(focusSignature(box(100), box(100), false));
  });
  it('an outline counts point by point', () => {
    const hex = (dx: number) => ({ ...box(0), polys: [[{ x: dx, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 9 }]] });
    expect(focusSignature(hex(0), hex(0), false)).toBe(focusSignature(hex(0), hex(0), false));
    expect(focusSignature(hex(0), hex(2), false)).not.toBe(focusSignature(hex(0), hex(0), false));
  });
  it('no target is a reading of its own, and a target being held for a moment is never still', () => {
    expect(focusSignature(null, null, false)).toBe(focusSignature(null, null, false));
    expect(focusSignature(null, box(100), true)).toBeNull();
    expect(createStillness(1).seen(null)).toBe(false);
  });
});

// Some things move a target without the page saying so: a flight run by the browser's own animation
// engine, a picture that arrives and pushes its neighbours. Nothing wakes a resting loop for those,
// so a loop that has just come to rest looks again a few times, further and further apart, and only
// then goes fully quiet. A page that truly stands still is left alone within three seconds.
describe('the looks a resting loop still takes', () => {
  it('are three, each twice as far as the last, and then none', () => {
    const glances = createGlances();
    expect([glances.next(), glances.next(), glances.next(), glances.next(), glances.next()]).toEqual([400, 800, 1600, null, null]);
  });
  it('are over within three seconds: after that a still page costs nothing', () => {
    expect(GLANCES_MS.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(3000);
    expect(GLANCES_MS.length).toBeLessThanOrEqual(4);
  });
  it('start over each time the loop comes to rest', () => {
    const glances = createGlances();
    glances.next();
    glances.next();
    glances.reset();
    expect(glances.next()).toBe(400);
  });
});
