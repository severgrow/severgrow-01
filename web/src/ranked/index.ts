// RANKED (docs/game/RANKED.md), /test only: the doorway, the only part every visit loads. It puts the key in
// PLAY, knows when Ranked opens (five finished online games), and names your rank on the result card.
// The window that finds a game (./window.ts) is fetched when the key is pressed.
import type { KeyValue } from '../../../server/src/client.js';
import { RANKED_COPY, UNLOCKS } from '../../../src/strings.js';
import { readAccountIdentity } from '../logic/account-progress.js';
import { RANKED_AFTER_DUELS } from '../logic/unlocks.js';
import { rankedOnRoute } from '../switches.js';
import type { RankedApi, StandingWire } from './api.js';

/** `<player id>:<online games finished>`, remembered so an opened Ranked never asks again. */
export const ONLINE_GAMES_KEY = 'severgrow.ranked.online.v1';

export type RankedHooks = {
  readonly storage: (Pick<KeyValue, 'get'> & { set: (key: string, value: string) => unknown }) | null;
  /** The menu paints itself again (Ranked has just opened), and so does a result card on screen. */
  readonly repaint: () => void;
  readonly closePlayMenu: () => void;
  readonly api?: () => Promise<RankedApi | null>;
  readonly on?: boolean;
};

export type Ranked = {
  /** The key in PLAY (app/menu-keys.ts puts it in its place). */
  readonly key: HTMLButtonElement;
  /** Online games this player has finished, as far as this device knows (menu/unlocks.ts). */
  duels(): number;
  /** The online layer is up: how a found game is entered, and the first look at the count. */
  online(enter: (matchId: string) => void): void;
  /** A live game has just begun: is it the one this page was looking for? Its window closes. */
  started(matchId: string): boolean;
  /** This match is a Ranked one, as far as this device knows (kept over a reload). */
  is(matchId: string | null): boolean;
  /** The result card's corner for a finished online match: '' until known, and for any other match. */
  corner(matchId: string): string;
};

export const readOnlineGames = (storage: Pick<KeyValue, 'get'> | null): number => {
  try {
    const me = readAccountIdentity(storage as KeyValue | null)?.playerId;
    const [id, n] = (storage?.get(ONLINE_GAMES_KEY) ?? '').split(':');
    return me && id === me ? Math.max(0, Math.floor(Number(n)) || 0) : 0;
  } catch { return 0; }
};

const MATCHES_KEY = 'severgrow.ranked.matches.v1';

export const mountRanked = (hooks: RankedHooks): Ranked | null => {
  if (!(hooks.on ?? rankedOnRoute())) return null;
  const api = hooks.api ?? (() => import('./api.js').then((m) => m.pageRankedApi(), () => null));
  const duels = () => readOnlineGames(hooks.storage);
  const isOpen = () => duels() >= RANKED_AFTER_DUELS;
  let enter: (matchId: string) => void = () => {};
  let windowOf: { found: (matchId: string) => boolean } | null = null;
  /** The Ranked matches this device has begun, the last ten (a reload in the middle of one must still know it). */
  const found = new Set<string>((hooks.storage?.get(MATCHES_KEY) ?? '').split(',').filter(Boolean));
  const keep = (id: string): void => {
    found.add(id);
    try { hooks.storage?.set(MATCHES_KEY, [...found].slice(-10).join(',')); } catch { /* known until the page closes */ }
  };
  const corners = new Map<string, string>();

  /** Ask how many online games are finished; true when that has just opened Ranked. */
  const count = async (): Promise<boolean> => {
    const me = readAccountIdentity(hooks.storage as KeyValue | null)?.playerId;
    if (!me || isOpen()) return false;
    const standing: StandingWire | undefined = await (await api())?.me().catch(() => undefined);
    if (!standing || !Number.isInteger(standing.online)) return false; // a server from before Ranked
    try { hooks.storage?.set(ONLINE_GAMES_KEY, `${me}:${standing.online}`); } catch { /* asked again next visit */ }
    return isOpen();
  };

  const key = document.createElement('button');
  key.id = 'menu-ranked';
  key.className = 'btn ghost big';
  key.type = 'button';
  key.hidden = true;
  key.textContent = RANKED_COPY.title;
  key.addEventListener('click', () => {
    void Promise.all([import('./window.js'), api()]).then(([w, a]) => {
      if (a) windowOf = w.openRankedWindow({ api: a, from: key, signedIn: () => readAccountIdentity(hooks.storage as KeyValue | null)?.kind === 'account',
        enter: (id) => { keep(id); hooks.closePlayMenu(); enter(id); } });
    }, () => undefined);
  });

  return {
    key,
    duels,
    online(open) {
      enter = open;
      void count().then((opened) => { if (opened) hooks.repaint(); });
    },
    is: (matchId) => !!matchId && found.has(matchId),
    started(matchId) {
      if (windowOf?.found(matchId)) { keep(matchId); hooks.closePlayMenu(); }
      return found.has(matchId);
    },
    corner(matchId) {
      const known = corners.get(matchId);
      if (known !== undefined) return known;
      corners.set(matchId, '');
      void (async () => {
        if (!isOpen()) return (await count()) ? UNLOCKS.opened(['ranked']) : '';
        const r = await (await api())?.match(matchId);
        return r?.ranked && r.result ? RANKED_COPY.result(r.result) : '';
      })().then((line) => { corners.set(matchId, line); if (line) hooks.repaint(); }, () => undefined);
      return '';
    },
  };
};
