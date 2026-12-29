// "YOUR MOVE" ALERTS, THE PAGE'S HALF (docs/online/YOUR-MOVE-PUSH.md; built 2026-12-20 behind switches).
//
// Nothing here runs until three things are true at once, so today it costs nothing:
//   1. the build carries the game's public push key (VITE_PUSH_VAPID_PUBLIC, a GitHub variable the
//      owner adds after making the key pair; no build has one yet);
//   2. the page is the /test/ copy (the live site keeps it hidden until the owner promotes it);
//   3. the browser can do Web Push (not the store apps: those need Apple/Google push, a separate job).
// main.ts mounts it; with no key it returns at once (no listener, no request, nothing kept). The
// Settings switch and the one-time ask arrive with the server routes, once the owner has said "go"
// for the database change: they call `turnOn` / `turnOff` on what the mount returns.
//
// The owner's open questions keep the recommended answers: off until the player turns it on, only
// "your move", no quiet hours.

/** Base64url → the `applicationServerKey` bytes `pushManager.subscribe` wants (a 65-byte P-256 point). */
export const applicationServerKey = (publicKey: string): Uint8Array<ArrayBuffer> | null => {
  const clean = publicKey.trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return null;
  let bin: string;
  try {
    bin = atob(clean + '='.repeat((4 - (clean.length % 4)) % 4));
  } catch {
    return null;
  }
  if (bin.length !== 65 || bin.charCodeAt(0) !== 4) return null;
  const out = new Uint8Array(new ArrayBuffer(65));
  for (let i = 0; i < 65; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export type PushPlace = {
  /** The public key this build carries ('' when none). */
  readonly key: string;
  /** The /test/ copy of the game. */
  readonly testRoute: boolean;
  /** Service worker + PushManager + Notification exist. */
  readonly supported: boolean;
  /** Running inside the store app (Capacitor): its alerts need APNs/FCM instead. */
  readonly nativeApp: boolean;
};

/** Whether this page may offer Your move alerts at all. */
export const pushOffered = (p: PushPlace): boolean =>
  p.testRoute && !p.nativeApp && p.supported && applicationServerKey(p.key) !== null;

/** What the browser can do, read without asking it anything. */
export const pushSupported = (w: Partial<Window> & { navigator?: Navigator } = globalThis as unknown as Window): boolean =>
  !!w.navigator && 'serviceWorker' in w.navigator && typeof (w as { PushManager?: unknown }).PushManager === 'function'
  && typeof (w as { Notification?: unknown }).Notification === 'function';

/** The server's two calls (POST / DELETE /v1/push/subscribe), supplied by the online layer. */
export type PushServer = {
  readonly subscribe: (subscription: PushSubscriptionJSON) => Promise<boolean>;
  readonly unsubscribe: (endpoint: string) => Promise<void>;
};

export type PushTurnOn = 'on' | 'blocked' | 'unsupported' | 'failed';

/**
 * Turn alerts on for this device: ask the browser (a tap must have started this), subscribe with the
 * game's key, hand the address to the server. A refusal is remembered by the browser, not by us.
 */
export async function turnOnYourMoveAlerts(
  key: string,
  server: PushServer,
  env: { readonly registration: () => Promise<ServiceWorkerRegistration | undefined>; readonly ask: () => Promise<NotificationPermission> },
): Promise<PushTurnOn> {
  const appKey = applicationServerKey(key);
  if (!appKey) return 'unsupported';
  const reg = await env.registration().catch(() => undefined);
  if (!reg?.pushManager) return 'unsupported';
  const permission = await env.ask().catch((): NotificationPermission => 'default');
  if (permission !== 'granted') return 'blocked';
  try {
    const existing = await reg.pushManager.getSubscription();
    const sub = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey }));
    if (await server.subscribe(sub.toJSON())) return 'on';
    await sub.unsubscribe().catch(() => false);
    return 'failed';
  } catch {
    return 'failed';
  }
}

/** Turn alerts off for this device: forget the address here and on the server. */
export async function turnOffYourMoveAlerts(
  server: PushServer,
  env: { readonly registration: () => Promise<ServiceWorkerRegistration | undefined> },
): Promise<void> {
  const reg = await env.registration().catch(() => undefined);
  const sub = await reg?.pushManager?.getSubscription().catch(() => null);
  if (!sub) return;
  await server.unsubscribe(sub.endpoint).catch(() => undefined);
  await sub.unsubscribe().catch(() => false);
}

/**
 * The one moment the game asks (docs: right after the player sends their first move in an online
 * match that is not a live duel), once per device, never on page load.
 */
export const askMomentDue = (m: { readonly offered: boolean; readonly askedBefore: boolean; readonly liveDuel: boolean; readonly permission: NotificationPermission }): boolean =>
  m.offered && !m.askedBefore && !m.liveDuel && m.permission === 'default';

export type YourMovePush = {
  readonly turnOn: (server: PushServer) => Promise<PushTurnOn>;
  readonly turnOff: (server: PushServer) => Promise<void>;
};

type PushWindow = Partial<Window> & { navigator?: Navigator };

/**
 * Wire alerts into the page. Returns null (and does nothing) unless every switch is on. When on, a
 * tap on an alert while the game is open arrives here from the service worker and opens the
 * player's online matches.
 */
export function mountYourMovePush(
  hooks: { readonly key: string; readonly testRoute: boolean; readonly nativeApp: boolean; readonly openMatches: () => void },
  win: PushWindow = globalThis as unknown as Window,
): YourMovePush | null {
  const supported = pushSupported(win);
  if (!pushOffered({ key: hooks.key, testRoute: hooks.testRoute, nativeApp: hooks.nativeApp, supported })) return null;
  const sw = win.navigator!.serviceWorker;
  sw.addEventListener('message', (e: MessageEvent) => {
    if ((e.data as { type?: unknown } | null)?.type === 'futasaku:your-move') hooks.openMatches();
  });
  const registration = () => sw.getRegistration();
  const ask = () => (win as { Notification: typeof Notification }).Notification.requestPermission();
  return {
    turnOn: (server) => turnOnYourMoveAlerts(hooks.key, server, { registration, ask }),
    turnOff: (server) => turnOffYourMoveAlerts(server, { registration }),
  };
}
