// NEVER LOSE A TAP (AAA pass item 7, owner 2026-12-16: "queue those yeah"; Blitz first).
//
// The audit (`.tmp-probe/tap-audit.ts`, practice Blitz at 390x844): a tap on the Draw pile while the
// opponent's turn was still being shown did nothing at all. That includes the last second or so,
// when the turn is already mine but the board is still showing their last move: the pile is a
// disabled button until the showing ends, so the browser swallows the click, and the player has to
// notice and tap again. Online the same window is the reveal gate, and in a Blitz duel it is on the
// player's own clock (the server gives no replay allowance, owner 2026-10-15).
//
// The rule: a tap on a pile in that window is HELD for a moment. When the pile opens (the showing has
// ended on its own: nothing is skipped) within HELD_TAP_MS of the tap, the held tap presses it. A
// later tap replaces an earlier one (the player changed their mind), and a held tap that is older
// than the hold, or from another match, is let go without doing anything.

/** How long a pile tap made before the turn opens is kept (ms). The measured hand-over is ~1.2 s. */
export const HELD_TAP_MS = 1500;

export type HeldPile = 'deck' | 'discard';

export type HeldTap = { readonly pile: HeldPile; readonly at: number; readonly match: unknown };

/** What the page knows when a pile is tapped (or its key pressed) and nothing happened. */
export type TapMoment = {
  /** A match is on screen, the player sits in it, and it is not over. */
  readonly playing: boolean;
  /** A lesson or the tutorial answers its own taps at its own pace. */
  readonly lesson: boolean;
  /** Watching a replay or a finished match: nothing to draw. */
  readonly watching: boolean;
  /** A sheet or menu covers the match. */
  readonly covered: boolean;
  /** The pile did not take the tap (it is not offered right now). */
  readonly pileShut: boolean;
  /** It is the opponent's turn, or theirs is still being shown (offline) or revealed (online). */
  readonly theirTurnShowing: boolean;
};

/** Hold the tap? Only when the opponent's turn is what keeps the pile shut. */
export const holdsTap = (m: TapMoment): boolean =>
  m.playing && !m.lesson && !m.watching && !m.covered && m.pileShut && m.theirTurnShowing;

/**
 * At each redraw of the piles: `fire` when the held pile has opened in time, `drop` when the hold
 * ran out or the match changed, `wait` while the pile is still shut inside the hold.
 */
export const settleHeldTap = (held: HeldTap | null, now: number, pileOpen: boolean, match: unknown): 'fire' | 'drop' | 'wait' | 'none' => {
  if (!held) return 'none';
  if (held.match !== match || now - held.at > HELD_TAP_MS || now < held.at) return 'drop';
  return pileOpen ? 'fire' : 'wait';
};
