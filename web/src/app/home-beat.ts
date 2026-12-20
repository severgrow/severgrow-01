// One heartbeat on the active home, independent of its ambient motion. Moved out of main.ts unchanged
// and mounted where it used to run; the timers it keeps are its own.
import type { Player } from '../../../src/engine/index.js';
import type { BoardView } from '../ui/board.js';

export type HomeBeatHooks = {
  readonly board: BoardView;
  readonly motion: () => number;
  readonly timeScale: () => number;
};

export function mountHomeBeat(app: HomeBeatHooks) {
  const { board, motion, timeScale } = app;
  const homeBeatTimers = new WeakMap<SVGGElement, ReturnType<typeof setTimeout>>();
  /** One heartbeat on the active home, independent of its ambient motion. */
  function beatHome(p: Player) {
    const home = board.homeEls[p];
    if (!home || motion() === 0) return;
    clearTimeout(homeBeatTimers.get(home));
    if (home.classList.contains('turn-beat')) {
      home.classList.remove('turn-beat');
      void home.getBoundingClientRect();
    }
    home.classList.add('turn-beat');
    homeBeatTimers.set(home, setTimeout(() => {
      home.classList.remove('turn-beat');
      homeBeatTimers.delete(home);
    }, 900 * timeScale() + 50));
  }
  return { beatHome };
}
