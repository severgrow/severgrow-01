// WHAT A PLAYER READS WHEN THE SERVER FAILS (2026-12-13). Found by walking the online keys with a
// failing server: a new player's first online tap showed "Request failed with status 503.", the
// client's own technical line for an answer that carries no sentence from the server (a gateway's
// bare 502/503/546, a wrong address). No network at all already had a proper sentence; a bare
// status did not. The rule now: the server's own sentence is said as it is; an answer WITHOUT one
// is never shown raw.
import { describe, expect, it } from 'vitest';
import { DuelClient, DuelError } from '../../server/src/client.js';
import type { KeyValue } from '../../server/src/client.js';
import { ONLINE } from '../../src/strings.js';
import { playerWords } from '../src/online/error-words.js';
import { createIdentityStore } from '../src/online/identity.js';
import { joinErrorWords } from '../src/online/lobby.js';
import { submitWithRetries } from '../src/online/retries.js';

const mem = (): KeyValue => {
  const map = new Map<string, string>();
  return { get: (k) => map.get(k) ?? null, set: (k, v) => void map.set(k, v), remove: (k) => void map.delete(k) };
};
const bare = (status: number) => ({ ok: false, status, json: async () => { throw new Error('not json'); } }) as never;
const guest = (n: number) => ({ ok: true, status: 201, json: async () => ({ ok: true, player: { id: `p${n}`, kind: 'guest', displayName: 'G' }, token: `t${n}`, serverNow: 0 }) }) as never;
const TECHNICAL = /status|\b\d{3}\b|request failed|failed to fetch|load failed/i;

describe('the words of an error', () => {
  it('keeps the sentence the server wrote', () => {
    expect(playerWords(new DuelError('RATE_LIMITED', 'Too many requests. Try again in a moment.', 429), 'fallback')).toBe('Too many requests. Try again in a moment.');
  });
  it('never shows the client\'s own line for an answer with no sentence, or a browser\'s', () => {
    expect(playerWords(new DuelError('HTTP_ERROR', 'Request failed with status 503.', 503), 'fallback')).toBe('fallback');
    expect(playerWords(new DuelError('HTTP_ERROR', 'Request failed (502).', 502), 'fallback')).toBe('fallback');
    expect(playerWords(new TypeError('Failed to fetch'), 'fallback')).toBe('fallback');
    expect(playerWords(new DuelError('INTERNAL', '   ', 500), 'fallback')).toBe('fallback');
    expect(playerWords('nonsense', 'fallback')).toBe('fallback');
  });
});

describe('a first online tap while the server hiccups', () => {
  it('a bare 503 is tried once more, and the player never hears of it', async () => {
    let calls = 0;
    const client = new DuelClient({ baseUrl: 'https://api.example', storage: mem(), fetch: async () => (++calls === 1 ? bare(503) : guest(calls)) });
    const status = await createIdentityStore({ client, storage: mem() }).ensure();
    expect(status).toMatchObject({ ok: true, identity: { token: 't2' } });
    expect(calls).toBe(2);
  });
  it('a server that keeps answering a bare 503 is said in a sentence, not as a status', async () => {
    const client = new DuelClient({ baseUrl: 'https://api.example', storage: mem(), fetch: async () => bare(503) });
    const status = await createIdentityStore({ client, storage: mem() }).ensure();
    expect(status.ok).toBe(false);
    const message = (status as { message: string }).message;
    expect(message).toMatch(/server/i);
    expect(message).not.toMatch(TECHNICAL);
  });
  it('a wrong address (a bare 404) is not repeated, and is not shown raw either', async () => {
    let calls = 0;
    const client = new DuelClient({ baseUrl: 'https://api.example', storage: mem(), fetch: async () => { calls++; return bare(404); } });
    const status = await createIdentityStore({ client, storage: mem() }).ensure();
    expect(calls).toBe(1);
    expect((status as { message: string }).message).not.toMatch(TECHNICAL);
  });
});

describe('the lobby\'s words for a failed tap', () => {
  it('names what it knows, and says "no answer" for a bare status or a dead connection', () => {
    expect(joinErrorWords(new DuelError('MATCH_FULL', 'x', 409))).toBe(ONLINE.errFull);
    expect(joinErrorWords(new DuelError('HTTP_ERROR', 'Request failed with status 503.', 503))).toBe(ONLINE.errNoAnswer);
    expect(joinErrorWords(new TypeError('Failed to fetch'))).toBe(ONLINE.errNoAnswer);
    expect(joinErrorWords(new DuelError('SOMETHING_NEW', 'x', 400))).toBe(ONLINE.errGeneric);
    expect(joinErrorWords(undefined)).toBe(ONLINE.errGeneric);
    expect(ONLINE.errNoAnswer).not.toMatch(TECHNICAL);
  });
});

describe('a move the server would not take', () => {
  const submit = (answer: () => never) => submitWithRetries({
    client: { submitAction: async () => answer() } as never, token: 't', matchId: 'm', expectedRevision: 1, requestId: 'r-1',
    actions: [{ t: 'EndAct' } as never], rulesVersion: '', sleep: async () => undefined,
  });
  it('a bare 503 on every try: "Reconnecting", and the move is kept', async () => {
    const out = await submit(() => { throw new DuelError('HTTP_ERROR', 'Request failed with status 503.', 503); });
    expect(out).toMatchObject({ ok: false, code: 'HTTP_ERROR', message: 'Reconnecting', keepDraft: true });
  });
  it('a bare 404: the cards come back, in the game\'s own sentence', async () => {
    const out = await submit(() => { throw new DuelError('HTTP_ERROR', 'Request failed with status 404.', 404); });
    expect(out).toMatchObject({ ok: false, message: ONLINE.errTurnFailed, keepDraft: false });
  });
  it('the server\'s own refusal is still said as it is', async () => {
    const out = await submit(() => { throw new DuelError('ILLEGAL_ACTION', 'That move is not legal right now.', 400); });
    expect(out).toMatchObject({ ok: false, message: 'That move is not legal right now.' });
  });
});
