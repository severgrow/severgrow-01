// CONTENT STUDIO — NEW CLIPS ARE DEALT, LIKE THE GAME DEALS A HAND (owner, 2026-12-09, idea 8: "cards
// dealt into the gallery like the game deals"). The game's opening deal (app/session.ts `dealIn`):
// each card flies in from the deck, one beat (`MOTION.ack`) after the one before, over the human
// draw's length (`PINNED.humanDraw`), on the settle curve, with one deal take per card landing a touch
// firmer at the end. Here the deck is the Generate key. Finite: every flight ends, nothing loops.
// With Reduce Motion the clips are simply there, with the game's one "hand arrives" take.
import { EASE, MOTION, PINNED } from '../logic/motion.js';
import type { PaletteName, PlayOpts } from '../ui/recorded.js';

/** At most this many cards fly (and sound); the rest are simply there, as a long hand would be. */
export const DEAL_MAX = 10;

export type DealTiming = { delayMs: number; durationMs: number; soundAtS: number; gain: number };

/** The game's own deal timing for card `i` of `total` (app/session.ts), as plain numbers. */
export const dealTiming = (i: number, total: number): DealTiming => {
  const k = total > 1 ? Math.max(0, Math.min(1, i / (total - 1))) : 1;
  return {
    delayMs: i * MOTION.ack,
    durationMs: PINNED.humanDraw,
    soundAtS: (i * MOTION.ack + PINNED.humanDraw * 0.82) / 1000,
    gain: (0.78 + 0.22 * k) * (i === total - 1 ? 1.12 : 1),
  };
};

const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Deal `cards` in from `deck`. Resolves when the last one has landed. */
export const dealIn = (cards: readonly HTMLElement[], deck: HTMLElement, play: (name: PaletteName, opts?: PlayOpts) => void): Promise<void> => {
  if (!cards.length) return Promise.resolve();
  if (reduced() || typeof cards[0]!.animate !== 'function') {
    play('deal');
    return Promise.resolve();
  }
  const from = deck.getBoundingClientRect();
  const flying = cards.slice(0, DEAL_MAX);
  const flights = flying.map((card, i) => {
    const t = dealTiming(i, flying.length);
    const r = card.getBoundingClientRect();
    play('dealCard', { delay: t.soundAtS, gain: t.gain });
    const dx = from.left + from.width / 2 - (r.left + r.width / 2);
    const dy = from.top + from.height / 2 - (r.top + r.height / 2);
    const a = card.animate(
      [{ translate: `${dx}px ${dy}px`, scale: '0.42', rotate: `${(i % 2 ? 1 : -1) * 7}deg`, opacity: 0 }, { translate: '0 0', scale: '1', rotate: '0deg', opacity: 1 }],
      { duration: t.durationMs, delay: t.delayMs, easing: EASE.settle, fill: 'backwards' },
    );
    return a.finished.then(() => undefined, () => undefined);
  });
  return Promise.all(flights).then(() => undefined);
};
