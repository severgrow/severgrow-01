// WHEN THE SERVER SAYS "YOUR MOVE" (server/src/push/your-move.ts): the rules from
// docs/online/YOUR-MOVE-PUSH.md, with the owner's open questions on their recommended answers.
import { describe, expect, it } from 'vitest';
import {
  YOUR_MOVE_PUSH, parseSubscription, pushVerdict, shouldSendYourMove, yourMovePayload, yourMoveTopic,
} from '../src/push/your-move.js';

const base = { now: 10_000_000, liveManaged: false, turnPassed: true, toAccount: true, lastSentForMatchAt: null, lastSeenAt: null };

describe('who gets a "your move" alert', () => {
  it('the other seat, once the turn has passed to them', () => {
    expect(shouldSendYourMove(base)).toBe(true);
    expect(shouldSendYourMove({ ...base, turnPassed: false })).toBe(false);
  });
  it('never in a live Blitz duel, never a bot or guest seat', () => {
    expect(shouldSendYourMove({ ...base, liveManaged: true })).toBe(false);
    expect(shouldSendYourMove({ ...base, toAccount: false })).toBe(false);
  });
  it('not while they are looking at the game (asked the server in the last minute)', () => {
    expect(YOUR_MOVE_PUSH.lookingMs).toBe(60_000);
    expect(shouldSendYourMove({ ...base, lastSeenAt: base.now - 59_999 })).toBe(false);
    expect(shouldSendYourMove({ ...base, lastSeenAt: base.now - 60_000 })).toBe(true);
  });
  it('at most one per match every ten minutes', () => {
    expect(YOUR_MOVE_PUSH.perMatchGapMs).toBe(10 * 60_000);
    expect(shouldSendYourMove({ ...base, lastSentForMatchAt: base.now - 9 * 60_000 })).toBe(false);
    expect(shouldSendYourMove({ ...base, lastSentForMatchAt: base.now - 10 * 60_000 })).toBe(true);
  });
  it('an undelivered alert expires after twelve hours; five devices per account', () => {
    expect(YOUR_MOVE_PUSH.ttlSeconds).toBe(12 * 60 * 60);
    expect(YOUR_MOVE_PUSH.maxDevices).toBe(5);
  });
});

describe('what the push service answered', () => {
  it('201/202 sent, 404/410 gone (delete the subscription), 429/5xx later, the rest failed', () => {
    expect([201, 202].map(pushVerdict)).toEqual(['sent', 'sent']);
    expect([404, 410].map(pushVerdict)).toEqual(['gone', 'gone']);
    expect([429, 500, 503].map(pushVerdict)).toEqual(['later', 'later', 'later']);
    expect([400, 401, 403, 413].map(pushVerdict)).toEqual(['failed', 'failed', 'failed', 'failed']);
  });
});

describe('the message', () => {
  it('holds only the match and the opponent\'s public name, trimmed', () => {
    const p = JSON.parse(yourMovePayload('m-42', '  Fern-428 \n'));
    expect(p).toEqual({ v: 1, kind: 'move', match: 'm-42', opponent: 'Fern-428' });
    expect(JSON.parse(yourMovePayload('m', 'x'.repeat(200))).opponent).toHaveLength(40);
  });
  it('one topic per match: url-safe, 32 characters, the same each time', () => {
    const t = yourMoveTopic('m-42');
    expect(t).toMatch(/^[0-9a-f]{32}$/);
    expect(yourMoveTopic('m-42')).toBe(t);
    expect(yourMoveTopic('m-43')).not.toBe(t);
  });
});

describe('a subscription from the page', () => {
  const p256dh = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
  const auth = 'BTBZMqHH6r4Tts7J_aSIgg';
  it('keeps the https endpoint and the two browser keys', () => {
    expect(parseSubscription({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh, auth }, expirationTime: null }))
      .toEqual({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh, auth });
  });
  it('refuses anything else', () => {
    expect(parseSubscription(null)).toBeNull();
    expect(parseSubscription({ endpoint: 'http://x/y', keys: { p256dh, auth } })).toBeNull();
    expect(parseSubscription({ endpoint: 'https://x/' + 'y'.repeat(1100), keys: { p256dh, auth } })).toBeNull();
    expect(parseSubscription({ endpoint: 'https://x/y', keys: { p256dh: 'short', auth } })).toBeNull();
    expect(parseSubscription({ endpoint: 'https://x/y', keys: { p256dh, auth: 'a b' } })).toBeNull();
  });
});
