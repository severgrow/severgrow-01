// A HEAD START, TAKEN IN QUIET MOMENTS (2026-12-20). The globe has one piece of work that must never
// land on the Planet tap: building its third program (renderer.ts warmOverhang / collectOverhang).
// Asking the graphics system how a build went makes the page wait for it, and at the tap that wait
// was up to two seconds where graphics are drawn without a chip. So the work is split in two and
// each half is done when nothing else is going on:
//   1. START the build, which asks nothing and so never waits;
//   2. a while later, COLLECT it, which asks only once the browser says the build is over.
// A quiet moment is a short wait (clear of the menu's own arrival) and then the browser's own idle
// time where it has one (not the iPhone engine). Every wait is a single timer and there is a fixed,
// small number of them: nothing here repeats for ever, and the work can never break the page.
// Pinned by web/tests/planet-art-warm.test.ts.

/** Clear of the menu's own arrival before anything is started. */
export const QUIET_AFTER_MS = 1200;
/** With idle time to ask for: no later than this after the wait. */
export const QUIET_WITHIN_MS = 2000;
/** How long a started build is left alone before it is collected. */
export const COLLECT_AFTER_MS = 1500;
/** How many times collecting is tried while the browser says the build is still going. */
export const COLLECT_TRIES = 4;

export interface QuietWindow {
  requestIdleCallback?: (work: () => void, options?: { timeout: number }) => unknown;
  setTimeout: (work: () => void, ms?: number) => unknown;
}
const here = (): QuietWindow => window as unknown as QuietWindow;

/** Do `work` once, in a quiet moment at least `after` ms from now. */
export function whenQuiet(work: () => void, win: QuietWindow = here(), after = QUIET_AFTER_MS): void {
  const safe = () => { try { work(); } catch { /* a head start is only ever a head start */ } };
  win.setTimeout(() => {
    if (typeof win.requestIdleCallback === 'function') win.requestIdleCallback(safe, { timeout: QUIET_WITHIN_MS });
    else safe();
  }, after);
}

export interface HeadStart {
  /** Send the work off. Asks nothing. */
  start(): void;
  /** Take the result if it is there. False while it is still being made. */
  collect(): boolean;
}
/** Start in one quiet moment; collect in a later one, trying again a few times while it is not ready. */
export function headStart(art: HeadStart, win: QuietWindow = here()): void {
  whenQuiet(() => {
    art.start();
    let left = COLLECT_TRIES;
    const collect = () => whenQuiet(() => { if (!art.collect() && --left > 0) collect(); }, win, COLLECT_AFTER_MS);
    collect();
  }, win);
}
