// THE DARK-GLASS WINDOW LOOK, ON ITS OWN (first-visit pass, 2026-12-14).
// The lesson highlight (player/glass-surface.ts) and every window that wears its glass (the lobby's
// windows, sign-in, Report a problem, the live-duel challenge) read ONE stylesheet. The windows only
// need its base rule, so that rule's function lives here, beside the sheet: a borrower no longer
// brings the whole highlight into the menu's first download for it. web/tests/glass-base.test.ts.
import glassCss from './glass-surface.css?inline';

/** The whole sheet (the highlight mounts all of it). */
export const GLASS_CSS: string = glassCss;

/** Live duels (web/src/online/live/): the challenge window wears this same glass under its own
 *  selector, so the intel/tutorial modes are never touched. Base rule only. */
export const glassBaseCss = (selector: string): string => GLASS_CSS.slice(0, GLASS_CSS.indexOf('#futasaku-glass[hidden]')).split('#futasaku-glass').join(selector);
