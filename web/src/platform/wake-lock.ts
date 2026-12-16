// The screen stays awake while a Blitz clock runs (2026-12-16, "final 20" item 5). Practice Blitz
// and live duels share one clock (blitz/timer.ts), which announces itself with BLITZ_CLOCK_EVENT, so
// this listens to that alone. Nothing ticks: the browser drops the lock when the page hides, and one
// visibilitychange listener asks again when it comes back, only while a clock still runs.
import { BLITZ_CLOCK_EVENT } from '../logic/blitz-clock-event.js';
import type { BlitzClockSignal } from '../logic/blitz-clock-event.js';

type Sentinel = EventTarget & { release: () => Promise<void> };
type WakeLockApi = { request: (type: 'screen') => Promise<Sentinel> };

export const mountWakeLock = ({ nav = navigator, doc = document, win = window }: { nav?: Navigator; doc?: Document; win?: Window } = {}) => {
  const api = (nav as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
  if (!api?.request) return null;
  let want = false;
  let sentinel: Sentinel | null = null;
  let pending = false;

  const release = () => {
    const s = sentinel;
    sentinel = null;
    void s?.release().catch(() => {});
  };
  const acquire = async () => {
    if (!want || sentinel || pending || doc.hidden) return;
    pending = true;
    try {
      const s = await api.request('screen');
      if (!want || doc.hidden) void s.release().catch(() => {});
      else {
        sentinel = s;
        s.addEventListener('release', () => { if (sentinel === s) sentinel = null; });
      }
    } catch {
      // refused (battery saver, no user gesture yet, an iframe): the match plays on as before
    } finally {
      // No retry here: a refusal stays refused until the next clock start or return to the page.
      pending = false;
    }
  };

  win.addEventListener(BLITZ_CLOCK_EVENT, (event) => {
    want = !!(event as CustomEvent<BlitzClockSignal>).detail?.on;
    if (want) void acquire();
    else release();
  });
  doc.addEventListener('visibilitychange', () => { if (!doc.hidden) void acquire(); });
  return { held: () => !!sentinel };
};
