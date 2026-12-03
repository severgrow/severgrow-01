// Single source of truth for CORS on the duel API.
//
// The browser sends two custom headers on every duel request
// (`x-futasaku-client-version`, `x-futasaku-rules-version`), plus
// `authorization` and `content-type`. Because `content-type: application/json`
// is not CORS-safelisted, the browser always sends a preflight OPTIONS request
// and will BLOCK the real request unless these exact headers appear in
// `access-control-allow-headers`. Keep every OPTIONS path (Node http adapter and
// the Supabase Edge entry) on this one list — a divergent list silently breaks
// guest creation from the live site (P-17).
import { PRODUCTION_CORS_ORIGIN } from './config.js';

// `x-futasaku-traffic` is sent only by an automated harness when it creates a guest (so the row is
// marked as test at creation). It is allow-listed so a browser-driven suite can send it too; the
// game itself never does.
export const CORS_ALLOWED_HEADERS =
  'authorization, content-type, x-futasaku-client-version, x-futasaku-rules-version, x-futasaku-traffic';

export const CORS_ALLOWED_METHODS = 'GET, POST, PATCH, OPTIONS';

/**
 * THE APP's own origins (Android and iOS, docs/NATIVE-APPS.md). The native shell serves the game's
 * page from the phone itself, so its requests arrive from `https://localhost` (Android) and
 * `capacitor://localhost` (iOS), never from futasaku.com. They are facts of the product, not
 * deployment settings, so they are allowed whatever `CORS_ORIGINS` holds: moving the WEBSITE with
 * that secret must never cut the apps off. (`capacitor:` is not an http scheme, so it could not be
 * written into that list anyway.) The API authenticates by bearer token and sets no cookies, so an
 * extra readable origin gives a page nothing it does not already hold a token for.
 */
export const NATIVE_APP_CORS_ORIGINS: readonly string[] = Object.freeze(['https://localhost', 'capacitor://localhost']);

/**
 * The origin to put in `access-control-allow-origin` for a request that arrived with
 * `requestOrigin`.
 *
 * - `'*'` in the allow-list is the LOCAL-DEVELOPMENT wildcard and answers `*` to everyone.
 * - An allow-listed request origin, or one of THE APP's own ({@link NATIVE_APP_CORS_ORIGINS}), is ECHOED BACK, so the site can be served from more than one
 *   front-end domain at once — the custom-domain move keeps both the old GitHub Pages origin and
 *   the new domain working while the switch happens.
 * - Anything else — a foreign origin, or no `Origin` header at all — gets the FIRST configured
 *   origin, never an echo. Echoing an unlisted origin would let any website in the world drive the
 *   duel API with a player's stored token, so this refusal is deliberate (P-17).
 */
export const corsOriginFor = (allowed: readonly string[], requestOrigin: string | null): string => {
  if (allowed.includes('*')) return '*';
  if (requestOrigin !== null && (allowed.includes(requestOrigin) || NATIVE_APP_CORS_ORIGINS.includes(requestOrigin))) return requestOrigin;
  return allowed[0] ?? PRODUCTION_CORS_ORIGIN;
};

export const corsHeaders = (origin: string): Record<string, string> => {
  const headers: Record<string, string> = {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': CORS_ALLOWED_METHODS,
    'access-control-allow-headers': CORS_ALLOWED_HEADERS,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  };
  if (origin !== '*') headers.vary = 'origin';
  return headers;
};

/** The shared CORS headers for a request, resolving the allow-list per request. */
export const corsHeadersForRequest = (allowed: readonly string[], request: Request): Record<string, string> =>
  corsHeaders(corsOriginFor(allowed, request.headers.get('origin')));

/** A 204 CORS preflight response for `origin`. */
export const corsPreflight = (origin: string): Response =>
  new Response(null, { status: 204, headers: corsHeaders(origin) });
