// The menu's side of "modes open as you play" (logic/unlocks.ts holds the rules). It reads what the menu
// already has in hand: this device's level record, the account's, and three stored marks. No request, no
// timer, no listener.
import type { KeyValue } from '../../../server/src/client.js';
import { CAMPAIGN_LEVELS } from '../../../src/campaign/index.js';
import { UNLOCKS } from '../../../src/strings.js';
import { FACE_DOWN_READ_KEY } from '../face-down/index.js';
import { readAccountIdentity } from '../logic/account-progress.js';
import { NEW_START_DOORS, OPENS_AT_LEVEL, modeOpen, openedBy, playGoesStraightIn, shutUntil } from '../logic/unlocks.js';
import type { Mode, UnlockFacts } from '../logic/unlocks.js';
import { IDENTITY_STORAGE_KEY } from '../online/identity.js';
import { DUEL_MET_KEY } from '../online/lobby/first-duel.js';
import { gradualModesOnRoute, newStartOnRoute } from '../switches.js';

export const UNLOCK_KEY = 'severgrow.unlocks.v1';
/** Written once, by the first visit with the new start: had this device Play online from the version before (it opened after level 3)? */
const HAD_ONLINE_KEY = 'severgrow.unlocks.online.v1';
/** Set the first time the Planet is opened from the menu. */
const PLANET_SEEN_KEY = 'severgrow.planet.seen.v1';
/** Set by every game ever started on this device (app/start-game.ts). */
const SEEN_KEY = 'severgrow.seen';

type Store = Pick<KeyValue, 'get'> & { set: (key: string, value: string) => unknown };

/**
 * Had this device played before modes opened gradually? Asked once, before the first game, and
 * remembered. (A device that only ever joined friends by their links has no level and no game of its own: the
 * player the server gave it is the only trace.) Where storage does not work everything is open: nothing could be remembered anyway.
 */
export const readVeteran = (kv: Store | null, levelsWon: number): boolean => {
  try {
    if (!kv) return true;
    const known = kv.get(UNLOCK_KEY);
    if (known) return known !== 'new';
    const veteran = levelsWon > 0 || [SEEN_KEY, DUEL_MET_KEY, IDENTITY_STORAGE_KEY].some((key) => kv.get(key) !== null);
    kv.set(UNLOCK_KEY, veteran ? 'all' : 'new');
    return kv.get(UNLOCK_KEY) === null ? true : veteran;
  } catch {
    return true;
  }
};

const hadOnline = (kv: Store | null, level: number): boolean => {
  try {
    const known = kv?.get(HAD_ONLINE_KEY);
    if (known) return known === '1';
    const had = level >= OPENS_AT_LEVEL.online;
    kv?.set(HAD_ONLINE_KEY, had ? '1' : '0');
    return had;
  } catch { return true; }
};

const numberOf = new Map(CAMPAIGN_LEVELS.map((l) => [l.id, l.number]));

export type UnlockSource = {
  storage: Store | null;
  /** Ids of the levels this device has won. */
  completed: readonly string[];
  /** Numbers of the levels the account has won. */
  account: readonly number[] | null | undefined;
  signedIn: boolean;
  duels: number;
};

export const unlockFacts = ({ storage, completed, account, signedIn, duels }: UnlockSource): UnlockFacts => {
  const veteran = readVeteran(storage, completed.length);
  let metOnline = false;
  try { metOnline = storage?.get(DUEL_MET_KEY) === '1'; } catch { /* not known */ }
  return {
    veteran, metOnline, duels, account: signedIn,
    level: Math.max(0, ...completed.map((id) => numberOf.get(id) ?? 0), ...(account ?? [])),
  };
};

export type Unlocks = {
  /** Is this mode on the menu? */
  open: (mode: Mode) => boolean;
  /** On the menu but shut: the level that opens it (the new start only); null otherwise. */
  shut: (mode: 'practice' | 'online') => number | null;
  /** PLAY starts the level itself. */
  straightIn: () => boolean;
  /** What winning this level has just opened, in one line. */
  opened: (level: number) => string;
  /** Face Down's key keeps the suggested light until its rules have been read once. */
  freshFaceDown: () => boolean;
  /** The new start: the Planet has just appeared and was never opened, so the menu's one light rests on its key. */
  freshPlanet: () => boolean;
  planetOpened: () => void;
};

export type UnlockHooks = {
  storage: Store | null;
  completed: () => readonly string[];
  account: () => readonly number[] | null | undefined;
  duels?: () => number;
  /** The modes this page has a key for. */
  offers: (mode: Mode) => boolean;
  search?: string;
  on?: boolean;
  newStart?: boolean;
};

export const mountUnlocks = (h: UnlockHooks): Unlocks => {
  const on = h.on ?? gradualModesOnRoute();
  const newStart = h.newStart ?? newStartOnRoute();
  const doors = newStart ? NEW_START_DOORS : OPENS_AT_LEVEL;
  // An app shortcut (`?open=online`) has already chosen: nothing stands in its way on this visit.
  const chosen = new URLSearchParams(h.search ?? '').has('open');
  const facts = (): UnlockFacts => {
    const f = unlockFacts({
      storage: h.storage, completed: h.completed(), account: h.account(), duels: h.duels?.() ?? 0,
      signedIn: readAccountIdentity(h.storage as KeyValue | null)?.kind === 'account',
    });
    return newStart && !f.veteran && hadOnline(h.storage, f.level) ? { ...f, metOnline: true } : f;
  };
  if (!on) return { open: (m) => m !== 'ranked', shut: () => null, straightIn: () => false, opened: () => '', freshFaceDown: () => false, freshPlanet: () => false, planetOpened: () => undefined };
  return {
    open: (mode) => (chosen && mode !== 'ranked') || modeOpen(mode, facts(), doors),
    shut: (mode) => (newStart && !chosen ? shutUntil(mode, facts()) : null),
    straightIn: () => !chosen && playGoesStraightIn(facts()) && !(newStart && facts().level > 0),
    opened: (level) => UNLOCKS.opened(openedBy(level, facts(), doors).filter((m) => (newStart || m !== 'planet') && h.offers(m))),
    freshFaceDown: () => {
      const f = facts();
      return !f.veteran && modeOpen('face-down', f, doors) && !h.storage?.get(FACE_DOWN_READ_KEY);
    },
    freshPlanet: () => {
      const f = facts();
      // (the menu's light is for the first ten levels only)
      return newStart && !f.veteran && f.level >= doors.planet && f.level < 10 && !h.storage?.get(PLANET_SEEN_KEY);
    },
    planetOpened: () => { h.storage?.set(PLANET_SEEN_KEY, '1'); },
  };
};
