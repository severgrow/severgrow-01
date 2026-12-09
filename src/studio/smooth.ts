// CONTENT STUDIO — A PREVIEW LOADS ON PURPOSE, THEN PLAYS SMOOTHLY (owner, 2026-12-10: "when generating
// clip and previewing it's ultra laggy at first. Make it load intentionally to load it up until smooth
// 60 video").
//
// What made it laggy: a clip started playing the moment its first board was photographed, while the
// other clips' boards were still being photographed on the same thread, and its first frames built
// every cache the painter keeps. So now nothing plays while anything loads: a clip is photographed,
// then WARMED (a few moments of it are drawn out of sight, ending included, which fills the caches and
// measures what one frame costs on this device), and only then played, at the rate that device holds.
//
// This file is the arithmetic of that, with no clock, no canvas and no page in it.

export type Rate = 60 | 30;

export const FRAME_MS: Readonly<Record<Rate, number>> = Object.freeze({ 60: 1000 / 60, 30: 1000 / 30 });
/** Of each frame, this much may go to drawing previews; the rest is the browser's own. */
export const DRAW_BUDGET: Readonly<Record<Rate, number>> = Object.freeze({ 60: 9, 30: 24 });

/** How many moments of a clip are drawn out of sight before it plays. */
export const WARM_POINTS = 10;
/** The first of them build the caches; they say nothing about a frame's real cost. */
const WARM_SKIP = 2;

/** The moments to warm: spread over the body, and at least three inside the ending (the planet). */
export const warmTimes = (clip: { durationMs: number; endFrom: number }): number[] => {
  const total = Math.max(1, clip.durationMs);
  const end = Math.max(0, Math.min(total, clip.endFrom));
  const tail = total - end;
  const inEnd = tail > total * 0.02 ? 3 : 0;
  const inBody = WARM_POINTS - inEnd;
  const out: number[] = [];
  const body = inEnd ? end : total;
  for (let i = 0; i < inBody; i++) out.push(Math.round((body * i) / inBody));
  for (let i = 0; i < inEnd; i++) out.push(Math.round(end + (tail * (i + 0.5)) / inEnd));
  return out;
};

/** What one frame costs on this device (ms), from a warm-up's frame times: a careful figure, not the best one. */
export const measuredCost = (frameMs: readonly number[]): number => {
  const real = frameMs.slice(WARM_SKIP);
  if (real.length < 3) return DRAW_BUDGET[30];
  const sorted = [...real].sort((a, b) => a - b);
  // the second-highest: one stray frame (a collection, another tab) does not decide the rate
  return sorted[sorted.length - 2]!;
};

/** The opened clip: 60 where a frame fits, 30 where it does not, and a smaller picture where even that does not. */
export const bigPlan = (costMs: number): { rate: Rate; width: 720 | 540 } => {
  if (costMs <= DRAW_BUDGET[60]) return { rate: 60, width: 720 };
  if (costMs <= DRAW_BUDGET[30]) return { rate: 30, width: 720 };
  return { rate: 30, width: 540 };
};

/** The gallery: every clip on screen at 60 if they fit; else at 30; else as many as fit, the rest keep their cover. */
export const galleryPlan = (costMs: number, onScreen: number): { rate: Rate; cards: number } => {
  if (onScreen <= 0) return { rate: 60, cards: 0 };
  const cost = Math.max(0.1, costMs);
  if (cost * onScreen <= DRAW_BUDGET[60]) return { rate: 60, cards: onScreen };
  return { rate: 30, cards: Math.max(1, Math.min(onScreen, Math.floor(DRAW_BUDGET[30] / cost))) };
};

/**
 * WHILE PLAYING, the page watches its own frames. A device that draws on its graphics chip finishes a
 * frame after the measurement above has ended, so the first plan can be too hopeful; what cannot lie is
 * how late the frames come. When more than a quarter of the last 45 came more than half a frame late,
 * the plan steps down one notch (and stays there until the next clip is loaded: no flapping).
 */
export const LATE = Object.freeze({ window: 45, share: 0.25, factor: 1.6 });
export const fallingBehind = (gapsMs: readonly number[], rate: Rate): boolean => {
  if (gapsMs.length < LATE.window) return false;
  const recent = gapsMs.slice(-LATE.window);
  const late = recent.filter((g) => g > FRAME_MS[rate] * LATE.factor).length;
  return late > LATE.window * LATE.share;
};
export const slowerBig = (plan: { rate: Rate; width: 720 | 540 }): { rate: Rate; width: 720 | 540 } | null =>
  plan.rate === 60 ? { rate: 30, width: plan.width } : plan.width === 720 ? { rate: 30, width: 540 } : null;
export const slowerGallery = (plan: { rate: Rate; cards: number }): { rate: Rate; cards: number } | null =>
  plan.rate === 60 ? { rate: 30, cards: plan.cards } : plan.cards > 1 ? { rate: 30, cards: Math.max(1, Math.floor(plan.cards / 2)) } : null;

/** Gallery previews rest after this long without a touch, a key or a scroll (the Planet rests the same way). */
export const REST_AFTER_MS = 45_000;
export const resting = (nowMs: number, lastInputMs: number): boolean => nowMs - lastInputMs >= REST_AFTER_MS;

/** How many clips' photographs are kept at once; the ones longest out of sight are let go first. */
export const ART_ROOM = 12;
/**
 * Which clips' photographs to let go. `held` is oldest-seen first; a clip near the screen is always kept.
 */
export const artToRelease = (held: readonly string[], near: ReadonlySet<string>, room: number = ART_ROOM): string[] => {
  let over = held.length - room;
  const out: string[] = [];
  for (const id of held) {
    if (over <= 0) break;
    if (near.has(id)) continue;
    out.push(id);
    over--;
  }
  return out;
};
