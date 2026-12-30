// THE OPPONENT HAS LOST THEIR CONNECTION in a Blitz duel: one fact on the page, set by the live module
// (online/live/mount.ts, from the server's own word) and read by the dot display (player/smart-cockpit.ts).
import { LIVE } from '../../../src/strings.js';

export const OPPONENT_AWAY_EVENT = 'futasaku:opponent-away';

/** Say whether the opponent has dropped. Returns true when that is news, so it is announced once. */
export const setOpponentAway = (away: boolean): boolean => {
  const data = document.documentElement.dataset;
  if ((data.oppAway === '1') === away) return false;
  if (away) data.oppAway = '1';
  else delete data.oppAway;
  document.dispatchEvent(new Event(OPPONENT_AWAY_EVENT));
  return true;
};

/** The display's steady word while the opponent has the turn: WAIT, or why the wait is long. */
export const waitingWord = (data: { oppAway?: string }): string => (data.oppAway === '1' ? LIVE.opponentAwaySign : 'WAIT');
