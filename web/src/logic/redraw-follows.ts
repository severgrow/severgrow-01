// Does another whole-page redraw certainly follow in the same moment, before anything can reach the
// screen? (performance pass, 2026-12-05). The animation run (app/anim-player.ts `pump`) plays its
// steps back to back: between two steps it only waits on an already-settled promise, so nothing is
// painted, and it ends with a redraw of its own. A step that only settles the board (a 'sync' step)
// therefore need not redraw when one of these follows at once:
//   - the run's closing redraw: it was the last step, nothing new was queued, and no live online
//     turn holds the board for its readable beat first;
//   - a next step that redraws first thing: another settle, or the turn hand-over. Not while the run
//     is paused (it waits there, so the screen must be current) or skipped to the end.
// Every other next step animates, measures the page or waits before it redraws, so it needs the
// board drawn now.
import type { Step } from './anim.js';

export type RedrawFollowsInput = {
  /** The step is being played by the animation run (not on its own). */
  readonly inPump: boolean;
  /** The kind of the next queued step, or null when the queue is empty. */
  readonly next: Step['k'] | null;
  /** More steps were queued while this one played (the run goes on). */
  readonly pumpWanted: boolean;
  /** A live online turn: the board holds for a readable beat before the closing redraw. */
  readonly liveReveal: boolean;
  /** The run is paused: it waits before the next step. */
  readonly paused: boolean;
  /** Speed is "skip": the run jumps to the end instead of playing the next step. */
  readonly instant: boolean;
};

export function redrawFollows(o: RedrawFollowsInput): boolean {
  if (!o.inPump) return false;
  if (o.next === null) return !o.pumpWanted && !o.liveReveal;
  return (o.next === 'sync' || o.next === 'turn') && !o.paused && !o.instant;
}

// THE TAP THAT STARTS A RUN (2026-12-20). A move is accepted, its steps are queued, the page is
// redrawn, and the animation run starts — whose first step, for a card taken from a pile, shows the
// pile without that card first thing, redrawing the whole page again before anything has reached
// the screen. So for that one case the tap may leave the page to the run. Only for my own draw:
// every other first step animates from, measures or waits on the page the tap's redraw produced.
// Never when the run cannot play its first step at once: it is already playing earlier steps, it is
// paused, or Speed is "skip". (The caller still redraws if the step turns out not to have played.)
export type FirstStepInput = {
  /** The first step of the move just queued (its kind, and whether it is the player's own), or null. */
  readonly first: { readonly k: Step['k']; readonly mine: boolean } | null;
  /** A run is already playing, or steps were already waiting: these steps wait their turn. */
  readonly runBusy: boolean;
  /** The run is paused: it waits before its first step. */
  readonly paused: boolean;
  /** Speed is "skip": the run jumps to the end instead of playing the step. */
  readonly instant: boolean;
};

export function firstStepRedraws(o: FirstStepInput): boolean {
  return o.first !== null && o.first.k === 'draw' && o.first.mine && !o.runBusy && !o.paused && !o.instant;
}
