// PACT mode's numbers in one place (docs/PACT.md). Tuned by the balance simulator
// (src/sim/pact-balance.ts); a change here is a rules change and bumps PACT_RULES_VERSION.

/** The pact layer's rules version. A pact match records it beside the engine's own rules version. */
export const PACT_RULES_VERSION = 'pact-0.1';

export const PACT_CONFIG = {
  /** A gold plate that is completed pays this many times V. */
  goldWin: 2,
  /** A gold plate that fails or breaks costs this many times V. */
  goldLoss: 1,
  /** Pacts active in one week (the rest of the pool rests). Equal parts goal, end and vow. */
  activePerWeek: 12,
  /** The turn whose end the COMEBACK pact looks at (each seat's own turn count). */
  comebackTurn: 5,
} as const;

/** Seed streams (deriveSeed salts) of the pact layer, apart from every engine stream. */
export const PACT_WEEK_STREAM = 0x50414354; // "PACT"
export const PACT_DEAL_STREAM = 0x5041444c; // "PADL"
