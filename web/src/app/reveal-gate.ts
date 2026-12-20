// The online reveal gate: the three questions every input entry point asks while an enemy turn is on
// screen, and the calm notice that says why a tap did nothing. Moved out of main.ts unchanged and
// mounted where it used to run. The questions read the open duel only; the notice keeps its own clock.
import { ONLINE } from '../../../src/strings.js';
import { getOnlineSession, isOnlineDuel } from '../online/duel-runtime.js';

/** An enemy turn is on screen right now: every input entry point must refuse until it drains. */
export const onlineReveal = (): boolean => isOnlineDuel() && getOnlineSession()?.isRevealing === true;
/**
 * The match is over on the server. A TERMINAL status outranks the reveal gate everywhere: an
 * animation may never withhold the end screen or refuse a tap once the duel has been decided
 * (that is how the losing device used to sit on the board while the winner already had their
 * screen).
 */
export const onlineTerminal = (): boolean => isOnlineDuel() && getOnlineSession()?.finished === true;
/** The one gate every input entry point reads: shut for a live enemy turn, open once decided. */
export const onlineGateShut = (): boolean => onlineReveal() && !onlineTerminal();

export type RevealGateHooks = {
  readonly caption: (text: string, key: string | null, tone: 'info') => void;
};

export function mountRevealGate(app: RevealGateHooks) {
  const { caption } = app;
  /** Says, calmly and at most once every 1.5s, why a tap did nothing while the enemy turn plays. */
  let revealNoticeAt = 0;
  const revealWaitNotice = () => {
    const now = Date.now();
    if (now - revealNoticeAt < 1500) return;
    revealNoticeAt = now;
    caption(ONLINE.statusRevealWait, null, 'info');
  };
  return { revealWaitNotice };
}
