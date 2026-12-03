// Live duels — the global challenge listener: presence heartbeat, the per-player ping channel, the
// polling fallback, the pop-up deferral, and Accept / Not now. No DOM here (the pop-up is injected),
// so every rule is unit-tested with a fake server, a fake channel and a fake clock.
import type { ChallengeWire, LiveApi, MyChallengesWire, PresenceStatus } from './api.js';
import { deferDecision } from './deferral.js';
import type { ScreenState } from './deferral.js';

export const HEARTBEAT_MS = 20_000;
/** Inbox check when polling is the only path (Realtime down) or a challenge is in flight. */
export const POLL_MS = 4_000;
/**
 * Inbox check while the per-player Realtime ping is connected and nothing is pending. The ping is
 * what brings a new challenge at once; this slow poll is only the safety net. Every check is a
 * paid Edge Function call, so this is the line that keeps an idle app cheap (Supabase quota).
 */
export const REALTIME_IDLE_POLL_MS = 30_000;
export const DEFER_CHECK_MS = 250;

export type Clock = {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
};

export type Probe = {
  visible(): boolean;
  screen(): ScreenState;
  presence(): { status: PresenceStatus; matchId: string | null };
};

export type PopupPort = {
  show(c: ChallengeWire, actions: { accept: () => void; decline: () => void }): void;
  hide(): void;
  isOpen(): boolean;
};

/** Per-player ping channel: a hint to poll now. */
export type PlayerChannelReason = 'connected' | 'notification' | 'disconnected';
export type PlayerChannel = {
  subscribe(playerId: string, onPing: (reason?: PlayerChannelReason) => void): () => void;
  /** True while the Realtime channel is joined (pings can arrive). Absent = never connected. */
  connected?(): boolean;
};

export type CenterEvents = {
  onActionError?(error: unknown): void;
  onPing?(reason?: PlayerChannelReason): void;
  /** A live session began for this player (as the accepter OR as the sender whose challenge was accepted). */
  onLiveStarted?(liveMatchId: string, via: ChallengeWire | null): void;
  /** Every fresh inbox (the controller uses outgoing statuses for the sender's window). */
  onInbox?(inbox: MyChallengesWire): void;
  onError?(error: unknown): void;
};

export type ChallengeCenter = {
  start(): void;
  stop(): void;
  pollNow(): Promise<void>;
  heartbeatNow(): Promise<void>;
  /** Authenticated match status is another hint when a broadcast was missed; deduplicated by id. */
  hintPending(challenge: ChallengeWire | null): void;
  /** The live match the server says this player is in. */
  liveMatchId(): string | null;
  /** Tell the center the client itself started/left a live match (no duplicate onLiveStarted). */
  noteLive(matchId: string | null): void;
};

export const createChallengeCenter = (deps: {
  api: LiveApi;
  clock: Clock;
  probe: Probe;
  popup: PopupPort;
  playerId: string;
  channel?: PlayerChannel;
  events?: CenterEvents;
  /** Called when the page becomes visible/hidden (tests drive it directly). */
  onVisibility?: (cb: () => void) => () => void;
}): ChallengeCenter => {
  const { api, clock, probe, popup } = deps;
  let running = false;
  let pollTimer: unknown = null;
  let beatTimer: unknown = null;
  let deferTimer: unknown = null;
  let expiryTimer: unknown = null;
  let unsubscribe: (() => void) | null = null;
  let unVisibility: (() => void) | null = null;
  let current: ChallengeWire | null = null; // shown or waiting to be shown
  let waitingSince = 0;
  let accepting = false;
  const closed = new Set<string>();
  let live: string | null = null;
  let announcedLive: string | null = null;
  let polling: Promise<void> | null = null;
  let pollAgain = false;
  let generation = 0;
  let beating: Promise<void> | null = null;
  let beatAgain = false;
  let announceNext = false;
  let hintedPending: string | null = null;
  /** The first inbox is the baseline (a reload while live must not replay the go-live moment). */
  let baseline = true;

  const clear = (id: unknown) => {
    if (id !== null) clock.clearTimeout(id);
  };
  const announceLive = (matchId: string, via: ChallengeWire | null) => {
    if (announcedLive === matchId) return;
    announcedLive = matchId;
    deps.events?.onLiveStarted?.(matchId,via);
  };

  const heartbeatNow = async (announce = true): Promise<void> => {
    announceNext ||= announce;
    if (beating) { beatAgain = true; return beating; }
    const requestGeneration = generation;
    beating = (async () => {
      do {
        beatAgain = false;
        const notify = announceNext;announceNext = false;
        const p = probe.presence();
        try { await api.presence(p.status,p.matchId,notify); }
        catch (error) { if (generation === requestGeneration) deps.events?.onError?.(error); }
      } while (beatAgain && generation === requestGeneration && running && probe.visible());
    })();
    try { await beating; } finally { if (generation === requestGeneration) beating = null; }
  };

  const scheduleBeat = () => {
    clear(beatTimer);
    beatTimer = null;
    if (!running || !probe.visible()) return;
    beatTimer = clock.setTimeout(() => {
      void heartbeatNow(false).finally(scheduleBeat);
    }, HEARTBEAT_MS);
  };

  const schedulePoll = () => {
    clear(pollTimer);
    pollTimer = null;
    if (!running || !probe.visible()) return; // paused while hidden
    pollTimer = clock.setTimeout(() => {
      void pollNow().finally(schedulePoll);
    }, pollDelay());
  };

  /** Fast only when it matters: Realtime down, a pop-up open/queued, or my challenge awaiting an answer. */
  let outgoingPending = false;
  let inboxFailed = false;
  /** Failed reads in a row. An outage backs off (4, 8, 16, then every 30 s) instead of asking every
   *  4 s for as long as it lasts: a phone on a dead network or a server that is down keeps its
   *  battery. A ping, a return to the page or the first good answer is still read at once. */
  let inboxFails = 0;
  const pollDelay = (): number => {
    if (inboxFailed) return Math.min(POLL_MS * 2 ** Math.max(0, inboxFails - 1), REALTIME_IDLE_POLL_MS);
    const realtime = deps.channel?.connected?.() === true;
    if (!realtime || current !== null || accepting || outgoingPending) return POLL_MS;
    return REALTIME_IDLE_POLL_MS;
  };

  const hidePopup = () => {
    clear(deferTimer);
    clear(expiryTimer);
    expiryTimer = null;
    deferTimer = null;
    if (popup.isOpen()) popup.hide();
    current = null;
  };
  const expireCurrent = () => {
    expiryTimer = null;
    if (!running || !current) return;
    const left = current.expiresAt-clock.now();
    if (left > 0) { expiryTimer=clock.setTimeout(expireCurrent,left);return; }
    closed.add(current.id);
    hidePopup();
    if (probe.visible()) void pollNow();
  };

  const tryShow = () => {
    deferTimer = null;
    if (!running || !probe.visible() || !current || popup.isOpen()) return;
    if (clock.now() > current.expiresAt) { hidePopup(); return; }
    const d = deferDecision(probe.screen(), clock.now() - waitingSince);
    if (d === 'show') {
      const c = current;
      popup.show(c, { accept: () => void accept(c), decline: () => void decline(c) });
      return;
    }
    // 'never' (tutorial) keeps checking: if the tutorial ends while the challenge is still open, show it.
    deferTimer = clock.setTimeout(tryShow, DEFER_CHECK_MS);
  };

  const accept = async (c: ChallengeWire): Promise<void> => {
    if (accepting || closed.has(c.id)) return; // a double tap sends once
    accepting = true;
    closed.add(c.id);
    const requestGeneration = generation;
    try {
      const res = await api.accept(c.id);
      if (generation !== requestGeneration) return;
      hidePopup();
      live = res.liveMatchId;
      baseline = false;
      announceLive(res.liveMatchId, res.challenge);
    } catch (error) {
      if (generation !== requestGeneration) return;
      closed.delete(c.id);
      hidePopup();
      deps.events?.onActionError?.(error);
    } finally {
      accepting = false;
    }
  };

  const decline = async (c: ChallengeWire): Promise<void> => {
    if (closed.has(c.id)) return;
    closed.add(c.id);
    hidePopup();
    const requestGeneration = generation;
    try {
      await api.decline(c.id);
    } catch (error) {
      if (generation !== requestGeneration) return;
      closed.delete(c.id);
      deps.events?.onActionError?.(error);
    }
  };

  const applyInbox = (inbox: MyChallengesWire) => {
    deps.events?.onInbox?.(inbox);
    const wasPending = outgoingPending;
    outgoingPending = inbox.outgoing.some((c) => c.status === 'pending' && clock.now() < c.expiresAt);
    // A challenge just went out: switch to the fast check now, not after the slow timer fires.
    if (outgoingPending && !wasPending && running && pollTimer !== null) schedulePoll();
    const was = live;
    live = inbox.liveMatchId;
    const first = baseline;
    baseline = false;
    if (first || !live) announcedLive = live;
    if (live && live !== was && !first) {
      const via = inbox.outgoing.find((c) => c.status === 'accepted' && (c.newMatchId ?? c.matchId) === live) ?? null;
      hidePopup();
      announceLive(live, via);
    }
    const open = inbox.incoming.filter((c) => c.status === 'pending' && !closed.has(c.id) && clock.now() < c.expiresAt);
    if (current && !open.some((c) => c.id === current!.id)) hidePopup(); // expired / cancelled / answered elsewhere
    if (!current && open.length > 0 && !accepting && !live) {
      current = [...open].sort((a, b) => a.createdAt - b.createdAt)[0]!;
      waitingSince = clock.now();
      expiryTimer = clock.setTimeout(expireCurrent,Math.max(0,current.expiresAt-clock.now()));
      tryShow();
    }
  };

  const pollNow = async (): Promise<void> => {
    // A ping can describe a change newer than the request already travelling back. Share that
    // request, but drain one fresh read afterwards rather than losing the notification.
    if (polling) { pollAgain = true; return polling; }
    const requestGeneration = generation;
    polling = (async () => {
      try {
        do {
          pollAgain = false;
          try {
            const inbox = await api.inbox();
            if (generation !== requestGeneration) return;
            inboxFailed = false;
            inboxFails = 0;
            applyInbox(inbox);
          } catch (error) {
            if (generation !== requestGeneration) return;
            inboxFailed = true;
            inboxFails++;
            deps.events?.onError?.(error);
          }
          if (running) schedulePoll();
        } while (pollAgain && running && probe.visible());
      } finally {
        if (generation === requestGeneration) polling = null;
      }
    })();
    return polling;
  };

  const onVisible = () => {
    if (!running) return;
    if (probe.visible()) {
      void heartbeatNow();
      void pollNow().then(tryShow);
      scheduleBeat();
      schedulePoll();
    } else {
      clear(pollTimer);
      clear(beatTimer);
      pollTimer = beatTimer = null;
    }
  };

  return {
    start() {
      if (running) return;
      running = true;
      unsubscribe = deps.channel?.subscribe(deps.playerId, reason => {
        if (!probe.visible()) return;
        void pollNow();
        deps.events?.onPing?.(reason);
      }) ?? null;
      unVisibility = deps.onVisibility?.(onVisible) ?? null;
      onVisible();
    },
    stop() {
      running = false;
      generation++;
      pollAgain = false;
      polling = null;
      beating = null;
      beatAgain = false;
      announceNext = false;
      clear(pollTimer);
      clear(beatTimer);
      pollTimer = beatTimer = null;
      hidePopup();
      unsubscribe?.();
      unVisibility?.();
      unsubscribe = unVisibility = null;
    },
    pollNow,
    heartbeatNow,
    hintPending(challenge) {
      if (!challenge) { hintedPending = null; return; }
      if (!running || !probe.visible() || challenge.fromMe || challenge.status !== 'pending' || challenge.id === hintedPending) return;
      hintedPending = challenge.id;
      if (current?.id !== challenge.id) void pollNow();
    },
    liveMatchId: () => live,
    noteLive(matchId) {
      live = matchId;
      announcedLive = matchId;
    },
  };
};
