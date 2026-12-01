// Shared types for the online client layer (Phase 3). No screens — only the seam.
import type { Action, Event, Player, View } from '../../../src/engine/index.js';
import type { MatchStatus, MatchViewPayload, OnlineGameResult } from '../../../server/src/protocol.js';
import type { SettledSeeds } from '../ui/seed-reveal.js';

/** Connection / sync status shown quietly in the UI (Phase 5). */
export type ConnectionStatus = 'online' | 'reconnecting' | 'offline' | 'client_too_old';

/** Opponent presence is display-only (P-11). */
export type PresenceStatus = 'online' | 'away' | 'unknown';

export type MatchPing = { revision: number; status: string };

export type PresenceSnapshot = { opponent: PresenceStatus };

/** Tiny Realtime channel contract; tests inject a fake. */
export type MatchChannel = {
  /** Subscribe to pings + presence for one match. Returns an unsubscribe. */
  subscribe(
    matchId: string,
    handlers: {
      onPing: (ping: MatchPing) => void;
      /** Content-free invalidation on the existing socket; never private message text. */
      onChat?: () => void;
      onReconnect?: () => void;
      /** Joined Realtime topic health; HTTP history remains authoritative. */
      onConnection?: (connected: boolean) => void;
      onPresence: (presence: PresenceSnapshot) => void;
    },
  ): () => void;
  /** Tell the channel we are on the page (optional; fakes may no-op). */
  track?(matchId: string, online: boolean): void;
};

/** What the UI needs from either LocalDriver or OnlineDriver (Phase 0 seam). */
export type MatchDriverSnapshot = {
  kind: 'online';
  matchId: string;
  seat: Player;
  status: MatchStatus;
  revision: number;
  turnStartRevision: number;
  /** Seat that moves first this match (shared-engine seeded lottery). */
  startingPlayer: Player;
  view: View;
  /**
   * The SERVER's own phase, never the local draft's shadow. A mid-turn Grow is only a local draft,
   * and one that ends the game (a Bloom that strangles) makes the draft's shadow GAME_OVER while
   * the match on the server is still active — so "the match is over" must be read from here, not
   * from `view`.
   */
  serverPhase: View['phase'];
  /** View with board/terrain hexes mapped for this seat's screen (Phase 3b). */
  screenView: View;
  legal: Action[];
  /** Legal actions with hexes in screen coords (map taps back before send). */
  screenLegal: Action[];
  events: Event[];
  /** Opponent / own events with hexes in screen coords for AnimQueue. */
  screenEvents: Event[];
  turnDeadlineAt: number | null;
  result: OnlineGameResult | null;
  /**
   * What this seat was PAID for this duel, when the server said. It IS wired end to end now:
   * `MatchViewPayload.seeds` (server/src/protocol.ts) is filled by the finished-view path from
   * `settleOnline`'s per-seat report (`server/src/service.ts` `payload` → `safeSettleOnline`), and
   * `server/tests/duel-seeds-report.test.ts` proves both seats get their own figure. A resignation
   * or a timeout settles nobody, so those payloads carry no field and the card shows no line.
   *
   * The client still reads it DEFENSIVELY and never infers an amount from the mode or the outcome —
   * a daily cap pays 0, and a resignation pays only the winner, so a guessed number would print money
   * nobody received (see `duelSeedsMessage` in ui/seed-reveal.ts).
   */
  seeds?: SettledSeeds;
  opponentName: string | null;
  connection: ConnectionStatus;
  presence: PresenceStatus;
  /** Remaining ms until deadline using the corrected clock; null when none. */
  remainingMs: number | null;
  /**
   * The SERVER's clock now, folded through the sync offset (`noteServerNow` in online/clock.ts), so
   * a duration can be worded without trusting this device's wall clock. Optional because a test
   * double may not keep a clock; a missing value means "do not print a countdown", never "invent one".
   */
  serverNow?: number;
  /** True when a local Grow draft exists after a committed Draw. */
  hasDraft: boolean;
  /** Quiet line for the UI ("Reconnecting", "Reload to update FUTASAKU", …). */
  notice: string | null;
  /** Seat perspective: Me=moss bottom, Opponent=lava top. */
  perspective: {
    me: Player;
    opp: Player;
    rotated: boolean;
    coachEnabled: boolean;
    hiddenDeckHintsEnabled: boolean;
    /** Score-bar words — the same ones the offline bar uses (see `src/strings.ts`). */
    scoreMeLabel: string;
    scoreOpponentLabel: string;
  };
};

export type OnlineIdentityRecord = {
  token: string;
  playerId: string;
  displayName: string | null;
  kind: 'guest' | 'account';
};

/** Payload that arrives from the sync engine. */
export type SyncedView = {
  player: MatchViewPayload;
  serverNow: number;
  /** Wall time when this payload was applied (for offset). */
  receivedAt: number;
};
