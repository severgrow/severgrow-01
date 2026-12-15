// JUICE PASS 3: cards and piles answer the touch (/test only; docs/JUICE-PLUS.md). The touch-down
// plays the card's own sound at once; the click that follows within `dedupeMs` does not repeat it.
// A pile you can use answers with a soft card tap. A touch that cannot do anything stays silent.

export const TOUCH = Object.freeze({
  /** the click this soon after a touch-down is the same gesture: one sound */
  dedupeMs: 450,
  /** a pile's tap, under a card's pick */
  pileGain: 0.55,
});

type Touchable = { closest(selector: string): unknown };
type Flagged = { disabled?: boolean; getAttribute?(name: string): string | null };

const usable = (node: unknown): boolean => {
  const n = node as Flagged | null;
  return !!n && !n.disabled && n.getAttribute?.('aria-disabled') !== 'true';
};

/** What a touch-down on `el` is: a card pick, a pile tap, or nothing to answer. */
export const touchKind = (el: Touchable, live: { cards: boolean; piles: boolean }): 'card' | 'pile' | null => {
  const card = el.closest('#hand .card');
  if (card) return live.cards && usable(card) ? 'card' : null;
  const pile = el.closest('#deck, #discard');
  if (pile) return live.piles && usable(pile) ? 'pile' : null;
  return null;
};

/** Remembers a touch so the click right after it plays nothing (one sound per gesture). */
export const touchOnce = () => {
  let at: number | null = null;
  return {
    touched(now: number) { at = now; },
    /** True (and forgotten) when a touch played the sound already. */
    consume(now: number): boolean {
      const hit = at !== null && now - at <= TOUCH.dedupeMs;
      at = null;
      return hit;
    },
  };
};
