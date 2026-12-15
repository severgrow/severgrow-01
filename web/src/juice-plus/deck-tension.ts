// JUICE PASS 14: the last cards of the deck build tension (/test only; docs/JUICE-PLUS.md). A draw that
// leaves 3, 2 or 0 cards taps on the closing-in voice (`closing`: wood, up the key), a note higher and louder each time; 1 left
// is the existing last-card chime's moment (app/hand.ts) and is not ticked over. Emptying the deck
// adds a light buzz.

export const DECK_TENSION = Object.freeze({
  /** remaining count -> note step and gain */
  ticks: { 3: { step: 3, gain: 0.75 }, 2: { step: 4, gain: 0.95 }, 0: { step: 6, gain: 1.2 } } as Readonly<Record<number, { step: number; gain: number }>>,
  buzzMs: 10,
});

/** The tick for the deck going from `before` to `after` cards, or null. */
export const deckTension = (before: number, after: number): { step: number; gain: number; buzz: number } | null => {
  if (before < 0 || after >= before) return null;
  const t = DECK_TENSION.ticks[after];
  return t ? { ...t, buzz: after === 0 ? DECK_TENSION.buzzMs : 0 } : null;
};
