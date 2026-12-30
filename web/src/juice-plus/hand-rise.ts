// JUICE PASS 11: your turn arrives in the hand (docs/look/JUICE-PLUS.md). The turn-start light
// already travels across the fan (logic/turn-glow.ts); the cards you can PLAY also rise a hair on
// their own light's beat, and the rest stay down, so the wave says which cards are live.
//
// Why Web Animations and not CSS: each card's idle breath is its `animation` (scale), and a second
// CSS animation on the card would replace it. A WAAPI `translate` animation runs beside it, on the
// compositor, once, on the light's own ease-in-out, and `composite: 'add'` stacks it on a press instead of cancelling it.
import type { TurnGlowPlan } from '../logic/turn-glow.js';
import { letGoWhenDone } from '../ui/loop-handback.js';

export const HAND_RISE = Object.freeze({ px: 3, peak: 0.4 });

/** The light's own index cap (style.css `#hand .card:nth-child(n + 9) { --glow-i: 7 }`). */
const LAST_BEAT = 7;

export const riseFrames = (): Keyframe[] => [
  { translate: '0 0' },
  { translate: `0 -${HAND_RISE.px}px`, offset: HAND_RISE.peak },
  { translate: '0 0' },
];

export type Rise = { index: number; delayMs: number; durationMs: number };

/** Which cards rise and when: the playable ones, each on its light's beat, inside the glow's time. */
export const risePlan = (playable: readonly boolean[], glow: TurnGlowPlan): Rise[] =>
  playable.flatMap((live, index) => live
    ? [{ index, delayMs: glow.stepMs * Math.min(index, LAST_BEAT), durationMs: glow.cardMs }]
    : []);

/** Start the rise on the hand's playable cards (called inside glowHand's frame, after its checks). */
export function riseHand(hand: HTMLElement, glow: TurnGlowPlan): void {
  const cards = [...hand.querySelectorAll<HTMLElement>('.card')];
  for (const r of risePlan(cards.map((c) => c.classList.contains('playable')), glow)) {
    letGoWhenDone(cards[r.index]?.animate?.(riseFrames(), { duration: r.durationMs, delay: r.delayMs, easing: 'ease-in-out', composite: 'add' }) ?? null, 'none');
  }
}
