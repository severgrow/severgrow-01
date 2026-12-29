// WHERE THE GAME RUNS (0.9, docs/publish/APPS.md). FUTASAKU is one web game shipped three ways: the website
// (a browser tab or the Home Screen app) and, later, the iPhone and Android app shells (Capacitor:
// the same game bundled inside a native WebView). Everything that must differ between those lives
// HERE, so the rest of the game asks one question instead of reading `location` or sniffing devices.
//
// No dependency: an app shell announces itself through the `Capacitor` global it injects before the
// page runs. On the website that global is absent and every answer is the web one, exactly as before.

/** Where FUTASAKU is running. */
export type PlatformKind = 'web' | 'ios' | 'android';

type CapacitorGlobal = { isNativePlatform?: () => boolean; getPlatform?: () => string };

/** The running platform. `scope` is for tests; the page passes nothing. */
export const platformKind = (scope: object = globalThis): PlatformKind => {
  const cap = (scope as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap?.isNativePlatform?.()) return 'web';
  const name = cap.getPlatform?.();
  return name === 'ios' || name === 'android' ? name : 'web';
};

/** True inside the iPhone or Android app shell. */
export const isAppShell = (scope: object = globalThis): boolean => platformKind(scope) !== 'web';

/**
 * Whether "Continue with Google" may be offered (official launch, owner 2026-12-14: email code only
 * inside the apps). Google refuses sign-in inside an app's WebView, and an iPhone app that offers
 * Google must also offer Sign in with Apple. The website keeps Google; the apps sign in by email code.
 */
export const googleSignInAllowed = (scope: object = globalThis): boolean => !isAppShell(scope);

/**
 * The event an app shell fires on `window` when its answer to `otherAudioPlaying` may have changed
 * (iPhone: the system's "silence secondary audio" hint; Android: coming back to the foreground).
 */
export const OTHER_AUDIO_EVENT = 'futasaku:audio';

type ShellAudio = { otherAudioPlaying?: () => Promise<{ playing?: unknown } | undefined> };

/**
 * Is the phone already playing something of the player's own (their music, a podcast)? (owner,
 * 2026-12-13: "If possible detect if device is playing music from different apps".) A browser never
 * tells a page what other apps are doing, so the website's answer is null: cannot know. An app
 * shell answers through its own small plugin, `FutasakuAudio.otherAudioPlaying()` (docs/publish/APPS.md
 * says what each phone asks). No plugin, a failure or a strange answer is also "cannot know".
 */
export const otherAudioPlaying = async (scope: object = globalThis): Promise<boolean | null> => {
  if (!isAppShell(scope)) return null;
  try {
    const plugins = (scope as { Capacitor?: { Plugins?: { FutasakuAudio?: ShellAudio } } }).Capacitor?.Plugins;
    const answer = await plugins?.FutasakuAudio?.otherAudioPlaying?.();
    return typeof answer?.playing === 'boolean' ? answer.playing : null;
  } catch {
    return null;
  }
};

/** Capacitor's official Haptics plugin (`@capacitor/haptics`, installed in apps/shell). */
export type ShellHaptics = { impact: (o: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<unknown> };

/**
 * The phone's own haptics, inside an app shell that carries the plugin (juice pass 1). The website,
 * and an app without the plugin, has none: null.
 */
export const shellHaptics = (scope: object = globalThis): ShellHaptics | null => {
  if (!isAppShell(scope)) return null;
  const h = (scope as { Capacitor?: { Plugins?: { Haptics?: Partial<ShellHaptics> } } }).Capacitor?.Plugins?.Haptics;
  return h && typeof h.impact === 'function' ? (h as ShellHaptics) : null;
};

/** The public website every shared link points at (an app's own address means nothing to a friend). */
export const PUBLIC_ORIGIN = 'https://www.futasaku.com';

type LocationLike = { origin: string; pathname: string; protocol: string };

/**
 * The base of links this copy shares (invites, results): the page's own address and route on the
 * website (so /test/ shares /test/ links), the public site in an app shell.
 */
export const shareBase = (scope: object = globalThis): string => {
  const loc = (scope as { location?: LocationLike }).location;
  if (isAppShell(scope) || !loc?.origin || loc.origin === 'null') return PUBLIC_ORIGIN;
  return loc.origin + (loc.pathname.replace(/\/+$/, '') || '');
};

/**
 * Whether this copy may register the offline service worker: the website over https only. An app
 * shell bundles every file already (and iOS WebViews do not run service workers on app schemes).
 */
export const serviceWorkerAllowed = (scope: object = globalThis): boolean => {
  const loc = (scope as { location?: LocationLike }).location;
  const nav = (scope as { navigator?: object }).navigator;
  return !isAppShell(scope) && loc?.protocol === 'https:' && !!nav && 'serviceWorker' in nav;
};

type WorkerRegistrationLike = { update?: () => unknown } | null | undefined;

/**
 * Ask the browser whether a newer offline worker is published, and never let that question surface
 * as an error. The check is a bonus (the next launch finds the update anyway), but engines disagree
 * on how it fails: most reject the returned promise when offline, and some older WebKit builds throw
 * from `update()` itself while a worker is being replaced. Either way the game carries on silently.
 */
export const askForNewerWorker = (registration: WorkerRegistrationLike): void => {
  try {
    const asked = registration?.update?.();
    if (asked && typeof (asked as Promise<unknown>).catch === 'function') void (asked as Promise<unknown>).catch(() => undefined);
  } catch { /* this engine refused the check right now; the next launch asks again */ }
};
