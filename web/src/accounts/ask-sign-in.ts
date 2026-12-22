// SIGN IN TO GROW, AND COME BACK TO THE TILE. Growing a tile needs an account (owner, 2026-11-08), so
// a new player meets the sign-in with a tile already chosen. Google leaves the page; the way back used
// to end on the main menu, one step away from the land they had just picked (found on the new player's
// walk, 2026-12-22). The product still has ONE sign-in key (`#menu-login`): this presses it with a note
// of where the player was, which mount.ts reads, and keeps the tile for the Planet to choose again.
const WANTED_KEY = 'futasaku.planet.wanted.v1';
/** As long as a sign-in may take (core.ts PENDING_MAX_AGE_MS): after that the choice is forgotten. */
const WANTED_MAX_AGE_MS = 15 * 60 * 1000;

type Tab = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** This tab only: the tile a player was about to grow says nothing to another tab or another day. */
const tab = (): Tab | null => {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; }
};

/** Press the one sign-in key on behalf of a Planet screen. A build without the key does nothing. */
export const signInFromPlanet = (
  cellId: string | null = null, doc: Pick<Document, 'getElementById'> = document, store: Tab | null = tab(), now = Date.now(),
): void => {
  const key = doc.getElementById('menu-login') as HTMLButtonElement | null;
  if (!key) return;
  try { if (cellId) store?.setItem(WANTED_KEY, JSON.stringify({ cellId, at: now })); } catch { /* blocked: only the tile is forgotten */ }
  key.dataset.returnTo = 'planet';
  key.click();
  delete key.dataset.returnTo;
};

/** The tile that was waiting for the sign-in, once; null when there is none, or it is too old. */
export const takeWantedTile = (store: Tab | null = tab(), now = Date.now()): string | null => {
  try {
    const raw = store?.getItem(WANTED_KEY);
    if (!raw) return null;
    store?.removeItem(WANTED_KEY);
    const { cellId, at } = JSON.parse(raw) as { cellId?: unknown; at?: unknown };
    return typeof cellId === 'string' && typeof at === 'number' && now - at >= 0 && now - at < WANTED_MAX_AGE_MS ? cellId : null;
  } catch { return null; }
};
