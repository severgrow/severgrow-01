// PACT mode's numbers in one place (docs/PACT.md). Tuned by the balance simulator
// (src/sim/pact-balance.ts); a change here is a rules change and bumps PACT_RULES_VERSION.

/** The pact layer's rules version. A pact match records it beside the engine's own rules version. */
export const PACT_RULES_VERSION = 'pact-1.0';

export const PACT_CONFIG = {
  /** A raised (gold) plate that is completed pays this many times V. */
  goldWin: 2,
  /** A raised (gold) plate that fails or breaks costs this many times V. */
  goldLoss: 1,
  /**
   * The pick comes at the start of your own turn 3, with two turns played (owner, 2026-12-23: "you
   * pick your pact after a turn or two, not before the first card"). A pact counts from the pick on.
   */
  pickTurn: 3,
  /**
   * Raising opens once the draw pile is down to this many cards: about each player's last three turns
   * (measured, bots 9-12: the pile holds a median of 20 at own turn 7 of about 10).
   */
  raiseAt: 20,
} as const;

/** The deal's seed stream (a deriveSeed salt), apart from every engine stream. */
export const PACT_DEAL_STREAM = 0x5041444c; // "PADL"
