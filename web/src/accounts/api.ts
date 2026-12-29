// What the accounts ask the server, and the identity this device keeps. No page in here: mount.ts paints.
import { DUEL_CLIENT_VERSION } from '../../../server/src/client.js';
import type { KeyValue } from '../../../server/src/client.js';
import { CURRENT_RULES_VERSION } from '../../../src/engine/index.js';
import { duelApiUrl, duelRegion } from '../online/config.js';
import { IDENTITY_STORAGE_KEY } from '../online/identity.js';
import { googleEnabled } from './core.js';
import { authJson } from './email-auth.js';
import { GOOGLE_ON_KEY } from './menu-key.js';
import { signInWarmer } from './warm.js';

export type Identity = { token: string; playerId: string; displayName: string | null; kind: 'guest' | 'account' };

export const env = (): Record<string, string | undefined> => (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
export const supabase = (): { url: string; key: string } | null => {
  const url = env().VITE_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = env().VITE_SUPABASE_ANON_KEY?.trim();
  return url && key ? { url, key } : null;
};

export const readIdentity = (kv: KeyValue | null): Identity | null => {
  try {
    const raw = kv?.get(IDENTITY_STORAGE_KEY);
    const v = raw ? (JSON.parse(raw) as Partial<Identity>) : null;
    return v && typeof v.token === 'string' && typeof v.playerId === 'string' ? (v as Identity) : null;
  } catch {
    return null;
  }
};
export const writeIdentity = (kv: KeyValue | null, id: Identity): boolean => {
  try {
    if (!kv) return false;
    kv.set(IDENTITY_STORAGE_KEY, JSON.stringify(id));
    return true;
  } catch {
    return false;
  }
};

export const apiUrl = (path: string): string | null => {
  const api = duelApiUrl();
  if (!api) return null;
  const region = duelRegion();
  return `${api}${path}${region ? `?forceFunctionRegion=${encodeURIComponent(region)}` : ''}`;
};
/** Wakes the server before a sign-in hand-over (warm.ts): one GET /v1/health, at most once a minute. */
export const warmSignIn = signInWarmer(async () => {
  const url = apiUrl('/v1/health');
  if (url && navigator.onLine) await fetch(url, { method: 'GET', cache: 'no-store' });
});
export const apiRequest = async (method: 'POST' | 'PATCH', path: string, body: unknown, token: string | null, timeoutMs?: number): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> => {
  const url = apiUrl(path);
  if (!url) return { ok: false, status: 0, json: {} };
  return authJson(url, {
    method,
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-futasaku-client-version': DUEL_CLIENT_VERSION,
      'x-futasaku-rules-version': CURRENT_RULES_VERSION,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  }, fetch, timeoutMs);
};
export const apiPost = (path: string, body: unknown, token: string | null) => apiRequest('POST', path, body, token);
/** Does this identity have any online match at all? null when it cannot be told (offline, error). */
export const hasMatches = async (token: string): Promise<boolean | null> => {
  const url = apiUrl('/v1/players/me/matches');
  if (!url) return null;
  try {
    const res = await authJson(url, { headers: { accept: 'application/json', authorization: `Bearer ${token}`, 'x-futasaku-client-version': DUEL_CLIENT_VERSION, 'x-futasaku-rules-version': CURRENT_RULES_VERSION } });
    if (!res.ok) return null;
    const body = res.json as { matches?: unknown };
    return Array.isArray(body.matches) ? body.matches.length > 0 : null;
  } catch {
    return null;
  }
};
/** PATCH /v1/players/me chooses a display name (server/src/fetch-app.ts). */
export const apiPatch = (path: string, body: unknown, token: string | null) => apiRequest('PATCH', path, body, token);

const SETTINGS_CACHE = 'futasaku.auth.google.v1';
/** Carries "Deleted." across the reload that follows an erase (deleteAccount / deleteGuestData). */
export const ERASED_NOTE_KEY = 'futasaku.auth.erased.v1';
/**
 * Is "Continue with Google" switched on in the Supabase dashboard? The answer is REMEMBERED on the
 * device (GOOGLE_ON_KEY) so the menu can paint its account key with the other keys on the next
 * visit (./menu-key.ts), and it is re-asked in the background once per session so a change in the
 * dashboard still reaches the device. Only a first visit waits for the network.
 */
export const probeGoogle = async (settings: ReturnType<typeof authJson>, kv: KeyValue | null): Promise<boolean> => {
  let askedThisSession = false;
  try {
    askedThisSession = sessionStorage.getItem(SETTINGS_CACHE) !== null;
  } catch {
    /* no session storage */
  }
  const ask = async (): Promise<boolean | null> => {
    try {
      const res = await settings;
      if (!res.ok) return null;
      const on = googleEnabled(res.json);
      try {
        sessionStorage.setItem(SETTINGS_CACHE, on ? '1' : '0');
        kv?.set(GOOGLE_ON_KEY, on ? '1' : '0');
      } catch {
        /* fine */
      }
      return on;
    } catch {
      return null;
    }
  };
  let known: string | null = null;
  try {
    known = kv?.get(GOOGLE_ON_KEY) ?? null;
  } catch {
    known = null;
  }
  if (known === '1' || known === '0') {
    if (!askedThisSession) void ask();
    return known === '1';
  }
  return (await ask()) ?? false;
};

/** GET with the player's own token; null when the API is absent, offline or unhappy. */
export const apiGet = async (path: string, token: string): Promise<Record<string, unknown> | null> => {
  const url = apiUrl(path);
  if (!url) return null;
  try {
    const res = await authJson(url, {
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${token}`,
        'x-futasaku-client-version': DUEL_CLIENT_VERSION,
        'x-futasaku-rules-version': CURRENT_RULES_VERSION,
      },
    });
    return res.ok ? (res.json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};
