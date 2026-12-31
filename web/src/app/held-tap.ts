// NEVER LOSE A TAP (AAA pass item 7, owner 2026-12-16): a pile tapped while the opponent's turn is
// still on screen is held for a moment (logic/held-tap.ts) and plays the instant the turn opens.
//
// How: a disabled button swallows the click, but the PRESS still reaches the page (Chromium and
// WebKit both deliver pointerdown to a disabled button's content). This listens to that press, keeps
// the tap, and lights the pile softly so the player sees it was heard. After every redraw of the
// piles, `settle()` either clicks the now-open pile (an ordinary click, so the pile's own handler
// makes every check it always makes) or lets the tap go. Nothing is skipped and no clock runs: the
// light fades on its own (held-tap.css) and the tap is decided at the next redraw.
import './held-tap.css';
import { holdsTap, settleHeldTap, type HeldPile, type HeldTap, type TapMoment } from '../logic/held-tap.js';

export type HeldTapHooks = {
  /** The page's answer at the moment of the tap; whether the pile is shut is read from the pile. */
  readonly moment: () => Omit<TapMoment, 'pileShut'>;
  /** The match the tap belongs to: a tap never crosses into another match. */
  readonly match: () => unknown;
  readonly now?: () => number;
  /** A shut pile was pressed and nothing is coming that would open it: say why (bloom-paint.ts sayWhyPile). */
  readonly shut?: (pile: HeldPile) => void;
};

const PILES: readonly HeldPile[] = ['deck', 'discard'];

export function mountHeldTap(hooks: HeldTapHooks) {
  const now = hooks.now ?? (() => performance.now());
  let held: HeldTap | null = null;
  // Two names for one light, so a second tap restarts its fade without a forced layout.
  let flip = false;
  const pileEl = (pile: HeldPile) => document.getElementById(pile) as HTMLButtonElement | null;

  const light = (pile: HeldPile | null) => {
    for (const id of PILES) {
      const el = pileEl(id);
      if (!el) continue;
      if (id === pile) {
        flip = !flip;
        el.dataset.tapHeld = flip ? 'a' : 'b';
      } else if (el.dataset.tapHeld) delete el.dataset.tapHeld;
    }
  };

  /** Keep a tap on a shut pile when the opponent's turn is what shuts it. A later tap replaces it. */
  const hold = (pile: HeldPile): boolean => {
    const el = pileEl(pile);
    if (!el || !holdsTap({ ...hooks.moment(), pileShut: el.disabled || !!el.hidden })) return false;
    held = { pile, at: now(), match: hooks.match() };
    light(pile);
    return true;
  };

  /** Called after every redraw of the piles. */
  const settle = () => {
    if (!held) return;
    const el = pileEl(held.pile);
    const verdict = settleHeldTap(held, now(), !!el && !el.disabled && !el.hidden, hooks.match());
    if (verdict === 'wait') return;
    const pile = held.pile;
    held = null;
    light(null);
    if (verdict !== 'fire') return;
    // After the redraw that opened it, never inside it: the pile's handler may draw the board again.
    queueMicrotask(() => {
      const b = pileEl(pile);
      if (b && !b.disabled) b.click();
    });
  };

  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const pile = (e.target as Element | null)?.closest?.('#deck, #discard') as HTMLButtonElement | null;
    // An open pile takes its own click; only a shut one needs the tap kept.
    if (!pile || !pile.disabled) return;
    if (!hold(pile.id as HeldPile)) hooks.shut?.(pile.id as HeldPile);
  }, { capture: true, passive: true });

  return { hold, settle, held: (): HeldTap | null => held };
}
