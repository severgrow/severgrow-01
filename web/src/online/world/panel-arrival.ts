// The Planet's doorway (2026-12-20). Every other doorway grows out of the key that opened it
// (`ui/key-grow.ts`). The Planet's screen cannot: it holds the globe, whose canvas is fixed to the
// viewport, and the owner's rule (2026-11-02) is that the tiles "don't move at all", so the screen
// and its window are never scaled. What grows is the panel's furniture around the window. Each part
// grows about the SAME point on the page, the centre of the pressed key, so the three open like one
// sheet of glass while the globe flies in behind them.
import { INTERFACE_MOTION, enterSurface, interfaceMotionAllowed, resetSurface } from '../../ui/interface-motion.js';
import { forget, growOnceFromKey } from '../../ui/key-grow.js';
import type { KeyBox } from '../../ui/key-grow.js';

/**
 * The head, the Seeds line and the corner key. Never the window (`.world-grid`), the globe or the
 * map: a transform on the window would also become the fixed canvas's containing block. Not the row
 * of keys either: it is rolled shut at rest, and an arrival's fade would flash it open.
 */
export const PANEL_FURNITURE = ['.online-head', '#online-world-wallet', '#online-world-menu'] as const;

const parts = (screen: ParentNode): HTMLElement[] =>
  PANEL_FURNITURE.map((selector) => screen.querySelector<HTMLElement>(selector)).filter((el): el is HTMLElement => !!el);

/** Take every mark of an arrival off the furniture (the panel has gone, or is about to arrive again). */
export function settlePanel(screen: ParentNode): void {
  for (const el of parts(screen)) {
    resetSurface(el);
    forget(el);
  }
}

/**
 * The panel arrives. `key` is the key the player pressed to open it, read at the press, or null
 * when no key on screen did (a shortcut, a link, the return from a match): then the head lands from
 * above one beat after the map, as it always has. With Reduce motion nothing plays.
 */
export function arrivePanel(screen: ParentNode, key: KeyBox | null): 'grown' | 'landed' | 'still' {
  settlePanel(screen);
  if (!interfaceMotionAllowed()) return 'still';
  let grown = 0;
  if (key) for (const el of parts(screen)) if (growOnceFromKey(el, key)) grown++;
  if (grown) return 'grown';
  const head = screen.querySelector<HTMLElement>(PANEL_FURNITURE[0]);
  if (head) enterSurface(head, { travel: -INTERFACE_MOTION.travel, delay: INTERFACE_MOTION.stagger });
  return 'landed';
}
