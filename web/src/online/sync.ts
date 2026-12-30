import { ONLINE } from '../../../src/strings.js';
// Sync engine: ping hint + poll safety net (P-11). Missed pings never leave the board stale.

import { DuelClient, DuelError } from '../../../server/src/client.js';
import type { MatchViewPayload } from '../../../server/src/protocol.js';
import { emptyClock, noteServerNow } from './clock.js';
import type { ClockState } from './clock.js';
import { mark } from '../logic/timing.js';
import type { ConnectionStatus, MatchChannel, MatchPing, PresenceSnapshot, PresenceStatus } from './types.js';

export const POLL_ACTIVE_MS = 2_000;
/**
 * A match view that has not answered by now is abandoned (owner, 2026-11-13: on two phones in Blitz
 * one "couldnt move"). A stalled request with no answer and no error used to own the one in-flight
 * slot forever, so no later poll or ping ever reached the server and the board stopped.
 */
export const VIEW_TIMEOUT_MS = 10_000;
export const POLL_HIDDEN_MS = 30_000;
/**
 * While it is the opponent's turn, we are waiting for a whole turn to complete. Poll faster than
 * the idle cadence so their finished turn appears (and replays) almost at once. A live Realtime
 * ping still arrives first when the transport is configured; this is the safety net that makes the
 * wait feel immediate even when the ping is unavailable.
 */
export const POLL_WAITING_MS = 900;
/**
 * While the Realtime channel is JOINED, a ping announces every change within a fraction of a second,
 * so the poll is only a safety net (owner, 2026-11-09: "no looping, no empty refresh or server
 * comms"). A ping is never dropped (see fetchView) and a reconnect fetches at once, so a slow net
 * costs nothing; the fast cadences above come back the moment the channel is down.
 */
export const POLL_PUSHED_MS = 8_000;
/**
 * While WAITING for the opponent the safety net stays short even with the channel joined (owner,
 * 2026-11-09: an async turn took ~15 s to appear and "this should never ever break"). A ping that
 * is lost on a phone that slept or changed network can never cost more than this.
 */
export const POLL_PUSHED_WAITING_MS = 3_000;
/**
 * A FINISHED match changes no more: the result screen kept the waiting cadence above (it is never
 * "my turn" on a finished match), so it asked the server about once a second for as long as the
 * player looked at the result (battery pass, 2026-12-15). It rests like a hidden tab instead: still
 * a safety net, never a stream of requests.
 */
export const POLL_FINISHED_MS = 30_000;

/**
 * Why a view was fetched. The driver uses this to tell the LIVE enemy turn (a poll or ping while
 * the tab is visible, which must animate slowly and clearly) from turns missed while away (a
 * resume or a return to the tab, which keep the fast, skippable catch-up).
 */
export type ViewReason = 'initial' | 'poll' | 'ping' | 'visible' | 'online' | 'refresh';

export type SyncEngineOptions = {
  client: DuelClient;
  token: string;
  matchId: string;
  channel: MatchChannel;
  /** Injected clock for tests. */
  now?: () => number;
  /** Injected visibility (tests). Default: document.visibilityState. */
  isVisible?: () => boolean;
  /** Injected online flag (tests). Default: navigator.onLine. */
  isOnline?: () => boolean;
  /** Schedule a timer; tests inject a fake. */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
  /** A submit response can advance the match while a poll is still on the wire. */
  minimumRevision?: () => number;
  onView?: (player: MatchViewPayload, serverNow: number, reason: ViewReason) => void;
  onConnection?: (status: ConnectionStatus, notice: string | null) => void;
  onPresence?: (presence: PresenceStatus) => void;
};

export type SyncEngine = {
  /** Starts polling + channel; resolves after the first fetch attempt. */
  start(): Promise<void>;
  stop(): void;
  /** Force a fetch (ping, visibility, network return, manual). */
  refresh(reason?: ViewReason): Promise<void>;
  /** Last known revision (for ?since=). */
  revision(): number;
  clock(): ClockState;
  connection(): ConnectionStatus;
  presence(): PresenceStatus;
  /** Tell the engine the tab visibility changed. */
  setVisible(visible: boolean): void;
  /** Tell the engine the network came back / went away. */
  setOnline(online: boolean): void;
  /** True while we are waiting for the opponent (polls faster so their turn replays promptly). */
  setWaiting(waiting: boolean): void;
};

const defaultVisible = (): boolean => {
  const doc = (globalThis as { document?: { visibilityState?: string } }).document;
  return !doc || doc.visibilityState !== 'hidden';
};

const defaultOnline = (): boolean => {
  const nav = (globalThis as { navigator?: { onLine?: boolean } }).navigator;
  return nav?.onLine !== false;
};

export const createSyncEngine = (options: SyncEngineOptions): SyncEngine => {
  const now = options.now ?? (() => Date.now());
  let visible = options.isVisible?.() ?? defaultVisible();
  let networkOnline = options.isOnline?.() ?? defaultOnline();
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));

  let revision = 0;
  let clock = emptyClock();
  let connection: ConnectionStatus = 'online';
  let presence: PresenceStatus = 'unknown';
  let notice: string | null = null;
  let timer: unknown = null;
  let unsub: (() => void) | null = null;
  let stopped = true;
  let generation = 0;
  let controller: AbortController | null = null;
  let inFlight: Promise<void> | null = null;
  /** Waiting on the opponent: poll faster so their finished turn appears almost at once. */
  let waiting = false;
  /** The match's Realtime topic is joined: pings carry the news and the poll can rest. */
  let pushed = false;
  /** The server said the match is over: nothing more will change, so the poll rests. */
  let over = false;

  const setConnection = (status: ConnectionStatus, nextNotice: string | null = null) => {
    connection = status;
    notice = nextNotice;
    options.onConnection?.(status, notice);
  };

  const applyPayload = (player: MatchViewPayload, serverNow: number, reason: ViewReason) => {
    revision = player.revision;
    over = player.status === 'finished';
    clock = noteServerNow(clock, serverNow, now());
    options.onView?.(player, serverNow, reason);
  };

  /** A ping that arrived while a fetch was already on the wire (see below). */
  let fetchAgain: ViewReason | null = null;
  const fetchView = async (reason: ViewReason): Promise<void> => {
    if (stopped) return;
    const started = generation;
    const current = () => started === generation;
    if (inFlight) {
      // The request on the wire may have left BEFORE the move this ping announces (owner,
      // 2026-11-09: Blitz moves showed up seconds late). A ping is never dropped: one more fetch
      // follows the current one. A poll or refresh can still share the one in flight.
      if (reason === 'ping') fetchAgain = 'ping';
      await inFlight;
      return;
    }
    const abort = typeof AbortController === 'function' ? new AbortController() : null;
    controller = abort;
    // What the page SHOWS decides what is new to it: a view held back while a move was on its way
    // (driver.ts), or a move's own answer, moves that on without this engine.
    const since = options.minimumRevision?.() || revision;
    inFlight = (async () => {
      let res: Awaited<ReturnType<typeof options.client.getState>>;
      try {
        mark('view:sent', { reason, since });
        const deadline = abort ? setTimer(() => abort.abort(), VIEW_TIMEOUT_MS) : null;
        try {
          res = await options.client.getState(options.token, options.matchId, since, abort ? { signal: abort.signal } : {});
        } finally {
          if (deadline !== null) clearTimer(deadline);
        }
      } catch (error) {
        if (!current()) return;
        if (error instanceof DuelError && error.code === 'CLIENT_TOO_OLD') {
          setConnection('client_too_old', 'Reload to update FUTASAKU');
          return;
        }
        if (!networkOnline) {
          setConnection('offline', ONLINE.connectionOffline);
        } else {
          setConnection('reconnecting', ONLINE.connectionReconnecting);
        }
        return;
      } finally {
        if (current()) {
          controller = null;
          inFlight = null;
        }
      }
      // Apply the payload OUTSIDE the network try/catch. An exception while applying a view (a
      // render/replay bug) used to be caught here and reported as "Reconnecting" — which hid the
      // real fault AND could leave the enemy-turn gate shut. It must surface, not be disguised.
      if (!current()) return;
      const shown = options.minimumRevision?.() ?? 0;
      if (res.player.revision < Math.max(revision, shown)) return;
      // My own move was answered while this one was on its way: its list of moves starts before mine and would
      // replay them at me. Anything newer than what is shown is asked for from there.
      if (shown > since) {
        if (res.player.revision > shown) fetchAgain ??= reason;
        if (connection !== 'client_too_old') setConnection('online', null);
        return;
      }
      mark('view:recv', { reason, revision: res.player.revision, events: res.player.events.length });
      applyPayload(res.player, res.serverNow, reason);
      if (connection !== 'client_too_old') setConnection('online', null);
    })();
    await inFlight;
    if (current() && fetchAgain && !inFlight) {
      const again = fetchAgain;
      fetchAgain = null;
      await fetchView(again);
    }
  };

  const pollMs = (): number => {
    if (over) return POLL_FINISHED_MS;
    if (!visible) return POLL_HIDDEN_MS;
    if (pushed) return waiting ? POLL_PUSHED_WAITING_MS : POLL_PUSHED_MS;
    return waiting ? POLL_WAITING_MS : POLL_ACTIVE_MS;
  };

  /**
   * An exception while APPLYING a view is a real bug and must be loud — but it must never stop the
   * poll. Previously `schedule` was `fetchView('poll').then(schedule)`: a rejected fetch skipped
   * `schedule`, so one bad frame killed the safety net for the rest of the match (a stale board with
   * no recovery). Log it and keep the cadence alive instead.
   */
  const logApplyError = (error: unknown): void => {
    console.error('[FUTASAKU] could not apply a match view; the poll keeps running', error);
  };

  const schedule = () => {
    if (stopped) return;
    if (timer !== null) clearTimer(timer);
    const started = generation;
    const nextPoll = () => { if (started === generation) schedule(); };
    timer = setTimer(() => {
      // A scheduled poll while the tab is visible is how the LIVE enemy turn arrives.
      void fetchView('poll').then(nextPoll, (error) => {
        logApplyError(error);
        nextPoll();
      });
    }, pollMs());
  };

  const onPing = (ping: MatchPing) => {
    mark('ping:recv', { revision: ping.revision, status: ping.status });
    void fetchView('ping').catch(logApplyError);
  };

  const onPresence = (snap: PresenceSnapshot) => {
    presence = snap.opponent;
    options.onPresence?.(presence);
  };

  return {
    async start() {
      if (!stopped) return;
      stopped = false;
      unsub = options.channel.subscribe(options.matchId, {
        onPing,
        onPresence,
        onConnection: (connected) => {
          if (connected === pushed) return;
          pushed = connected;
          // Back to the fast safety net at once when the channel drops; rest when it joins.
          if (!stopped) schedule();
        },
        // A rejoin may have missed pings while it was down: one fetch catches up.
        onReconnect: () => void fetchView('ping').catch(logApplyError),
      });
      options.channel.track?.(options.matchId, true);
      const started = generation;
      // The poll starts even when the first picture could not be shown: it is what brings the next one.
      try { await fetchView('initial'); } finally { if (started === generation) schedule(); }
    },

    stop() {
      stopped = true;
      generation++;
      controller?.abort();
      controller = null;
      inFlight = null;
      fetchAgain = null;
      options.channel.track?.(options.matchId, false);
      unsub?.();
      unsub = null;
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
    },

    refresh: (reason = 'refresh') => fetchView(reason),

    revision: () => revision,

    clock: () => clock,

    connection: () => connection,

    presence: () => presence,

    setVisible(next) {
      visible = next;
      // Coming back to the tab is a gap: the missed turns replay fast and stay skippable.
      if (visible) void fetchView('visible').catch(logApplyError);
      schedule();
    },

    setOnline(next) {
      networkOnline = next;
      if (next) {
        setConnection('reconnecting', ONLINE.connectionReconnecting);
        void fetchView('online').catch(logApplyError);
      } else {
        setConnection('offline', ONLINE.connectionOffline);
      }
    },

    setWaiting(next) {
      if (waiting === next) return;
      waiting = next;
      // Re-arm at the new cadence straight away so the wait feels prompt.
      if (!stopped) schedule();
    },
  };
};
