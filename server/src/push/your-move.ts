// WHEN THE SERVER SAYS "YOUR MOVE" (docs/online/YOUR-MOVE-PUSH.md; built behind a switch 2026-12-20, NOT
// wired into any route until the owner's keys and "go" exist). Pure rules, no I/O: the route and the
// move handler that will call these are the next step, and each rule is pinned by
// `server/tests/push-your-move.test.ts`.
//
// The owner's open questions keep the recommended answers until they say otherwise:
//   1. Off until the player turns it on (the page asks once; Settings has the switch).
//   2. Only "your move": no challenge or match-finished alerts.
//   3. No quiet hours (the device's own Do Not Disturb already does this).

import { sha256Hex } from '../sha256.js';

export const YOUR_MOVE_PUSH = {
  /** At most one alert per match in this window: a fast back-and-forth is one nudge, not ten. */
  perMatchGapMs: 10 * 60_000,
  /** A player who asked the server anything this recently is looking at the game: no alert. */
  lookingMs: 60_000,
  /** The push service drops an alert it could not deliver after this long (an old "your move" is noise). */
  ttlSeconds: 12 * 60 * 60,
  /** Devices (subscriptions) one account may keep; the oldest gives way to a new one. */
  maxDevices: 5,
  /** The alert is dropped for a subscription after this many failures in a row (not 404/410: those delete at once). */
  maxFailures: 5,
} as const;

export type YourMoveMoment = {
  /** Now, in ms. */
  readonly now: number;
  /** True for a live-managed (Blitz) duel: those are played in real time, never alerted. */
  readonly liveManaged: boolean;
  /** The move handed the turn to the other seat (`turnBoundaryAdvanced`). */
  readonly turnPassed: boolean;
  /** The other seat is a person with an account (a bot or a guest seat is never alerted). */
  readonly toAccount: boolean;
  /** When this match last alerted that account, or null. */
  readonly lastSentForMatchAt: number | null;
  /** When that account last asked the server anything, or null. */
  readonly lastSeenAt: number | null;
};

/** Whether this move should send one "your move" alert to the other seat. */
export const shouldSendYourMove = (m: YourMoveMoment): boolean => {
  if (!m.turnPassed || m.liveManaged || !m.toAccount) return false;
  if (m.lastSeenAt !== null && m.now - m.lastSeenAt < YOUR_MOVE_PUSH.lookingMs) return false;
  if (m.lastSentForMatchAt !== null && m.now - m.lastSentForMatchAt < YOUR_MOVE_PUSH.perMatchGapMs) return false;
  return true;
};

/** What a push service's answer means for the stored subscription (RFC 8030 §5, §7.3). */
export type PushVerdict = 'sent' | 'gone' | 'later' | 'failed';
export const pushVerdict = (status: number): PushVerdict => {
  if (status === 201 || status === 202) return 'sent';
  if (status === 404 || status === 410) return 'gone';
  if (status === 429 || status >= 500) return 'later';
  return 'failed';
};

/**
 * The message the browser decrypts and shows. Short keys keep it far inside one record; the service
 * worker (`web/public/futa04-sw.js`) reads exactly these. Names are the public display names the
 * opponent already sees in the game, trimmed.
 */
export type YourMovePayload = { readonly v: 1; readonly kind: 'move'; readonly match: string; readonly opponent: string };
export const yourMovePayload = (matchId: string, opponentName: string): string => {
  const opponent = opponentName.replace(/\s+/g, ' ').trim().slice(0, 40);
  const payload: YourMovePayload = { v: 1, kind: 'move', match: matchId.slice(0, 80), opponent };
  return JSON.stringify(payload);
};

/** One topic per match, so a newer "your move" replaces an undelivered older one (RFC 8030 §5.4). */
export const yourMoveTopic = (matchId: string): string => sha256Hex(`your-move:${matchId}`).slice(0, 32);

/** A stored subscription the page sent: https endpoint, the two browser keys, nothing else. */
export type StoredSubscription = { readonly endpoint: string; readonly p256dh: string; readonly auth: string };
export const parseSubscription = (input: unknown): StoredSubscription | null => {
  if (!input || typeof input !== 'object') return null;
  const { endpoint, keys } = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof endpoint !== 'string' || endpoint.length > 1024 || !/^https:\/\/[^\s]+$/.test(endpoint)) return null;
  const p256dh = keys?.p256dh;
  const auth = keys?.auth;
  if (typeof p256dh !== 'string' || !/^[A-Za-z0-9_-]{86,88}={0,2}$/.test(p256dh)) return null;
  if (typeof auth !== 'string' || !/^[A-Za-z0-9_-]{22,24}={0,2}$/.test(auth)) return null;
  return { endpoint, p256dh, auth };
};
