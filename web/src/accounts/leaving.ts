// THE TRIP TO GOOGLE CAN FAIL TO START, AND NOTHING SAYS SO. `location.assign` answers with silence:
// when the browser drops the page it was opening (seen on the iPhone engine, 1 in 90, 2026-12-21),
// the game stayed where it was with a dead key reading "Opening Google…". So: still here after a few
// seconds, open it once more; still here after that, give the key back. And a player who comes Back
// from Google to the page as they left it gets a live key too.
// Two one-shot timers per trip, both gone the moment the page really leaves.
//
// THE TRIP IS ANNOUNCED (2026-12-22). The iPhone engine cancels what the page was still loading and reports
// it as failed, and the stale-build rescue then reloaded the page over the trip whenever Google took more
// than 0.6 s to answer: the sign-in was gone and nothing tried again. So `data-leaving` stands on the page
// for as long as the trip lasts, `futasaku:leaving` says when it starts, and every rescue keeps out of its way
// (logic/stale-build.ts, logic/fresh-shell.ts, index.html).
export const LEAVE_AGAIN_MS = 5000;
export const LEAVE_GIVE_UP_MS = 12_000;

export const leaveFor = (go: () => void, stayed: (why: 'failed' | 'back') => void, win: Pick<Window, 'addEventListener' | 'removeEventListener' | 'setTimeout' | 'clearTimeout' | 'dispatchEvent'> & { document?: Document } = window): void => {
  const again = win.setTimeout(go, LEAVE_AGAIN_MS);
  const giveUp = win.setTimeout(() => { done(); stayed('failed'); }, LEAVE_GIVE_UP_MS);
  const stop = () => { win.clearTimeout(again); win.clearTimeout(giveUp); };
  const back = () => { done(); stayed('back'); };
  const root = win.document?.documentElement;
  const done = () => { stop(); root?.removeAttribute('data-leaving'); win.removeEventListener('pagehide', stop); win.removeEventListener('pageshow', back); };
  win.addEventListener('pagehide', stop);
  win.addEventListener('pageshow', back);
  root?.setAttribute('data-leaving', '');
  win.dispatchEvent(new Event('futasaku:leaving'));
  go();
};
