// THE ONLINE LOBBY'S CODE, ASKED FOR ALL AT ONCE (performance pass, 2026-12-06).
//
// The menu's globe is drawn by the online lobby (online/world-view.ts mounts it). Its code was fetched
// as a chain: the lobby, then the online index, then the server client, then the endpoint config,
// each only after the one before had arrived, and the first only after the boot's in-game parts. On a
// first visit at Slow 4G (4x CPU) that chain, sharing the link with the card and board pictures, put
// the globe on screen ~5 s after the app was ready, long after the menu's cover had lifted without it.
//
// `warmOnlineCode()` starts all four downloads together; boot calls it before it waits for anything,
// and the lobby's install awaits the same promise. Nothing here mounts anything: these modules do no
// work when they load (web/tests/online-code.test.ts), so asking early changes when the bytes arrive,
// never what runs or in what order.
type OnlineCode = [
  typeof import('../online/lobby-ui.js'),
  typeof import('../online/index.js'),
  typeof import('../../../server/src/client.js'),
  typeof import('../online/config.js'),
];

let code: Promise<OnlineCode> | null = null;

/** Start (once) and return the lobby's four modules. A failure still throws where it is awaited. */
export const warmOnlineCode = (): Promise<OnlineCode> => {
  if (!code) {
    code = Promise.all([
      import('../online/lobby-ui.js'), import('../online/index.js'),
      import('../../../server/src/client.js'), import('../online/config.js'),
    ]);
    code.catch(() => undefined);
  }
  return code;
};
