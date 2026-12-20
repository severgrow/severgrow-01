// WEB PUSH WITH WEBCRYPTO ONLY (server/src/push/web-push.ts). The encryption is pinned byte-for-byte
// by RFC 8291's own worked example (§5 and Appendix A): same keys, same salt, same body. The VAPID
// token is checked the way a push service checks it: decode, then verify the ES256 signature with
// the public key the page subscribed with.
import { createDecipheriv, createECDH, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  PUSH_RECORD_SIZE, VAPID_TOKEN_SECONDS, b64urlDecode, b64urlEncode, encryptForBrowser, pushRequest, vapidAuthorization,
} from '../src/push/web-push.js';

// RFC 8291 §5 / Appendix A, whitespace removed.
const RFC = {
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  body:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
    'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
    'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

const text = new TextDecoder();

/** What a browser does with the body: an independent path through node:crypto, not the code under test. */
const browserDecrypt = (body: Uint8Array, uaPrivate: Uint8Array, uaPublic: Uint8Array, auth: Uint8Array): string => {
  const salt = body.subarray(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset).getUint32(16, false);
  expect(rs).toBe(PUSH_RECORD_SIZE);
  const idlen = body[20]!;
  const asPublic = body.subarray(21, 21 + idlen);
  const record = body.subarray(21 + idlen);
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(Buffer.from(uaPrivate));
  const secret = ecdh.computeSecret(Buffer.from(asPublic));
  const hk = (salt_: Uint8Array, ikm: Uint8Array, info: Buffer, n: number) => {
    const prk = createHmac('sha256', Buffer.from(salt_)).update(Buffer.from(ikm)).digest();
    return createHmac('sha256', prk).update(Buffer.concat([info, Buffer.from([1])])).digest().subarray(0, n);
  };
  const ikm = hk(auth, secret, Buffer.concat([Buffer.from('WebPush: info\0'), Buffer.from(uaPublic), Buffer.from(asPublic)]), 32);
  const cek = hk(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hk(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(Buffer.from(record.subarray(record.length - 16)));
  const plain = Buffer.concat([d.update(Buffer.from(record.subarray(0, record.length - 16))), d.final()]);
  expect(plain[plain.length - 1]).toBe(2); // the last (and only) record's padding delimiter
  return text.decode(plain.subarray(0, plain.length - 1));
};

describe('base64url', () => {
  it('round-trips bytes without padding or + and /', () => {
    const bytes = new Uint8Array([0xfb, 0xff, 0xbf, 0x00, 0x01]);
    const t = b64urlEncode(bytes);
    expect(t).not.toMatch(/[+/=]/);
    expect([...b64urlDecode(t)]).toEqual([...bytes]);
  });
});

describe('message encryption (RFC 8291)', () => {
  it('reproduces the RFC 8291 example body exactly', async () => {
    const body = await encryptForBrowser(b64urlDecode(RFC.plaintext), { p256dh: RFC.uaPublic, auth: RFC.auth }, {
      salt: b64urlDecode(RFC.salt),
      sender: { publicRaw: b64urlDecode(RFC.asPublic), privateRaw: b64urlDecode(RFC.asPrivate) },
    });
    expect(b64urlEncode(body)).toBe(RFC.body);
    expect(text.decode(b64urlDecode(RFC.plaintext))).toBe('When I grow up, I want to be a watermelon');
  });

  it('a fresh message (random salt and sender key) opens with the browser key, and never repeats', async () => {
    const keys = { p256dh: RFC.uaPublic, auth: RFC.auth };
    const message = JSON.stringify({ v: 1, kind: 'move', match: 'm-1', opponent: 'Fern-428' });
    const a = await encryptForBrowser(new TextEncoder().encode(message), keys);
    const b = await encryptForBrowser(new TextEncoder().encode(message), keys);
    expect(b64urlEncode(a)).not.toBe(b64urlEncode(b));
    for (const body of [a, b]) {
      expect(browserDecrypt(body, b64urlDecode(RFC.uaPrivate), b64urlDecode(RFC.uaPublic), b64urlDecode(RFC.auth))).toBe(message);
    }
  });

  it('refuses a bad auth secret, a bad browser key and a message too long for one record', async () => {
    await expect(encryptForBrowser(new Uint8Array(1), { p256dh: RFC.uaPublic, auth: 'AAAA' })).rejects.toThrow(/auth secret/);
    await expect(encryptForBrowser(new Uint8Array(1), { p256dh: 'AAAA', auth: RFC.auth })).rejects.toThrow();
    await expect(encryptForBrowser(new Uint8Array(PUSH_RECORD_SIZE), { p256dh: RFC.uaPublic, auth: RFC.auth })).rejects.toThrow(/too long/);
  });
});

/** A throwaway VAPID pair, made the way `web-push generate-vapid-keys` makes one (raw point + scalar). */
const vapidPair = () => {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    publicKey: b64urlEncode(new Uint8Array(ecdh.getPublicKey())),
    privateKey: b64urlEncode(new Uint8Array(ecdh.getPrivateKey())),
    subject: 'mailto:push@example.com',
  };
};

describe('VAPID (RFC 8292)', () => {
  it('signs a token for the push service origin that verifies with the public key', async () => {
    const vapid = vapidPair();
    const now = Date.UTC(2026, 11, 20, 12, 0, 0);
    const auth = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc:def', vapid, now);
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(auth);
    expect(m).not.toBeNull();
    const [, h, c, s, k] = m!;
    expect(k).toBe(vapid.publicKey);
    expect(JSON.parse(text.decode(b64urlDecode(h!)))).toEqual({ typ: 'JWT', alg: 'ES256' });
    const claims = JSON.parse(text.decode(b64urlDecode(c!)));
    expect(claims).toEqual({ aud: 'https://fcm.googleapis.com', exp: now / 1000 + VAPID_TOKEN_SECONDS, sub: vapid.subject });
    expect(VAPID_TOKEN_SECONDS).toBeLessThanOrEqual(24 * 60 * 60);
    const raw = b64urlDecode(vapid.publicKey);
    const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64urlEncode(raw.slice(1, 33)), y: b64urlEncode(raw.slice(33)) },
      { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64urlDecode(s!), new TextEncoder().encode(`${h}.${c}`));
    expect(ok).toBe(true);
  });

  it('refuses a subject that is not a contact', async () => {
    await expect(vapidAuthorization('https://push.example.net/x', { ...vapidPair(), subject: 'futasaku' }, 0)).rejects.toThrow(/subject/);
  });
});

describe('the push request', () => {
  it('carries the encrypted body, TTL, topic and VAPID header; nothing in the clear', async () => {
    const vapid = vapidPair();
    const payload = JSON.stringify({ v: 1, kind: 'move', match: 'm-7', opponent: 'Fern-428' });
    const req = await pushRequest({ endpoint: 'https://push.example.net/push/JzLQ3raZJfFBR0aqvOMsLrt54w4rJUsV', keys: { p256dh: RFC.uaPublic, auth: RFC.auth } },
      payload, vapid, { ttlSeconds: 43200, topic: 'a'.repeat(32) }, Date.now());
    expect(req.url).toBe('https://push.example.net/push/JzLQ3raZJfFBR0aqvOMsLrt54w4rJUsV');
    expect(req.init.method).toBe('POST');
    expect(req.init.headers).toMatchObject({ TTL: '43200', 'Content-Encoding': 'aes128gcm', Topic: 'a'.repeat(32), Urgency: 'normal' });
    expect(req.init.headers.Authorization).toMatch(/^vapid t=.+, k=/);
    expect(Buffer.from(req.init.body).includes(Buffer.from('Fern-428'))).toBe(false);
    expect(browserDecrypt(req.init.body, b64urlDecode(RFC.uaPrivate), b64urlDecode(RFC.uaPublic), b64urlDecode(RFC.auth))).toBe(payload);
  });

  it('refuses a plain-http endpoint and a topic the push service would reject', async () => {
    const sub = { endpoint: 'http://push.example.net/x', keys: { p256dh: RFC.uaPublic, auth: RFC.auth } };
    await expect(pushRequest(sub, '{}', vapidPair(), { ttlSeconds: 1 }, 0)).rejects.toThrow(/https/);
    await expect(pushRequest({ ...sub, endpoint: 'https://push.example.net/x' }, '{}', vapidPair(), { ttlSeconds: 1, topic: 'has space' }, 0)).rejects.toThrow(/topic/);
  });
});
