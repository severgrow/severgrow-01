// KEYS ARE DEALT INTO A SHEET (owner, 2026-12-13, detail 5 of the "Eight details").
//
// A sheet and everything on it used to appear as one block. Now the sheet lands first and its keys
// are dealt onto it one after another, like cards. A surface asks for it in its markup:
//
//   <section id="levels" data-ix-deal="#level-grid > *">     // which of its parts are the keys
//
// and the deal starts when that surface arrives through `enterSurface` (so it follows the same
// reduce-motion answer and the same beat as every other arrival). Capped at six: a long list is
// never made slower by it. The deal is paint only: every key is in place and tappable from the
// first frame, nothing is made inert, and once a key has arrived nothing of the animation remains.
import { INTERFACE_MOTION, neverStranded, onSurfaceEnter } from './interface-motion.js';

/** How many keys are dealt, the beat before the first, the beat between keys, and how far each travels. */
export const DEAL = Object.freeze({ cap: 6, first: 70, step: 45, travel: 5 });

/** When each dealt key starts, for a list of `count` keys on a surface that itself waits `base` ms. */
export const dealDelays = (count: number, base = 0): number[] =>
  Array.from({ length: Math.max(0, Math.min(count, DEAL.cap)) }, (_, i) => base + DEAL.first + i * DEAL.step);

const dealing = new WeakMap<HTMLElement, Animation[]>();

const deal = (surface: HTMLElement, base: number): void => {
  for (const old of dealing.get(surface) ?? []) old.cancel();
  dealing.delete(surface);
  const selector = surface.dataset.ixDeal;
  if (selector === undefined || surface.hidden) return;
  let keys: HTMLElement[];
  try {
    keys = [...surface.querySelectorAll<HTMLElement>(selector || ':scope > *')];
  } catch {
    return;
  }
  keys = keys.filter((key) => !key.hidden && key.getClientRects().length > 0).slice(0, DEAL.cap);
  const delays = dealDelays(keys.length, base);
  const dealt = keys.map((key, i) => key.animate(
    [{ opacity: 0, translate: `0 ${DEAL.travel}px` }, { opacity: 1, translate: '0 0' }],
    { duration: INTERFACE_MOTION.open, delay: delays[i]!, easing: INTERFACE_MOTION.easeOpen, fill: 'backwards' },
  ));
  dealing.set(surface, dealt);
  neverStranded(dealt, (delays.at(-1) ?? 0) + INTERFACE_MOTION.open);
};

let mounted = false;
/** Wire the deal to every arriving surface. Call once; a second call does nothing. */
export function mountDealtKeys(): void {
  if (mounted) return;
  mounted = true;
  // A microtask later: some surfaces paint their list in the same tick, just after they arrive.
  onSurfaceEnter((surface, delay) => {
    if (surface.dataset.ixDeal !== undefined) queueMicrotask(() => deal(surface, delay));
  });
}
