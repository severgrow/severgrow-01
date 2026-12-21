// THE TRIP TO GOOGLE CAN FAIL TO START, AND NOTHING SAYS SO. `location.assign` answers with silence:
// when the browser drops the page it was opening (seen on the iPhone engine, 1 in 90, 2026-12-21),
// the game stayed where it was with a dead key reading "Opening Google…". So: still here after a few
// seconds, open it once more; still here after that, give the key back. And a player who comes Back
// from Google to the page as they left it gets a live key too.
// Two one-shot timers per trip, both gone the moment the page really leaves.
export const LEAVE_AGAIN_MS = 5000;
export const LEAVE_GIVE_UP_MS = 12_000;

export const leaveFor = (go: () => void, stayed: (why: 'failed' | 'back') => void, win: Pick<Window, 'addEventListener' | 'removeEventListener' | 'setTimeout' | 'clearTimeout'> = window): void => {
  const again = win.setTimeout(go, LEAVE_AGAIN_MS);
  const giveUp = win.setTimeout(() => { done(); stayed('failed'); }, LEAVE_GIVE_UP_MS);
  const stop = () => { win.clearTimeout(again); win.clearTimeout(giveUp); };
  const back = () => { done(); stayed('back'); };
  const done = () => { stop(); win.removeEventListener('pagehide', stop); win.removeEventListener('pageshow', back); };
  win.addEventListener('pagehide', stop);
  win.addEventListener('pageshow', back);
  go();
};
