// WEB PUSH, WITH NOTHING BUT WEBCRYPTO ("Your move" notifications, docs/online/YOUR-MOVE-PUSH.md; built
// behind a switch 2026-12-20, NOT wired into any route until the owner's keys and "go" exist).
//
// Two standards, both done here with the runtime's own `crypto.subtle` (Node 22+ and the Deno Edge
// runtime have the same one), so the server takes no new dependency:
//
//   - RFC 8291 + RFC 8188: the message is encrypted for ONE browser ("aes128gcm"): an ECDH P-256
//     secret with the browser's key, mixed with its 16-byte auth secret through HKDF-SHA-256, then
//     one AES-128-GCM record. Pinned byte-for-byte by the RFC's own example (Appendix A) in
//     `server/tests/push-web-push.test.ts`.
//   - RFC 8292 (VAPID): the request carries a short ES256 token signed with the game's private key,
//     so the browser's push service knows the message is ours. The page subscribed with the matching
//     public key, so nobody else can push to that subscription.
//
// The message itself holds only what the notification shows: the match id and the opponent's public
// name. The push service (Google, Mozilla, Apple) sees neither: it relays ciphertext.

const enc = new TextEncoder();

export const b64urlEncode = (bytes: Uint8Array): string => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export const b64urlDecode = (text: string): Uint8Array => {
  const clean = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(clean + '='.repeat((4 - (clean.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const concat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

// TypeScript's DOM lib wants an ArrayBuffer-backed view; every array here is one.
const buf = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer as ArrayBuffer;

// The server compiles without the DOM library: name WebCrypto's types through the global it uses.
type Key = Awaited<ReturnType<typeof crypto.subtle.importKey>>;
type Jwk = { kty: 'EC'; crv: 'P-256'; x: string; y: string; d?: string; ext: boolean };

const hmac = async (key: Uint8Array, data: Uint8Array): Promise<Uint8Array> => {
  const k = await crypto.subtle.importKey('raw', buf(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, buf(data)));
};

/** HKDF-SHA-256 with one output block (RFC 5869): every length used here is at most 32 bytes. */
const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> => {
  const prk = await hmac(salt, ikm);
  return (await hmac(prk, concat(info, new Uint8Array([1])))).slice(0, length);
};

/** A P-256 key pair from its raw public point (65 bytes, uncompressed) and private scalar (32 bytes). */
const jwkFor = (publicRaw: Uint8Array, privateRaw?: Uint8Array): Jwk => {
  if (publicRaw.length !== 65 || publicRaw[0] !== 4) throw new Error('push: a P-256 public key is 65 bytes starting 0x04');
  return {
    kty: 'EC',
    crv: 'P-256',
    x: b64urlEncode(publicRaw.slice(1, 33)),
    y: b64urlEncode(publicRaw.slice(33, 65)),
    ...(privateRaw ? { d: b64urlEncode(privateRaw) } : {}),
    ext: true,
  };
};

/** The browser's half of a subscription (`PushSubscription.toJSON().keys`). */
export type PushKeys = { readonly p256dh: string; readonly auth: string };

/** The record size written into the header. One record holds every message this game sends. */
export const PUSH_RECORD_SIZE = 4096;

export type EncryptOptions = {
  /** Fixed salt (tests only). Normally 16 fresh random bytes per message. */
  readonly salt?: Uint8Array;
  /** Fixed sender key (tests only). Normally a fresh ECDH key pair per message. */
  readonly sender?: { readonly publicRaw: Uint8Array; readonly privateRaw: Uint8Array };
};

/**
 * Encrypt one message for one browser (RFC 8291 §3.4 + RFC 8188 §2): the returned bytes are the
 * whole request body (salt, record size, sender key, then the single record).
 */
export async function encryptForBrowser(plaintext: Uint8Array, keys: PushKeys, options: EncryptOptions = {}): Promise<Uint8Array> {
  const uaPublic = b64urlDecode(keys.p256dh);
  const authSecret = b64urlDecode(keys.auth);
  if (authSecret.length !== 16) throw new Error('push: the browser auth secret is 16 bytes');
  if (plaintext.length + 1 + 16 > PUSH_RECORD_SIZE) throw new Error('push: message too long for one record');
  const salt = options.salt ?? crypto.getRandomValues(new Uint8Array(16));

  let asPublic: Uint8Array;
  let asPrivate: Key;
  if (options.sender) {
    asPublic = options.sender.publicRaw;
    asPrivate = await crypto.subtle.importKey('jwk', jwkFor(options.sender.publicRaw, options.sender.privateRaw),
      { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  } else {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as { publicKey: Key; privateKey: Key };
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    asPrivate = pair.privateKey;
  }
  const uaKey = await crypto.subtle.importKey('raw', buf(uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivate, 256));

  // RFC 8291 §3.3-3.4: mix in the auth secret, bound to both public keys; then RFC 8188's key + nonce.
  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const aes = await crypto.subtle.importKey('raw', buf(cek), { name: 'AES-GCM' }, false, ['encrypt']);
  // One record, so it is also the last: the padding delimiter is 0x02 (RFC 8188 §2).
  const record = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(nonce) }, aes, buf(concat(plaintext, new Uint8Array([2])))));

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, PUSH_RECORD_SIZE, false);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, record);
}

/** The game's VAPID identity: the key pair the page subscribed with, and a contact for push services. */
export type VapidKeys = {
  /** Base64url of the 65-byte public point (the same value the page holds as VITE_PUSH_VAPID_PUBLIC). */
  readonly publicKey: string;
  /** Base64url of the 32-byte private scalar (a Supabase secret; never in the repository). */
  readonly privateKey: string;
  /** `mailto:` or `https:` contact the push services may use (RFC 8292 §2.1). */
  readonly subject: string;
};

/** A VAPID token lives at most 24 hours (RFC 8292 §2); 12 keeps clear of clock drift. */
export const VAPID_TOKEN_SECONDS = 12 * 60 * 60;

/** `Authorization: vapid t=…, k=…` for one push service (RFC 8292 §3). */
export async function vapidAuthorization(endpoint: string, vapid: VapidKeys, nowMs: number): Promise<string> {
  if (!/^(mailto:|https:)/.test(vapid.subject)) throw new Error('push: the VAPID subject is a mailto: or https: contact');
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64urlEncode(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(nowMs / 1000) + VAPID_TOKEN_SECONDS,
    sub: vapid.subject,
  })));
  const key = await crypto.subtle.importKey('jwk', jwkFor(b64urlDecode(vapid.publicKey), b64urlDecode(vapid.privateKey)),
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  // WebCrypto's ECDSA signature is already the raw r || s that JWS ES256 wants.
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, buf(enc.encode(`${header}.${claims}`))));
  return `vapid t=${header}.${claims}.${b64urlEncode(signature)}, k=${vapid.publicKey}`;
}

/** Everything a `fetch` to the push service needs. */
export type PushRequest = { readonly url: string; readonly init: { method: 'POST'; headers: Record<string, string>; body: Uint8Array } };

export type PushMessageOptions = {
  /** Seconds the push service may hold the message for an offline device. */
  readonly ttlSeconds: number;
  /** A newer message with the same topic replaces an undelivered older one (RFC 8030 §5.4). */
  readonly topic?: string;
};

/** One encrypted, signed push for one subscription. */
export async function pushRequest(
  subscription: { readonly endpoint: string; readonly keys: PushKeys },
  payload: string,
  vapid: VapidKeys,
  options: PushMessageOptions,
  nowMs: number,
): Promise<PushRequest> {
  if (!/^https:\/\//.test(subscription.endpoint)) throw new Error('push: a push endpoint is https');
  if (options.topic !== undefined && !/^[A-Za-z0-9_-]{1,32}$/.test(options.topic)) throw new Error('push: a topic is at most 32 base64url characters');
  const body = await encryptForBrowser(enc.encode(payload), subscription.keys);
  const headers: Record<string, string> = {
    TTL: String(Math.max(0, Math.floor(options.ttlSeconds))),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    Urgency: 'normal',
    Authorization: await vapidAuthorization(subscription.endpoint, vapid, nowMs),
  };
  if (options.topic) headers.Topic = options.topic;
  return { url: subscription.endpoint, init: { method: 'POST', headers, body } };
}
