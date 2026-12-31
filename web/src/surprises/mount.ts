// SMALL SURPRISES in a match (plan.ts says which and when, show.ts draws them). This part only listens: a turn of mine
// has opened, tiles were cut. It keeps no timer, and fetches the drawing the first time one is due.
import type { State } from '../../../src/engine/index.js';
import { newStartOnRoute } from '../switches.js';
import { atCut, atTurn, type Surprise } from './plan.js';
import type { Stage } from './show.js';

export type SurpriseHooks = Omit<Stage, 'game' | 'wrap'> & {
  /** Motion and light effects are on. */
  lively: () => boolean;
  /** The guided game being played (1-3), a later level's number, or 0. */
  level: () => number;
  /** No room for a surprise: Blitz, a card held, a sheet open. */
  busy: () => boolean;
  home: () => string;
};

export function mountSurprises(h: SurpriseHooks) {
  let seed = -1, turn = 0, slipped = false;
  const play = (what: Surprise | null, state: State): void => {
    const game = document.getElementById('game'), wrap = document.getElementById('board-wrap');
    if (!what || !game || !wrap || !h.lively() || document.hidden || state.result) return;
    void import('./show.js').then((show) => {
      if (game.hidden || document.hidden || (what !== 'slip' && h.busy())) return;
      const stage: Stage = { game, wrap, point: h.point, open: h.open, notes: h.notes };
      if (what === 'slip') show.slip(stage);
      else if (what === 'sky') show.sky(stage, state.seed, h.level());
      else show.hum(stage, h.home(), new Set(Object.entries(state.board).filter(([, t]) => t?.owner === 0).map(([key]) => key)));
    }, () => undefined);
  };
  const meet = (state: State): void => { if (state.seed !== seed) { seed = state.seed; turn = 0; slipped = false; } };
  return {
    /** A turn of mine opens. */
    turn(state: State): void {
      if (!newStartOnRoute()) return;
      meet(state);
      turn++;
      play(atTurn({ seed, level: h.level(), turn, left: state.deck.length }), state);
    },
    /** `tiles` fell; `mine`: they were mine. At most one slip a match. */
    cut(state: State, tiles: number, mine: boolean): void {
      if (!newStartOnRoute() || slipped) return;
      meet(state);
      const what = atCut({ seed, level: h.level(), turn, tiles, mine });
      if (what) slipped = true;
      play(what, state);
    },
  };
}
export type Surprises = ReturnType<typeof mountSurprises>;
