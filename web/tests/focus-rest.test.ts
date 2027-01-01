// THE LESSON'S HIGHLIGHT RESTS WHEN ITS TARGET IS STILL (2026-12-14). The loop that keeps the glow
// and the pointer on a lesson's target measured the page on every frame for as long as the lesson
// waited for the player. Measured on the first lesson (4x slower CPU): the page was busy 820–950 ms
// of every second while the player only read, because a frame asked for on every frame makes the
// page restyle every animation on the screen, and the measuring forces it to. The loop now stops
// once what it measures and what it has drawn have both held still, and starts again on any change.
import { describe, expect, it } from 'vitest';
import { createStillness, focusSignature, STILL_MS, STILL_MIN_FRAMES, GLANCES_MS, createGlances, wakesFocus, glideShare } from '../src/player/focus-rest.js';
import { AWAKE_LOOPS, RESTING_LOOPS } from '../src/ui/idle-sleep.js';

const box = (left: number, top = 10) => ({ left, top, right: left + 40, bottom: top + 60 });

// TIME, NOT FRAMES (desktop pass D7, 2026-12-16). The rest used to wait 20 frames: a third of a
// second at 60 a second, but a seventh of a second on a 144 Hz monitor. It now waits a third of a
// second at any refresh rate, and never on fewer than STILL_MIN_FRAMES frames.
const run = (still: ReturnType<typeof createStillness>, hz: number, frames: number, reading = 'a') => {
  const out: boolean[] = [];
  for (let i = 0; i < frames; i++) out.push(still.seen(reading, i * (1000 / hz)));
  return out;
};

describe('stillness', () => {
  it('asks for rest only after the same reading has held for a third of a second', () => {
    expect(STILL_MS).toBeGreaterThanOrEqual(330);
    expect(STILL_MS).toBeLessThanOrEqual(340);
    const out = run(createStillness(), 60, 40);
    expect(out.indexOf(true)).toBe(Math.ceil(STILL_MS / (1000 / 60)));
  });
  it('holds as long on a 144 Hz monitor as at 60 a second', () => {
    for (const hz of [60, 120, 144, 240]) {
      const first = run(createStillness(), hz, 200).indexOf(true);
      const ms = first * (1000 / hz);
      expect(ms).toBeGreaterThanOrEqual(STILL_MS);
      expect(ms).toBeLessThan(STILL_MS + 1000 / hz);
    }
  });
  it('one slow frame is not enough: it waits for a few frames as well', () => {
    expect(STILL_MIN_FRAMES).toBeGreaterThanOrEqual(3);
    const still = createStillness();
    expect(still.seen('a', 0)).toBe(false);
    for (let f = 2; f < STILL_MIN_FRAMES; f++) expect(still.seen('a', 2000 + f)).toBe(false);
    expect(still.seen('a', 2000 + STILL_MIN_FRAMES)).toBe(true);
  });
  it('any change starts the count again', () => {
    const still = createStillness(30);
    expect([still.seen('a', 0), still.seen('a', 16), still.seen('a', 33), still.seen('b', 50), still.seen('b', 66), still.seen('b', 75), still.seen('b', 83)])
      .toEqual([false, false, true, false, false, false, true]);
  });
  it('an edge that is written 658.6 and 658.7 in turn stands still; one that creeps on does not', () => {
    const at = (left: number) => focusSignature(box(left), box(left), false);
    const flips = createStillness(60);
    expect([0, 16, 33, 50, 66].map((t, i) => flips.seen(at(i % 2 ? 658.651 : 658.649), t))).toEqual([false, false, false, false, true]);
    const creeps = createStillness(60);
    expect([0, 16, 33, 50, 66, 83, 100, 116].some((t, i) => creeps.seen(at(100 + i * 0.1), t))).toBe(false);
  });
  it('waking forgets what was seen, so the same reading must hold again', () => {
    const still = createStillness(20);
    still.seen('a', 0); still.seen('a', 10);
    expect(still.seen('a', 20)).toBe(true);
    still.wake();
    expect(still.seen('a', 30)).toBe(false);
    expect(still.seen('a', 40)).toBe(false);
    expect(still.seen('a', 50)).toBe(true);
  });
  it('holds long enough to outlast a slide between two renders', () => {
    // Longer than the 280 ms the glow is held for a target that blinks out between two steps.
    expect(STILL_MS).toBeGreaterThan(280);
  });
});

describe('the glow glides the same at any refresh rate', () => {
  const glide = (share: number, hz: number, ms: number) => {
    let at = 0;
    for (let i = 0; i < Math.round((ms * hz) / 1000); i++) at += (100 - at) * glideShare(share, 1000 / hz);
    return at;
  };
  it('one 60 Hz frame takes exactly the share it names', () => {
    expect(glideShare(0.24, 1000 / 60)).toBeCloseTo(0.24, 10);
    expect(glideShare(0.08, 1000 / 60)).toBeCloseTo(0.08, 10);
  });
  it('a quarter of a second covers the same ground at 60, 144 and 240 Hz', () => {
    const at60 = glide(0.22, 60, 250);
    expect(Math.abs(glide(0.22, 144, 250) - at60)).toBeLessThan(0.01);
    expect(Math.abs(glide(0.22, 240, 250) - at60)).toBeLessThan(0.01);
    // Counted per frame instead, 144 Hz would have glided much further:
    expect(100 - 100 * 0.78 ** 36).toBeGreaterThan(at60 + 2);
  });
  it('a stalled frame catches up without overshooting, and no time is no move', () => {
    expect(glideShare(0.24, 500)).toBeLessThanOrEqual(1);
    expect(glideShare(0.24, 500)).toBeGreaterThan(0.99);
    expect(glideShare(0.24, 0)).toBe(0);
    expect(glideShare(1, 7)).toBe(1);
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
    expect(createStillness(1).seen(null, 0)).toBe(false);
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

// THE HAND-OVER TO IDLE SLEEP (2026-12-14). Twenty seconds after the last touch the idle sleep
// (ui/idle-sleep.ts) lets every endless decorative loop finish the beat it is on, one after the
// other over about six seconds. Each one ending woke the resting highlight for a third of a second:
// about 150 frames, once, on a lesson nobody was touching. A decorative loop only ever ends because
// the idle sleep ended it, and it had been running the whole time the highlight rested, so its end
// says nothing about where the target is.
describe('what wakes a resting highlight', () => {
  it('a decorative loop finishing its beat does not', () => {
    for (const name of ['hand-breath-a5', 'tutorial-glow-pulse', 'v075-dust', 'joined-home-breathe', 'lesson-beat-breath']) {
      expect(RESTING_LOOPS.has(name), name).toBe(true);
      expect(wakesFocus('animationend', name, RESTING_LOOPS), name).toBe(false);
    }
  });
  it('any other animation ending does: a card that has just landed may be the target', () => {
    expect(wakesFocus('animationend', 'card-deal-in', RESTING_LOOPS)).toBe(true);
    expect(wakesFocus('animationend', undefined, RESTING_LOOPS)).toBe(true);
    expect(wakesFocus('animationend', '', RESTING_LOOPS)).toBe(true);
    for (const name of AWAKE_LOOPS) expect(wakesFocus('animationend', name, RESTING_LOOPS), name).toBe(true);
  });
  it('a decorative loop STARTING still does: it starts because the game changed', () => {
    expect(wakesFocus('animationstart', 'hand-breath-a5', RESTING_LOOPS)).toBe(true);
  });
  it('a touch, a key, a scroll, a transition and a picture arriving always do', () => {
    for (const type of ['pointerdown', 'pointerup', 'keydown', 'scroll', 'transitionrun', 'transitionend', 'load']) {
      expect(wakesFocus(type, undefined, RESTING_LOOPS), type).toBe(true);
      expect(wakesFocus(type, 'hand-breath-a5', RESTING_LOOPS), type).toBe(true);
    }
  });
});
