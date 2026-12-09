// CONTENT STUDIO — a preview is loaded on purpose, then plays smoothly (owner, 2026-12-10: "ultra laggy
// at first. Make it load intentionally to load it up until smooth 60 video").
import { describe, expect, it } from 'vitest';
import {
  DRAW_BUDGET, FRAME_MS, LATE, REST_AFTER_MS, WARM_POINTS, artToRelease, bigPlan, fallingBehind, galleryPlan, measuredCost, resting, slowerBig, slowerGallery, warmTimes,
} from '../../src/studio/smooth.js';

describe('how fast a device may play', () => {
  it('reads a device from its warm-up frames, ignoring the first ones (they fill the caches)', () => {
    expect(measuredCost([400, 90, 4, 5, 4, 6, 5, 4, 30])).toBe(6);
    // too few frames to say: assume the slow side, never the fast one
    expect(measuredCost([3])).toBe(DRAW_BUDGET[30]);
    expect(measuredCost([])).toBe(DRAW_BUDGET[30]);
  });

  it('plays the opened clip at 60 when a frame fits, at 30 when it does not, and smaller when even that is too much', () => {
    expect(bigPlan(4)).toEqual({ rate: 60, width: 720 });
    expect(bigPlan(DRAW_BUDGET[60])).toEqual({ rate: 60, width: 720 });
    expect(bigPlan(DRAW_BUDGET[60] + 0.5)).toEqual({ rate: 30, width: 720 });
    expect(bigPlan(DRAW_BUDGET[30] + 1)).toEqual({ rate: 30, width: 540 });
  });

  it('plays as many gallery clips as the device holds, never fewer than one', () => {
    expect(galleryPlan(1, 7)).toEqual({ rate: 60, cards: 7 });
    // seven do not fit in a 60th of a second, but they do in a 30th
    expect(galleryPlan(3, 7)).toEqual({ rate: 30, cards: 7 });
    // a slow device: the ones that fit play, the rest keep their cover
    expect(galleryPlan(8, 7)).toEqual({ rate: 30, cards: 3 });
    expect(galleryPlan(60, 4)).toEqual({ rate: 30, cards: 1 });
    expect(galleryPlan(2, 0)).toEqual({ rate: 60, cards: 0 });
  });

  it('the budgets leave the browser room inside each frame', () => {
    expect(DRAW_BUDGET[60]).toBeLessThan(FRAME_MS[60] * 0.6);
    expect(DRAW_BUDGET[30]).toBeLessThan(FRAME_MS[30] * 0.8);
  });

  it('notices a device that is not keeping up: many late frames, not one', () => {
    const onTime = Array.from({ length: LATE.window }, () => FRAME_MS[60]);
    expect(fallingBehind(onTime, 60)).toBe(false);
    // one dropped frame is nothing
    expect(fallingBehind([...onTime.slice(1), 50], 60)).toBe(false);
    // a third of them late: it cannot hold 60
    const struggling = onTime.map((g, i) => (i % 3 === 0 ? 34 : g));
    expect(fallingBehind(struggling, 60)).toBe(true);
    // the same gaps are exactly on time for 30
    expect(fallingBehind(onTime.map(() => 34), 30)).toBe(false);
    // too little seen to say
    expect(fallingBehind([80, 80, 80], 60)).toBe(false);
  });

  it('steps down one notch at a time, and stops at the bottom', () => {
    expect(slowerBig({ rate: 60, width: 720 })).toEqual({ rate: 30, width: 720 });
    expect(slowerBig({ rate: 30, width: 720 })).toEqual({ rate: 30, width: 540 });
    expect(slowerBig({ rate: 30, width: 540 })).toBeNull();
    expect(slowerGallery({ rate: 60, cards: 4 })).toEqual({ rate: 30, cards: 4 });
    expect(slowerGallery({ rate: 30, cards: 4 })).toEqual({ rate: 30, cards: 2 });
    expect(slowerGallery({ rate: 30, cards: 2 })).toEqual({ rate: 30, cards: 1 });
    expect(slowerGallery({ rate: 30, cards: 1 })).toBeNull();
  });
});

describe('warming a clip up', () => {
  it('draws moments across the whole clip, and inside its ending', () => {
    const times = warmTimes({ durationMs: 20_000, endFrom: 16_000 });
    expect(times.length).toBe(WARM_POINTS);
    expect(times[0]).toBe(0);
    expect(times.every((t) => t >= 0 && t <= 20_000)).toBe(true);
    expect(times.filter((t) => t > 16_000).length).toBeGreaterThanOrEqual(3);
    expect(times.filter((t) => t < 16_000).length).toBeGreaterThanOrEqual(5);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });

  it('a clip with no ending of its own is still warmed end to end', () => {
    const times = warmTimes({ durationMs: 9_000, endFrom: 9_000 });
    expect(times.length).toBe(WARM_POINTS);
    expect(Math.max(...times)).toBeLessThanOrEqual(9_000);
    expect(new Set(times).size).toBe(WARM_POINTS);
  });
});

describe('previews rest', () => {
  it('after 45 s without a touch, and not before', () => {
    expect(REST_AFTER_MS).toBe(45_000);
    expect(resting(100_000, 100_000 - 44_999)).toBe(false);
    expect(resting(100_000, 100_000 - 45_000)).toBe(true);
  });
});

describe('which previews are kept in memory', () => {
  it('keeps everything while there is room', () => {
    expect(artToRelease(['a', 'b', 'c'], new Set(['a']), 8)).toEqual([]);
  });

  it('lets go of the ones longest out of sight first, and never one that is near the screen', () => {
    // oldest first
    const held = ['a', 'b', 'c', 'd', 'e'];
    expect(artToRelease(held, new Set(['a', 'e']), 3)).toEqual(['b', 'c']);
    // everything near the screen is kept even when that is more than the room
    expect(artToRelease(held, new Set(held), 3)).toEqual([]);
  });
});
