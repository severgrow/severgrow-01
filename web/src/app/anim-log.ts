// The animation pump's timeline. Moved out of main.ts unchanged and mounted where it used to run, so
// its two window listeners are added at the same point of the boot.
import type { AnimMark } from './shared.js';

/**
 * A precise, bounded timeline of the animation pump and every reveal boundary, with a
 * `performance.now()` stamp. It exists so a two-seat test can name the exact branch that leaked
 * instead of guessing (read it with `__severgrow.animLog()`). It never drives the game.
 */
export function mountAnimLog() {
  const animMarks: AnimMark[] = [];
  const ANIM_LOG_MAX = 4000;
  const animLog = (ev: string, data: Record<string, number | string | boolean> = {}): void => {
    animMarks.push({ t: Math.round(performance.now() * 10) / 10, ev, ...data });
    if (animMarks.length > ANIM_LOG_MAX) animMarks.splice(0, animMarks.length - ANIM_LOG_MAX);
  };
  // An exception anywhere in the pump (an animation target missing after a re-render, say) must be
  // visible, because in the old shape it left `pumping` true forever and the gate shut.
  window.addEventListener('error', (e) => animLog('window:error', { message: String((e as ErrorEvent).message ?? '').slice(0, 300) }));
  window.addEventListener('unhandledrejection', (e) =>
    animLog('window:unhandledrejection', { reason: String((e as PromiseRejectionEvent).reason).slice(0, 300) }),
  );
  return { animMarks, animLog };
}
