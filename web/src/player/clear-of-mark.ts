// The corner logo (#hud-brand) is drawn above every window and takes no taps, so that it stays sharp
// over a veiled match. A window that shares its corner has its Close key drawn UNDER the logo: the
// key still works, but the player cannot see it (owner, 2026-12-12: "player is stuck can't go back -
// should never happen"). Windows sized by CSS stay clear through --window-max-h; a window PLACED BY
// SCRIPT asks this instead. Pure arithmetic, so the rule can be tested without a screen.

export interface PlacedBox { left: number; top: number; width: number; height: number }
export interface MarkBox { left: number; right: number; top: number; bottom: number }

/**
 * Where `box` should stand so that no part of it is under the logo: unchanged when the logo is above
 * it, beside it or absent; otherwise its top moves to `air` below the logo's foot while its own foot
 * stays where it was (never shorter than `minHeight`).
 */
export const belowTheMark = (box: PlacedBox, mark: MarkBox | null | undefined, air = 8, minHeight = 140): PlacedBox => {
  if (!mark || mark.right - mark.left < 2 || mark.bottom - mark.top < 2) return box;
  const beside = mark.right <= box.left || mark.left >= box.left + box.width;
  const apart = mark.bottom <= box.top || mark.top >= box.top + box.height;
  if (beside || apart) return box;
  const top = Math.round(mark.bottom + air);
  if (top <= box.top) return box;
  return { ...box, top, height: Math.max(minHeight, box.height - (top - box.top)) };
};
