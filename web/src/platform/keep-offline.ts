// THE WHOLE GAME STAYS ON THE PHONE (owner, 2026-12-24, on a plane: the end of a match was broken).
//
// The offline worker (public/futa04-sw.js) kept a file only once it had been asked for. Whatever a player
// had not met yet in this build was missing in the air: the picture of the final board, the replay, the
// sounds of a win. The build now lists the files a game without a server can need (`offline.json`,
// build/offline-list.ts), and the page asks its worker, once a visit and a while after it has opened, to
// fetch the ones it does not have. The worker does it a few at a time beside the game; nothing waits for it.

/** Well after the first paint, the menu's globe and the first taps. */
export const KEEP_AFTER_MS = 6_000;

type Nav = { onLine?: boolean; connection?: { saveData?: boolean }; serviceWorker?: Pick<ServiceWorkerContainer, 'controller' | 'ready'> };

export const keepGameOffline = (win: Window = window, after = KEEP_AFTER_MS): void => {
  const nav = win.navigator as unknown as Nav, sw = nav.serviceWorker;
  if (!sw) return;
  const ask = (): void => {
    // No connection: asked again when there is one. A player who asked the browser to save data is never given 8 MB.
    if (nav.connection?.saveData) return;
    if (nav.onLine === false) { win.addEventListener('online', ask, { once: true }); return; }
    void sw.ready.then((r) => (sw.controller ?? r.active)?.postMessage({ type: 'futa-keep' })).catch(() => undefined);
  };
  win.setTimeout(ask, after);
};
