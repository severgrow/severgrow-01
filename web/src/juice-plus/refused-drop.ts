// JUICE PASS 4: A WRONG DROP ANSWERS BACK (owner, 2026-12-15; docs/look/JUICE-PLUS.md).
//
// A card released on a hex where it cannot go used to fly home in silence, so a player could not
// tell a refusal from a slip. Now it shakes its head (a few pixels sideways, once), then takes the
// usual flight home; the page adds the "no" sound and a light buzz. A release OFF the board is the
// player putting the card back: that stays silent, exactly as before.
import type { DragResolution } from '../logic/drag.js';

export const REFUSED = Object.freeze({
  /** How far the card shakes sideways, px. */
  shakePx: 5,
  /** The shake's share of time before the usual flight home begins, ms. */
  shakeMs: 150,
  durationMs: (flightMs: number): number => flightMs + REFUSED.shakeMs,
  /** The buzz: one light pulse, the same one a refused move already gives (app/play.ts). */
  buzzMs: 12,
});

/** True when releasing this gesture is a refusal: over a board hex that takes nothing. */
export const dropRefused = (
  res: Pick<DragResolution, 'commit' | 'openOptions' | 'hover' | 'hoverKey'> & { asTap?: boolean },
  committing: boolean,
): boolean =>
  committing && !res.commit && !res.openOptions && !res.asTap && res.hover === 'illegal' && res.hoverKey !== null;

/** The flight: a head-shake on the spot, then home (dx, dy) on the usual settle, fading as it lands. */
export const refusedFlight = (dx: number, dy: number, flightMs: number): Keyframe[] => {
  const total = REFUSED.durationMs(flightMs);
  const at = (ms: number) => +(ms / total).toFixed(4);
  const s = REFUSED.shakePx;
  const step = REFUSED.shakeMs / 4;
  return [
    { transform: 'translate(0px, 0px)', opacity: 1, offset: 0 },
    { transform: `translate(${-s}px, 0px)`, offset: at(step) },
    { transform: `translate(${s}px, 0px)`, offset: at(step * 2) },
    { transform: `translate(${-s * 0.6}px, 0px)`, offset: at(step * 3) },
    { transform: 'translate(0px, 0px)', offset: at(REFUSED.shakeMs) },
    { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`, opacity: 1, offset: at(REFUSED.shakeMs + flightMs * 0.82) },
    { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`, opacity: 0, offset: 1 },
  ];
};

/**
 * Flies a refused card home with the head-shake: the same card back the plain flight uses, from the
 * released ghost's box to its seat in the hand. One finite Web Animation; the node goes with it.
 */
export const flyRefused = (from: HTMLElement, to: HTMLElement, flightMs: number): void => {
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const d = document.createElement('div');
  d.className = 'flyer card back';
  Object.assign(d.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.body.appendChild(d);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  if (typeof d.animate !== 'function') { d.remove(); return; }
  const run = d.animate(refusedFlight(dx, dy, flightMs), { duration: REFUSED.durationMs(flightMs), easing: 'ease-out', fill: 'forwards' });
  const done = () => d.remove();
  run.addEventListener('finish', done, { once: true });
  run.addEventListener('cancel', done, { once: true });
};
