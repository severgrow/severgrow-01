// One player token for Play Online (separate from per-match DuelClient sessions). P-3 link codes.
import { DuelClient, DuelError, browserStorage } from '../../../server/src/client.js';
import type { KeyValue } from '../../../server/src/client.js';
import type { OnlineIdentityRecord } from './types.js';
import { bareAnswer, playerWords } from './error-words.js';
import { say } from '../logic/mouse-words.js';

export const IDENTITY_STORAGE_KEY = 'severgrow.duel.identity.v1';
/** Storage events expose the raw prefixed key; unrelated writes must never trigger a storage probe. */
export const isIdentityStorageEvent = (key: string | null, prefix: string): boolean =>
  key === null || key === prefix + IDENTITY_STORAGE_KEY;

// Same-tab storage writes do not emit the browser's storage event. Notify online consumers at
// the successful write boundary so guest creation/account linking need no discovery timer.
const identityListeners = new Set<(identity: OnlineIdentityRecord | null) => void>();
export const subscribeIdentityChanges = (listener: (identity: OnlineIdentityRecord | null) => void) => {
  identityListeners.add(listener);
  return () => { identityListeners.delete(listener); };
};
export const notifyIdentityChanged = (identity: OnlineIdentityRecord | null) => {
  for (const listener of identityListeners) {
    try { listener(identity); } catch { /* A presentation listener must not fail a stored identity. */ }
  }
};

const STORAGE_BLOCKED_MESSAGE =
  'This browser blocked storage. Online matches cannot be kept on this device.';
// Said only after two attempts got no answer at all (owner screenshot, 2026-11-18): the server was
// silent, not the player's connection, so the line says so and asks for one more tap.
const CREATE_FAILED_MESSAGE =
  'The server did not answer. Tap again in a moment.';

export type IdentityStatus =
  | {
      ok: true;
      identity: OnlineIdentityRecord;
      /** True only when a rejected/malformed identity was discarded and replaced with a fresh guest. */
      replaced?: true;
    }
  | { ok: false; reason: 'storage_blocked' | 'storage_cleared' | 'create_failed' | 'superseded'; message: string };

export type IdentityStore = {
  /** Load or silently create a guest. */
  ensure(): Promise<IdentityStatus>;
  /** Current stored identity, or null. */
  peek(): OnlineIdentityRecord | null;
  /** Replace the stored token after a link-code redeem (never moves an existing token). */
  adopt(identity: OnlineIdentityRecord): IdentityStatus;
  /**
   * Discard a rejected identity and mint a fresh guest on this device. Called when the server
   * answers 401 UNAUTHORIZED for the stored token. Removes the dead record FIRST, so a failed
   * create can never leave `ensure()` returning the unusable token again. Concurrent callers share
   * one guest — a burst of 401s can never create a pile of guests.
   *
   * `rejected` is the token the server refused. An answer can arrive after the player has signed in: the
   * device then holds ANOTHER token, which nobody refused, and it is left alone (2026-12-30).
   */
  recover(rejected?: string): Promise<IdentityStatus>;
  /** Issue a one-time link code for another browser. */
  createLinkCode(): Promise<{ code: string; expiresAt: number }>;
  /** Redeem a link code → new token for the same player on this device. */
  redeemLinkCode(code: string): Promise<IdentityStatus>;
  /** Honest storage note for Settings. */
  storageAvailable(): boolean;
};

const parseIdentity = (raw: string | null): OnlineIdentityRecord | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OnlineIdentityRecord>;
    if (typeof parsed.token !== 'string' || typeof parsed.playerId !== 'string') return null;
    if (parsed.kind !== 'guest' && parsed.kind !== 'account') return null;
    return {
      token: parsed.token,
      playerId: parsed.playerId,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : null,
      kind: parsed.kind,
    };
  } catch {
    return null;
  }
};

/** Read the current device identity without probing storage or sending a request. */
export const storedOnlineIdentity = (): OnlineIdentityRecord | null => {
  try {
    return parseIdentity(globalThis.localStorage?.getItem(IDENTITY_STORAGE_KEY) ?? null);
  } catch {
    return null;
  }
};

/**
 * The name stored on THIS device for exactly `playerId`, or null.
 *
 * Territory's always-on identity line (owner, 2026-10-30) needs the player's own name without a new
 * request: the identity record already carries it (a guest's generated nature name, or the account's
 * chosen one), and a record belonging to another player is never borrowed. The channel's storage
 * prefix is applied below us (`channel.ts` patches `Storage.prototype`), so the plain key is right.
 */
export const storedDisplayName = (playerId: string): string | null => {
  try {
    const raw = globalThis.localStorage?.getItem(IDENTITY_STORAGE_KEY) ?? null;
    const parsed = raw ? JSON.parse(raw) as { playerId?: unknown; displayName?: unknown } : null;
    if (!parsed || parsed.playerId !== playerId || typeof parsed.displayName !== 'string') return null;
    const name = parsed.displayName.trim();
    return name ? name : null;
  } catch {
    return null;
  }
};

/** Guest mints in flight, per device storage (shared by every identity store on it). */
const deviceMints = new Map<unknown, Promise<IdentityStatus>>();
const deviceSlot = (storage: KeyValue | null): unknown => (storage ? storage.backing ?? storage : null);

export const createIdentityStore = (options: {
  client: DuelClient;
  storage?: KeyValue | null;
  /** Notified once each time a rejected identity is replaced with a fresh guest. */
  onReplaced?: (identity: OnlineIdentityRecord) => void;
}): IdentityStore => {
  const storage = options.storage === undefined ? browserStorage() : options.storage;
  const client = options.client;

  const write = (identity: OnlineIdentityRecord): IdentityStatus => {
    if (!storage) {
      return {
        ok: false,
        reason: 'storage_blocked',
        message: STORAGE_BLOCKED_MESSAGE,
      };
    }
    try {
      storage.set(IDENTITY_STORAGE_KEY, JSON.stringify(identity));
    } catch {
      return {
        ok: false,
        reason: 'storage_blocked',
        message: STORAGE_BLOCKED_MESSAGE,
      };
    }
    notifyIdentityChanged(identity);
    return { ok: true, identity };
  };

  const peek = (): OnlineIdentityRecord | null => {
    if (!storage) return null;
    try {
      return parseIdentity(storage.get(IDENTITY_STORAGE_KEY));
    } catch {
      return null;
    }
  };

  const createGuest = async (): Promise<IdentityStatus> => {
    try {
      // A guest creation that got NO answer (the real server sometimes leaves one silent; measured
      // 2026-11-18) is tried once more before the player hears about it. So is a gateway's bare
      // 5xx, which is the server away for a moment and not a refusal (2026-12-13). A real answer
      // is final.
      const created = await client.createGuest().catch((error: unknown) => {
        if (error instanceof DuelError && !(bareAnswer(error) && error.status >= 500)) throw error;
        return client.createGuest();
      });
      const current = peek();
      if (current) return { ok: true, identity: current };
      return write({
        token: created.token,
        playerId: created.player.id,
        displayName: created.player.displayName,
        kind: created.player.kind,
      });
    } catch (error) {
      const message = playerWords(error, say(CREATE_FAILED_MESSAGE));
      return { ok: false, reason: 'create_failed', message };
    }
  };

  /** The last swap: a second late answer about the same dead token is given the token that replaced it. */
  let healed: { from: string; to: string } | null = null;
  const doRecover = async (rejected?: string): Promise<IdentityStatus> => {
    if (!storage) {
      return { ok: false, reason: 'storage_blocked', message: STORAGE_BLOCKED_MESSAGE };
    }
    const held = peek();
    if (rejected !== undefined && held && held.token !== rejected) {
      return healed?.from === rejected && healed.to === held.token
        ? { ok: true, identity: held }
        : { ok: false, reason: 'superseded', message: say(CREATE_FAILED_MESSAGE) };
    }
    // Drop the rejected record first: if minting a guest then fails, `ensure()` starts over
    // (creating a guest) instead of handing back the token the server just refused.
    try {
      storage.remove(IDENTITY_STORAGE_KEY);
      notifyIdentityChanged(null);
    } catch {
      return { ok: false, reason: 'storage_blocked', message: STORAGE_BLOCKED_MESSAGE };
    }
    const status = await mintGuest();
    if (status.ok) {
      if (rejected !== undefined) healed = { from: rejected, to: status.identity.token };
      options.onReplaced?.(status.identity);
      return { ...status, replaced: true };
    }
    return status;
  };

  let recovering: Promise<IdentityStatus> | null = null;

  /**
   * ONE GUEST MINT AT A TIME (owner, 2026-11-15: "pressing the level takes several seconds to
   * start"). The boot warm-up and the first Practice tap both call `ensure()`; with nothing stored
   * each used to POST its own guest, so the tap always paid a fresh round trip (and the device could
   * end up with two guests, the second overwriting the first). Callers now share the mint already on
   * its way, so a tap during the boot warm-up costs nothing extra.
   */
  let minting: Promise<IdentityStatus> | null = null;
  const mintGuest = (): Promise<IdentityStatus> => {
    if (minting) return minting;
    // ANOTHER STORE ON THE SAME DEVICE STORAGE may already be minting (the Seeds settle and the lobby
    // each keep a store; measured 2026-11-16: two guests POSTed within 250 ms on a fresh device, the
    // second overwriting the first). Wait for that one and take what it stored.
    const slot = deviceSlot(storage);
    const other = slot ? deviceMints.get(slot) : undefined;
    const inFlight = other
      ? other.then((status) => {
        const stored = peek();
        // It failed (after its own second try): that is the answer for everyone who waited, or each of them
        // would ask an unwell server twice more at the same moment. Whoever asks after this starts afresh.
        return stored ? { ok: true as const, identity: stored } : status;
      })
      : createGuest();
    minting = inFlight;
    if (slot && !other) deviceMints.set(slot, inFlight);
    void inFlight.finally(() => {
      if (minting === inFlight) minting = null;
      if (slot && deviceMints.get(slot) === inFlight) deviceMints.delete(slot);
    });
    return inFlight;
  };

  const recover = (rejected?: string): Promise<IdentityStatus> => {
    if (recovering) return recovering;
    const inFlight = doRecover(rejected);
    recovering = inFlight;
    void inFlight.finally(() => {
      if (recovering === inFlight) recovering = null;
    });
    return inFlight;
  };

  return {
    storageAvailable: () => storage !== null,

    peek,

    adopt: (identity) => write(identity),

    async ensure() {
      const existing = peek();
      if (existing) return { ok: true, identity: existing };
      if (!storage) {
        return {
          ok: false,
          reason: 'storage_blocked',
          message: STORAGE_BLOCKED_MESSAGE,
        };
      }
      return mintGuest();
    },

    recover,

    async createLinkCode() {
      const identity = peek();
      if (!identity) throw new DuelError('NO_IDENTITY', 'No online identity on this device.', 0);
      const res = await client.createLinkCode(identity.token);
      return { code: res.code, expiresAt: res.expiresAt };
    },

    async redeemLinkCode(code: string) {
      const redeemed = await client.redeemLinkCode(code.trim().toUpperCase());
      return write({
        token: redeemed.token,
        playerId: redeemed.player.id,
        displayName: redeemed.player.displayName,
        kind: redeemed.player.kind,
      });
    },
  };
};
