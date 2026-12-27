// The menu's side of "modes open as you play" (logic/unlocks.ts holds the rules). It reads what the menu
// already has in hand: this device's level record, the account's, and three stored marks. No request, no
// timer, no listener. Off /test everything is open and nothing here says a word.
import type { KeyValue } from '../../../server/src/client.js';
import { CAMPAIGN_LEVELS } from '../../../src/campaign/index.js';
import { UNLOCKS } from '../../../src/strings.js';
import { FACE_DOWN_READ_KEY } from '../face-down/index.js';
import { readAccountIdentity } from '../logic/account-progress.js';
import { modeOpen, nextByLevel, openedBy, playGoesStraightIn } from '../logic/unlocks.js';
import type { Mode, UnlockFacts } from '../logic/unlocks.js';
import { DUEL_MET_KEY } from '../online/lobby/first-duel.js';
import { gradualModesOnRoute } from '../test-route.js';

export const UNLOCK_KEY = 'severgrow.unlocks.v1';
/** Set by every game ever started on this device (app/start-game.ts). */
const SEEN_KEY = 'severgrow.seen';

type Store = Pick<KeyValue, 'get'> & { set: (key: string, value: string) => unknown };

/**
 * Had this device played before modes opened gradually? Asked once, before the first game, and
 * remembered. Where storage does not work everything is open: nothing could be remembered anyway.
 */
export const readVeteran = (kv: Store | null, levelsWon: number): boolean => {
  try {
    if (!kv) return true;
    const known = kv.get(UNLOCK_KEY);
    if (known) return known !== 'new';
    const veteran = levelsWon > 0 || kv.get(SEEN_KEY) !== null || kv.get(DUEL_MET_KEY) !== null;
    kv.set(UNLOCK_KEY, veteran ? 'all' : 'new');
    return kv.get(UNLOCK_KEY) === null ? true : veteran;
  } catch {
    return true;
  }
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
  /** PLAY starts the level itself. */
  straightIn: () => boolean;
  /** The one quiet line in PLAY: what opens next. */
  caption: () => string;
  /** What winning this level has just opened, in one line. */
  opened: (level: number) => string;
  /** Face Down's key keeps the suggested light until its rules have been read once. */
  freshFaceDown: () => boolean;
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
};

export const mountUnlocks = (h: UnlockHooks): Unlocks => {
  const on = h.on ?? gradualModesOnRoute();
  // An app shortcut (`?open=online`) has already chosen: nothing stands in its way on this visit.
  const chosen = new URLSearchParams(h.search ?? '').has('open');
  const facts = (): UnlockFacts => unlockFacts({
    storage: h.storage, completed: h.completed(), account: h.account(), duels: h.duels?.() ?? 0,
    signedIn: readAccountIdentity(h.storage as KeyValue | null)?.kind === 'account',
  });
  if (!on) return { open: (m) => m !== 'ranked', straightIn: () => false, caption: () => '', opened: () => '', freshFaceDown: () => false };
  return {
    open: (mode) => (chosen && mode !== 'ranked') || modeOpen(mode, facts()),
    straightIn: () => !chosen && playGoesStraightIn(facts()),
    caption: () => {
      const next = nextByLevel(facts(), h.offers);
      return next ? UNLOCKS.next(next.mode as 'planet', next.level) : '';
    },
    opened: (level) => UNLOCKS.opened(openedBy(level, facts()).filter((m) => m !== 'planet' && h.offers(m)) as ('practice' | 'online' | 'face-down')[]),
    freshFaceDown: () => {
      const f = facts();
      return !f.veteran && modeOpen('face-down', f) && !h.storage?.get(FACE_DOWN_READ_KEY);
    },
  };
};
