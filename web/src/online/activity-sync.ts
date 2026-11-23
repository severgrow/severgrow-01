// COUNTING EVERY NEW PLAYER: sending (launch readiness, 2026-11-23; server/src/activity.ts).
//
// The queue lives in logic/activity-queue.ts; this sends it, for the player this device already is
// (its guest or account token, the same identity every other request uses). The rules:
//   * nothing while the page is hidden, nothing while offline, nothing before the identity exists;
//   * batched: a few seconds after something is queued, once at start-up, and on coming back into
//     view, never on a repeating timer;
//   * "Share anonymous usage stats" off (Settings) clears the queue and sends nothing at all;
//   * a server without the route (404) or any failure keeps the queue for the next time;
//   * no effect on load: the first send waits for the app to be idle after start-up.
// It also takes `?from=` out of the address bar once it has been read.
import type { KeyValue } from '../../../server/src/client.js';
import { readAccountIdentity } from '../logic/account-progress.js';
import {
  ACTIVITY_KEY, clearActivity, confirmActivity, noteMilestone, noteVisit, stripFromParam, takeActivity,
  type ActivityName,
} from '../logic/activity-queue.js';
import { duelApiUrl, duelRegion } from './config.js';

/** The opt-out, kept apart from the game's settings: 'off' stops all counting on this device. */
export const SHARE_STATS_KEY = 'severgrow.share-stats.v1';
const FIRST_SEND_MS = 4_000;
const BATCH_MS = 3_000;
const STAYED_MS = 60_000;

export type ActivityHandle = { note: (name: ActivityName) => void; enabled: () => boolean };

export const mountActivity = (hooks: { kv: () => KeyValue | null }): ActivityHandle => {
  const kv = hooks.kv;
  const enabled = (): boolean => {
    try { return kv()?.get(SHARE_STATS_KEY) !== 'off'; } catch { return true; }
  };

  // The link's tag is read below; take it out of the address bar either way.
  const search = location.search;
  const stripped = stripFromParam(search);
  if (stripped !== search) {
    try { history.replaceState(history.state, '', `${location.pathname}${stripped}${location.hash}`); } catch { /* fine */ }
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  let sending = false;
  const send = async (): Promise<void> => {
    timer = null;
    const store = kv();
    if (!store || sending) return;
    if (!enabled()) { clearActivity(store); return; }
    if (document.hidden || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    const identity = readAccountIdentity(store);
    const batch = takeActivity(store);
    const base = duelApiUrl();
    if (!batch || !base) return;
    if (!identity) { schedule(15_000); return; } // the guest is minted a moment after start-up
    sending = true;
    try {
      const region = duelRegion();
      const res = await fetch(`${base}/v1/players/me/activity${region ? `?forceFunctionRegion=${encodeURIComponent(region)}` : ''}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${identity.token}`, 'content-type': 'application/json' },
        body: JSON.stringify(batch),
      });
      if (res.ok) confirmActivity(store, batch);
    } catch {
      /* offline or the server is away: the queue waits for the next send */
    } finally {
      sending = false;
    }
  };
  const schedule = (ms = BATCH_MS): void => {
    if (timer !== null || document.hidden) return;
    timer = setTimeout(() => void send(), ms);
  };

  const note = (name: ActivityName): void => {
    const store = kv();
    if (!store || !enabled()) return;
    noteMilestone(store, name, Date.now());
    schedule();
  };

  // A visit: today, the first visit's source, and "opened" (once ever).
  const store = kv();
  let firstVisit = false;
  if (store && enabled()) {
    firstVisit = store.get(ACTIVITY_KEY) === null; // nothing was ever queued on this device
    noteVisit(store, Date.now(), { search, referrer: typeof document !== 'undefined' ? document.referrer : '' });
    noteMilestone(store, 'opened', Date.now());
  }

  // "Stayed a minute" on the first visit: on-screen time only, one timer, paused while hidden.
  // (Opened but never stayed a minute is what the admin calls "left within 60 s".)
  let stayedLeft = firstVisit ? STAYED_MS : 0;
  let stayedTimer: ReturnType<typeof setTimeout> | null = null;
  let stayedFrom = 0;
  const startStayed = (): void => {
    if (stayedLeft <= 0 || stayedTimer !== null || document.hidden) return;
    stayedFrom = Date.now();
    stayedTimer = setTimeout(() => { stayedTimer = null; stayedLeft = 0; note('stayed_60s'); }, stayedLeft);
  };
  const pauseStayed = (): void => {
    if (stayedTimer === null) return;
    clearTimeout(stayedTimer);
    stayedTimer = null;
    stayedLeft = Math.max(0, stayedLeft - (Date.now() - stayedFrom));
  };
  startStayed();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pauseStayed();
      if (timer !== null) { clearTimeout(timer); timer = null; }
      return;
    }
    const s = kv();
    if (s && enabled()) noteVisit(s, Date.now(), { search: '', referrer: '' }); // a tab kept open past midnight
    startStayed();
    schedule();
  });
  window.addEventListener('online', () => schedule());
  // Signing in is a milestone; the identity event fires for a sign-in and a sign-out alike.
  window.addEventListener('futasaku:identity', () => {
    if (readAccountIdentity(kv())?.kind === 'account') note('signed_in');
  });

  // The first send waits for the app to be idle after start-up, so it never competes with loading.
  const idle = (cb: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(cb, { timeout: FIRST_SEND_MS * 2 }) : setTimeout(cb, FIRST_SEND_MS));
  setTimeout(() => idle(() => schedule(0)), FIRST_SEND_MS);

  return { note, enabled };
};

/** Wire the Settings switch: checked = sharing; unchecking clears anything waiting. */
export const bindShareStatsSwitch = (input: HTMLInputElement | null, kv: () => KeyValue | null): void => {
  if (!input) return;
  const sync = () => { input.checked = kv()?.get(SHARE_STATS_KEY) !== 'off'; };
  sync();
  input.addEventListener('change', () => {
    const store = kv();
    if (!store) return;
    if (input.checked) store.remove?.(SHARE_STATS_KEY);
    else {
      store.set(SHARE_STATS_KEY, 'off');
      clearActivity(store);
    }
  });
  // Opening Settings again shows the stored answer (another tab may have changed it).
  input.closest('dialog, section')?.addEventListener('focusin', sync);
};
