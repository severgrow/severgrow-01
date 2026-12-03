// THE APP (Android and iOS). docs/NATIVE-APPS.md is the guide.
//
// The app is this same game inside a native shell (Capacitor). The shell serves the built page from
// the phone itself, so the page's address is `https://localhost` (Android) or `capacitor://localhost`
// (iOS), never futasaku.com. This file holds the few facts that follow from that, as pure functions:
// no plugin is imported here, so a browser build pays nothing for it (the plugins load in ./mount.ts,
// and only in an app build).
declare const __NATIVE__: boolean;

/** True only in a build made for the app (`npm run native:build`, which sets NATIVE_APP=1). */
export const IS_NATIVE: boolean = typeof __NATIVE__ !== 'undefined' && __NATIVE__ === true;

/** The store identity of the app (Android applicationId, iOS bundle id). Fixed once published. */
export const APP_ID = 'com.futasaku.app';

/** The address players and their friends open in a browser. */
export const PUBLIC_SITE = 'https://www.futasaku.com';

/**
 * Where the phone's browser hands a finished sign-in back to the app (a link only the app opens).
 * A browser returns to its own page; the app cannot (Google refuses to sign in inside an app's web
 * view), so it signs in through the phone's browser and comes back by this link.
 */
export const SIGN_IN_RETURN = `${APP_ID}://signin`;

export type NativePlatform = 'ios' | 'android';

/** Which phone system the shell runs on; null in a browser. */
export const nativePlatform = (native = IS_NATIVE): NativePlatform | null => {
  if (!native) return null;
  const cap = (globalThis as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
  const platform = cap?.getPlatform?.();
  return platform === 'ios' || platform === 'android' ? platform : null;
};

const SIGN_IN_PARAMS = ['code', 'error', 'error_code', 'error_description'];

/**
 * The query string a sign-in return link carries (`?code=…` or `?error=…`), or null when the link
 * is not a sign-in return. Only the sign-in parameters survive: a link from outside can never
 * smuggle `?seed=` or `?lab=1` into the page.
 */
export const signInReturnSearch = (link: string): string | null => {
  if (!link.startsWith(SIGN_IN_RETURN)) return null;
  const rest = link.slice(SIGN_IN_RETURN.length);
  if (rest !== '' && !/^[/?#]/.test(rest)) return null;
  const query = rest.includes('?') ? rest.slice(rest.indexOf('?') + 1).split('#')[0] ?? '' : '';
  const hash = rest.includes('#') ? rest.slice(rest.indexOf('#') + 1) : '';
  const from = new URLSearchParams(query);
  const fromHash = new URLSearchParams(hash);
  const out = new URLSearchParams();
  for (const key of SIGN_IN_PARAMS) {
    const value = from.get(key) ?? fromHash.get(key);
    if (value) out.set(key, value);
  }
  const s = out.toString();
  return s ? `?${s}` : null;
};

/**
 * Google sign-in is offered everywhere except the iOS app. App Store Review Guideline 4.8: an app
 * that offers a third-party sign-in must also offer an equivalent such as Sign in with Apple. Until
 * that exists the iOS app signs in by email code (and plays as a guest), which the rule allows.
 */
export const googleOffered = (platform: NativePlatform | null): boolean => platform !== 'ios';

const PUBLIC_HOSTS = new Set(['www.futasaku.com', 'futasaku.com']);

/**
 * An invite link (`https://www.futasaku.com/#/join/CODE`) that the phone opened in the app: the
 * join hash the page already understands, or null for any other link.
 */
export const joinHashFromLink = (link: string): string | null => {
  let url: URL;
  try { url = new URL(link); } catch { return null; }
  if (url.protocol !== 'https:' || !PUBLIC_HOSTS.has(url.hostname)) return null;
  return /^#\/join\/[A-Za-z0-9]{4,16}$/.test(url.hash) ? url.hash : null;
};

/**
 * A page of the public site (`./privacy/`, `./terms/`). In a browser it is the relative address; in
 * the app it is the public one, which the shell opens in the phone's browser (the shell answers
 * every extension-less path with the game itself, so `./privacy/` would only restart the game).
 */
export const publicPage = (relative: string, native = IS_NATIVE): string =>
  native ? `${PUBLIC_SITE}/${relative.replace(/^\.\//, '')}` : relative;

/**
 * What the Android Back button does: close whatever is open (the same as Escape on a keyboard); on
 * the bare main menu, put the app away like the Home button does.
 */
export const backAction = (ui: { menuShowing: boolean; dialogOpen: boolean }): 'escape' | 'leave' =>
  ui.menuShowing && !ui.dialogOpen ? 'leave' : 'escape';
