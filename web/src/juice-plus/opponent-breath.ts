// JUICE PASS 10: the opponent's turn breathes (/test only; docs/JUICE-PLUS.md). While the bot or a
// remote player takes longer than a beat, the board used to hold perfectly still under WAIT. Now the
// opponent's home settles ONCE (a hair down and back) when their turn runs past a beat: a sign of
// life, never a loop. It listens to the turn rim (player/turn-rim.ts), which publishes only on change.
//
// One one-shot timer per opponent turn; skipped with motion off or the page hidden. `composite: 'add'`
// keeps it from fighting the tell (flourish `tell`), which moves the same home's `translate`.
import type { TurnRimState } from '../player/turn-rim.js';

export const OPP_BREATH = Object.freeze({ afterMs: 1400, ms: 1000, px: 1.5 });

export type OpponentBreathDeps = {
  readonly home: () => Element | null | undefined;
  readonly motionOn: () => boolean;
  readonly hidden: () => boolean;
};

export function mountOpponentBreath(deps: OpponentBreathDeps): (state: TurnRimState) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (state) => {
    clearTimeout(timer);
    timer = undefined;
    if (state !== 'opponent') return;
    timer = setTimeout(() => {
      timer = undefined;
      if (!deps.motionOn() || deps.hidden()) return;
      deps.home()?.animate?.(
        [{ translate: '0 0' }, { translate: `0 ${OPP_BREATH.px}px`, offset: 0.45 }, { translate: '0 0' }],
        { duration: OPP_BREATH.ms, iterations: 1, easing: 'ease-in-out', composite: 'add' },
      );
    }, OPP_BREATH.afterMs);
  };
}
