// OnlineDriver seam: Views + filtered events only; never full authoritative State.
// Board / hand / AnimQueue / sounds are wired in Phase 5; this layer feeds them.

import type { Action, Event, Player, View } from '../../../src/engine/index.js';
import { DuelClient, firstPlayedBy } from '../../../server/src/client.js';
import type { MatchViewPayload, ReplayPayload } from '../../../server/src/protocol.js';
import { CURRENT_RULES_VERSION } from '../../../src/engine/index.js';
import { ONLINE } from '../../../src/strings.js';
import { mark } from '../logic/timing.js';
import type { SettledSeeds } from '../ui/seed-reveal.js';
import { remainingMs, correctedNow } from './clock.js';
import type { ClockState } from './clock.js';
import { createDraftEngine } from './draft.js';
import type { DraftEngine } from './draft.js';
import { deadlineTone } from './duel-hud.js';
import { createNoopChannel } from './channel.js';
import { onlinePerspective } from './perspective.js';
import type { Perspective } from './perspective.js';
import { newRequestId, submitWithRetries } from './retries.js';
import { playerWords } from './error-words.js';
import { createSyncEngine } from './sync.js';
import { subscribeOpponentStatus } from './live/opponent-status.js';
import type { SyncEngine, ViewReason } from './sync.js';
import type {
  ConnectionStatus,
  MatchChannel,
  MatchDriverSnapshot,
  PresenceStatus,
} from './types.js';

export type OnlineDriverOptions = {
  client: DuelClient;
  token: string;
  matchId: string;
  channel?: MatchChannel;
  /** Initial view from create/join/reconnect. */
  initial?: MatchViewPayload;
  initialServerNow?: number;
  now?: () => number;
  isVisible?: () => boolean;
  isOnline?: () => boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
  onChange?: (snap: MatchDriverSnapshot) => void;
};

export type OnlineDriver = {
  kind: 'online';
  start(): Promise<void>;
  stop(): void;
  snapshot(): MatchDriverSnapshot;
  /** Commit Draw immediately to the server. */
  draw(action: Action): Promise<{ ok: boolean; message?: string }>;
  /**
   * BLITZ (0.82): commit one mid-turn move (Grow / Bloom / Bomb / Blast) at once, so the opponent sees
   * it the moment it is made. Blitz never drafts, so there is nothing local to send with it.
   */
  commitNow(action: Action, options?: { rebase?: boolean }): Promise<{ ok: boolean; message?: string }>;
  /** Local draft mid-turn move (Grow / Bloom / …). */
  draftPlay(action: Action): boolean;
  draftUndo(): boolean;
  /** Send draft + the ending action (EndAct, or Discard during the DISCARD step) as one batch. */
  throwTurn(endAct: Action): Promise<{ ok: boolean; message?: string }>;
  /** Resign (not an engine action). */
  resign(): Promise<{ ok: boolean; message?: string }>;
  /** Skip catch-up replay (Phase 5 uses this; here it only clears pending events buffer). */
  skipCatchUp(): void;
  /** Pending opponent events for the animation pipeline (catch-up at 2x in Phase 5). */
  pendingEvents(): readonly Event[];
  /**
   * Where the pending events came from: 'live' = the enemy turn this device was waiting for
   * (a poll/ping while visible), 'gap' = turns missed while away (a resume/return), null = none.
   * Only a live reveal gets the full, readable pace; a gap keeps its 2x + Skip.
   */
  pendingOrigin(): 'live' | 'gap' | null;
  /**
   * The match's whole public event history, in one fetch (no `since`), for the finish screen's
   * highlights. Never replays or changes the live view; the caller decides when to ask.
   */
  history(): Promise<readonly Event[]>;
  /**
   * The finished duel's replay payload — one fetch, and the deterministic engine rebuilds every
   * position from it. Refused by the server while the duel is still being played.
   */
  replay(): Promise<ReplayPayload>;
  /** Map screen taps / draft hexes back to engine coords before send. */
  toEngineAction(screenAction: Action): Action;
  /** Perspective for this seat (Me=moss, Opponent=lava). */
  perspective(): Perspective;
  draft(): DraftEngine;
  sync(): SyncEngine;
};

/** A revision identifies the engine view. Match metadata can change independently. */
const sameMatchView = (previous: MatchViewPayload, next: MatchViewPayload): boolean =>
  next.matchId === previous.matchId &&
  next.rulesVersion === previous.rulesVersion &&
  next.revision === previous.revision &&
  next.status === previous.status &&
  next.turnStartRevision === previous.turnStartRevision &&
  next.seat === previous.seat &&
  next.startingPlayer === previous.startingPlayer &&
  next.turnPlayer === previous.turnPlayer &&
  next.actor === previous.actor &&
  next.turnDeadlineAt === previous.turnDeadlineAt &&
  next.graceUsed?.[0] === previous.graceUsed?.[0] &&
  next.graceUsed?.[1] === previous.graceUsed?.[1] &&
  next.gracePeriods === previous.gracePeriods &&
  next.opponent?.seat === previous.opponent?.seat &&
  next.opponent?.playerId === previous.opponent?.playerId &&
  next.opponent?.displayName === previous.opponent?.displayName &&
  next.seeds?.awarded === previous.seeds?.awarded &&
  next.seeds?.reason === previous.seeds?.reason &&
  JSON.stringify(next.result) === JSON.stringify(previous.result) &&
  next.events.length === 0 && previous.events.length === 0;

export const createOnlineDriver = (options: OnlineDriverOptions): OnlineDriver => {
  const channel = options.channel ?? createNoopChannel();
  const now = options.now ?? (() => Date.now());
  const draft = createDraftEngine({ matchId: options.matchId });

  let player: MatchViewPayload | null = options.initial ?? null;
  let connection: ConnectionStatus = 'online';
  let presence: PresenceStatus = 'unknown';
  let lastDeadlineTone: ReturnType<typeof deadlineTone> = 'none';
  let authoritativePresence: PresenceStatus = 'unknown';
  let stopPresence: (() => void) | null = null;
  let notice: string | null = null;
  let pendingEvents: Event[] = [];
  /** See `pendingOrigin()`: how the buffered events arrived. */
  let pendingOrigin: 'live' | 'gap' | null = null;
  let submitting = false;
  /** The newest revision that arrived while a move of mine was on its way (see onView). */
  let heldRevision = 0;
  /** The move is settled: anything newer than what is shown is asked for now, as live news. */
  const settled = () => {
    submitting = false;
    const missed = heldRevision > (player?.revision ?? 0);
    heldRevision = 0;
    if (missed) void sync.refresh('ping').catch((error: unknown) => console.error('[FUTASAKU] could not apply a match view', error));
  };
  /** When set, applyView does not buffer my own events (own Draw) or only their aftermath (own Throw). */
  let catchUpMode: 'all' | 'none' | 'aftermath' = 'all';
  let perspective: Perspective = onlinePerspective(options.initial?.seat ?? 0);

  const currentDeadlineTone = () => deadlineTone(remainingMs(sync.clock(), player?.turnDeadlineAt ?? null, now()));
  const emit = () => {
    lastDeadlineTone = currentDeadlineTone();
    if (player) options.onChange?.(snapshot());
  };

  const refreshPerspective = () => {
    if (player) perspective = onlinePerspective(player.seat);
  };
  refreshPerspective();

  const isAftermath = (e: Event): boolean =>
    e.t === 'Sever' || e.t === 'Rot' || e.t === 'Strangle' || e.t === 'GameEnd' || e.t === 'Discard';

  const applyView = (next: MatchViewPayload, _serverNow: number, reason: ViewReason = 'refresh', rebase: readonly Action[] = []) => {
    if (player && next.revision < player.revision) return;
    if (player && next.revision > player.revision && next.events.length > 0) {
      // Opponent turns: buffer all public events for catch-up replay.
      // Own Draw: skip (local buildSteps already animates).
      // Own Throw: only sever/rot/end aftermath — draft grows were already shown.
      // A ping/poll while the tab is visible is the live enemy turn; anything else is a gap
      // (a resume, a return to the tab, a network comeback) and keeps the 2x catch-up.
      const origin = reason === 'poll' || reason === 'ping' ? 'live' : 'gap';
      // MY MOVE'S ANSWER CAN CARRY THE OPPONENT'S WHOLE REPLY (2026-12-30): it was lost, and by the time it
      // was asked for again they had played. What I did is on the board already; from their first move on it is
      // news, and is shown like any turn of theirs.
      // The same for a turn I was told had not gone through, when it had: its tiles are on my board.
      const mode = catchUpMode === 'all' && draft.hasDraft() ? 'aftermath' : catchUpMode;
      const theirs = mode === 'all' ? 0 : firstPlayedBy(next.events, next.seat === 0 ? 1 : 0);
      const cut = theirs < 0 ? next.events.length : theirs;
      const mine = mode === 'aftermath' ? next.events.slice(0, cut).filter(isAftermath) : [];
      if (mode !== 'none' || cut < next.events.length) {
        pendingEvents = [...pendingEvents, ...mine, ...next.events.slice(cut)];
        pendingOrigin = origin;
      }
    }
    player = next;
    refreshPerspective();
    draft.syncFromServer(next.view, next.revision);
    for (const a of rebase) if (!draft.play(a)) break;
    draft.persist();
    emit();
  };

  if (player) {
    draft.syncFromServer(player.view, player.revision);
    // A reconnect/resume payload carries only the turns missed while away. Buffer them so the
    // page replays them (at 2x, skippable) through the same AnimQueue as a live opponent turn.
    if (player.events.length > 0) {
      pendingEvents = [...player.events];
      pendingOrigin = 'gap';
    }
  }

  const sync = createSyncEngine({
    client: options.client,
    token: options.token,
    matchId: options.matchId,
    channel,
    now,
    ...(options.isVisible ? { isVisible: options.isVisible } : {}),
    ...(options.isOnline ? { isOnline: options.isOnline } : {}),
    ...(options.setTimer ? { setTimer: options.setTimer } : {}),
    ...(options.clearTimer ? { clearTimer: options.clearTimer } : {}),
    minimumRevision: () => player?.revision ?? 0,
    onView: (p, serverNow, reason) => {
      // Sync has already sampled serverNow. Only publish a view change or a new deadline tone.
      if (reason !== 'initial' && player && sameMatchView(player, p)) {
        if (currentDeadlineTone() !== lastDeadlineTone) emit();
        return;
      }
      // THE NEWS OF MY OWN MOVE CAN ARRIVE BEFORE ITS ANSWER. Taken as it comes, it would replay my turn at
      // me and drop the Blitz moves still waiting. It is held, and read again once the answer is in.
      if (submitting) { heldRevision = Math.max(heldRevision, p.revision); return; }
      applyView(p, serverNow, reason);
    },
    onConnection: (status, nextNotice) => {
      if (connection === status && notice === nextNotice) return;
      connection = status;
      notice = nextNotice;
      emit();
    },
    onPresence: (p) => {
      if (authoritativePresence !== 'unknown' || presence === p) return;
      presence = p;
      emit();
    },
  });

  /**
   * The award this seat was paid for the duel, if the server told us. Read DEFENSIVELY: the field is
   * not in `MatchViewPayload` today, so this is normally absent and the finish card shows no Seeds
   * line (see `MatchDriverSnapshot.seeds` for the one server change that fills it). Never inferred
   * from the mode or the outcome — a daily cap pays 0 and a resignation pays only the winner.
   */
  const readSettledSeeds = (view: MatchViewPayload): Pick<MatchDriverSnapshot, 'seeds'> => {
    const reported = (view as MatchViewPayload & { seeds?: SettledSeeds }).seeds;
    if (!reported || typeof reported.awarded !== 'number') return {};
    return { seeds: { awarded: reported.awarded, reason: reported.reason ?? null } };
  };

  /** One shared "no moves" list, so an opponent's turn keeps hitting the screen-mapping cache. */
  const NO_ACTIONS: Action[] = [];
  const screenMemo: {
    view: unknown; viewPerspective: unknown; screenView: View | null;
    legal: unknown; legalPerspective: unknown; screenLegal: Action[] | null;
    events: unknown; eventsPerspective: unknown; screenEvents: MatchDriverSnapshot['screenEvents'] | null;
  } = { view: undefined, viewPerspective: undefined, screenView: null, legal: undefined, legalPerspective: undefined, screenLegal: null, events: undefined, eventsPerspective: undefined, screenEvents: null };

  const snapshot = (): MatchDriverSnapshot => {
    if (!player) {
      throw new Error('OnlineDriver has no view yet.');
    }
    const clock: ClockState = sync.clock();
    const view: View = draft.hasDraft() ? draft.view() : player.view;
    const legal: Action[] = draft.hasDraft() || player.actor === player.seat ? draft.legal() : NO_ACTIONS;
    // Each mapping is redone only when its input or the perspective is a different object (the
    // draft and the server view are replaced, never edited): a render asks for the snapshot many
    // times (tests/online-snapshot-cache.test.ts).
    if (screenMemo.view !== view || screenMemo.viewPerspective !== perspective) {
      screenMemo.view = view;
      screenMemo.viewPerspective = perspective;
      screenMemo.screenView = perspective.toScreenView(view);
    }
    if (screenMemo.legal !== legal || screenMemo.legalPerspective !== perspective) {
      screenMemo.legal = legal;
      screenMemo.legalPerspective = perspective;
      screenMemo.screenLegal = legal.map((a) => perspective.mapActionToScreen(a));
    }
    if (screenMemo.events !== player.events || screenMemo.eventsPerspective !== perspective) {
      screenMemo.events = player.events;
      screenMemo.eventsPerspective = perspective;
      screenMemo.screenEvents = player.events.map((e) => perspective.mapEventToScreen(e));
    }
    const screenView = screenMemo.screenView!;
    const screenLegal = screenMemo.screenLegal!;
    const screenEvents = screenMemo.screenEvents!;
    return {
      kind: 'online',
      matchId: player.matchId,
      seat: player.seat,
      status: player.status,
      revision: player.revision,
      turnStartRevision: player.turnStartRevision,
      startingPlayer: player.startingPlayer ?? player.view.turnPlayer,
      view,
      serverPhase: player.view.phase,
      screenView,
      legal,
      screenLegal,
      events: player.events,
      screenEvents,
      turnDeadlineAt: player.turnDeadlineAt,
      result: player.result,
      ...readSettledSeeds(player),
      opponentName: player.opponent?.displayName ?? null,
      connection,
      presence,
      remainingMs: remainingMs(clock, player.turnDeadlineAt, now()),
      // The same correction `remainingMs` uses: the server's clock, not this device's.
      serverNow: correctedNow(clock, now()),
      hasDraft: draft.hasDraft(),
      notice,
      perspective: {
        me: perspective.me,
        opp: perspective.opp,
        rotated: perspective.rotated,
        coachEnabled: perspective.coachEnabled,
        hiddenDeckHintsEnabled: perspective.hiddenDeckHintsEnabled,
        scoreMeLabel: perspective.labels.scoreMe,
        scoreOpponentLabel: perspective.labels.scoreOpponent,
      },
    };
  };

  const refetch = async () => {
    const res = await options.client.getState(options.token, options.matchId, player?.revision);
    // A recovery re-sync: treat whatever it carries as a gap (fast, skippable), never the live turn.
    applyView(res.player, res.serverNow, 'refresh');
    return res;
  };

  /**
   * THE SAME MOVE TRIED AGAIN KEEPS ITS ID (2026-12-30). Every answer was lost, so the player was told to try
   * again, yet the move may have landed: under a new id the server said "that turn is gone" to a turn it had
   * played. Under the old one it answers with what the move did.
   */
  let unanswered: { move: string; id: string } | null = null;
  const requestIdFor = (from: number, actions: readonly Action[]): string => {
    const move = JSON.stringify([from, actions]);
    if (unanswered?.move !== move) unanswered = { move, id: newRequestId() };
    return unanswered.id;
  };

  /** One action committed to the server at once (Draw, and every Blitz move). */
  const commitOne = async (action: Action, kind: 'draw' | 'move', rebase = false): Promise<{ ok: boolean; message?: string }> => {
    if (!player || submitting) return { ok: false, message: ONLINE.errBusy };
    submitting = true;
    try {
      mark('req:sent', { kind });
      const outcome = await submitWithRetries({
        client: options.client,
        token: options.token,
        matchId: options.matchId,
        expectedRevision: player.revision,
        requestId: requestIdFor(player.revision, [action]),
        actions: [action],
        rulesVersion: player.rulesVersion || CURRENT_RULES_VERSION,
        refetch,
      });
      if (!outcome.ok) {
        if (outcome.player) applyView(outcome.player, outcome.player.serverNow);
        notice = outcome.message;
        emit();
        return { ok: false, message: outcome.message };
      }
      catchUpMode = 'none';
      try {
        // BLITZ sends the local draft one move at a time (oldest first). The server's new view
        // replaces the draft, so the moves still waiting to be sent are laid back on top of it in
        // the SAME update: the board never flickers back while the next one is in flight.
        const keep = rebase ? draft.actions().slice(1) : [];
        applyView(outcome.response.player, outcome.response.serverNow, 'refresh', keep);
      } finally {
        catchUpMode = 'all';
      }
      mark('res:got', { kind, ok: true });
      mark('server:commit', { kind, serverNow: outcome.response.serverNow });
      return { ok: true };
    } finally {
      settled();
    }
  };

  return {
    kind: 'online',

    start() {
      stopPresence ??= subscribeOpponentStatus(options.matchId, value => {
        authoritativePresence = value;
        if (presence === value) return;
        presence = value;
        if (player) emit();
      });
      return sync.start();
    },

    stop() {
      stopPresence?.();
      stopPresence = null;
      sync.stop();
      draft.persist();
    },

    snapshot,

    async draw(action) {
      if (action.t !== 'Draw') {
        return { ok: false, message: ONLINE.errDrawOnly };
      }
      return commitOne(action, 'draw');
    },

    async commitNow(action, opts) {
      return commitOne(action, 'move', !!opts?.rebase);
    },

    draftPlay(action) {
      // Engine coords only — UI maps taps with toEngineAction first.
      const ok = draft.play(action);
      if (ok) {
        draft.persist();
        emit();
      }
      return ok;
    },

    draftUndo() {
      const ok = draft.undo();
      if (ok) {
        draft.persist();
        emit();
      }
      return ok;
    },

    async throwTurn(endAct) {
      if (!player || submitting) return { ok: false, message: ONLINE.errBusy };
      // A turn ends with EndAct (Grow step done, or empty hand) and, when there is a card
      // left, the Discard that finishes it. Both are submitted as the same atomic batch.
      if (endAct.t !== 'EndAct' && endAct.t !== 'Discard') {
        return { ok: false, message: ONLINE.errThrowShape };
      }
      submitting = true;
      const actions = [...draft.actions(), endAct];
      const requestId = requestIdFor(draft.baseRevision() || player.revision, actions);
      try {
        mark('req:sent', { kind: 'throw', actions: actions.length });
        const outcome = await submitWithRetries({
          client: options.client,
          token: options.token,
          matchId: options.matchId,
          expectedRevision: draft.baseRevision() || player.revision,
          requestId,
          actions,
          rulesVersion: player.rulesVersion || CURRENT_RULES_VERSION,
          refetch,
        });
        if (!outcome.ok) {
          if (!outcome.keepDraft) {
            draft.clear();
            if (outcome.player) applyView(outcome.player, outcome.player.serverNow);
            notice = ONLINE.errTurnFailed;
          } else {
            notice = outcome.message;
          }
          emit();
          return { ok: false, message: notice ?? outcome.message };
        }
        draft.clear();
        catchUpMode = 'aftermath';
        try {
          applyView(outcome.response.player, outcome.response.serverNow);
        } finally {
          catchUpMode = 'all';
        }
        mark('res:got', { kind: 'throw', ok: true });
        mark('server:commit', { kind: 'throw', serverNow: outcome.response.serverNow });
        notice = null;
        emit();
        return { ok: true };
      } finally {
        settled();
      }
    },

    async resign() {
      try {
        const res = await options.client.resign(options.token, options.matchId);
        catchUpMode = 'none';
        try {
          applyView(res.player, res.serverNow);
        } finally {
          catchUpMode = 'all';
        }
        return { ok: true };
      } catch (error) {
        const message = playerWords(error, ONLINE.errResignFailed);
        return { ok: false, message };
      }
    },

    /** One fetch of the whole public event history (no `since`) — used only by the finish screen. */
    async history() {
      const res = await options.client.getState(options.token, options.matchId);
      return res.player.events;
    },

    /**
     * The finished duel's REPLAY payload (owner brief, 2026-10-25): rules snapshot, seed, starting
     * seat and the ordered action log. One fetch; the engine rebuilds every position from it. The
     * server refuses this for an unfinished match, so the finish screen is its only caller.
     */
    async replay() {
      const res = await options.client.replay(options.token, options.matchId);
      return res.replay;
    },

    skipCatchUp() {
      pendingEvents = [];
      pendingOrigin = null;
      emit();
    },

    pendingEvents: () => pendingEvents,

    pendingOrigin: () => pendingOrigin,

    toEngineAction: (screenAction) => perspective.mapActionToEngine(screenAction),

    perspective: () => perspective,

    draft: () => draft,

    sync: () => sync,
  };
};

/** LocalDriver marker type so Phase 5 can switch on kind (offline Session stays as today). */
export type LocalDriverMarker = { kind: 'local'; viewer: Player };
