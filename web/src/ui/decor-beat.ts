/**
 * ONE BEAT FOR THE DECORATION (owner, 2026-12-27: "so it doesn't drain battery, make it hot and all that").
 *
 * What a waiting screen costs is not how much moves but how often: any one thing gliding, however slowly, has the phone
 * put the whole screen together again on every frame, 60 or 120 times a second (measured: the stars' five pixels a
 * second alone cost as much as everything together). So the endless decorative loops move in small steps, and all of
 * them on the SAME steps: 20 a second for what moves (a card's breath is a fifth of a pixel a step), 10 for
 * slow drifts. Between two steps nothing is drawn. The curve, the length and the stagger of every loop stay.
 *
 * How: the EFFECT gets `steps(n)` (the keyframes keep their own easing inside it), its length is rounded to whole steps
 * and its start to the common grid. One pass a moment after loops begin or wake; nothing ticks.
 *
 * Both engines (2026-12-27, the waiting Grow step, processor seconds a minute): Chromium 44 -> 17; WebKit 134 -> 92 while
 * drawing MORE smoothly (30 -> 46 frames a second on the measuring machine). Stepping only a part of the loops in WebKit
 * was worse than either: one smooth loop left over is enough to ask for every frame.
 */
import { loopName, onLoopResumed, restsWhenIdle } from './idle-sleep.js';

/** One step of a loop that visibly moves: three frames at 60 Hz. */
export const MOVE_STEP_MS = 50;
/** One step of a slow drift or glow; also the common grid (two of the steps above). */
export const SLOW_STEP_MS = 100;
/** A loop with a beat this long is a slow one... */
export const SLOW_FROM_MS = 4_000;
/** ...unless all it does happens in a short part of that beat. */
export const BURSTS: ReadonlySet<string> = new Set(['territory-heartbeat', 'amb-glint']);
/** The pass runs this long after the last loop began, clear of the moment that started it. */
export const SETTLE_MS = 400;

type Timing = { duration?: number | string | CSSNumericValue; delay?: number; easing?: string; iterations?: number };

/** A loop's timing on the beat, or null when it must stay as it is. Pure. */
export const onBeat = (t: Timing, name = ''): { duration: number; delay: number; easing: string } | null => {
  // a loop with an easing of its own over the whole beat (or one already on the beat) is left alone
  if (typeof t.duration !== 'number' || t.duration < SLOW_STEP_MS * 2 || (t.easing ?? 'linear') !== 'linear') return null;
  const step = t.duration >= SLOW_FROM_MS && !BURSTS.has(name) ? SLOW_STEP_MS : MOVE_STEP_MS, n = Math.round(t.duration / step);
  return { duration: n * step, delay: Math.round((t.delay ?? 0) / step) * step, easing: `steps(${n})` };
};

/** The nearest start on the common grid. Pure. */
export const gridStart = (start: number): number => Math.round(start / SLOW_STEP_MS) * SLOW_STEP_MS;

const offGrid = (start: number): boolean => Math.abs(gridStart(start) - start) > 0.01;

/** Put a running animation's start on the grid (at most 50 ms away). */
export const alignToBeat = (a: Animation): void => {
  if (a.playState !== 'running' || typeof a.startTime !== 'number') return;
  if (offGrid(a.startTime)) a.startTime = gridStart(a.startTime);
};

/** The easing of a one-off slow drift of `ms` (the stars' slide), and where along it a step really is. */
export const slideSteps = (ms: number): string => `steps(${Math.round(ms / SLOW_STEP_MS)})`;
export const steppedShare = (ms: number, atMs: number): number => (atMs >= ms ? 1 : Math.floor(atMs / SLOW_STEP_MS) * SLOW_STEP_MS / ms);

let ask: (() => void) | null = null;
/** Loops began or went on: bring them onto the beat in a moment. */
export const beatSoon = (): void => ask?.();

type Options = { doc?: Document; win?: Window };
export const mountDecorBeat = (o: Options = {}): (() => void) => {
  const doc = o.doc ?? document, win = o.win ?? doc.defaultView ?? window;
  if (typeof doc.getAnimations !== 'function') return () => undefined;
  const done = new WeakSet<Animation>();
  let timer = 0;
  const pass = () => {
    timer = 0;
    if (doc.hidden) return;
    // READ EVERYTHING, THEN WRITE: a timing read after a write restyles the page, once for every loop (measured: 20 in a row).
    const loops = doc.getAnimations().filter((a) => a.effect && restsWhenIdle(a)); // what carries information keeps its pace
    const plans = loops.filter((a) => !done.has(a)).map((a) => [a, onBeat(a.effect!.getTiming(), loopName(a))] as const);
    const starts = loops.map((a) => (typeof a.startTime === 'number' ? a.startTime : null));
    for (const [a, beat] of plans) {
      if (!beat) continue;
      try { a.effect!.updateTiming(beat); done.add(a); } catch { /* it keeps its own timing */ }
    }
    loops.forEach((a, i) => { const start = starts[i]!; if (done.has(a) && start !== null && offGrid(start)) a.startTime = gridStart(start); });
  };
  const soon = () => { win.clearTimeout(timer); timer = win.setTimeout(pass, SETTLE_MS); };
  const onStart = (e: Event) => { if ((e as AnimationEvent).animationName) soon(); };
  const onShow = () => { if (!doc.hidden) soon(); };
  doc.addEventListener('animationstart', onStart, { capture: true, passive: true });
  doc.addEventListener('visibilitychange', onShow, { passive: true });
  // A finger that held the hand's breath lets go: it starts again off the grid.
  win.addEventListener('pointerup', soon, { capture: true, passive: true });
  onLoopResumed(soon);
  ask = soon;
  return () => {
    doc.removeEventListener('animationstart', onStart, { capture: true });
    doc.removeEventListener('visibilitychange', onShow);
    win.removeEventListener('pointerup', soon, { capture: true });
    onLoopResumed(null);
    win.clearTimeout(timer);
    if (ask === soon) ask = null;
  };
};
