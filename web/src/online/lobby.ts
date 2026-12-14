// Phase 4 — lobby helpers (pure). Menu words live in src/strings.ts ONLINE.*.

import type { MatchListEntry, MatchStatus } from '../../../server/src/protocol.js';
export type { MatchStatus };
import { formatRemaining } from './clock.js';
import { PARKED_OFFER_MS, publicAppOrigin } from './config.js';
import { ONLINE } from '../../../src/strings.js';
import { DuelError } from '../../../server/src/client.js';
import { bareAnswer } from './error-words.js';

export const WARN_LAST_MS = 2 * 3_600_000; // last 2 hours (P-12)

/**
 * After this long parked in the Find-opponent queue, offer a practice match or the current
 * campaign level alongside waiting (never instead of it — the search keeps running). The number
 * lives in `config.ts`.
 */
export { PARKED_OFFER_MS };
export const isSearchParked = (elapsedMs: number, offerMs = PARKED_OFFER_MS): boolean => elapsedMs >= offerMs;

/**
 * What a Find tap may do with the queue. `park` is the only action that creates an entry, and
 * only when this client is not already in one and a cancel has landed. A repeat find resumes
 * the same entry. A find while a cancel is still in flight waits, so find → cancel → resume
 * cannot leave two queue entries.
 */
export type FindTap = 'park' | 'resume' | 'wait';

export const findTap = (hasSearch: boolean, cancelPending: boolean): FindTap => {
  if (cancelPending) return 'wait';
  if (hasSearch) return 'resume';
  return 'park';
};

/**
 * Error codes that mean this client's parked search or invite wait can never come back — keep
 * polling would only burn radio and leave the player on a dead screen.
 */
export const definiteMatchPollLost = (code: string | null | undefined): boolean => {
  if (!code) return false;
  switch (code) {
    case 'NOT_FOUND':
    case 'MATCH_NOT_FOUND':
    case 'NOT_A_PARTICIPANT':
    case 'MATCH_EXPIRED':
      return true;
    default:
      return false;
  }
};

export type MatchPollVerdict = 'active' | 'waiting' | 'cleared' | 'retry';

/**
 * One decision for the 2 s lobby polls (parked search, invite wait, rematch wait). Transient errors
 * retry; a finished waiting row or a definitive not-found clears local state.
 */
export const matchPollVerdict = (
  status: MatchStatus | null,
  errorCode: string | null | undefined,
): MatchPollVerdict => {
  if (status === 'active') return 'active';
  if (status === 'waiting') return 'waiting';
  if (status === 'finished') return 'cleared';
  if (definiteMatchPollLost(errorCode)) return 'cleared';
  return 'retry';
};

export type LobbyBucket = 'your_turn' | 'waiting' | 'finished';

export type LobbyRow = {
  matchId: string;
  bucket: LobbyBucket;
  opponentName: string;
  /** Short status word (never colour alone). */
  statusWord: string;
  /** Icon name for status (paired with the word). */
  statusIcon: 'play' | 'hourglass' | 'flag' | 'check' | 'replay';
  timeLeft: string | null;
  warnLastTwoHours: boolean;
  /** A finished duel with a real move log: its row opens the replay. */
  replayable: boolean;
  /** Timeout-grace line for the row (punchy): your spent grace, or the opponent's. */
  graceWord: string | null;
  /** True when the viewer already used their grace on a live match: their next miss loses. */
  atRisk: boolean;
  unseenTurn: boolean;
  inviteHint: string | null;
  /** Finished rows with an opponent: the "challenge again" key, and whether a rematch is waiting. */
  rematch: 'offer' | 'theirs' | 'mine' | null;
};

export const parseJoinHash = (hash: string): string | null => {
  const m = /^#\/join\/([A-Za-z0-9]{4,16})$/.exec(hash.trim());
  return m ? m[1]!.toUpperCase() : null;
};

/** The only shapes a code may take (matches parseJoinHash and the server's invite alphabet). */
export const INVITE_CODE_SHAPE = /^[A-Z0-9]{4,16}$/;

export const isWellFormedInviteCode = (code: string): boolean => INVITE_CODE_SHAPE.test(code);

/**
 * Turn whatever the player typed or pasted into a candidate code. Trims, keeps just the code when a
 * whole invite link was pasted, drops spaces and dashes (people read codes in groups; links wrap),
 * and uppercases. Callers still validate the result with `isWellFormedInviteCode`.
 */
export const normalizeInviteCodeInput = (raw: string): string => {
  const trimmed = raw.trim();
  const fromLink = /#\/join\/([A-Za-z0-9]{4,16})/.exec(trimmed);
  const base = fromLink ? fromLink[1]! : trimmed;
  return base.replace(/[\s-]+/g, '').toUpperCase();
};

export const inviteLink = (code: string, origin = publicAppOrigin()): string =>
  `${origin.replace(/\/+$/, '')}/#/join/${code.toUpperCase()}`;

export const shareInviteText = (code: string, origin = publicAppOrigin()): string =>
  ONLINE.shareInvite(inviteLink(code, origin));

/** Bucket a list entry for Your turn / Waiting / Finished. */
export const lobbyBucket = (entry: MatchListEntry): LobbyBucket => {
  if (entry.status === 'finished') return 'finished';
  if (entry.status === 'waiting') return 'waiting';
  if (entry.turnPlayer === entry.mySeat || entry.unseenTurn) return 'your_turn';
  return 'waiting';
};

/** A finished game whose opponent asked for a rematch: it waits on me, so it is listed with the live games. */
const rematchWaitsOnMe = (e: MatchListEntry): boolean => e.status === 'finished' && e.rematch === 'theirs';

export const sortLobbyEntries = (entries: readonly MatchListEntry[]): MatchListEntry[] => {
  const rank = (e: MatchListEntry) => {
    if (rematchWaitsOnMe(e)) return 0.5; // right after my turns, before games waiting on them
    const b = lobbyBucket(e);
    return b === 'your_turn' ? 0 : b === 'waiting' ? 1 : 2;
  };
  return [...entries].sort((a, b) => {
    const d = rank(a) - rank(b);
    if (d !== 0) return d;
    if (lobbyBucket(a) === 'your_turn') {
      const actionable = (e: MatchListEntry) => e.status === 'active' && e.turnPlayer === e.mySeat;
      const actual = Number(actionable(b)) - Number(actionable(a));
      if (actual) return actual;
      if (actionable(a) && actionable(b)) {
        const deadline = (e: MatchListEntry) => Number.isFinite(e.turnDeadlineAt) ? e.turnDeadlineAt! : Infinity;
        const first = deadline(a), second = deadline(b);
        if (first !== second) return first < second ? -1 : 1;
      }
    }
    return b.lastActivityAt - a.lastActivityAt;
  });
};

/** A waiting match's AGE (not a countdown): "3d", "5h", "12m" — so an open duel explains itself. */
export const formatWaitingAge = (ms: number): string => {
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  if (totalMin >= 24 * 60) return `${Math.floor(totalMin / (24 * 60))}d`;
  if (totalMin >= 60) return `${Math.floor(totalMin / 60)}h`;
  return `${Math.max(1, totalMin)}m`;
};

export const toLobbyRow = (
  entry: MatchListEntry,
  now: number,
  serverOffsetMs = 0,
): LobbyRow => {
  const bucket = lobbyBucket(entry);
  const remaining =
    entry.turnDeadlineAt === null
      ? null
      : Math.max(0, entry.turnDeadlineAt - (now + serverOffsetMs));
  // A WAITING match has no countdown, so the row shows how long it has been open instead — that is
  // what explains why the duel is still in the list (and that it will expire on its own).
  const waitingAge = formatWaitingAge(Math.max(0, now + serverOffsetMs - entry.lastActivityAt));
  const timeText =
    bucket === 'finished'
      ? null
      : entry.status === 'waiting'
        ? waitingAge
        : remaining === null
          ? null
          : formatRemaining(remaining);
  // A finished duel's row is the way into its REPLAY (owner brief, 2026-10-25), so it says what
  // tapping it does rather than only that it is over. A match that finished with no committed moves
  // (an abandoned waiting room) has nothing to watch, so it keeps the plain word.
  const replayable = bucket === 'finished' && entry.revision > 0;
  const rematch: LobbyRow['rematch'] = bucket === 'finished' && entry.opponentName?.trim()
    ? (entry as { rematch?: 'theirs' | 'mine' }).rematch ?? 'offer' : null;
  // A finished row says the result (owner, 2026-11-10: "just 'Won' or 'Lost'"); its replay and its
  // challenge-again are the row's own two keys, never words.
  const result = entry.result;
  const resultWord = !result ? ONLINE.statusFinished
    : result.winner === null ? ONLINE.rowDraw
      : result.winner === entry.mySeat ? ONLINE.rowWon : ONLINE.rowLost;
  const status =
    bucket === 'finished'
      ? { word: resultWord, icon: 'check' as const }
      : bucket === 'your_turn'
        ? { word: ONLINE.statusYourTurn, icon: 'play' as const }
        : entry.status === 'waiting'
          ? { word: ONLINE.statusWaitingFriend, icon: 'hourglass' as const }
          : { word: ONLINE.statusTheirTurn, icon: 'hourglass' as const };

  // Grace is public: the row explains why a match did not end on a missed deadline.
  const opponentSeat = entry.mySeat === 0 ? 1 : 0;
  const graceWord =
    entry.status !== 'active'
      ? null
      : (entry.graceUsed?.[entry.mySeat] ?? 0) > 0
        ? ONLINE.graceYouUsed
        : (entry.graceUsed?.[opponentSeat] ?? 0) > 0
          ? ONLINE.graceOpponentUsed
          : null;

  return {
    matchId: entry.matchId,
    bucket,
    // "MapleFox #7QK2": the tag tells two players with the same nature name apart.
    // No #tag (owner, 2026-11-09: "in YOUR MATCHES don't show players tags - those are mainly for
    // internal identification").
    opponentName: entry.opponentName?.trim() || ONLINE.opponentFallback,
    statusWord: status.word,
    statusIcon: status.icon,
    replayable,
    timeLeft: timeText,
    warnLastTwoHours: remaining !== null && remaining > 0 && remaining <= WARN_LAST_MS && bucket !== 'finished',
    graceWord,
    atRisk: graceWord === ONLINE.graceYouUsed,
    unseenTurn: entry.unseenTurn,
    inviteHint: entry.status === 'waiting' ? ONLINE.waitingInviteHint : null,
    rematch,
  };
};

/** Finished matches: keep the latest 10 only (plan). */
export const trimLobbyList = (entries: readonly MatchListEntry[]): MatchListEntry[] => {
  const sorted = sortLobbyEntries(entries);
  const live = sorted.filter((e) => lobbyBucket(e) !== 'finished' || rematchWaitsOnMe(e));
  const finished = sorted.filter((e) => lobbyBucket(e) === 'finished' && !rematchWaitsOnMe(e)).slice(0, 10);
  return [...live, ...finished];
};

/** The Your matches refresh while the hub is on screen (ms). */
export const HUB_POLL_MS = 10_000;
/** ...and while the list is open with a game waiting on the opponent: their Throw shows within 4 s. */
export const HUB_POLL_FAST_MS = 4_000;

export const hubPollMs = (s: { expanded: boolean; entries: readonly MatchListEntry[] }): number =>
  s.expanded && s.entries.some((e) => e.status === 'active' && e.turnPlayer !== e.mySeat) ? HUB_POLL_FAST_MS : HUB_POLL_MS;

export const yourTurnCount = (entries: readonly MatchListEntry[]): number =>
  entries.filter((e) => lobbyBucket(e) === 'your_turn').length;

export const pageTitleForLobby = (yourTurns: number, base = ONLINE.pageTitleBase): string =>
  yourTurns > 0 ? `(${yourTurns}) ${base} - your turn` : base;

export const friendlyJoinError = (code: string): string => {
  switch (code) {
    // THE CODES THE SERVER ACTUALLY SENDS. Every case below is a code some server path can emit;
    // `web/tests/lobby.test.ts` drives the REAL service to produce them and fails if a case here is
    // not a code the server knows. That guard exists because this function was silently dead: it
    // keyed on `BAD_CODE` / `FULL` / `EXPIRED` / `OWN_MATCH`, NONE of which the server has ever
    // emitted, so every failed join - a wrong code, an already-full duel, a finished one - fell
    // through to the generic "Something went wrong. Try again." A wrong invite code is the single
    // most likely thing to go wrong at a playtest, and it must never read as a broken app.
    case 'INVALID_REQUEST': // joinMatch: an empty code
    case 'MATCH_NOT_FOUND': // joinMatch: no duel has that code (wrong, or expired before a move)
    case 'NOT_FOUND':
    case 'MATCH_EXPIRED':
      return ONLINE.errBadOrExpired;
    case 'MATCH_FULL': // joinMatch: two players already in it
      return ONLINE.errFull;
    case 'MATCH_FINISHED': // joinMatch: the duel is over, and it kept its result
    case 'MATCH_NOT_ACTIVE':
      return ONLINE.errFinished;
    case 'ALREADY_JOINED': // storage-level race: you were added while the request was in flight
      return ONLINE.errAlreadyJoined;
    case 'TOO_MANY_MATCHES':
      // The code the server ACTUALLY emits when a player is at the open-match cap
      // (`server/src/service.ts`, `TOO_MANY_MATCHES`). It used to be spelled `TOO_MANY_OPEN` here
      // — a code no server path emits — so the specific line was dead and a capped player got the
      // generic one. `web/tests/lobby.test.ts` pins that this stays aligned with the server.
      return ONLINE.errTooMany;
    case 'RATE_LIMITED':
      return ONLINE.errRateLimited;
    case 'DB_UNAVAILABLE':
      // Transiently unreachable database. The retry works, so say so rather than implying a bug.
      return ONLINE.errDbBusy;
    case 'CLIENT_TOO_OLD':
      return ONLINE.errClientTooOld;
    default:
      return ONLINE.errGeneric;
  }
};

/**
 * What the lobby says for any failed tap: the line for a code it knows, "no answer" for a dead
 * connection or an answer that carried no sentence, the plain line for anything else. Never an
 * error's own text (web/tests/error-words.test.ts).
 */
export const joinErrorWords = (error: unknown): string => {
  if (bareAnswer(error) || (error instanceof Error && !(error instanceof DuelError))) return ONLINE.errNoAnswer;
  if (error instanceof DuelError) return friendlyJoinError(error.code);
  return ONLINE.errGeneric;
};


/**
 * WHERE A NAME MAY FOLD (2026-12-14). A guest's name is two words run together (MapleFox ...
 * WillowBadger, server/src/nature-names.ts). On a 320px phone the name column of Your matches holds
 * eight letters, and more than half of those names are longer, so there the name may fold between
 * its words (online.css). The parts, in order; joined they are the name, letter for letter.
 * No look-behind: iPhones before iOS 16.4 cannot read one and would fail to load this file.
 */
export const nameParts = (name: string): string[] => name.replace(/([a-z])([A-Z])/g, '$1\u0000$2').split('\u0000');

/**
 * The notice line of the online screen the player is looking at. What the game says before an
 * action (making sure of an identity, and failing to) belongs where the pressed key is; the hub's
 * line when no lobby screen is open, as before.
 */
export const noticeLineFor = (open: { hub: boolean; waiting: boolean; join: boolean }): string => {
  if (open.hub) return 'online-hub-notice';
  if (open.waiting) return 'online-waiting-notice';
  if (open.join) return 'online-join-notice';
  return 'online-hub-notice';
};

export const matchStatusLabel = (status: MatchStatus): string => {
  if (status === 'waiting') return ONLINE.statusWaitingFriend;
  if (status === 'active') return ONLINE.statusActive;
  return ONLINE.statusFinished;
};

/**
 * The game a parked search was CONTINUED into (owner, 2026-11-11): when the other searcher already
 * shares an open game with this player, the server ends this search and touches that game. So the
 * waiting page, seeing its search end, opens the active game touched since the search began (on the
 * server's clock), or null when there is none (then it goes home as before).
 */
export const continuedMatchAfterSearch = (
  matches: readonly { matchId: string; status: string; lastActivityAt: number }[],
  searchStartedServerMs: number,
  parkedMatchId: string,
): string | null => {
  const hit = matches
    .filter((m) => m.status === 'active' && m.matchId !== parkedMatchId && m.lastActivityAt >= searchStartedServerMs - 1_000)
    .sort((a, b) => b.lastActivityAt - a.lastActivityAt)[0];
  return hit?.matchId ?? null;
};
